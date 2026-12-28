import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import gsap from 'gsap';
import AttendanceCalendarBoard, {
  CALENDAR_STATUS_STYLE_MAP,
  MonthNavigatorField,
  formatCalendarFullDate,
  formatCalendarMonthTitle,
  formatCalendarTime,
  getCurrentJakartaMonth,
  resolveCalendarDisplayStatus,
  type SharedCalendarDayRecord,
  type SharedCalendarSummary,
} from '../../../components/AttendanceCalendarBoard';
import EvidencePreviewModal, { AttendanceEvidenceCards, type EvidencePreviewTarget } from '../../../components/EvidencePreviewModal';
import BlueScrollArea from '../../../components/BlueScrollArea';
import PageLoadingState from '../../../components/PageLoadingState';
import type { PresensiFeedbackNotice } from '../../../components/PresensiFeedback';
import { formatLateDurationHms } from '../../../utils/lateDuration';
import styles from '../../../styles/components-reusable/AttendanceCalendarCard.module.css';

type CalendarParticipantOption = {
  participant_user_id: string;
  name: string;
  user_name: string;
  institution_type: string;
  institution_name: string;
  program_type: string;
  start_date: string;
  end_date: string;
  account_status: 'Aktif' | 'Non Aktif';
  inactive_reason: string | null;
  inactive_since: string | null;
};

type CalendarResponse = {
  month: string;
  today: string;
  participants: CalendarParticipantOption[];
  selectedParticipant: CalendarParticipantOption | null;
  summary: SharedCalendarSummary;
  days: SharedCalendarDayRecord[];
};

type PlacementTotals = {
  hadir: number;
  tidakHadir: number;
  izin: number;
  rate: number;
};

function enumerateMonths(startDate: string, endDate: string): string[] {
  if (!startDate || !endDate || startDate > endDate) return [];
  const startMonth = startDate.slice(0, 7);
  const endMonth = endDate.slice(0, 7);
  const [sy, sm] = startMonth.split('-').map(Number);
  const [ey, em] = endMonth.split('-').map(Number);
  if (!sy || !sm || !ey || !em) return [];
  const out: string[] = [];
  let y = sy;
  let m = sm;
  let guard = 0;
  while ((y < ey || (y === ey && m <= em)) && guard < 36) {
    out.push(`${y}-${String(m).padStart(2, '0')}`);
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
    guard += 1;
  }
  return out;
}

function summarizePlacementDays(
  days: SharedCalendarDayRecord[],
  startDate: string,
  endDate: string,
  todayDate: string,
): PlacementTotals {
  let hadir = 0;
  let tidakHadir = 0;
  let izin = 0;
  for (const day of days) {
    if (day.date < startDate || day.date > endDate || day.date > todayDate) continue;
    if (day.status === 'Hadir') hadir += 1;
    else if (day.status === 'Tidak Hadir') tidakHadir += 1;
    else if (day.status === 'Izin') izin += 1;
  }
  const total = hadir + tidakHadir + izin;
  const rate = total > 0 ? Math.round((hadir / total) * 100) : 0;
  return { hadir, tidakHadir, izin, rate };
}

function formatShortDate(value: string): string {
  const date = new Date(`${value}T00:00:00+07:00`);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'Asia/Jakarta',
  }).format(date);
}

type ParticipantComboboxProps = {
  participants: CalendarParticipantOption[];
  selectedId: string;
  selectedName: string;
  disabled: boolean;
  onSelect: (id: string) => void;
};

