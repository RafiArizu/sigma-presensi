import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import AttendanceCalendarBoard, {
  MonthNavigatorField,
  formatCalendarFullDate,
  formatCalendarMonthTitle,
  getCurrentJakartaMonth,
  type SharedCalendarDayRecord,
  type SharedCalendarSummary,
} from '../../../components/AttendanceCalendarBoard';
import EvidencePreviewModal, { AttendanceEvidenceCards, type EvidencePreviewTarget } from '../../../components/EvidencePreviewModal';
import BlueScrollArea from '../../../components/BlueScrollArea';
import type { PresensiFeedbackNotice } from '../../../components/PresensiFeedback';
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

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'P';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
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
  const [highlightedIndex, setHighlightedIndex] = useState<number>(0);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setSearchText(selectedName);
  }, [selectedName]);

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
        filteredParticipants.length ? (current + 1) % filteredParticipants.length : 0
      ));
      return;
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      if (!isOpen) setIsOpen(true);
      setHighlightedIndex((current) => (
        filteredParticipants.length ? (current - 1 + filteredParticipants.length) % filteredParticipants.length : 0
      ));
      return;
    }
    if (event.key === 'Enter' && isOpen && filteredParticipants[highlightedIndex]) {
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
    <div className={styles.controlField}>
      <label htmlFor="calendar-participant-search">CARI PESERTA</label>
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
            aria-expanded={isOpen}
            aria-controls="calendar-participant-listbox"
            aria-autocomplete="list"
            className={styles.searchInput}
            value={searchText}
            disabled={disabled}
            placeholder={participants.length ? 'Ketik nama peserta...' : 'Belum ada peserta'}
            onFocus={() => {
              if (!participants.length) return;
              setIsOpen(true);
              setSearchText('');
              setHighlightedIndex(0);
            }}
            onChange={(event) => {
              setSearchText(event.target.value);
              setIsOpen(true);
              setHighlightedIndex(0);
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
                setHighlightedIndex(0);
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
          <BlueScrollArea className={styles.dropdownMenu}>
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
                        className={`${styles.dropdownOption} ${isSelected ? styles.dropdownOptionSelected : ''} ${isHighlighted ? styles.dropdownOptionHighlighted : ''}`}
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
                          <small>{option.institution_name} · {option.program_type}</small>
                        </span>
                        {isSelected && <span className={styles.dropdownCheck} aria-hidden="true">✓</span>}
                      </button>
                    </li>
                  );
                })
              )}
            </ul>
          </BlueScrollArea>
        )}
      </div>
    </div>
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
  const hasInactiveDaysInMonth = useMemo(
    () => Boolean(data?.days.some((item) => item.status === 'Non Aktif')),
    [data],
  );

  return (
    <section className={styles.card} aria-labelledby="attendance-calendar-title">
      <div className={styles.header}>
        <div className={styles.titleHeader}>
          <span className={styles.kicker}>REKAP BULANAN PESERTA</span>
          <h2 id="attendance-calendar-title" className={styles.title}>
            Kalender rekap presensi peserta
          </h2>
        </div>

        <div className={styles.toolbarRow}>
          {selectedParticipant && (
            <div className={styles.participantBanner}>
              <span className={styles.avatarBadge} aria-hidden="true">
                {getInitials(selectedParticipant.name)}
              </span>
              <div className={styles.participantMeta}>
                <div className={styles.participantNameRow}>
                  <strong>{selectedParticipant.name}</strong>
                  <span
                    className={`${styles.accountBadge} ${
                      selectedParticipant.account_status === 'Aktif'
                        ? styles.accountBadgeActive
                        : styles.accountBadgeInactive
                    }`}
                  >
                    {selectedParticipant.account_status}
                  </span>
                </div>
                <span>
                  {selectedParticipant.institution_name} · {selectedParticipant.program_type}
                  {selectedParticipant.account_status === 'Non Aktif' && selectedParticipant.inactive_reason
                    ? ` · ${selectedParticipant.inactive_reason}`
                    : ''}
                </span>
              </div>
            </div>
          )}

          <div className={styles.controls}>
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

            <MonthNavigatorField month={month} disabled={loading} onChange={setMonth} />
          </div>
        </div>
      </div>

      {loading && (
        <div className={styles.stateBox} role="status">
          <strong>Memuat kalender presensi...</strong>
          <span>Mengambil catatan kehadiran bulan {formatCalendarMonthTitle(month)}.</span>
        </div>
      )}

      {!loading && error && (
        <div className={styles.stateBox} role="alert">
          <strong>Gagal memuat kalender presensi</strong>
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
          <span>Tambahkan peserta pada menu Peserta dan Penempatan untuk melihat rekap kalender bulanan.</span>
        </div>
      )}

      {!loading && !error && data && selectedParticipant && (
        <AttendanceCalendarBoard
          month={data.month}
          today={data.today}
          days={data.days}
          summary={data.summary}
          selectedDate={selectedDate}
          onSelectDate={setSelectedDate}
          inactiveNotice={(selectedParticipant.account_status === 'Non Aktif' || hasInactiveDaysInMonth) ? (
            <aside className={styles.inactiveNotice} role="note">
              <span className={styles.inactiveNoticeMark} aria-hidden="true">i</span>
              <p>
                {selectedParticipant.account_status === 'Non Aktif' ? (
                  <>
                    Status akun peserta <strong>Non Aktif</strong>
                    {selectedParticipant.inactive_reason ? ` (${selectedParticipant.inactive_reason})` : ''}
                    {selectedParticipant.inactive_since ? ` sejak ${formatShortDate(selectedParticipant.inactive_since)}` : ''}. History presensi berhenti saat status Non Aktif dan hari yang terlewat tidak terhitung Tidak Hadir.
                  </>
                ) : (
                  <>
                    Terdapat hari berstatus <strong>Non Aktif</strong> pada bulan ini saat akun peserta dinonaktifkan. Hari yang terlewat tidak terhitung Tidak Hadir.
                  </>
                )}
              </p>
            </aside>
          ) : undefined}
          renderExtraDetailItems={(activeDay) => (
            <>
              {(activeDay.check_in_at || activeDay.check_out_at || activeDay.check_in_photo_id || activeDay.check_out_photo_id) && (
                <div className={styles.detailItem}>
                  <span>Bukti Foto Presensi</span>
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
                </div>
              )}
              {activeDay.can_late_checkout && (
                <div className={styles.detailItem}>
                  <span>Pulang Susulan H+1</span>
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
                </div>
              )}
            </>
          )}
        />
      )}
      <EvidencePreviewModal target={previewEvidence} onClose={() => setPreviewEvidence(null)} />
    </section>
  );
}
