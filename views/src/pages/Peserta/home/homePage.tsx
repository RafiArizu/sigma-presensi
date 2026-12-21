import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type RefObject } from 'react';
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
import BlueScrollArea from '../../../components/BlueScrollArea';
import UsersPageShell from '../../../components/usersPageShell';
import SelectDropdown, { type SelectDropdownOption } from '../../../components/SelectDropdown';
import calendarStyles from '../../../styles/components-styles/AttendanceCalendarCard.module.css';
import styles from '../../../styles/HomePage.module.css';
import { formatLateDurationHms } from '../../../utils/lateDuration';

type LeaveItem = {
  id: string;
  type: string;
  start_date: string;
  end_date: string;
  reason: string;
  status: 'pending' | 'approved' | 'rejected' | 'cancelled';
  decision_reason: string | null;
};

type DashboardResponse = {
  month: string;
  today_date: string;
  participant: {
    user_id: string;
    user_name: string;
    nama_lengkap: string;
    jenis_institut_pendidikan: string;
    nama_institut_pendidikan: string;
    jenis_prakerin: string;
    mulai_prakerin: string;
    selesai_prakerin: string;
    placement_status: 'Aktif' | 'Selesai';
    staff_name: string | null;
  };
  today: {
    work_date: string;
    status: string;
    is_open_today: boolean;
    check_in_window_open?: boolean;
    check_in_window_status?: 'open' | 'not_open' | 'closed';
    check_in_at: string | null;
    check_out_at: string | null;
    is_late: boolean;
    late_minutes: number;
    late_seconds?: number;
    late_duration_label?: string;
    late_duration_compact_label?: string;
    current_late_minutes?: number;
    current_late_seconds?: number;
    current_late_duration_label?: string;
    late_reason: string | null;
    checkout_outside_radius: boolean;
    leave_type: string | null;
    leave_reason: string | null;
    active_shift: {
      nama_shift: string;
      check_in_open_time?: string;
      start_shift: string;
      end_shift: string;
      hari: string[];
      late_tolerance_minutes: number;
      allow_checkout_outside_radius: boolean;
      alamat: string;
      radius_meters: string;
    } | null;
  };
  missedCheckout: {
    work_date: string;
    check_in_at: string;
    location: { alamat: string };
  } | null;
  summary: SharedCalendarSummary;
  days: SharedCalendarDayRecord[];
  recentLeaves: LeaveItem[];
};

type CalendarCardMode = 'calendar' | 'all';
type RecapStatusFilter = 'all' | 'hadir' | 'telat' | 'tidak_hadir' | 'izin';

type AttendanceRecapMetrics = SharedCalendarSummary & {
  attendanceRate: number;
};

type MonthlyBreakdownItem = {
  month: string;
  label: string;
  summary: AttendanceRecapMetrics;
};

type StatusReminderConfig = {
  toneClass: string;
  ctaClass: string;
  badgeClass?: string;
  href: string;
  summary: string;
  ctaLabel: string;
  badgeLabel?: string;
};

const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const RECAP_MAX_VISIBLE_CARDS = 5;
const HOME_ANIMATION_DURATION = 0.55;

function useRecapMaxCardsStyle(
  contentRef: RefObject<HTMLDivElement | null>,
  rowCount: number,
  maxCards = RECAP_MAX_VISIBLE_CARDS,
  enabled = true,
): CSSProperties | undefined {
  const [maxHeight, setMaxHeight] = useState<number | null>(null);

  useEffect(() => {
    if (!enabled || rowCount <= maxCards) {
      setMaxHeight(null);
      return undefined;
    }

    const contentEl = contentRef.current;
    if (!contentEl) return undefined;

    const measure = () => {
      const rows = Array.from(contentEl.querySelectorAll<HTMLElement>('[data-recap-row]'));
      if (rows.length <= maxCards) {
        setMaxHeight(null);
        return;
      }
      const top = contentEl.getBoundingClientRect().top;
      const lastVisibleRow = rows[maxCards - 1];
      const nextHeight = Math.ceil(lastVisibleRow.getBoundingClientRect().bottom - top + 2);
      if (nextHeight <= 0) {
        setMaxHeight(null);
        return;
      }
      setMaxHeight((current) => (current === nextHeight ? current : nextHeight));
    };

    measure();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(measure);
    observer.observe(contentEl);
    return () => observer.disconnect();
  }, [contentRef, enabled, maxCards, rowCount]);

  if (!enabled || rowCount <= maxCards) {
    return { '--recap-max-height': 'none' } as CSSProperties;
  }
  if (maxHeight !== null) {
    return { '--recap-max-height': `${maxHeight}px` } as CSSProperties;
  }
  return undefined;
}

function formatDate(isoDate: string): string {
  const date = new Date(`${isoDate}T00:00:00+07:00`);
  if (Number.isNaN(date.getTime())) return isoDate;
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'Asia/Jakarta',
  }).format(date);
}

function formatShortWeekdayDate(isoDate: string): string {
  const date = new Date(`${isoDate}T00:00:00+07:00`);
  if (Number.isNaN(date.getTime())) return isoDate;
  return new Intl.DateTimeFormat('id-ID', {
    weekday: 'long',
    day: '2-digit',
    month: 'short',
    timeZone: 'Asia/Jakarta',
  }).format(date);
}

function formatClock(timestamp: string | null): string {
  if (!timestamp) return '-';
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return '-';
  return `${new Intl.DateTimeFormat('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Jakarta',
  }).format(date)} WIB`;
}

function formatLateDurationText(seconds?: number | null, minutes?: number | null, serverLabel?: string): string {
  if (serverLabel) return serverLabel;
  return formatLateDurationHms(seconds, minutes);
}

function enumeratePlacementMonths(startDate: string, endDate: string): string[] {
  if (!ISO_DATE_PATTERN.test(startDate) || !ISO_DATE_PATTERN.test(endDate) || startDate > endDate) {
    return [];
  }
  const [startYear, startMonth] = startDate.slice(0, 7).split('-').map(Number);
  const [endYear, endMonth] = endDate.slice(0, 7).split('-').map(Number);
  const months: string[] = [];
  let year = startYear;
  let month = startMonth;

  for (let i = 0; i < 60 && (year < endYear || (year === endYear && month <= endMonth)); i += 1) {
    months.push(`${year}-${String(month).padStart(2, '0')}`);
    month += 1;
    if (month > 12) {
      month = 1;
      year += 1;
    }
  }
  return months;
}

