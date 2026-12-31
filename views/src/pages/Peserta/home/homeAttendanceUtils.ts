import {
  CALENDAR_STATUS_STYLE_MAP,
  formatCalendarTime,
  type SharedCalendarDayRecord,
} from '../../../components/AttendanceCalendarBoard';
import type {
  AttendanceRecapMetrics,
  DashboardResponse,
  LeaveItem,
  RecapStatusFilter,
} from '../../../api/pesertaHome';
import calendarStyles from '../../../styles/components-reusable/AttendanceCalendarCard.module.css';
import styles from '../../../styles/pesertaPage/HomePage.module.css';
import { formatLateDurationHms } from '../../../utils/lateDuration';

export type StatusReminderIcon = 'camera' | 'clock' | 'check' | 'calendar';

export type StatusReminderConfig = {
  toneClass: string;
  ctaClass: string;
  ctaKind: 'primary' | 'secondary';
  iconType: StatusReminderIcon;
  badgeClass?: string;
  statusTag?: string;
  statusTagTone?: 'danger' | 'warning' | 'present' | 'info' | 'muted';
  href: string;
  summary: string;
  subtitle?: string;
  ctaLabel: string;
  badgeLabel?: string;
};

const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export function formatDate(isoDate: string): string {
  const date = new Date(`${isoDate}T00:00:00+07:00`);
  if (Number.isNaN(date.getTime())) return isoDate;
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'Asia/Jakarta',
  }).format(date);
}

export function formatShortWeekdayDate(isoDate: string): string {
  const date = new Date(`${isoDate}T00:00:00+07:00`);
  if (Number.isNaN(date.getTime())) return isoDate;
  return new Intl.DateTimeFormat('id-ID', {
    weekday: 'long',
    day: '2-digit',
    month: 'short',
    timeZone: 'Asia/Jakarta',
  }).format(date);
}