function ParticipantSearchDropdown({
  participants,
  selectedId,
  selectedName,
  disabled,
  onSelect,
}: ParticipantComboboxProps) {
  const [searchText, setSearchText] = useState<string>(selectedName);
  const [isOpen, setIsOpen] = useState<boolean>(false);
  const [highlightedIndex, setHighlightedIndex] = useState<number>(-1);
  const containerRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setSearchText(selectedName);
  }, [selectedName]);

  useLayoutEffect(() => {
    const menuEl = menuRef.current;
    if (!isOpen || !menuEl || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;
    const ctx = gsap.context(() => {
      gsap.fromTo(
        menuEl,
        { opacity: 0, y: -6, scale: 0.98 },
        { opacity: 1, y: 0, scale: 1, duration: 0.22, ease: 'power3.out', clearProps: 'transform,opacity' },
      );
    }, menuEl);
    return () => ctx.revert();
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return undefined;
    function handleOutsideMouseDown(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
        setSearchText(selectedName);
      }
    }
    document.addEventListener('mousedown', handleOutsideMouseDown);
    return () => document.removeEventListener('mousedown', handleOutsideMouseDown);
  }, [isOpen, selectedName]);

  const filteredParticipants = useMemo(() => {
    const query = searchText.trim().toLowerCase();
    if (!query || (isOpen && searchText === selectedName)) return participants;
    return participants.filter((item) => (
      `${item.name} ${item.user_name} ${item.institution_name} ${item.program_type} ${item.account_status}`
        .toLowerCase()
        .includes(query)
    ));
  }, [isOpen, participants, searchText, selectedName]);

  function chooseParticipant(option: CalendarParticipantOption) {
    setIsOpen(false);
    setSearchText(option.name);
    onSelect(option.participant_user_id);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (!isOpen) setIsOpen(true);
      setHighlightedIndex((current) => (
        filteredParticipants.length ? (current + 1) % filteredParticipants.length : -1
      ));
      return;
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      if (!isOpen) setIsOpen(true);
      setHighlightedIndex((current) => (
        filteredParticipants.length
          ? (current <= 0 ? filteredParticipants.length - 1 : current - 1)
          : -1
      ));
      return;
    }
    if (event.key === 'Enter' && isOpen && highlightedIndex >= 0 && filteredParticipants[highlightedIndex]) {
      event.preventDefault();
      chooseParticipant(filteredParticipants[highlightedIndex]);
      return;
    }
    if (event.key === 'Escape') {
      setIsOpen(false);
      setSearchText(selectedName);
    }
  }

  return (
    <div className={styles.staffSearchField}>
      <div className={styles.combobox} ref={containerRef}>
        <div className={styles.searchShell}>
          <svg className={styles.searchIcon} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-3.5-3.5" />
          </svg>
          <input
            id="calendar-participant-search"
            type="text"
            role="combobox"
            aria-label="Cari peserta"
            aria-expanded={isOpen}
            aria-controls="calendar-participant-listbox"
            aria-autocomplete="list"
            className={styles.searchInput}
            value={searchText}
            disabled={disabled}
            placeholder={participants.length ? 'Cari nama peserta...' : 'Belum ada peserta'}
            onFocus={() => {
              if (!participants.length) return;
              setIsOpen(true);
              setSearchText('');
              setHighlightedIndex(-1);
            }}
            onChange={(event) => {
              setSearchText(event.target.value);
              setIsOpen(true);
              setHighlightedIndex(-1);
            }}
            onKeyDown={handleKeyDown}
          />
          <button
            type="button"
            className={styles.toggleButton}
            aria-label={isOpen ? 'Tutup daftar peserta' : 'Buka daftar peserta'}
            disabled={disabled || !participants.length}
            onClick={() => {
              if (isOpen) {
                setIsOpen(false);
                setSearchText(selectedName);
              } else {
                setIsOpen(true);
                setSearchText('');
                setHighlightedIndex(-1);
              }
            }}
          >
            <svg
              className={`${styles.toggleGlyph} ${isOpen ? styles.toggleGlyphOpen : ''}`}
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="m6 9 6 6 6-6" />
            </svg>
          </button>
        </div>

        {isOpen && (
          <div ref={menuRef} className={styles.dropdownMenu}>
            <BlueScrollArea className={styles.dropdownScroll}>
              <ul
                id="calendar-participant-listbox"
                role="listbox"
                aria-label="Daftar peserta"
                className={styles.dropdownList}
              >
                {filteredParticipants.length === 0 ? (
                  <li className={styles.dropdownEmpty}>Peserta tidak ditemukan</li>
                ) : (
                  filteredParticipants.map((option, index) => {
                    const isSelected = option.participant_user_id === selectedId;
                    const isHighlighted = index === highlightedIndex;
                    return (
                      <li key={option.participant_user_id} role="option" aria-selected={isSelected}>
                        <button
                          type="button"
                          className={`${styles.dropdownOption} ${isSelected ? styles.dropdownOptionSelected : ''} ${isHighlighted && !isSelected ? styles.dropdownOptionHighlighted : ''}`}
                          onMouseDown={(event) => {
                            event.preventDefault();
                            chooseParticipant(option);
                          }}
                        >
                          <span className={styles.dropdownOptionText}>
                            <span className={styles.dropdownOptionTitleRow}>
                              <strong>{option.name}</strong>
                              {option.account_status === 'Non Aktif' && (
                                <span className={styles.optionInactiveBadge}>Non Aktif</span>
                              )}
                            </span>
                            <small>{option.program_type} · {option.institution_name}</small>
                          </span>
                          {isSelected && <span className={styles.dropdownCheck} aria-hidden="true">✓</span>}
                        </button>
                      </li>
                    );
                  })
                )}
              </ul>
            </BlueScrollArea>
          </div>
        )}
      </div>
    </div>
  );
}