function reconcileDayWithToday(
  day: SharedCalendarDayRecord,
  today: DashboardResponse['today'],
): SharedCalendarDayRecord {
  if (day.date !== today.work_date) return day;

  let status = day.status;
  if (today.status === 'Hadir' || today.status === 'Hadir (Telat)') {
    status = 'Hadir';
  } else if (today.status === 'Izin') {
    status = 'Izin';
  } else if (today.status === 'Tidak Hadir') {
    status = 'Tidak Hadir';
  } else if (today.status === 'Belum Presensi Pulang') {
    status = 'Belum Presensi Pulang';
  } else if (today.status === 'Belum Presensi' && today.is_open_today) {
    status = 'Belum Presensi';
  }

  return {
    ...day,
    status,
    check_in_at: today.check_in_at ?? day.check_in_at,
    check_out_at: today.check_out_at ?? day.check_out_at,
    is_late: today.is_late || day.is_late,
    late_minutes: today.late_minutes || day.late_minutes,
    late_seconds: today.late_seconds || day.late_seconds,
    late_duration_compact_label: today.late_duration_compact_label ?? day.late_duration_compact_label,
    late_reason: today.late_reason ?? day.late_reason,
    checkout_outside_radius: today.checkout_outside_radius || day.checkout_outside_radius,
    leave_type: today.leave_type ?? day.leave_type,
    leave_reason: today.leave_reason ?? day.leave_reason,
  };
}

function summarizeAttendanceDays(
  days: readonly SharedCalendarDayRecord[],
  today: DashboardResponse['today'],
  todayDate: string,
  placementRange?: { startDate: string; endDate: string },
): AttendanceRecapMetrics {
  let hadir = 0;
  let izin = 0;
  let tidakHadir = 0;
  let belumPresensi = 0;

  for (const rawDay of days) {
    if (rawDay.date > todayDate) continue;
    if (placementRange && (rawDay.date < placementRange.startDate || rawDay.date > placementRange.endDate)) {
      continue;
    }

    const day = reconcileDayWithToday(rawDay, today);
    if (day.status === 'Hadir') {
      hadir += 1;
    } else if (day.status === 'Izin') {
      izin += 1;
    } else if (day.status === 'Tidak Hadir') {
      tidakHadir += 1;
    } else if (day.status === 'Belum Presensi' || day.status === 'Belum Presensi Pulang') {
      belumPresensi += 1;
    }
  }

  const totalTerjadwal = hadir + izin + tidakHadir + belumPresensi;
  const attendanceRate = hadir === 0 || totalTerjadwal === 0
    ? 0
    : hadir >= totalTerjadwal
      ? 100
      : Math.min(100, Math.round((hadir / totalTerjadwal) * 100));

  return { hadir, izin, tidakHadir, belumPresensi, totalTerjadwal, attendanceRate };
}

function resolveDayBadgeClass(day: SharedCalendarDayRecord): string {
  if (day.status === 'Hadir' && day.is_late) return calendarStyles.badgeLeave;
  return CALENDAR_STATUS_STYLE_MAP[day.status]?.badgeClass || calendarStyles.badgeEmpty;
}

function resolveRecapDayToneClass(day: SharedCalendarDayRecord): string {
  if (day.status === 'Hadir' && day.is_late) return styles.recapDayWarn;
  if (day.status === 'Hadir') return styles.recapDayPresent;
  if (day.status === 'Izin') return styles.recapDayWarn;
  if (day.status === 'Tidak Hadir') return styles.recapDayAbsent;
  if (day.status === 'Belum Presensi' || day.status === 'Belum Presensi Pulang') return styles.recapDayPending;
  return styles.recapDayMuted;
}

function resolveRecapTimeLine(day: SharedCalendarDayRecord): string {
  const parts: string[] = [];
  if (day.check_in_at || day.check_out_at) {
    const checkIn = day.check_in_at ? formatCalendarTime(day.check_in_at) : '-';
    const checkOut = day.check_out_at ? formatCalendarTime(day.check_out_at) : '-';
    parts.push(`Masuk ${checkIn} · Pulang ${checkOut} WIB`);
  } else if (day.status === 'Izin') {
    parts.push(`${day.leave_type ?? 'Izin'} disetujui`);
  } else if (day.status === 'Tidak Hadir') {
    parts.push('Tidak ada catatan masuk/pulang');
  } else if (day.status === 'Belum Presensi') {
    parts.push('Belum melakukan catatan masuk');
  } else if (day.status === 'Non Aktif') {
    parts.push('Akun Non Aktif');
  }

  if (day.is_late) {
    parts.push(`Telat ${day.late_duration_compact_label ?? formatLateDurationHms(day.late_seconds, day.late_minutes)}`);
  }
  if (day.checkout_outside_radius) {
    parts.push('Pulang di luar radius');
  }
  return parts.join(' · ');
}

function resolveRecapNote(day: SharedCalendarDayRecord): string | null {
  if (day.status === 'Izin') {
    return day.leave_reason || null;
  }
  if (day.status === 'Non Aktif') return 'Tidak dihitung sebagai Tidak Hadir';
  if (day.status === 'Libur') return 'Hari libur sesuai jadwal shift aktif';
  if (day.late_reason) return `Alasan telat: ${day.late_reason}`;
  if (day.attendance_note) return day.attendance_note;
  return null;
}

function matchesRecapStatusFilter(day: SharedCalendarDayRecord, filter: RecapStatusFilter): boolean {
  if (filter === 'all') return true;
  if (filter === 'hadir') return day.status === 'Hadir';
  if (filter === 'telat') return Boolean(day.is_late);
  if (filter === 'tidak_hadir') return day.status === 'Tidak Hadir';
  return day.status === 'Izin';
}

function statusToneClass(status: string): string {
  if (status === 'Hadir' || status === 'approved') return styles.toneOk;
  if (status === 'Hadir (Telat)' || status === 'Belum Presensi Pulang' || status === 'Izin' || status === 'pending') return styles.toneWarn;
  if (status === 'Tidak Hadir' || status === 'rejected') return styles.toneAlert;
  if (status === 'Belum Presensi') return styles.tonePending;
  return styles.toneOff;
}

function leaveStatusLabel(status: LeaveItem['status']): string {
  if (status === 'approved') return 'Disetujui';
  if (status === 'rejected') return 'Ditolak';
  if (status === 'cancelled') return 'Dibatalkan';
  return 'Menunggu';
}

