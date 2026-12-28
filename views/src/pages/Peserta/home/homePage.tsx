import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import gsap from 'gsap';
import AttendanceCalendarBoard, {
  MonthNavigatorField,
  formatCalendarMonthTitle,
  getCurrentJakartaMonth,
  type SharedCalendarDayRecord,
} from '../../../components/AttendanceCalendarBoard';
import UsersPageShell from '../../../components/usersPageShell';
import type { SelectDropdownOption } from '../../../components/SelectDropdown';
import {
  fetchPesertaDashboard,
  type AttendanceRecapMetrics,
  type CalendarCardMode,
  type DashboardResponse,
  type LeaveItem,
  type MonthlyBreakdownItem,
  type RecapStatusFilter,
} from '../../../api/pesertaHome';
import calendarStyles from '../../../styles/components-reusable/AttendanceCalendarCard.module.css';
import styles from '../../../styles/pesertaPage/HomePage.module.css';
import {
  buildStatusReminder,
  enumeratePlacementMonths,
  formatDate,
  matchesRecapStatusFilter,
  reconcileDayWithToday,
  summarizeAttendanceDays,
  type StatusReminderIcon,
} from './homeAttendanceUtils';
import {
  HomeFullRecapPanel,
  HomeLoadingSkeleton,
  HomeMetricsRow,
  HomeMonthlyBreakdownCard,
  HomeSelectedDateCard,
  HomeTodayLeaveCard,
} from './HomeComponents';

const HOME_ANIMATION_DURATION = 0.55;

function ReminderLeadIcon({ type }: { type: StatusReminderIcon }) {
  if (type === 'camera') {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M4 8.5A2.5 2.5 0 0 1 6.5 6h2l1.2-2h4.6l1.2 2h2A2.5 2.5 0 0 1 20 8.5v9A2.5 2.5 0 0 1 17.5 20h-11A2.5 2.5 0 0 1 4 17.5v-9Z" />
        <circle cx="12" cy="13" r="3.2" />
      </svg>
    );
  }
  if (type === 'check') {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle cx="12" cy="12" r="8.5" />
        <path d="m8.8 12.2 2.2 2.2 4.4-4.6" />
      </svg>
    );
  }
  if (type === 'calendar') {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <rect x="3" y="4" width="18" height="17" rx="2.5" />
        <path d="M8 2v4M16 2v4M3 9.5h18" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5v4.5l3 1.8" />
    </svg>
  );
}

function ReminderArrowIcon() {
  return (
    <svg className={styles.alertLinkArrow} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M5 12h14m-6-6 6 6-6 6" />
    </svg>
  );
}

function statusChipToneClass(tone?: 'danger' | 'warning' | 'present' | 'info' | 'muted'): string {
  if (tone === 'danger') return styles.alertStatusChipDanger;
  if (tone === 'warning') return styles.alertStatusChipWarning;
  if (tone === 'present') return styles.alertStatusChipPresent;
  if (tone === 'info') return styles.alertStatusChipInfo;
  return styles.alertStatusChipMuted;
}