export function formatClock(timestamp: string | null): string {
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

export function enumeratePlacementMonths(startDate: string, endDate: string): string[] {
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

export function reconcileDayWithToday(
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

export function summarizeAttendanceDays(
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

export function resolveDayBadgeClass(day: SharedCalendarDayRecord): string {
  if (day.status === 'Hadir' && day.is_late) return calendarStyles.badgeLate;
  return CALENDAR_STATUS_STYLE_MAP[day.status]?.badgeClass || calendarStyles.badgeEmpty;
}

export function resolveRecapDayToneClass(day: SharedCalendarDayRecord): string {
  if (day.status === 'Hadir' && day.is_late) return styles.recapDayLate;
  if (day.status === 'Hadir') return styles.recapDayPresent;
  if (day.status === 'Izin') return styles.recapDayWarn;
  if (day.status === 'Tidak Hadir') return styles.recapDayAbsent;
  if (day.status === 'Belum Presensi' || day.status === 'Belum Presensi Pulang') return styles.recapDayPending;
  return styles.recapDayMuted;
}

export function resolveRecapTimeLine(day: SharedCalendarDayRecord): string {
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

export function resolveRecapNote(day: SharedCalendarDayRecord): string | null {
  if (day.status === 'Izin') {
    return day.leave_reason || null;
  }
  if (day.status === 'Non Aktif') return 'Tidak dihitung sebagai Tidak Hadir';
  if (day.status === 'Libur') return 'Hari libur sesuai jadwal shift aktif';
  if (day.late_reason) return `Alasan telat: ${day.late_reason}`;
  if (day.attendance_note) return day.attendance_note;
  return null;
}

export function matchesRecapStatusFilter(day: SharedCalendarDayRecord, filter: RecapStatusFilter): boolean {
  if (filter === 'all') return true;
  if (filter === 'hadir') return day.status === 'Hadir';
  if (filter === 'telat') return Boolean(day.is_late);
  if (filter === 'tidak_hadir') return day.status === 'Tidak Hadir';
  return day.status === 'Izin';
}

export function statusToneClass(status: string): string {
  if (status === 'Hadir' || status === 'approved') return styles.toneOk;
  if (status === 'Hadir (Telat)' || status === 'Belum Presensi Pulang' || status === 'Izin' || status === 'pending') return styles.toneWarn;
  if (status === 'Tidak Hadir' || status === 'rejected') return styles.toneAlert;
  if (status === 'Belum Presensi') return styles.tonePending;
  return styles.toneOff;
}

export function leaveStatusLabel(status: LeaveItem['status']): string {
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

function formatShiftDisplayName(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) return 'Shift';
  return /^shift\b/i.test(trimmed) ? trimmed : `Shift ${trimmed}`;
}

export function buildStatusReminder(
  data: DashboardResponse | null,
  fetchedAtMs: number | null,
  nowMs: number,
): StatusReminderConfig {
  if (!data) {
    return {
      toneClass: styles.alertToneMuted,
      ctaClass: '',
      ctaKind: 'secondary',
      iconType: 'clock',
      href: '/peserta/presensi',
      summary: 'Memuat status kehadiran hari ini...',
      ctaLabel: 'Buka Presensi',
    };
  }

  const { today } = data;
  const activeShift = today.active_shift ?? null;
  const shiftLabel = activeShift ? formatShiftDisplayName(activeShift.nama_shift) : 'Shift';
  const shiftWindow = activeShift
    ? `${activeShift.start_shift.slice(0, 5)}–${activeShift.end_shift.slice(0, 5)} WIB`
    : null;

  if (data.missedCheckout) {
    return {
      toneClass: styles.alertToneWarning,
      ctaClass: '',
      ctaKind: 'primary',
      iconType: 'clock',
      statusTag: `H+1 · ${formatDate(data.missedCheckout.work_date)}`,
      statusTagTone: 'warning',
      href: '/peserta/presensi',
      summary: 'Presensi pulang belum tercatat',
      subtitle: 'Selesaikan konfirmasi pulang susulan',
      ctaLabel: 'Selesaikan H+1',
    };
  }

  if (today.status === 'Belum Presensi' && today.is_open_today && activeShift) {
    const liveState = resolveLiveCheckInState(today, fetchedAtMs, nowMs);

    if (today.check_in_window_status === 'closed' || liveState.isClosed) {
      const endTime = `${activeShift.end_shift.slice(0, 5)} WIB`;
      return {
        toneClass: styles.alertToneDanger,
        ctaClass: '',
        ctaKind: 'secondary',
        iconType: 'clock',
        statusTag: 'Ditutup',
        statusTagTone: 'danger',
        href: '/peserta/jadwal',
        summary: 'Presensi masuk ditutup',
        subtitle: `${shiftLabel} berakhir ${endTime}`,
        ctaLabel: 'Lihat Jadwal',
      };
    }

    if (today.check_in_window_open === false) {
      const openTime = activeShift.check_in_open_time
        ? `${activeShift.check_in_open_time.slice(0, 5)} WIB`
        : `${activeShift.start_shift.slice(0, 5)} WIB`;
      return {
        toneClass: styles.alertToneMuted,
        ctaClass: '',
        ctaKind: 'secondary',
        iconType: 'clock',
        statusTag: `Buka ${openTime}`,
        statusTagTone: 'muted',
        href: '/peserta/jadwal',
        summary: 'Menunggu jam presensi dibuka',
        subtitle: `${shiftLabel} · ${shiftWindow}`,
        ctaLabel: 'Lihat Jadwal',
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
        ctaClass: '',
        ctaKind: 'primary',
        iconType: 'camera',
        statusTag: `Telat ${lateLabel}`,
        statusTagTone: 'danger',
        href: '/peserta/presensi',
        summary: 'Belum catat masuk',
        subtitle: `${shiftLabel} · ${shiftWindow}`,
        ctaLabel: 'Catat Masuk',
      };
    }

    return {
      toneClass: styles.alertToneInfo,
      ctaClass: '',
      ctaKind: 'primary',
      iconType: 'camera',
      statusTag: 'Tepat waktu',
      statusTagTone: 'info',
      href: '/peserta/presensi',
      summary: 'Belum catat masuk',
      subtitle: `${shiftLabel} · ${shiftWindow}`,
      ctaLabel: 'Catat Masuk',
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
        ctaClass: '',
        ctaKind: 'secondary',
        iconType: 'clock',
        badgeClass: styles.alertBadgeWarn,
        statusTag: lateLabel ? `Telat ${lateLabel}` : 'Telat',
        statusTagTone: 'warning',
        href: '/peserta/presensi',
        summary: `Sudah masuk ${checkInClock}`,
        subtitle: shiftWindow ? `${shiftLabel} · ${shiftWindow}` : undefined,
        ctaLabel: 'Catat Pulang',
        badgeLabel: `Pulang ${checkoutTime}`,
      };
    }

    return {
      toneClass: styles.alertTonePresent,
      ctaClass: '',
      ctaKind: 'secondary',
      iconType: 'check',
      badgeClass: styles.alertBadgePresent,
      statusTag: 'Tepat waktu',
      statusTagTone: 'present',
      href: '/peserta/presensi',
      summary: `Sudah masuk ${checkInClock}`,
      subtitle: shiftWindow ? `${shiftLabel} · ${shiftWindow}` : undefined,
      ctaLabel: 'Catat Pulang',
      badgeLabel: `Pulang ${checkoutTime}`,
    };
  }

  if (today.status === 'Hadir (Telat)' || (today.status === 'Hadir' && today.is_late)) {
    const lateLabel = (Number(today.late_seconds ?? 0) > 0 || today.late_minutes > 0)
      ? `Telat ${formatLateDurationText(today.late_seconds, today.late_minutes, today.late_duration_label)}`
      : 'Telat';
    return {
      toneClass: styles.alertToneWarning,
      ctaClass: '',
      ctaKind: 'secondary',
      iconType: 'check',
      statusTag: lateLabel,
      statusTagTone: 'warning',
      href: '/peserta/presensi',
      summary: 'Presensi hari ini selesai',
      subtitle: `Masuk ${formatClock(today.check_in_at)} · Pulang ${formatClock(today.check_out_at)}`,
      ctaLabel: 'Lihat Riwayat',
    };
  }

  if (today.status === 'Hadir') {
    return {
      toneClass: styles.alertTonePresent,
      ctaClass: '',
      ctaKind: 'secondary',
      iconType: 'check',
      statusTag: 'Tepat waktu',
      statusTagTone: 'present',
      href: '/peserta/presensi',
      summary: 'Presensi hari ini selesai',
      subtitle: `Masuk ${formatClock(today.check_in_at)} · Pulang ${formatClock(today.check_out_at)}`,
      ctaLabel: 'Lihat Riwayat',
    };
  }

  if (today.status === 'Izin') {
    return {
      toneClass: styles.alertToneWarning,
      ctaClass: '',
      ctaKind: 'secondary',
      iconType: 'calendar',
      statusTag: today.leave_type ?? 'Izin',
      statusTagTone: 'warning',
      href: '/peserta/pengajuan-izin',
      summary: `${today.leave_type ?? 'Izin'} disetujui`,
      subtitle: today.leave_reason || undefined,
      ctaLabel: 'Detail Izin',
    };
  }

  if (today.status === 'Tidak Hadir') {
    return {
      toneClass: styles.alertToneDanger,
      ctaClass: '',
      ctaKind: 'secondary',
      iconType: 'clock',
      statusTag: 'Tidak Hadir',
      statusTagTone: 'danger',
      href: '/peserta/presensi',
      summary: 'Tidak Hadir hari ini',
      ctaLabel: 'Lihat Riwayat',
    };
  }

  return {
    toneClass: styles.alertToneMuted,
    ctaClass: '',
    ctaKind: 'secondary',
    iconType: 'calendar',
    href: '/peserta/jadwal',
    summary: activeShift
      ? `Di luar jadwal operasional (${formatDate(today.work_date)})`
      : 'Belum ada shift aktif hari ini',
    ctaLabel: 'Lihat Jadwal',
  };
}