function resolveLiveCheckInState(
  today: DashboardResponse['today'],
  fetchedAtMs: number | null,
  nowMs: number,
): { isClosed: boolean; lateSeconds: number } {
  const activeShift = today.active_shift ?? null;
  if (today.status !== 'Belum Presensi' || !today.is_open_today || !activeShift) {
    return { isClosed: false, lateSeconds: 0 };
  }
  if (today.check_in_window_status === 'closed') {
    return { isClosed: true, lateSeconds: 0 };
  }

  const normalizedStart = activeShift.start_shift.length === 5
    ? `${activeShift.start_shift}:00`
    : activeShift.start_shift.slice(0, 8);
  const normalizedEnd = activeShift.end_shift.length === 5
    ? `${activeShift.end_shift}:00`
    : activeShift.end_shift.slice(0, 8);
  const startMs = new Date(`${today.work_date}T${normalizedStart}+07:00`).getTime();
  const endMs = new Date(`${today.work_date}T${normalizedEnd}+07:00`).getTime();
  const deadlineMs = startMs + activeShift.late_tolerance_minutes * 60_000;

  if (!Number.isNaN(endMs) && nowMs >= endMs) {
    return { isClosed: true, lateSeconds: 0 };
  }

  const serverLateSeconds = Math.max(0, Math.floor(Number(today.current_late_seconds ?? 0)));
  if (serverLateSeconds > 0 && fetchedAtMs !== null) {
    const elapsedSeconds = Math.max(0, Math.floor((nowMs - fetchedAtMs) / 1000));
    return { isClosed: false, lateSeconds: serverLateSeconds + elapsedSeconds };
  }

  if (!Number.isNaN(deadlineMs) && nowMs > deadlineMs) {
    return { isClosed: false, lateSeconds: Math.max(1, Math.floor((nowMs - startMs) / 1000)) };
  }

  return { isClosed: false, lateSeconds: 0 };
}

function buildStatusReminder(
  data: DashboardResponse | null,
  fetchedAtMs: number | null,
  nowMs: number,
): StatusReminderConfig {
  if (!data) {
    return {
      toneClass: styles.alertToneMuted,
      ctaClass: '',
      href: '/peserta/presensi',
      summary: 'Memuat status kehadiran hari ini...',
      ctaLabel: 'Buka kehadiran',
    };
  }

  const { today } = data;
  const activeShift = today.active_shift ?? null;
  const shiftWindow = activeShift
    ? `${activeShift.start_shift.slice(0, 5)}–${activeShift.end_shift.slice(0, 5)} WIB`
    : null;

  if (data.missedCheckout) {
    return {
      toneClass: styles.alertToneWarning,
      ctaClass: styles.alertLinkWarning,
      href: '/peserta/presensi',
      summary: `Pulang ${formatDate(data.missedCheckout.work_date)} belum tercatat — selesaikan susulan H+1`,
      ctaLabel: 'Selesaikan H+1',
    };
  }

  if (today.status === 'Belum Presensi' && today.is_open_today && activeShift) {
    const liveState = resolveLiveCheckInState(today, fetchedAtMs, nowMs);

    if (today.check_in_window_status === 'closed' || liveState.isClosed) {
      const endTime = `${activeShift.end_shift.slice(0, 5)} WIB`;
      return {
        toneClass: styles.alertToneDanger,
        ctaClass: styles.alertLinkDanger,
        href: '/peserta/jadwal',
        summary: `Kehadiran masuk ditutup · Shift ${activeShift.nama_shift} berakhir ${endTime}`,
        ctaLabel: 'Lihat jadwal',
      };
    }

    if (today.check_in_window_open === false) {
      const openTime = activeShift.check_in_open_time
        ? `${activeShift.check_in_open_time.slice(0, 5)} WIB`
        : `${activeShift.start_shift.slice(0, 5)} WIB`;
      return {
        toneClass: styles.alertToneMuted,
        ctaClass: '',
        href: '/peserta/jadwal',
        summary: `Kehadiran masuk dibuka ${openTime} · Shift ${activeShift.nama_shift}`,
        ctaLabel: 'Lihat jadwal',
      };
    }

    if (liveState.lateSeconds > 0 || Number(today.current_late_minutes ?? 0) > 0) {
      const lateLabel = liveState.lateSeconds > 0
        ? formatLateDurationHms(liveState.lateSeconds)
        : formatLateDurationText(
          today.current_late_seconds,
          today.current_late_minutes,
          today.current_late_duration_label,
        );
      return {
        toneClass: styles.alertToneDanger,
        ctaClass: styles.alertLinkDanger,
        href: '/peserta/presensi',
        summary: `Belum catat masuk · Terlambat ${lateLabel}`,
        ctaLabel: 'Catat masuk',
      };
    }

    return {
      toneClass: styles.alertToneInfo,
      ctaClass: '',
      href: '/peserta/presensi',
      summary: `Belum catat masuk · Shift ${activeShift.nama_shift} (${shiftWindow})`,
      ctaLabel: 'Catat masuk',
    };
  }

  if (today.status === 'Belum Presensi Pulang') {
    const checkoutTime = activeShift?.end_shift
      ? `${activeShift.end_shift.slice(0, 5)} WIB`
      : 'jadwal pulang';
    const checkInClock = formatClock(today.check_in_at);

    if (today.is_late) {
      const lateLabel = (Number(today.late_seconds ?? 0) > 0 || today.late_minutes > 0)
        ? formatLateDurationText(today.late_seconds, today.late_minutes, today.late_duration_label)
        : '';
      return {
        toneClass: styles.alertToneWarning,
        ctaClass: styles.alertLinkWarning,
        badgeClass: styles.alertBadgeWarn,
        href: '/peserta/presensi',
        summary: lateLabel ? `Masuk ${checkInClock} · Telat ${lateLabel}` : `Masuk ${checkInClock} · Telat`,
        ctaLabel: 'Catat pulang',
        badgeLabel: `Pulang ${checkoutTime}`,
      };
    }

    return {
      toneClass: styles.alertTonePresent,
      ctaClass: '',
      badgeClass: styles.alertBadgePresent,
      href: '/peserta/presensi',
      summary: `Masuk ${checkInClock} · Tepat waktu`,
      ctaLabel: 'Catat pulang',
      badgeLabel: `Pulang ${checkoutTime}`,
    };
  }

  if (today.status === 'Hadir (Telat)' || (today.status === 'Hadir' && today.is_late)) {
    const lateLabel = (Number(today.late_seconds ?? 0) > 0 || today.late_minutes > 0)
      ? ` · Telat ${formatLateDurationText(today.late_seconds, today.late_minutes, today.late_duration_label)}`
      : ' · Telat';
    return {
      toneClass: styles.alertToneWarning,
      ctaClass: styles.alertLinkWarning,
      href: '/peserta/presensi',
      summary: `Hadir${lateLabel} · Masuk ${formatClock(today.check_in_at)} · Pulang ${formatClock(today.check_out_at)}`,
      ctaLabel: 'Lihat riwayat',
    };
  }

  if (today.status === 'Hadir') {
    return {
      toneClass: styles.alertTonePresent,
      ctaClass: styles.alertLinkPresent,
      href: '/peserta/presensi',
      summary: `Hadir tepat waktu · Masuk ${formatClock(today.check_in_at)} · Pulang ${formatClock(today.check_out_at)}`,
      ctaLabel: 'Lihat riwayat',
    };
  }

  if (today.status === 'Izin') {
    return {
      toneClass: styles.alertToneWarning,
      ctaClass: styles.alertLinkWarning,
      href: '/peserta/pengajuan-izin',
      summary: `${today.leave_type ?? 'Izin'} disetujui${today.leave_reason ? ` · ${today.leave_reason}` : ''}`,
      ctaLabel: 'Detail izin',
    };
  }

  if (today.status === 'Tidak Hadir') {
    return {
      toneClass: styles.alertToneDanger,
      ctaClass: styles.alertLinkDanger,
      href: '/peserta/presensi',
      summary: 'Status hari ini: Tidak Hadir',
      ctaLabel: 'Lihat riwayat',
    };
  }

  return {
    toneClass: styles.alertToneMuted,
    ctaClass: '',
    href: '/peserta/jadwal',
    summary: activeShift
      ? `Hari ini di luar operasional shift (${formatDate(today.work_date)})`
      : 'Belum ada shift aktif untuk hari ini',
    ctaLabel: 'Lihat jadwal',
  };
}