export default function PesertaHomePage() {
  const [month, setMonth] = useState(getCurrentJakartaMonth);
  const [viewMode, setViewMode] = useState<CalendarCardMode>('calendar');
  const [data, setData] = useState<DashboardResponse | null>(null);
  const [selectedDate, setSelectedDate] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [fullRecapDays, setFullRecapDays] = useState<SharedCalendarDayRecord[]>([]);
  const [fullRecapLoadedKey, setFullRecapLoadedKey] = useState('');
  const [fullRecapLoading, setFullRecapLoading] = useState(false);
  const [fullRecapError, setFullRecapError] = useState('');
  const [recapStatusFilter, setRecapStatusFilter] = useState<RecapStatusFilter>('all');
  const [recapMonthFilter, setRecapMonthFilter] = useState<string | null>(null);
  const [liveNowMs, setLiveNowMs] = useState(() => Date.now());
  const [fetchedAtMs, setFetchedAtMs] = useState<number | null>(null);

  const monthlyCacheRef = useRef<Map<string, DashboardResponse>>(new Map());
  const recapRequestIdRef = useRef(0);
  const pageRef = useRef<HTMLDivElement | null>(null);
  const hasPlayedEntranceRef = useRef(false);
  const previousWorkspaceKeyRef = useRef('');
  const previousSelectedDateRef = useRef('');

  const placementKey = data
    ? `${data.participant.mulai_prakerin}:${data.participant.selesai_prakerin}:${data.today_date}`
    : '';

  const loadDashboard = useCallback(async (targetMonth: string) => {
    setLoading(true);
    setError('');
    try {
      const payload = await fetchPesertaDashboard(targetMonth);
      const receivedAt = Date.now();
      monthlyCacheRef.current.set(payload.month, payload);
      setData(payload);
      setFetchedAtMs(receivedAt);
      setLiveNowMs(receivedAt);
      const todayCell = payload.days.find((day) => day.date === payload.today_date) ?? payload.days[0];
      setSelectedDate(todayCell?.date ?? '');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Statistik kehadiran peserta gagal dimuat');
    } finally {
      setLoading(false);
    }
  }, []);

  const loadFullPlacementRecap = useCallback(async (forceRefresh = false) => {
    if (!data) return;

    const { mulai_prakerin: startDate, selesai_prakerin: endDate } = data.participant;
    const todayDate = data.today_date;
    const targetKey = `${startDate}:${endDate}:${todayDate}`;
    const clampedEndDate = endDate < todayDate ? endDate : todayDate;
    const months = enumeratePlacementMonths(startDate, clampedEndDate);

    if (months.length === 0) {
      setFullRecapDays([]);
      setFullRecapLoadedKey(targetKey);
      setFullRecapError('');
      setFullRecapLoading(false);
      return;
    }

    const requestId = ++recapRequestIdRef.current;
    const missingMonths = months.filter((item) => forceRefresh || !monthlyCacheRef.current.has(item));

    if (missingMonths.length > 0) setFullRecapLoading(true);
    setFullRecapError('');

    try {
      if (missingMonths.length > 0) {
        await Promise.all(
          missingMonths.map(async (targetMonth) => {
            const payload = await fetchPesertaDashboard(targetMonth, 'Rekap kehadiran gagal dimuat');
            monthlyCacheRef.current.set(targetMonth, payload);
          }),
        );
      }

      if (recapRequestIdRef.current !== requestId) return;

      const dedupedDays = new Map<string, SharedCalendarDayRecord>();
      for (const targetMonth of months) {
        const cached = monthlyCacheRef.current.get(targetMonth);
        if (!cached) continue;
        for (const day of cached.days) {
          if (day.date < startDate || day.date > endDate || day.date > todayDate) continue;
          dedupedDays.set(day.date, reconcileDayWithToday(day, data.today));
        }
      }

      setFullRecapDays(Array.from(dedupedDays.values()));
      setFullRecapLoadedKey(targetKey);
    } catch (reason) {
      if (recapRequestIdRef.current !== requestId) return;
      setFullRecapError(reason instanceof Error ? reason.message : 'Rekap kehadiran gagal dimuat');
    } finally {
      if (recapRequestIdRef.current === requestId) setFullRecapLoading(false);
    }
  }, [data]);

  useEffect(() => {
    void loadDashboard(month);
  }, [loadDashboard, month]);

  useEffect(() => {
    if (viewMode === 'all' && data) void loadFullPlacementRecap();
  }, [data, loadFullPlacementRecap, viewMode]);

  useEffect(() => {
    const today = data?.today;
    if (
      !today
      || today.status !== 'Belum Presensi'
      || !today.is_open_today
      || !today.active_shift
      || today.check_in_window_status === 'closed'
    ) {
      return undefined;
    }

    setLiveNowMs(Date.now());
    const timer = window.setInterval(() => setLiveNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [data]);

  const isRecapReady = Boolean(data && placementKey && fullRecapLoadedKey === placementKey && !fullRecapLoading);

  const reconciledMonthDays = useMemo(
    () => (data ? data.days.map((day) => reconcileDayWithToday(day, data.today)) : []),
    [data],
  );

  const monthlySummary = useMemo<AttendanceRecapMetrics>(
    () => (data
      ? summarizeAttendanceDays(data.days, data.today, data.today_date)
      : { hadir: 0, izin: 0, tidakHadir: 0, belumPresensi: 0, totalTerjadwal: 0, attendanceRate: 0 }),
    [data],
  );

  const fullRecapSummary = useMemo<AttendanceRecapMetrics>(
    () => (data
      ? summarizeAttendanceDays(fullRecapDays, data.today, data.today_date, {
          startDate: data.participant.mulai_prakerin,
          endDate: data.participant.selesai_prakerin,
        })
      : { hadir: 0, izin: 0, tidakHadir: 0, belumPresensi: 0, totalTerjadwal: 0, attendanceRate: 0 }),
    [data, fullRecapDays],
  );

  const fullRecapRows = useMemo(() => {
    if (!data) return [];
    const { mulai_prakerin: startDate, selesai_prakerin: endDate } = data.participant;
    return fullRecapDays
      .filter((day) => (
        day.date >= startDate
        && day.date <= endDate
        && day.date <= data.today_date
        && day.status !== 'Tidak Ada Jadwal'
        && day.status !== 'Libur'
      ))
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [data, fullRecapDays]);

  const monthlyRecapBreakdown = useMemo<MonthlyBreakdownItem[]>(() => {
    if (!data) return [];
    const { mulai_prakerin: startDate, selesai_prakerin: endDate } = data.participant;
    const clampedEnd = endDate < data.today_date ? endDate : data.today_date;
    return enumeratePlacementMonths(startDate, clampedEnd).reverse().map((targetMonth) => {
      const monthDays = fullRecapDays.filter((day) => day.date.startsWith(`${targetMonth}-`));
      return {
        month: targetMonth,
        label: formatCalendarMonthTitle(targetMonth),
        summary: summarizeAttendanceDays(monthDays, data.today, data.today_date, { startDate, endDate }),
      };
    });
  }, [data, fullRecapDays]);

  const monthScopedRecapRows = useMemo(
    () => (recapMonthFilter ? fullRecapRows.filter((row) => row.date.startsWith(`${recapMonthFilter}-`)) : fullRecapRows),
    [fullRecapRows, recapMonthFilter],
  );

  const filterChipCounts = useMemo(() => ({
    all: monthScopedRecapRows.length,
    hadir: monthScopedRecapRows.filter((row) => row.status === 'Hadir').length,
    telat: monthScopedRecapRows.filter((row) => Boolean(row.is_late)).length,
    tidak_hadir: monthScopedRecapRows.filter((row) => row.status === 'Tidak Hadir').length,
    izin: monthScopedRecapRows.filter((row) => row.status === 'Izin').length,
  }), [monthScopedRecapRows]);

  const filteredRecapRows = useMemo(
    () => monthScopedRecapRows.filter((row) => matchesRecapStatusFilter(row, recapStatusFilter)),
    [monthScopedRecapRows, recapStatusFilter],
  );

  const groupedVisibleRecap = useMemo(() => {
    const groups: Array<{ month: string; label: string; rows: SharedCalendarDayRecord[] }> = [];
    for (const row of filteredRecapRows) {
      const rowMonth = row.date.slice(0, 7);
      const existing = groups[groups.length - 1];
      if (existing && existing.month === rowMonth) existing.rows.push(row);
      else groups.push({ month: rowMonth, label: formatCalendarMonthTitle(rowMonth), rows: [row] });
    }
    return groups;
  }, [filteredRecapRows]);

  const selectedDayRecord = useMemo(
    () => (reconciledMonthDays.length
      ? reconciledMonthDays.find((day) => day.date === selectedDate) ?? reconciledMonthDays[0] ?? null
      : null),
    [reconciledMonthDays, selectedDate],
  );

  const statusReminder = useMemo(
    () => buildStatusReminder(data, fetchedAtMs, liveNowMs),
    [data, fetchedAtMs, liveNowMs],
  );

  const statusDropdownOptions = useMemo<SelectDropdownOption<RecapStatusFilter>[]>(() => [
    { value: 'all', label: `Semua (${filterChipCounts.all})` },
    { value: 'hadir', label: `Hadir (${filterChipCounts.hadir})` },
    { value: 'telat', label: `Telat (${filterChipCounts.telat})` },
    { value: 'tidak_hadir', label: `Tidak Hadir (${filterChipCounts.tidak_hadir})` },
    { value: 'izin', label: `Izin (${filterChipCounts.izin})` },
  ], [filterChipCounts]);

  const todayLeaveStatus = useMemo<LeaveItem | null>(() => {
    if (!data) return null;
    const todayDate = data.today_date;
    const matchingLeaves = data.recentLeaves.filter(
      (item) => item.start_date <= todayDate && item.end_date >= todayDate,
    );
    const activeLeave = matchingLeaves.find(
      (item) => item.status === 'pending' || item.status === 'approved',
    );
    if (activeLeave) return activeLeave;
    if (matchingLeaves.length > 0) return matchingLeaves[0];
    if (data.today.status === 'Izin') {
      return {
        id: `today-leave-${todayDate}`,
        type: data.today.leave_type || 'Izin',
        start_date: todayDate,
        end_date: todayDate,
        reason: data.today.leave_reason || 'Pengajuan izin hari ini disetujui.',
        status: 'approved',
        decision_reason: null,
      };
    }
    return null;
  }, [data]);

  const isAllModePending = viewMode === 'all' && !isRecapReady && !fullRecapError && !error;
  const isRecapScrollActive = viewMode === 'all' && !loading && !isAllModePending && !error && !fullRecapError;
  const activeMetrics = viewMode === 'all' ? fullRecapSummary : monthlySummary;
  const recapPickerMonth = recapMonthFilter ?? (monthlyRecapBreakdown[0]?.month ?? month);
  const placementRangeLabel = data
    ? `${formatDate(data.participant.mulai_prakerin)} – ${formatDate(data.participant.selesai_prakerin)}`
    : '';
  const hasCheckedInToday = Boolean(
    data && (
      data.today.check_in_at
      || data.today.status === 'Belum Presensi Pulang'
      || data.today.status === 'Hadir'
      || data.today.status === 'Hadir (Telat)'
    ),
  );
  const hasInitialContent = !(loading && !data);
  const attendanceRateTarget = isAllModePending ? 0 : activeMetrics.attendanceRate;
  const attendanceRateRef = useRef(attendanceRateTarget);
  attendanceRateRef.current = attendanceRateTarget;
  const selectedDateRef = useRef(selectedDate);
  selectedDateRef.current = selectedDate;
  const workspaceContentKey = viewMode === 'all'
    ? (loading || isAllModePending ? 'all:loading' : 'all:ready')
    : (loading ? 'calendar:loading' : `calendar:${data?.month ?? month}`);

  // GSAP Option 1 — Quiet Hierarchical Cascade on initial page mount
  useLayoutEffect(() => {
    const root = pageRef.current;
    if (!root || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;

    const ctx = gsap.context(() => {
      const introEl = root.querySelector<HTMLElement>('[data-gsap-intro]');
      if (introEl) {
        gsap.fromTo(
          introEl,
          { opacity: 0, y: 10 },
          { opacity: 1, y: 0, duration: HOME_ANIMATION_DURATION, ease: 'power3.out', clearProps: 'transform,opacity' },
        );
      }
    }, root);

    return () => ctx.revert();
  }, []);

  useLayoutEffect(() => {
    const root = pageRef.current;
    if (!root || !hasInitialContent || hasPlayedEntranceRef.current) return undefined;

    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      hasPlayedEntranceRef.current = true;
      return undefined;
    }

    const ctx = gsap.context(() => {
      const alertEl = root.querySelector<HTMLElement>('[data-gsap-alert]');
      const metricEls = root.querySelectorAll<HTMLElement>('[data-gsap-metric]');
      const progressEl = root.querySelector<HTMLElement>('[data-gsap-progress]');
      const mainCardEl = root.querySelector<HTMLElement>('[data-gsap-main]');
      const sideCards = root.querySelectorAll<HTMLElement>('[data-gsap-side]');

      const tl = gsap.timeline({
        defaults: { duration: HOME_ANIMATION_DURATION, ease: 'power3.out' },
        onComplete: () => {
          hasPlayedEntranceRef.current = true;
        },
      });

      if (alertEl) tl.fromTo(alertEl, { opacity: 0, y: 12 }, { opacity: 1, y: 0, clearProps: 'transform,opacity' }, 0);
      if (metricEls.length > 0) tl.fromTo(metricEls, { opacity: 0, y: 14 }, { opacity: 1, y: 0, stagger: 0.06, clearProps: 'transform,opacity' }, 0.08);
      if (progressEl) {
        const targetScale = Math.max(0, Math.min(100, attendanceRateRef.current)) / 100;
        tl.fromTo(progressEl, { scaleX: 0 }, { scaleX: targetScale, ease: 'power2.out' }, 0.18);
      }
      if (mainCardEl) tl.fromTo(mainCardEl, { opacity: 0, y: 16 }, { opacity: 1, y: 0, clearProps: 'transform,opacity' }, 0.16);
      if (sideCards.length > 0) tl.fromTo(sideCards, { opacity: 0, y: 16 }, { opacity: 1, y: 0, stagger: 0.08, clearProps: 'transform,opacity' }, 0.22);
    }, root);

    return () => ctx.revert();
  }, [hasInitialContent]);

  // Smooth GSAP progress bar updates when switching month or view mode
  useEffect(() => {
    const root = pageRef.current;
    if (!root || !hasInitialContent || !hasPlayedEntranceRef.current) return;
    const progressEl = root.querySelector<HTMLElement>('[data-gsap-progress]');
    if (!progressEl) return;

    const targetScale = Math.max(0, Math.min(100, attendanceRateTarget)) / 100;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      gsap.set(progressEl, { scaleX: targetScale });
      return;
    }
    gsap.to(progressEl, { scaleX: targetScale, duration: HOME_ANIMATION_DURATION, ease: 'power3.out', overwrite: 'auto' });
  }, [attendanceRateTarget, hasInitialContent]);

  // GSAP Option 1 cascade when switching between Kalender, Seluruh Penempatan, or month
  useLayoutEffect(() => {
    const root = pageRef.current;
    if (!root || !hasInitialContent) return undefined;

    if (!previousWorkspaceKeyRef.current || previousWorkspaceKeyRef.current === workspaceContentKey) {
      previousWorkspaceKeyRef.current = workspaceContentKey;
      return undefined;
    }

    const prevKey = previousWorkspaceKeyRef.current;
    previousWorkspaceKeyRef.current = workspaceContentKey;

    if (!hasPlayedEntranceRef.current || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;

    previousSelectedDateRef.current = selectedDateRef.current;
    const isModeSwitch = prevKey.split(':')[0] !== workspaceContentKey.split(':')[0];

    const ctx = gsap.context(() => {
      const titleEl = root.querySelector<HTMLElement>('[data-gsap-mode-title]');
      const panelEl = root.querySelector<HTMLElement>('[data-gsap-mode-panel]');
      const sideCards = root.querySelectorAll<HTMLElement>('[data-gsap-side]');
      const monthlyBars = root.querySelectorAll<HTMLElement>('[data-gsap-monthly-progress]');

      const tl = gsap.timeline({ defaults: { duration: HOME_ANIMATION_DURATION, ease: 'power3.out', overwrite: 'auto' } });

      if (isModeSwitch && titleEl) tl.fromTo(titleEl, { opacity: 0.3, y: 8 }, { opacity: 1, y: 0, clearProps: 'transform,opacity' }, 0);
      if (panelEl) tl.fromTo(panelEl, { opacity: 0, y: 16 }, { opacity: 1, y: 0, clearProps: 'transform,opacity' }, 0);
      if (sideCards.length > 0 && !workspaceContentKey.endsWith(':loading')) {
        tl.fromTo(sideCards, { opacity: 0, y: 16 }, { opacity: 1, y: 0, stagger: 0.08, clearProps: 'transform,opacity' }, 0.08);
      }
      monthlyBars.forEach((bar) => {
        tl.fromTo(bar, { scaleX: 0 }, { scaleX: Number(bar.dataset.targetScale ?? '0'), ease: 'power2.out' }, 0.16);
      });
    }, root);

    return () => ctx.revert();
  }, [workspaceContentKey, hasInitialContent]);

  // GSAP Option 1 cascade when clicking a date in Kalender Kehadiran
  useLayoutEffect(() => {
    const root = pageRef.current;
    if (!root || !hasInitialContent || viewMode !== 'calendar' || !selectedDate) return undefined;

    if (!previousSelectedDateRef.current || previousSelectedDateRef.current === selectedDate) {
      previousSelectedDateRef.current = selectedDate;
      return undefined;
    }
    previousSelectedDateRef.current = selectedDate;

    if (!hasPlayedEntranceRef.current || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;

    const ctx = gsap.context(() => {
      const selectedCell = root.querySelector<HTMLElement>('[role="grid"] button[aria-pressed="true"]');
      const detailCard = root.querySelector<HTMLElement>('[data-gsap-detail-card]');
      const detailItems = root.querySelectorAll<HTMLElement>('[data-gsap-detail-item]');
      const leaveCard = root.querySelector<HTMLElement>('[data-gsap-leave-card]');

      const tl = gsap.timeline({ defaults: { duration: HOME_ANIMATION_DURATION, ease: 'power3.out', overwrite: 'auto' } });

      if (selectedCell) tl.fromTo(selectedCell, { scale: 0.92, opacity: 0.75 }, { scale: 1, opacity: 1, clearProps: 'transform,opacity' }, 0);
      if (detailCard) tl.fromTo(detailCard, { opacity: 0.4, y: 14 }, { opacity: 1, y: 0, clearProps: 'transform,opacity' }, 0);
      if (detailItems.length > 0) tl.fromTo(detailItems, { opacity: 0, y: 10 }, { opacity: 1, y: 0, stagger: 0.05, clearProps: 'transform,opacity' }, 0.06);
      if (leaveCard) tl.fromTo(leaveCard, { opacity: 0.45, y: 14 }, { opacity: 1, y: 0, clearProps: 'transform,opacity' }, 0.08);
    }, root);

    return () => ctx.revert();
  }, [selectedDate, viewMode, hasInitialContent]);

  return (
    <UsersPageShell role="peserta" eyebrow="PESERTA" title="Home Peserta" description="Ringkasan kehadiran, kalender bulanan, dan pengajuan izin Anda.">
      <div ref={pageRef} className={styles.page}>
        <section className={styles.intro} data-gsap-intro>
          <h1 className={styles.introTitle}>Ringkasan Kehadiran</h1>
        </section>

        {loading && !data ? (
          <HomeLoadingSkeleton />
        ) : (
          <>
            <section className={`${styles.alertStrip} ${statusReminder.toneClass}`} role="status" aria-label="Status kehadiran hari ini" data-gsap-alert>
              <div className={styles.alertLead}>
                <span className={styles.alertIconWrap} aria-hidden="true">
                  <ReminderLeadIcon type={statusReminder.iconType} />
                </span>
                <div className={styles.alertCopy}>
                  <div className={styles.alertTitleRow}>
                    <strong className={styles.alertSummary}>{statusReminder.summary}</strong>
                    {statusReminder.statusTag && (
                      <span className={`${styles.alertStatusChip} ${statusChipToneClass(statusReminder.statusTagTone)}`}>
                        {statusReminder.statusTag}
                      </span>
                    )}
                  </div>
                  {statusReminder.subtitle && (
                    <span className={styles.alertSubtitle}>{statusReminder.subtitle}</span>
                  )}
                </div>
              </div>
              {statusReminder.badgeLabel ? (
                <span className={`${styles.alertBadge} ${statusReminder.badgeClass ?? styles.alertBadgePresent}`}>
                  {statusReminder.badgeLabel}
                </span>
              ) : (
                <a
                  className={`${styles.alertLink} ${statusReminder.ctaKind === 'secondary' ? styles.alertLinkSecondary : styles.alertLinkPrimary} ${statusReminder.ctaClass}`.trim()}
                  href={statusReminder.href}
                >
                  {statusReminder.ctaKind === 'primary' && (
                    <span className={styles.alertLinkIcon} aria-hidden="true">
                      <ReminderLeadIcon type={statusReminder.iconType} />
                    </span>
                  )}
                  <span>{statusReminder.ctaLabel}</span>
                  <ReminderArrowIcon />
                </a>
              )}
            </section>

            <HomeMetricsRow activeMetrics={activeMetrics} isAllModePending={isAllModePending} />

            {error && <p className={styles.errorNote} role="alert">{error}. Coba muat ulang halaman.</p>}

            <section className={styles.workspaceGrid}>
              <article className={`${styles.card} ${styles.mainCard}`} aria-labelledby="peserta-calendar-title" data-gsap-main>
                <div className={styles.mainCardHeader}>
                  <h2 id="peserta-calendar-title" className={styles.cardTitle} data-gsap-mode-title>
                    {viewMode === 'all' ? 'Rekap Seluruh Kehadiran' : 'Kalender Kehadiran'}
                  </h2>
                  <div className={styles.viewSwitchGroup} role="group" aria-label="Pilih tampilan rekap kehadiran">
                    <button
                      type="button"
                      className={`${styles.viewSwitchButton} ${viewMode === 'calendar' ? styles.viewSwitchButtonActive : ''}`}
                      aria-pressed={viewMode === 'calendar'}
                      onClick={() => setViewMode('calendar')}
                    >
                      Kalender
                    </button>
                    <button
                      type="button"
                      className={`${styles.viewSwitchButton} ${viewMode === 'all' ? styles.viewSwitchButtonActive : ''}`}
                      aria-pressed={viewMode === 'all'}
                      onClick={() => {
                        setRecapStatusFilter('all');
                        setRecapMonthFilter(null);
                        setViewMode('all');
                      }}
                    >
                      Seluruh Penempatan
                    </button>
                  </div>
                </div>

                <div className={styles.modePanel} data-gsap-mode-panel>
                  {viewMode === 'calendar' ? (
                    <>
                      <div className={styles.calendarToolbar}>
                        <span className={styles.calendarHint}>Klik tanggal untuk melihat detail</span>
                        <div className={styles.calendarMonthControl}>
                          <MonthNavigatorField month={month} disabled={loading} showLabel={false} comfortable onChange={setMonth} />
                        </div>
                      </div>

                      {loading && (
                        <div className={calendarStyles.stateBox} role="status">
                          <strong>Memuat kalender kehadiran...</strong>
                          <span>Mengambil catatan kehadiran bulan {formatCalendarMonthTitle(month)}.</span>
                        </div>
                      )}

                      {!loading && error && (
                        <div className={calendarStyles.stateBox} role="alert">
                          <strong>Gagal memuat kalender kehadiran</strong>
                          <span>{error}</span>
                          <button type="button" className={calendarStyles.retryButton} onClick={() => void loadDashboard(month)}>
                            Muat ulang
                          </button>
                        </div>
                      )}

                      {!loading && !error && data && (
                        <AttendanceCalendarBoard
                          month={data.month}
                          today={data.today_date}
                          days={reconciledMonthDays}
                          summary={data.summary}
                          selectedDate={selectedDate}
                          onSelectDate={setSelectedDate}
                          showOverview={false}
                          showDetailBar={false}
                          variant="clean"
                        />
                      )}
                    </>
                  ) : (
                    <>
                      {(loading || isAllModePending) && (
                        <div className={calendarStyles.stateBox} role="status">
                          <strong>Memuat rekap seluruh kehadiran...</strong>
                          <span>Menghitung kehadiran pada masa penempatan aktif Anda.</span>
                        </div>
                      )}

                      {!loading && !isAllModePending && (error || fullRecapError) && (
                        <div className={calendarStyles.stateBox} role="alert">
                          <strong>Gagal memuat rekap kehadiran penempatan</strong>
                          <span>{fullRecapError || error}</span>
                          <button
                            type="button"
                            className={calendarStyles.retryButton}
                            onClick={() => {
                              if (error) void loadDashboard(month);
                              else void loadFullPlacementRecap(true);
                            }}
                          >
                            Muat ulang
                          </button>
                        </div>
                      )}

                      {isRecapScrollActive && data && (
                        <HomeFullRecapPanel
                          todayDate={data.today_date}
                          placementRangeLabel={placementRangeLabel}
                          fullRecapCount={fullRecapRows.length}
                          filteredRecapRows={filteredRecapRows}
                          groupedVisibleRecap={groupedVisibleRecap}
                          recapStatusFilter={recapStatusFilter}
                          statusDropdownOptions={statusDropdownOptions}
                          recapMonthFilter={recapMonthFilter}
                          recapPickerMonth={recapPickerMonth}
                          controlsDisabled={loading || isAllModePending}
                          scrollActive={isRecapScrollActive}
                          onStatusFilterChange={setRecapStatusFilter}
                          onMonthFilterChange={setRecapMonthFilter}
                        />
                      )}
                    </>
                  )}
                </div>
              </article>

              <aside className={styles.sideColumn}>
                {viewMode === 'calendar' && !loading && !error && selectedDayRecord && (
                  <HomeSelectedDateCard record={selectedDayRecord} todayDate={data?.today_date} />
                )}

                {viewMode === 'all' && isRecapScrollActive && (
                  <HomeMonthlyBreakdownCard
                    items={monthlyRecapBreakdown}
                    selectedMonth={recapMonthFilter}
                    onSelectMonth={setRecapMonthFilter}
                  />
                )}

                <HomeTodayLeaveCard
                  isInitialLoading={loading && !data}
                  hasCheckedInToday={hasCheckedInToday}
                  checkInAt={data?.today.check_in_at}
                  todayLeaveStatus={todayLeaveStatus}
                />
              </aside>
            </section>
          </>
        )}
      </div>
    </UsersPageShell>
  );
}