function MetricGlyph({ name }: { name: 'check' | 'leave' | 'absent' | 'pending' }) {
  const paths = {
    check: 'm5 12 4.2 4.2L19 6.5',
    leave: 'M7 3.5h10A1.5 1.5 0 0 1 18.5 5v14a1.5 1.5 0 0 1-1.5 1.5H7A1.5 1.5 0 0 1 5.5 19V5A1.5 1.5 0 0 1 7 3.5Zm2.5 5h5m-5 4h5m-5 4h3',
    absent: 'M12 9v4m0 4h.01M10.3 3.9 2.4 17.5a1.8 1.8 0 0 0 1.55 2.7h16.1a1.8 1.8 0 0 0 1.55-2.7L13.7 3.9a1.95 1.95 0 0 0-3.4 0Z',
    pending: 'M12 6v6l4 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z',
  };
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={paths[name]} />
    </svg>
  );
}

export default function AttendanceCalendarCard({
  refreshTrigger = 0,
  focusParticipant = null,
  onAttendanceUpdated,
  onParticipantChange,
}: {
  refreshTrigger?: number;
  focusParticipant?: { participantId: string; seq: number } | null;
  onAttendanceUpdated?: (notice?: PresensiFeedbackNotice) => void;
  onParticipantChange?: (participantId: string) => void;
}) {
  const [month, setMonth] = useState<string>(getCurrentJakartaMonth);
  const [participantId, setParticipantId] = useState<string>('');
  const [data, setData] = useState<CalendarResponse | null>(null);
  const [selectedDate, setSelectedDate] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string>('');
  const [reloadTick, setReloadTick] = useState<number>(0);
  const [lateCheckoutLocation, setLateCheckoutLocation] = useState<'in_office' | 'outside_office'>('in_office');
  const [lateCheckoutSaving, setLateCheckoutSaving] = useState<boolean>(false);
  const [lateCheckoutError, setLateCheckoutError] = useState<string>('');
  const [previewEvidence, setPreviewEvidence] = useState<EvidencePreviewTarget | null>(null);
  const [placementTotals, setPlacementTotals] = useState<PlacementTotals | null>(null);
  const [placementLoading, setPlacementLoading] = useState<boolean>(false);
  const [summaryScope, setSummaryScope] = useState<'month' | 'total'>('month');

  const sectionRef = useRef<HTMLElement | null>(null);
  const refreshOverlayRef = useRef<HTMLDivElement | null>(null);
  const refreshSpinnerRef = useRef<HTMLSpanElement | null>(null);
  const refreshContentRef = useRef<HTMLDivElement | null>(null);
  const metricsRowRef = useRef<HTMLDivElement | null>(null);
  const placementProgressRef = useRef<HTMLSpanElement | null>(null);
  const placementCacheRef = useRef<Map<string, SharedCalendarDayRecord[]>>(new Map());
  const previousSelectedDateRef = useRef<string>('');
  const previousLoadedKeyRef = useRef<string>('');
  const previousScopeRef = useRef<'month' | 'total'>('month');
  const isInitialLoading = loading && !data;
  const isRefreshing = loading && Boolean(data);

  useEffect(() => {
    if (focusParticipant?.participantId) {
      setParticipantId(focusParticipant.participantId);
    }
  }, [focusParticipant]);

  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({ month });
    if (participantId) params.set('participant_user_id', participantId);

    setLoading(true);
    setError('');

    fetch(`/api/staff/attendance-calendar?${params}`, {
      credentials: 'include',
      cache: 'no-store',
      signal: controller.signal,
    })
      .then(async (response) => {
        const body = await response.json().catch(() => ({})) as Partial<CalendarResponse> & { message?: string };
        if (!response.ok) {
          throw new Error(typeof body.message === 'string' ? body.message : 'Data kalender rekap gagal dimuat');
        }
        return body as CalendarResponse;
      })
      .then((payload) => {
        setData(payload);
        if (!participantId && payload.selectedParticipant) {
          setParticipantId(payload.selectedParticipant.participant_user_id);
        }
        const defaultDay = payload.days.find((item) => item.date === payload.today) ?? payload.days[0];
        setSelectedDate(defaultDay?.date ?? '');
      })
      .catch((cause: unknown) => {
        if (controller.signal.aborted) return;
        setError(cause instanceof Error ? cause.message : 'Data kalender rekap gagal dimuat');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [month, participantId, reloadTick, refreshTrigger]);

  const selectedParticipant = data?.selectedParticipant ?? null;
  const loadedKey = data && selectedParticipant ? `${selectedParticipant.participant_user_id}:${data.month}` : '';

  // Clear cached month snapshots whenever attendance records are refreshed externally
  useEffect(() => {
    placementCacheRef.current.clear();
  }, [reloadTick, refreshTrigger]);

  // Lazy-aggregate total Hadir, Tidak Hadir, and Izin across placement months only when Total scope is active
  useEffect(() => {
    if (!data || !selectedParticipant) {
      setPlacementTotals(null);
      return undefined;
    }

    const { participant_user_id: uid, start_date: startDate, end_date: endDate } = selectedParticipant;
    const todayDate = data.today;
    const clampedEnd = endDate < todayDate ? endDate : todayDate;
    const months = enumerateMonths(startDate, clampedEnd);

    // Always store the currently loaded month snapshot fresh
    placementCacheRef.current.set(`${uid}:${data.month}`, data.days);

    // Defer network fetches for additional months until user actually switches to Total scope
    if (summaryScope !== 'total') {
      setPlacementLoading(false);
      return undefined;
    }

    if (months.length === 0) {
      setPlacementTotals({ hadir: 0, tidakHadir: 0, izin: 0, rate: 0 });
      setPlacementLoading(false);
      return undefined;
    }

    const missingMonths = months.filter((m) => !placementCacheRef.current.has(`${uid}:${m}`));
    const buildTotals = () => {
      const deduped = new Map<string, SharedCalendarDayRecord>();
      for (const m of months) {
        const monthDays = placementCacheRef.current.get(`${uid}:${m}`) ?? [];
        for (const day of monthDays) {
          deduped.set(day.date, day);
        }
      }
      return summarizePlacementDays(Array.from(deduped.values()), startDate, endDate, todayDate);
    };

    if (missingMonths.length === 0) {
      setPlacementTotals(buildTotals());
      setPlacementLoading(false);
      return undefined;
    }

    const controller = new AbortController();
    setPlacementLoading(true);
    Promise.all(
      missingMonths.map(async (targetMonth) => {
        const params = new URLSearchParams({ month: targetMonth, participant_user_id: uid });
        const response = await fetch(`/api/staff/attendance-calendar?${params}`, {
          credentials: 'include',
          cache: 'no-store',
          signal: controller.signal,
        });
        if (!response.ok) return;
        const body = await response.json().catch(() => ({})) as Partial<CalendarResponse>;
        if (Array.isArray(body.days)) {
          placementCacheRef.current.set(`${uid}:${targetMonth}`, body.days);
        }
      }),
    )
      .then(() => {
        if (controller.signal.aborted) return;
        setPlacementTotals(buildTotals());
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setPlacementTotals(buildTotals());
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setPlacementLoading(false);
      });

    return () => controller.abort();
  }, [data, selectedParticipant, summaryScope, reloadTick, refreshTrigger]);

  // Smooth GSAP progress bar fill for Total Penempatan
  useEffect(() => {
    const bar = placementProgressRef.current;
    if (!bar || !placementTotals) return undefined;
    const scale = Math.max(0, Math.min(100, placementTotals.rate)) / 100;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      gsap.set(bar, { scaleX: scale });
      return undefined;
    }
    const tween = gsap.to(bar, { scaleX: scale, duration: 0.45, ease: 'power3.out', overwrite: 'auto' });
    return () => {
      tween.kill();
    };
  }, [placementTotals, summaryScope]);

  // Subtle GSAP transition when toggling Bulan ini | Total
  useLayoutEffect(() => {
    if (previousScopeRef.current === summaryScope) return undefined;
    previousScopeRef.current = summaryScope;
    const row = metricsRowRef.current;
    if (!row || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;

    const ctx = gsap.context(() => {
      const cards = row.querySelectorAll<HTMLElement>('article');
      gsap.fromTo(
        cards,
        { opacity: 0.45, y: 8 },
        { opacity: 1, y: 0, duration: 0.3, stagger: 0.04, ease: 'power3.out', clearProps: 'transform,opacity', overwrite: 'auto' },
      );
    }, row);

    return () => ctx.revert();
  }, [summaryScope]);

  // GSAP continuous spinner & card entrance while switching participant or month
  useLayoutEffect(() => {
    if (!isRefreshing) return undefined;
    const overlay = refreshOverlayRef.current;
    const spinner = refreshSpinnerRef.current;
    if (!overlay || !spinner || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;

    const ctx = gsap.context(() => {
      gsap.fromTo(
        overlay,
        { opacity: 0, y: -8, scale: 0.94 },
        { opacity: 1, y: 0, scale: 1, duration: 0.24, ease: 'power3.out' },
      );
      gsap.to(spinner, {
        rotation: 360,
        duration: 0.85,
        repeat: -1,
        ease: 'none',
        transformOrigin: '50% 50%',
      });
    }, overlay);

    return () => ctx.revert();
  }, [isRefreshing]);

  // Smooth GSAP reveal when updated participant/month data arrives
  useLayoutEffect(() => {
    const content = refreshContentRef.current;
    if (!content || loading || !loadedKey) return undefined;
    if (!previousLoadedKeyRef.current || previousLoadedKeyRef.current === loadedKey) {
      previousLoadedKeyRef.current = loadedKey;
      return undefined;
    }
    previousLoadedKeyRef.current = loadedKey;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;

    const ctx = gsap.context(() => {
      const cards = content.querySelectorAll<HTMLElement>('[data-gsap-refresh-item]');
      gsap.fromTo(
        cards.length > 0 ? cards : content,
        { opacity: 0.55, y: 10 },
        { opacity: 1, y: 0, duration: 0.34, stagger: 0.04, ease: 'power3.out', clearProps: 'transform,opacity', overwrite: 'auto' },
      );
    }, content);

    return () => ctx.revert();
  }, [loadedKey, loading]);
  const hasInactiveDaysInMonth = useMemo(
    () => Boolean(data?.days.some((item) => item.status === 'Non Aktif')),
    [data],
  );
  const activeDay = useMemo(
    () => (data?.days.length ? data.days.find((item) => item.date === selectedDate) ?? data.days[0] ?? null : null),
    [data, selectedDate],
  );

  useLayoutEffect(() => {
    const root = sectionRef.current;
    if (!root || !selectedDate || !activeDay) return undefined;
    if (!previousSelectedDateRef.current || previousSelectedDateRef.current === selectedDate) {
      previousSelectedDateRef.current = selectedDate;
      return undefined;
    }
    previousSelectedDateRef.current = selectedDate;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;

    const ctx = gsap.context(() => {
      const detailCard = root.querySelector<HTMLElement>('[data-gsap-detail-card]');
      const detailItems = root.querySelectorAll<HTMLElement>('[data-gsap-detail-item]');
      const tl = gsap.timeline({ defaults: { duration: 0.36, ease: 'power3.out', overwrite: 'auto' } });
      if (detailCard) tl.fromTo(detailCard, { opacity: 0.45, y: 10 }, { opacity: 1, y: 0, clearProps: 'transform,opacity' }, 0);
      if (detailItems.length > 0) tl.fromTo(detailItems, { opacity: 0, y: 8 }, { opacity: 1, y: 0, stagger: 0.04, clearProps: 'transform,opacity' }, 0.04);
    }, root);

    return () => ctx.revert();
  }, [selectedDate, activeDay]);

  const isTotalScope = summaryScope === 'total';
  const metricItems = isTotalScope
    ? [
        { label: 'Total hadir', value: String(placementTotals?.hadir ?? 0), toneClass: styles.staffTonePresent, icon: 'check' as const, isRate: false },
        { label: 'Total izin', value: String(placementTotals?.izin ?? 0), toneClass: styles.staffToneLeave, icon: 'leave' as const, isRate: false },
        { label: 'Total tidak hadir', value: String(placementTotals?.tidakHadir ?? 0), toneClass: styles.staffToneAbsent, icon: 'absent' as const, isRate: false },
        { label: 'Tingkat kehadiran', value: `${placementTotals?.rate ?? 0}%`, toneClass: styles.staffTonePending, icon: 'pending' as const, isRate: true },
      ]
    : [
        { label: 'Hadir', value: String(data?.summary.hadir ?? 0), toneClass: styles.staffTonePresent, icon: 'check' as const, isRate: false },
        { label: 'Izin / sakit', value: String(data?.summary.izin ?? 0), toneClass: styles.staffToneLeave, icon: 'leave' as const, isRate: false },
        { label: 'Tidak hadir', value: String(data?.summary.tidakHadir ?? 0), toneClass: styles.staffToneAbsent, icon: 'absent' as const, isRate: false },
        { label: 'Belum selesai', value: String(data?.summary.belumPresensi ?? 0), toneClass: styles.staffTonePending, icon: 'pending' as const, isRate: false },
      ];

  const activeStatusMeta = activeDay ? CALENDAR_STATUS_STYLE_MAP[activeDay.status] : null;
  const activeBadgeClass = activeDay?.status === 'Hadir' && activeDay.is_late
    ? styles.badgeLate
    : (activeStatusMeta?.badgeClass || styles.badgeEmpty);
  const activeStatusLabel = activeDay ? resolveCalendarDisplayStatus(activeDay, activeStatusMeta?.label || activeDay.status) : '';

  return (
    <section ref={sectionRef} className={styles.staffCalendarLayout} aria-labelledby="attendance-calendar-title">
      <div className={styles.staffTopBar}>
        <ParticipantSearchDropdown
          participants={data?.participants ?? []}
          selectedId={participantId}
          selectedName={selectedParticipant?.name ?? ''}
          disabled={loading && !data}
          onSelect={(nextId) => {
            setParticipantId(nextId);
            onParticipantChange?.(nextId);
          }}
        />

        {selectedParticipant && (
          <div className={styles.staffTopRight}>
            <div className={styles.staffParticipantInfo}>
              <span
                className={`${styles.accountBadge} ${
                  selectedParticipant.account_status === 'Aktif'
                    ? styles.accountBadgeActive
                    : styles.accountBadgeInactive
                }`}
              >
                {selectedParticipant.account_status}
              </span>
              <span>
                {isTotalScope
                  ? `${formatShortDate(selectedParticipant.start_date)} – ${formatShortDate(selectedParticipant.end_date)}`
                  : `${selectedParticipant.program_type} · ${selectedParticipant.institution_name}`}
                {!isTotalScope && selectedParticipant.account_status === 'Non Aktif' && selectedParticipant.inactive_reason
                  ? ` · ${selectedParticipant.inactive_reason}`
                  : ''}
              </span>
            </div>

            <div className={styles.staffScopeSwitch} role="group" aria-label="Pilih periode ringkasan peserta">
              <button
                type="button"
                className={`${styles.staffScopeButton} ${!isTotalScope ? styles.staffScopeButtonActive : ''}`}
                aria-pressed={!isTotalScope}
                onClick={() => setSummaryScope('month')}
              >
                Bulan ini
              </button>
              <button
                type="button"
                className={`${styles.staffScopeButton} ${isTotalScope ? styles.staffScopeButtonActive : ''}`}
                aria-pressed={isTotalScope}
                onClick={() => setSummaryScope('total')}
              >
                Total
              </button>
            </div>
          </div>
        )}
      </div>

      {isInitialLoading && (
        <PageLoadingState
          title="Memuat kalender presensi..."
          description={`Mengambil catatan kehadiran bulan ${formatCalendarMonthTitle(month)}.`}
        />
      )}

      {!loading && error && !data && (
        <div className={styles.stateBox} role="alert">
          <strong>Gagal memuat kalender kehadiran</strong>
          <span>{error}</span>
          <button
            type="button"
            className={styles.retryButton}
            onClick={() => setReloadTick((tick) => tick + 1)}
          >
            Muat ulang
          </button>
        </div>
      )}

      {!loading && !error && data && !selectedParticipant && (
        <div className={styles.stateBox}>
          <strong>Belum ada peserta dalam penempatan</strong>
          <span>Tambahkan peserta pada menu Peserta dan Penempatan untuk melihat kalender bulanan.</span>
        </div>
      )}

      {data && selectedParticipant && (
        <div className={styles.staffRefreshHost}>
          {isRefreshing && (
            <div ref={refreshOverlayRef} className={styles.staffRefreshOverlay} role="status" aria-live="polite">
              <span ref={refreshSpinnerRef} className={styles.staffRefreshSpinner} aria-hidden="true">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
                  <circle cx="12" cy="12" r="9" opacity="0.22" />
                  <path d="M21 12a9 9 0 0 0-9-9" />
                </svg>
              </span>
              <span>Memuat data peserta...</span>
            </div>
          )}

          {error && !loading && (
            <div className={styles.stateBox} role="alert">
              <strong>Gagal memuat kalender kehadiran</strong>
              <span>{error}</span>
              <button
                type="button"
                className={styles.retryButton}
                onClick={() => setReloadTick((tick) => tick + 1)}
              >
                Muat ulang
              </button>
            </div>
          )}

          <div
            ref={refreshContentRef}
            className={`${styles.staffRefreshContent} ${isRefreshing ? styles.staffRefreshContentBusy : ''}`}
            aria-busy={isRefreshing}
          >
            <div
              ref={metricsRowRef}
              className={`${styles.staffMetricsRow} ${isTotalScope && placementLoading ? styles.staffPlacementBusy : ''}`}
              aria-label={isTotalScope ? 'Total kehadiran selama penempatan' : 'Ringkasan status bulan ini'}
              data-gsap-refresh-item
            >
              {metricItems.map((metric) => (
                <article className={styles.staffMetricCard} key={metric.label}>
                  <span className={`${styles.staffMetricIcon} ${metric.toneClass}`}>
                    <MetricGlyph name={metric.icon} />
                  </span>
                  <div className={styles.staffMetricBody}>
                    <span className={styles.staffMetricLabel}>{metric.label}</span>
                    <strong className={styles.staffMetricValue}>{metric.value}</strong>
                    {metric.isRate && (
                      <div className={styles.staffMetricRateTrack} aria-hidden="true">
                        <span
                          ref={placementProgressRef}
                          className={styles.staffMetricRateFill}
                          style={{ transform: `scaleX(${(placementTotals?.rate ?? 0) / 100})` }}
                        />
                      </div>
                    )}
                  </div>
                </article>
              ))}
            </div>

            <div className={styles.staffWorkspaceGrid} data-gsap-refresh-item>
          <article className={styles.staffPanelCard}>
            <div className={styles.staffMainHeader}>
              <h2 id="attendance-calendar-title" className={styles.staffCardTitle}>
                Kalender Kehadiran
              </h2>
            </div>

            <div className={styles.staffCalendarToolbar}>
              <span className={styles.staffCalendarHint}>Klik tanggal untuk melihat detail</span>
              <div className={styles.staffMonthControl}>
                <MonthNavigatorField month={month} disabled={loading} showLabel={false} comfortable onChange={setMonth} />
              </div>
            </div>

            <AttendanceCalendarBoard
              month={data.month}
              today={data.today}
              days={data.days}
              summary={data.summary}
              selectedDate={selectedDate}
              onSelectDate={setSelectedDate}
              showOverview={false}
              showDetailBar={false}
              variant="clean"
              inactiveNotice={(selectedParticipant.account_status === 'Non Aktif' || hasInactiveDaysInMonth) ? (
                <aside className={styles.inactiveNotice} role="note">
                  <span className={styles.inactiveNoticeMark} aria-hidden="true">i</span>
                  <p>
                    {selectedParticipant.account_status === 'Non Aktif' ? (
                      <>
                        Status akun peserta <strong>Non Aktif</strong>
                        {selectedParticipant.inactive_reason ? ` (${selectedParticipant.inactive_reason})` : ''}
                        {selectedParticipant.inactive_since ? ` sejak ${formatShortDate(selectedParticipant.inactive_since)}` : ''}. Riwayat presensi berhenti saat status Non Aktif dan hari yang terlewat tidak terhitung Tidak Hadir.
                      </>
                    ) : (
                      <>
                        Terdapat hari berstatus <strong>Non Aktif</strong> pada bulan ini saat akun peserta dinonaktifkan. Hari yang terlewat tidak terhitung Tidak Hadir.
                      </>
                    )}
                  </p>
                </aside>
              ) : undefined}
            />
          </article>

          {activeDay && (
            <article className={styles.staffPanelCard} aria-live="polite" aria-label="Detail tanggal terpilih" data-gsap-detail-card>
              <div className={styles.staffSideHeader}>
                <h2 className={styles.staffCardTitle}>Detail Tanggal</h2>
                <span className={`${styles.statusPill} ${activeBadgeClass}`}>
                  {activeStatusLabel}
                </span>
              </div>

              <div className={styles.staffDetailDateRow} data-gsap-detail-item>
                <span className={styles.staffDetailDayBadge} aria-hidden="true">{activeDay.day}</span>
                <div className={styles.staffDetailDateMeta}>
                  <strong>{formatCalendarFullDate(activeDay.date)}</strong>
                  {activeDay.date === data.today && <span>Hari ini</span>}
                </div>
              </div>

              <dl className={styles.staffDetailGrid}>
                <div className={styles.staffDetailCell} data-gsap-detail-item>
                  <dt>Jam masuk</dt>
                  <dd>{activeDay.check_in_at ? `${formatCalendarTime(activeDay.check_in_at)} WIB` : '-'}</dd>
                </div>
                <div className={styles.staffDetailCell} data-gsap-detail-item>
                  <dt>Jam pulang</dt>
                  <dd>{activeDay.check_out_at ? `${formatCalendarTime(activeDay.check_out_at)} WIB` : '-'}</dd>
                </div>
                {activeDay.is_late && (
                  <div className={`${styles.staffDetailCell} ${styles.staffDetailCellFull}`} data-gsap-detail-item>
                    <dt>Keterlambatan ({activeDay.late_duration_compact_label ?? formatLateDurationHms(activeDay.late_seconds, activeDay.late_minutes)})</dt>
                    <dd>{activeDay.late_reason || '-'}</dd>
                  </div>
                )}
                {activeDay.checkout_outside_radius && (
                  <div className={`${styles.staffDetailCell} ${styles.staffDetailCellFull}`} data-gsap-detail-item>
                    <dt>Lokasi pulang</dt>
                    <dd>Di luar area kantor</dd>
                  </div>
                )}
                {activeDay.attendance_note && (
                  <div className={`${styles.staffDetailCell} ${styles.staffDetailCellFull}`} data-gsap-detail-item>
                    <dt>Keterangan presensi</dt>
                    <dd>{activeDay.attendance_note}</dd>
                  </div>
                )}
                {activeDay.leave_type && (
                  <div className={`${styles.staffDetailCell} ${styles.staffDetailCellFull}`} data-gsap-detail-item>
                    <dt>Keterangan izin</dt>
                    <dd>
                      {activeDay.leave_type}
                      {activeDay.leave_reason ? ` — ${activeDay.leave_reason}` : ''}
                    </dd>
                  </div>
                )}
                {activeDay.status === 'Non Aktif' && (
                  <div className={`${styles.staffDetailCell} ${styles.staffDetailCellFull}`} data-gsap-detail-item>
                    <dt>Keterangan</dt>
                    <dd>Akun Non Aktif (tidak terhitung Tidak Hadir)</dd>
                  </div>
                )}
                {activeDay.status === 'Libur' && (
                  <div className={`${styles.staffDetailCell} ${styles.staffDetailCellFull}`} data-gsap-detail-item>
                    <dt>Keterangan</dt>
                    <dd>Hari libur sesuai jadwal shift aktif</dd>
                  </div>
                )}
                {(activeDay.check_in_at || activeDay.check_out_at || activeDay.check_in_photo_id || activeDay.check_out_photo_id) && (
                  <div className={`${styles.staffDetailCell} ${styles.staffDetailCellFull}`} data-gsap-detail-item>
                    <dt>Bukti foto</dt>
                    <dd>
                      <AttendanceEvidenceCards
                        checkInPhotoId={activeDay.check_in_photo_id}
                        checkOutPhotoId={activeDay.check_out_photo_id}
                        checkInAt={activeDay.check_in_at}
                        checkOutAt={activeDay.check_out_at}
                        checkInByStaff={activeDay.check_in_by_staff}
                        checkOutByStaff={activeDay.check_out_by_staff}
                        participantName={selectedParticipant.name}
                        dateLabel={formatCalendarFullDate(activeDay.date)}
                        compact
                        onSelect={setPreviewEvidence}
                      />
                    </dd>
                  </div>
                )}
                {activeDay.can_late_checkout && (
                  <div className={`${styles.staffDetailCell} ${styles.staffDetailCellFull}`} data-gsap-detail-item>
                    <dt>Pulang susulan H+1</dt>
                    <dd>
                      <div className={styles.lateCheckoutRow}>
                        <select
                          aria-label="Lokasi absen pulang susulan H+1"
                          value={lateCheckoutLocation}
                          disabled={lateCheckoutSaving}
                          onChange={(event) => {
                            setLateCheckoutError('');
                            setLateCheckoutLocation(event.target.value as 'in_office' | 'outside_office');
                          }}
                        >
                          <option value="in_office">Di Kantor</option>
                          <option value="outside_office">Di Luar Kantor</option>
                        </select>
                        <button
                          type="button"
                          className={styles.lateCheckoutButton}
                          disabled={lateCheckoutSaving}
                          onClick={async () => {
                            setLateCheckoutSaving(true);
                            setLateCheckoutError('');
                            try {
                              const response = await fetch(`/api/staff/attendance-today/${selectedParticipant.participant_user_id}`, {
                                method: 'PUT',
                                credentials: 'include',
                                headers: { 'Content-Type': 'application/json' },
                                body: JSON.stringify({
                                  attendanceMode: 'check_out',
                                  workDate: activeDay.date,
                                  checkoutLocation: lateCheckoutLocation,
                                }),
                              });
                              const body = await response.json().catch(() => ({})) as { message?: string };
                              if (!response.ok) {
                                throw new Error(typeof body.message === 'string' ? body.message : 'Gagal menyimpan presensi pulang H+1');
                              }
                              setReloadTick((tick) => tick + 1);
                              onAttendanceUpdated?.({
                                title: 'Presensi Berhasil',
                                kicker: 'PULANG SUSULAN H+1',
                                message: `Presensi pulang H+1 untuk ${selectedParticipant.name} (${formatCalendarFullDate(activeDay.date)}) telah dicatat.`,
                                detail: lateCheckoutLocation === 'outside_office' ? 'Di Luar Kantor' : 'Di Kantor',
                              });
                            } catch (reason) {
                              setLateCheckoutError(reason instanceof Error ? reason.message : 'Gagal menyimpan presensi pulang H+1');
                            } finally {
                              setLateCheckoutSaving(false);
                            }
                          }}
                        >
                          {lateCheckoutSaving ? 'Menyimpan...' : 'Catat Pulang H+1'}
                        </button>
                      </div>
                      {lateCheckoutError && <small className={styles.lateCheckoutError}>{lateCheckoutError}</small>}
                    </dd>
                  </div>
                )}
              </dl>
            </article>
          )}
            </div>
          </div>
        </div>
      )}

      <EvidencePreviewModal target={previewEvidence} onClose={() => setPreviewEvidence(null)} />
    </section>
  );
}