function Icon({ name }: { name: 'clock' | 'check' | 'alert' | 'request' }) {
  const paths: Record<typeof name, string> = {
    clock: 'M12 6v6l4 2M21 12a9 9 0 1 1-18 0a9 9 0 0 1 18 0Z',
    check: 'M20 6 9 17l-5-5',
    alert: 'M12 9v4m0 4h.01M10.3 3.9 2.5 17.5a1.8 1.8 0 0 0 1.5 2.7h16a1.8 1.8 0 0 0 1.5-2.7L13.7 3.9a1.9 1.9 0 0 0-3.4 0Z',
    request: 'M5 4h14v16H5zM8 8h8M8 12h8M8 16h5',
  };
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={paths[name]} />
    </svg>
  );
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
  const recapContentRef = useRef<HTMLDivElement | null>(null);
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
      const response = await fetch(`/api/peserta/dashboard?month=${encodeURIComponent(targetMonth)}`, {
        credentials: 'include',
        cache: 'no-store',
      });
      const json = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(typeof json.message === 'string' ? json.message : 'Statistik kehadiran peserta gagal dimuat');
      }
      const payload = json as DashboardResponse;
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

    if (missingMonths.length > 0) {
      setFullRecapLoading(true);
    }
    setFullRecapError('');

    try {
      if (missingMonths.length > 0) {
        await Promise.all(
          missingMonths.map(async (targetMonth) => {
            const response = await fetch(`/api/peserta/dashboard?month=${encodeURIComponent(targetMonth)}`, {
              credentials: 'include',
              cache: 'no-store',
            });
            const json = await response.json().catch(() => ({}));
            if (!response.ok) {
              throw new Error(typeof json.message === 'string' ? json.message : 'Rekap kehadiran gagal dimuat');
            }
            const payload = json as DashboardResponse;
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
      if (recapRequestIdRef.current === requestId) {
        setFullRecapLoading(false);
      }
    }
  }, [data]);

  useEffect(() => {
    void loadDashboard(month);
  }, [loadDashboard, month]);

  useEffect(() => {
    if (viewMode === 'all' && data) {
      void loadFullPlacementRecap();
    }
  }, [data, loadFullPlacementRecap, viewMode]);

  const isRecapReady = Boolean(data && placementKey && fullRecapLoadedKey === placementKey && !fullRecapLoading);

  const reconciledMonthDays = useMemo(() => {
    if (!data) return [];
    return data.days.map((day) => reconcileDayWithToday(day, data.today));
  }, [data]);

  const monthlySummary = useMemo<AttendanceRecapMetrics>(() => {
    if (!data) {
      return { hadir: 0, izin: 0, tidakHadir: 0, belumPresensi: 0, totalTerjadwal: 0, attendanceRate: 0 };
    }
    return summarizeAttendanceDays(data.days, data.today, data.today_date);
  }, [data]);

  const fullRecapSummary = useMemo<AttendanceRecapMetrics>(() => {
    if (!data) {
      return { hadir: 0, izin: 0, tidakHadir: 0, belumPresensi: 0, totalTerjadwal: 0, attendanceRate: 0 };
    }
    return summarizeAttendanceDays(fullRecapDays, data.today, data.today_date, {
      startDate: data.participant.mulai_prakerin,
      endDate: data.participant.selesai_prakerin,
    });
  }, [data, fullRecapDays]);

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
    const months = enumeratePlacementMonths(startDate, clampedEnd).reverse();

    return months.map((targetMonth) => {
      const monthDays = fullRecapDays.filter((day) => day.date.startsWith(`${targetMonth}-`));
      return {
        month: targetMonth,
        label: formatCalendarMonthTitle(targetMonth),
        summary: summarizeAttendanceDays(monthDays, data.today, data.today_date, {
          startDate,
          endDate,
        }),
      };
    });
  }, [data, fullRecapDays]);

  const monthScopedRecapRows = useMemo(() => {
    if (!recapMonthFilter) return fullRecapRows;
    return fullRecapRows.filter((row) => row.date.startsWith(`${recapMonthFilter}-`));
  }, [fullRecapRows, recapMonthFilter]);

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
      if (existing && existing.month === rowMonth) {
        existing.rows.push(row);
      } else {
        groups.push({
          month: rowMonth,
          label: formatCalendarMonthTitle(rowMonth),
          rows: [row],
        });
      }
    }
    return groups;
  }, [filteredRecapRows]);

  const isAllModePending = viewMode === 'all' && !isRecapReady && !fullRecapError && !error;
  const isRecapScrollActive = viewMode === 'all' && !loading && !isAllModePending && !error && !fullRecapError;
  const recapScrollStyle = useRecapMaxCardsStyle(
    recapContentRef,
    filteredRecapRows.length,
    RECAP_MAX_VISIBLE_CARDS,
    isRecapScrollActive,
  );

  useEffect(() => {
    const scroller = recapContentRef.current?.parentElement;
    if (scroller) {
      scroller.scrollTop = 0;
    }
  }, [recapMonthFilter, recapStatusFilter, viewMode]);

  const selectedDayRecord = useMemo(() => {
    if (!reconciledMonthDays.length) return null;
    return reconciledMonthDays.find((day) => day.date === selectedDate) ?? reconciledMonthDays[0] ?? null;
  }, [reconciledMonthDays, selectedDate]);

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
    const timer = window.setInterval(() => {
      setLiveNowMs(Date.now());
    }, 1000);

    return () => window.clearInterval(timer);
  }, [data]);

  const statusReminder = useMemo(
    () => buildStatusReminder(data, fetchedAtMs, liveNowMs),
    [data, fetchedAtMs, liveNowMs],
  );
  const activeMetrics = viewMode === 'all' ? fullRecapSummary : monthlySummary;

  const metrics = [
    { label: 'Total hadir', value: isAllModePending ? '…' : activeMetrics.hadir, tone: styles.tonePresent, icon: 'check' as const },
    {
      label: 'Tingkat kehadiran',
      value: isAllModePending ? '…' : `${activeMetrics.attendanceRate}%`,
      progress: isAllModePending ? 0 : activeMetrics.attendanceRate,
      tone: styles.toneRate,
      icon: 'clock' as const,
    },
    { label: 'Tidak hadir', value: isAllModePending ? '…' : activeMetrics.tidakHadir, tone: styles.toneAbsent, icon: 'alert' as const },
    { label: 'Izin / sakit', value: isAllModePending ? '…' : activeMetrics.izin, tone: styles.toneLeave, icon: 'request' as const },
  ];

  const statusDropdownOptions = useMemo<SelectDropdownOption<RecapStatusFilter>[]>(() => [
    { value: 'all', label: `Semua (${filterChipCounts.all})` },
    { value: 'hadir', label: `Hadir (${filterChipCounts.hadir})` },
    { value: 'telat', label: `Telat (${filterChipCounts.telat})` },
    { value: 'tidak_hadir', label: `Tidak Hadir (${filterChipCounts.tidak_hadir})` },
    { value: 'izin', label: `Izin (${filterChipCounts.izin})` },
  ], [filterChipCounts]);

  const recapPickerMonth = recapMonthFilter ?? (monthlyRecapBreakdown[0]?.month ?? month);

  const placementRangeLabel = data
    ? `${formatDate(data.participant.mulai_prakerin)} – ${formatDate(data.participant.selesai_prakerin)}`
    : '';

  const hasCheckedInToday = Boolean(
    data &&
      (
        data.today.check_in_at ||
        data.today.status === 'Belum Presensi Pulang' ||
        data.today.status === 'Hadir' ||
        data.today.status === 'Hadir (Telat)'
      ),
  );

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
    if (!root) return undefined;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;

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

    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced) {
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

      if (alertEl) {
        tl.fromTo(
          alertEl,
          { opacity: 0, y: 12 },
          { opacity: 1, y: 0, duration: HOME_ANIMATION_DURATION, clearProps: 'transform,opacity' },
          0,
        );
      }

      if (metricEls.length > 0) {
        tl.fromTo(
          metricEls,
          { opacity: 0, y: 14 },
          { opacity: 1, y: 0, duration: HOME_ANIMATION_DURATION, stagger: 0.06, clearProps: 'transform,opacity' },
          0.08,
        );
      }

      if (progressEl) {
        const targetScale = Math.max(0, Math.min(100, attendanceRateRef.current)) / 100;
        tl.fromTo(
          progressEl,
          { scaleX: 0 },
          { scaleX: targetScale, duration: HOME_ANIMATION_DURATION, ease: 'power2.out' },
          0.18,
        );
      }

      if (mainCardEl) {
        tl.fromTo(
          mainCardEl,
          { opacity: 0, y: 16 },
          { opacity: 1, y: 0, duration: HOME_ANIMATION_DURATION, clearProps: 'transform,opacity' },
          0.16,
        );
      }

      if (sideCards.length > 0) {
        tl.fromTo(
          sideCards,
          { opacity: 0, y: 16 },
          { opacity: 1, y: 0, duration: HOME_ANIMATION_DURATION, stagger: 0.08, clearProps: 'transform,opacity' },
          0.22,
        );
      }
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

    if (!hasPlayedEntranceRef.current) return undefined;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;

    // Keep date-click tracker aligned so switching mode/month does not double-fire date-click animation
    previousSelectedDateRef.current = selectedDateRef.current;

    const prevMode = prevKey.split(':')[0];
    const nextMode = workspaceContentKey.split(':')[0];
    const isModeSwitch = prevMode !== nextMode;

    const ctx = gsap.context(() => {
      const titleEl = root.querySelector<HTMLElement>('[data-gsap-mode-title]');
      const panelEl = root.querySelector<HTMLElement>('[data-gsap-mode-panel]');
      const sideCards = root.querySelectorAll<HTMLElement>('[data-gsap-side]');
      const monthlyBars = root.querySelectorAll<HTMLElement>('[data-gsap-monthly-progress]');

      const tl = gsap.timeline({
        defaults: { duration: HOME_ANIMATION_DURATION, ease: 'power3.out', overwrite: 'auto' },
      });

      if (isModeSwitch && titleEl) {
        tl.fromTo(
          titleEl,
          { opacity: 0.3, y: 8 },
          { opacity: 1, y: 0, duration: HOME_ANIMATION_DURATION, clearProps: 'transform,opacity' },
          0,
        );
      }

      if (panelEl) {
        tl.fromTo(
          panelEl,
          { opacity: 0, y: 16 },
          { opacity: 1, y: 0, duration: HOME_ANIMATION_DURATION, clearProps: 'transform,opacity' },
          0,
        );
      }

      if (sideCards.length > 0 && !workspaceContentKey.endsWith(':loading')) {
        tl.fromTo(
          sideCards,
          { opacity: 0, y: 16 },
          { opacity: 1, y: 0, duration: HOME_ANIMATION_DURATION, stagger: 0.08, clearProps: 'transform,opacity' },
          0.08,
        );
      }

      if (monthlyBars.length > 0) {
        monthlyBars.forEach((bar) => {
          const target = Number(bar.dataset.targetScale ?? '0');
          tl.fromTo(
            bar,
            { scaleX: 0 },
            { scaleX: target, duration: HOME_ANIMATION_DURATION, ease: 'power2.out' },
            0.16,
          );
        });
      }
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

    if (!hasPlayedEntranceRef.current) return undefined;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;

    const ctx = gsap.context(() => {
      const selectedCell = root.querySelector<HTMLElement>('[role="grid"] button[aria-pressed="true"]');
      const detailCard = root.querySelector<HTMLElement>('[data-gsap-detail-card]');
      const detailItems = root.querySelectorAll<HTMLElement>('[data-gsap-detail-item]');
      const leaveCard = root.querySelector<HTMLElement>('[data-gsap-leave-card]');

      const tl = gsap.timeline({ defaults: { duration: HOME_ANIMATION_DURATION, ease: 'power3.out', overwrite: 'auto' } });

      if (selectedCell) {
        tl.fromTo(
          selectedCell,
          { scale: 0.92, opacity: 0.75 },
          { scale: 1, opacity: 1, duration: HOME_ANIMATION_DURATION, clearProps: 'transform,opacity' },
          0,
        );
      }

      if (detailCard) {
        tl.fromTo(
          detailCard,
          { opacity: 0.4, y: 14 },
          { opacity: 1, y: 0, duration: HOME_ANIMATION_DURATION, clearProps: 'transform,opacity' },
          0,
        );
      }

      if (detailItems.length > 0) {
        tl.fromTo(
          detailItems,
          { opacity: 0, y: 10 },
          { opacity: 1, y: 0, duration: HOME_ANIMATION_DURATION, stagger: 0.05, clearProps: 'transform,opacity' },
          0.06,
        );
      }

      if (leaveCard) {
        tl.fromTo(
          leaveCard,
          { opacity: 0.45, y: 14 },
          { opacity: 1, y: 0, duration: HOME_ANIMATION_DURATION, clearProps: 'transform,opacity' },
          0.08,
        );
      }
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
          <div className={styles.loadingShell} role="status" aria-live="polite" aria-busy="true">
            <div className={styles.loadingBanner}>
              <span className={styles.loadingSpinner} aria-hidden="true" />
              <div className={styles.loadingCopy}>
                <strong>Memuat ringkasan kehadiran...</strong>
                <span>Menyiapkan data kehadiran, kalender bulanan, dan status izin hari ini.</span>
              </div>
            </div>

            <div className={styles.metrics} aria-hidden="true">
              {[0, 1, 2, 3].map((item) => (
                <div className={`${styles.metric} ${styles.skeletonMetric}`} key={item}>
                  <span className={`${styles.skeletonBox} ${styles.skeletonIcon}`} />
                  <div className={styles.skeletonMetricBody}>
                    <span className={`${styles.skeletonBox} ${styles.skeletonLineSm}`} />
                    <span className={`${styles.skeletonBox} ${styles.skeletonLineLg}`} />
                  </div>
                </div>
              ))}
            </div>

            <div className={styles.workspaceGrid} aria-hidden="true">
              <div className={`${styles.card} ${styles.skeletonMainCard}`}>
                <div className={styles.skeletonHeaderRow}>
                  <span className={`${styles.skeletonBox} ${styles.skeletonTitle}`} />
                  <span className={`${styles.skeletonBox} ${styles.skeletonControl}`} />
                </div>
                <div className={styles.skeletonCalendarGrid}>
                  {Array.from({ length: 14 }, (_, idx) => (
                    <span className={`${styles.skeletonBox} ${styles.skeletonCell}`} key={idx} />
                  ))}
                </div>
              </div>

              <div className={styles.sideColumn}>
                <div className={styles.card}>
                  <span className={`${styles.skeletonBox} ${styles.skeletonTitle}`} />
                  <span className={`${styles.skeletonBox} ${styles.skeletonBlockMd}`} />
                </div>
                <div className={styles.card}>
                  <span className={`${styles.skeletonBox} ${styles.skeletonTitle}`} />
                  <span className={`${styles.skeletonBox} ${styles.skeletonBlockSm}`} />
                </div>
              </div>
            </div>
          </div>
        ) : (
          <>
            <section className={`${styles.alertStrip} ${statusReminder.toneClass}`} role="status" aria-label="Status kehadiran hari ini" data-gsap-alert>
              <strong className={styles.alertSummary}>{statusReminder.summary}</strong>
              {statusReminder.badgeLabel ? (
                <span className={`${styles.alertBadge} ${statusReminder.badgeClass ?? styles.alertBadgePresent}`}>
                  {statusReminder.badgeLabel}
                </span>
              ) : (
                <a className={`${styles.alertLink} ${statusReminder.ctaClass}`} href={statusReminder.href}>
                  {statusReminder.ctaLabel}
                </a>
              )}
            </section>

            <section className={styles.metrics} aria-label="Ringkasan statistik kehadiran">
              {metrics.map((metric) => (
                <article
                  className={`${styles.metric} ${metric.progress !== undefined ? styles.metricWithProgress : ''}`}
                  key={metric.label}
                  data-gsap-metric
                >
                  <span className={`${styles.metricIcon} ${metric.tone}`}>
                    <Icon name={metric.icon} />
                  </span>
                  <div className={styles.metricBody}>
                    <span className={styles.metricLabel}>{metric.label}</span>
                    <strong className={styles.metricValue}>
                      {typeof metric.value === 'number' ? metric.value.toLocaleString('id-ID') : metric.value}
                    </strong>
                    {metric.progress !== undefined && (
                      <div
                        className={styles.metricProgressTrack}
                        role="progressbar"
                        aria-label="Progres tingkat kehadiran"
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-valuenow={metric.progress}
                      >
                        <span
                          className={styles.metricProgressFill}
                          data-gsap-progress
                          style={{ transform: `scaleX(${Math.max(0, Math.min(100, metric.progress)) / 100})` }}
                        />
                      </div>
                    )}
                  </div>
                </article>
              ))}
            </section>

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
            {viewMode === 'calendar' && (
              <div className={styles.calendarToolbar}>
                <span className={styles.calendarHint}>Klik tanggal untuk melihat detail</span>
                <div className={styles.calendarMonthControl}>
                  <MonthNavigatorField month={month} disabled={loading} showLabel={false} comfortable onChange={setMonth} />
                </div>
              </div>
            )}

            {viewMode === 'calendar' ? (
              <>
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
                    <button
                      type="button"
                      className={calendarStyles.retryButton}
                      onClick={() => void loadDashboard(month)}
                    >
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

                {!loading && !isAllModePending && !error && !fullRecapError && data && (
                  <>
                    {fullRecapRows.length > 0 ? (
                      <>
                        <div className={styles.recapFilterBar}>
                          <div className={styles.recapStatusSelect}>
                            <SelectDropdown<RecapStatusFilter>
                              ariaLabel="Filter status kehadiran"
                              size="md"
                              value={recapStatusFilter}
                              options={statusDropdownOptions}
                              onChange={(nextStatus) => {
                                setRecapStatusFilter(nextStatus);
                              }}
                            />
                          </div>

                          <div className={styles.recapDateControl}>
                            {recapMonthFilter && (
                              <button
                                type="button"
                                className={styles.inlineResetLink}
                                onClick={() => {
                                  setRecapMonthFilter(null);
                                }}
                              >
                                Semua bulan
                              </button>
                            )}
                            <MonthNavigatorField
                              month={recapPickerMonth}
                              disabled={loading || isAllModePending}
                              showLabel={false}
                              comfortable
                              onChange={(nextMonth) => {
                                setRecapMonthFilter(nextMonth);
                              }}
                            />
                          </div>
                        </div>

                        {groupedVisibleRecap.length > 0 ? (
                          <BlueScrollArea
                            className={`${styles.recapScrollArea} ${
                              filteredRecapRows.length > RECAP_MAX_VISIBLE_CARDS ? styles.recapScrollAreaActive : ''
                            }`.trim()}
                            style={recapScrollStyle}
                          >
                            <div ref={recapContentRef} className={styles.recapMonthGroups}>
                              {groupedVisibleRecap.map((group) => (
                                <section className={styles.recapMonthGroup} key={group.month} aria-label={group.label}>
                                  <h3 className={styles.recapMonthHeading}>{group.label}</h3>
                                  <div className={styles.recapList}>
                                    {group.rows.map((row) => {
                                      const statusLabel = resolveCalendarDisplayStatus(row, row.status);
                                      const timeLine = resolveRecapTimeLine(row);
                                      const note = resolveRecapNote(row);
                                      return (
                                        <article className={styles.recapRow} key={row.date} data-recap-row>
                                          <span className={`${styles.recapDayNum} ${resolveRecapDayToneClass(row)}`} aria-hidden="true">
                                            {row.day}
                                          </span>
                                          <div className={styles.recapRowMain}>
                                            <div className={styles.recapRowTop}>
                                              <div className={styles.recapRowTitleWrap}>
                                                <strong className={styles.recapRowTitle}>{formatShortWeekdayDate(row.date)}</strong>
                                                {row.date === data.today_date && (
                                                  <span className={styles.recapTodayBadge}>Hari ini</span>
                                                )}
                                              </div>
                                              <span className={`${calendarStyles.statusPill} ${resolveDayBadgeClass(row)}`}>
                                                {statusLabel}
                                              </span>
                                            </div>
                                            {timeLine && <p className={styles.recapRowMeta}>{timeLine}</p>}
                                            {note && <p className={styles.recapRowNote}>{note}</p>}
                                          </div>
                                        </article>
                                      );
                                    })}
                                  </div>
                                </section>
                              ))}
                            </div>
                          </BlueScrollArea>
                        ) : (
                          <div className={styles.compactEmpty}>
                            <strong>Tidak ada catatan sesuai filter</strong>
                            <span>Ubah filter status atau bulan untuk melihat catatan kehadiran lainnya.</span>
                          </div>
                        )}

                        <div className={styles.recapFooter}>
                          <span className={styles.recapFooterCount}>
                            {filteredRecapRows.length > RECAP_MAX_VISIBLE_CARDS
                              ? `Menampilkan ${RECAP_MAX_VISIBLE_CARDS} dari ${filteredRecapRows.length} catatan · Scroll untuk lainnya`
                              : `${filteredRecapRows.length} catatan`}
                          </span>
                          <a className={styles.sectionLink} href="/peserta/presensi">
                            Lihat riwayat lengkap
                          </a>
                        </div>
                      </>
                    ) : (
                      <div className={styles.compactEmpty}>
                        <strong>Belum ada data kehadiran pada rentang penempatan aktif</strong>
                        <span>Catatan antara {placementRangeLabel} akan tampil di sini.</span>
                      </div>
                    )}
                  </>
                )}
              </>
            )}
            </div>
          </article>

          <aside className={styles.sideColumn}>
            {viewMode === 'calendar' && !loading && !error && selectedDayRecord && (
              <article
                className={styles.card}
                aria-live="polite"
                aria-label="Detail tanggal terpilih"
                data-gsap-side
                data-gsap-detail-card
              >
                <div className={styles.cardHeading}>
                  <h2 className={styles.cardTitle}>Detail Tanggal</h2>
                  <span className={`${calendarStyles.statusPill} ${resolveDayBadgeClass(selectedDayRecord)}`}>
                    {resolveCalendarDisplayStatus(selectedDayRecord, selectedDayRecord.status)}
                  </span>
                </div>

                <div className={styles.detailDateRow} data-gsap-detail-item>
                  <span className={styles.detailDayBadge} aria-hidden="true">{selectedDayRecord.day}</span>
                  <div className={styles.detailDateMeta}>
                    <strong>{formatCalendarFullDate(selectedDayRecord.date)}</strong>
                    {selectedDayRecord.date === data?.today_date && <span>Hari ini</span>}
                  </div>
                </div>

                <dl className={styles.detailGrid}>
                  <div className={styles.detailCell} data-gsap-detail-item>
                    <dt>Jam masuk</dt>
                    <dd>{selectedDayRecord.check_in_at ? `${formatCalendarTime(selectedDayRecord.check_in_at)} WIB` : '-'}</dd>
                  </div>
                  <div className={styles.detailCell} data-gsap-detail-item>
                    <dt>Jam pulang</dt>
                    <dd>{selectedDayRecord.check_out_at ? `${formatCalendarTime(selectedDayRecord.check_out_at)} WIB` : '-'}</dd>
                  </div>
                  {selectedDayRecord.is_late && (
                    <div className={`${styles.detailCell} ${styles.detailCellFull}`} data-gsap-detail-item>
                      <dt>Keterlambatan ({selectedDayRecord.late_duration_compact_label ?? formatLateDurationHms(selectedDayRecord.late_seconds, selectedDayRecord.late_minutes)})</dt>
                      <dd>{selectedDayRecord.late_reason || '-'}</dd>
                    </div>
                  )}
                  {selectedDayRecord.checkout_outside_radius && (
                    <div className={`${styles.detailCell} ${styles.detailCellFull}`} data-gsap-detail-item>
                      <dt>Lokasi pulang</dt>
                      <dd>Di luar area kantor</dd>
                    </div>
                  )}
                  {resolveRecapNote(selectedDayRecord) && !selectedDayRecord.is_late && (
                    <div className={`${styles.detailCell} ${styles.detailCellFull}`} data-gsap-detail-item>
                      <dt>Keterangan</dt>
                      <dd>{resolveRecapNote(selectedDayRecord)}</dd>
                    </div>
                  )}
                </dl>
              </article>
            )}

            {viewMode === 'all' && !loading && !isAllModePending && !error && !fullRecapError && (
              <article className={styles.card} aria-label="Ringkasan kehadiran per bulan" data-gsap-side>
                <div className={styles.cardHeading}>
                  <h2 className={styles.cardTitle}>Ringkasan per Bulan</h2>
                  {recapMonthFilter && (
                    <button
                      type="button"
                      className={styles.inlineResetLink}
                      onClick={() => {
                        setRecapMonthFilter(null);
                      }}
                    >
                      Semua bulan
                    </button>
                  )}
                </div>

                {monthlyRecapBreakdown.length > 0 ? (
                  <div className={styles.monthlyList}>
                    {monthlyRecapBreakdown.map((item) => {
                      const isSelected = recapMonthFilter === item.month;
                      return (
                        <button
                          key={item.month}
                          type="button"
                          className={`${styles.monthlyItem} ${isSelected ? styles.monthlyItemActive : ''}`}
                          aria-pressed={isSelected}
                          onClick={() => {
                            setRecapMonthFilter((current) => (current === item.month ? null : item.month));
                          }}
                        >
                          <div className={styles.monthlyItemTop}>
                            <strong>{item.label}</strong>
                            <span>{item.summary.attendanceRate}%</span>
                          </div>
                          <div className={styles.monthlyProgressTrack} aria-hidden="true">
                            <span
                              className={styles.monthlyProgressFill}
                              data-gsap-monthly-progress
                              data-target-scale={String(Math.max(0, Math.min(100, item.summary.attendanceRate)) / 100)}
                              style={{ transform: `scaleX(${Math.max(0, Math.min(100, item.summary.attendanceRate)) / 100})` }}
                            />
                          </div>
                          <div className={styles.monthlyItemMeta}>
                            <span>{item.summary.hadir}/{item.summary.totalTerjadwal} sesi hadir</span>
                            <span>
                              {item.summary.tidakHadir > 0 ? `${item.summary.tidakHadir} tidak hadir` : '0 tidak hadir'}
                              {item.summary.izin > 0 ? ` · ${item.summary.izin} izin` : ''}
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <div className={styles.compactEmpty}>
                    <strong>Belum ada bulan berjalan</strong>
                    <span>Ringkasan bulanan muncul saat masa penempatan dimulai.</span>
                  </div>
                )}
              </article>
            )}

            <article className={styles.card} aria-label="Status pengajuan izin hari ini" data-gsap-side data-gsap-leave-card>
              <div className={styles.cardHeading}>
                <h2 className={styles.cardTitle}>Status Pengajuan Izin Hari Ini</h2>
                <a className={styles.sectionLink} href="/peserta/pengajuan-izin">
                  Riwayat
                </a>
              </div>

              {loading && !data ? (
                <div className={styles.compactEmpty}>
                  <strong>Memuat status izin hari ini...</strong>
                  <span>Menyelaraskan data kehadiran dan pengajuan izin Anda.</span>
                </div>
              ) : hasCheckedInToday ? (
                <div className={styles.todayLeaveNotice} role="status">
                  <span className={styles.todayLeaveNoticeIcon}>
                    <Icon name="check" />
                  </span>
                  <div className={styles.todayLeaveNoticeCopy}>
                    <strong>Anda sudah presensi masuk hari ini, tidak bisa mengajukan izin</strong>
                    {data?.today.check_in_at && (
                      <small>Presensi masuk tercatat pukul {formatClock(data.today.check_in_at)}</small>
                    )}
                  </div>
                </div>
              ) : todayLeaveStatus ? (
                <div className={styles.leaveItem}>
                  <div className={styles.leaveItemLeading}>
                    <span className={styles.leaveItemIcon}>
                      <Icon name="request" />
                    </span>
                    <div className={styles.leaveItemCopy}>
                      <strong>
                        {todayLeaveStatus.type} ·{' '}
                        {todayLeaveStatus.start_date === todayLeaveStatus.end_date
                          ? formatDate(todayLeaveStatus.start_date)
                          : `${formatDate(todayLeaveStatus.start_date)} – ${formatDate(todayLeaveStatus.end_date)}`}
                      </strong>
                      <small>
                        {todayLeaveStatus.decision_reason
                          ? `Staff: ${todayLeaveStatus.decision_reason}`
                          : todayLeaveStatus.reason}
                      </small>
                    </div>
                  </div>
                  <span className={`${styles.statusPill} ${statusToneClass(todayLeaveStatus.status)}`}>
                    {leaveStatusLabel(todayLeaveStatus.status)}
                  </span>
                </div>
              ) : (
                <div className={styles.compactEmpty}>
                  <strong>Belum ada pengajuan izin hari ini</strong>
                  <span>Ajukan izin atau sakit jika berhalangan hadir hari ini.</span>
                  <a className={styles.emptyActionBtn} href="/peserta/pengajuan-izin">
                    Ajukan izin
                  </a>
                </div>
              )}
            </article>
          </aside>
        </section>
          </>
        )}
      </div>
    </UsersPageShell>
  );
}
