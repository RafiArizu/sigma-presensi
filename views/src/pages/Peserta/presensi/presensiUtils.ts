import type { SelectDropdownOption } from '../../../components/SelectDropdown';
import type { HistoryItem, PresensiOverview } from '../../../api/pesertaPresensi';
import styles from '../../../styles/pesertaPage/PresensiPage.module.css';
import { formatLateDurationHms } from '../../../utils/lateDuration';

export const HISTORY_STATUS_OPTIONS: readonly SelectDropdownOption<string>[] = [
  { value: 'all', label: 'Semua status' },
  { value: 'Hadir', label: 'Hadir' },
  { value: 'Hadir (Telat)', label: 'Hadir (Telat)' },
  { value: 'Izin', label: 'Izin' },
  { value: 'Tidak Hadir', label: 'Tidak Hadir' },
  { value: 'Belum Presensi', label: 'Belum Presensi' },
  { value: 'Belum Presensi Pulang', label: 'Belum Presensi Pulang' },
];

export type CameraStageConfig = {
  tone: 'default' | 'success' | 'warning' | 'danger' | 'muted';
  statusTag: string;
  headline: string;
  subtitle: string;
  mode: 'navigate' | 'static';
  ctaLabel?: string;
  footerMeta?: string;
};

export function formatLongDate(isoDate: string): string {
  const date = new Date(`${isoDate}T00:00:00+07:00`);
  if (Number.isNaN(date.getTime())) return isoDate;
  return new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Jakarta' }).format(date);
}

export function formatTableTime(timestamp: string | null): string {
  if (!timestamp) return '-';
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return '-';
  return new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta' }).format(date);
}

export function formatDate(isoDate: string): string {
  const date = new Date(`${isoDate}T00:00:00+07:00`);
  if (Number.isNaN(date.getTime())) return isoDate;
  return new Intl.DateTimeFormat('id-ID', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Jakarta' }).format(date);
}

export function formatClock(timestamp: string | null): string {
  if (!timestamp) return '-';
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return '-';
  return `${formatTableTime(timestamp)} WIB`;
}

function isCheckoutWindowReached(workDate: string, endShift: string | undefined, nowMs: number): boolean {
  if (!endShift) return true;
  const normalizedEnd = endShift.length === 5 ? `${endShift}:00` : endShift.slice(0, 8);
  const endMs = new Date(`${workDate}T${normalizedEnd}+07:00`).getTime();
  if (Number.isNaN(endMs)) return true;
  return nowMs >= endMs;
}

export function resolveDisplayHistoryStatus(item: HistoryItem): string {
  if (item.status === 'Hadir' && item.is_late) return 'Hadir (Telat)';
  if (item.status === 'Izin' && item.leave_type) return item.leave_type;
  return item.status;
}

export function statusTextClass(status: string, isLate = false): string {
  if (status === 'Hadir' && !isLate) return styles.statusTextOk;
  if (status === 'Hadir (Telat)' || (status === 'Hadir' && isLate) || status === 'Izin') return styles.statusTextWarn;
  if (status === 'Belum Presensi' || status === 'Belum Presensi Pulang') return styles.statusTextNavy;
  if (status === 'Tidak Hadir') return styles.statusTextAlert;
  return styles.statusTextMuted;
}

export function statusPillClass(status: string, isLate = false): string {
  if (status === 'Hadir' && !isLate) return styles.toneOk;
  if (status === 'Hadir (Telat)' || (status === 'Hadir' && isLate) || status === 'Izin') return styles.toneWarn;
  if (status === 'Tidak Hadir') return styles.toneAlert;
  if (status === 'Belum Presensi' || status === 'Belum Presensi Pulang') return styles.tonePending;
  return styles.toneOff;
}

export function stageTagToneClass(tone: CameraStageConfig['tone']): string {
  if (tone === 'success') return styles.stageTagSuccess;
  if (tone === 'warning') return styles.stageTagWarning;
  if (tone === 'danger') return styles.stageTagDanger;
  if (tone === 'muted') return styles.stageTagMuted;
  return styles.stageTagDefault;
}

export function resolveCameraStageConfig(data: PresensiOverview, nowMs: number): CameraStageConfig {
  const shift = data.today.active_shift;
  const shiftMeta = shift
    ? `Shift ${shift.nama_shift} · ${shift.start_shift.slice(0, 5)}–${shift.end_shift.slice(0, 5)} WIB`
    : 'Belum ada shift aktif';
  const checkoutTime = shift?.end_shift ? `${shift.end_shift.slice(0, 5)} WIB` : 'jam pulang shift';

  if (data.missedCheckout) {
    return {
      tone: 'warning',
      statusTag: `SUSULAN H+1 · ${formatDate(data.missedCheckout.work_date).toUpperCase()}`,
      headline: 'Selesaikan presensi pulang kemarin',
      subtitle: 'Ambil foto wajah melalui kamera untuk menutup sesi kerja kemarin sebelum batas H+1 berakhir.',
      mode: 'navigate',
      ctaLabel: 'Selesaikan Pulang H+1',
      footerMeta: shiftMeta,
    };
  }

  const status = data.today.status;
  const hasLateDuration = Number(data.today.late_seconds ?? 0) > 0 || data.today.late_minutes > 0;
  const lateDurationText = data.today.late_duration_label ?? formatLateDurationHms(data.today.late_seconds, data.today.late_minutes);
  const isLateToday = Boolean(data.today.is_late || status === 'Hadir (Telat)');

  if (status === 'Hadir' || status === 'Hadir (Telat)') {
    return {
      tone: isLateToday ? 'warning' : 'success',
      statusTag: isLateToday
        ? (hasLateDuration ? `SELESAI · TELAT ${lateDurationText}` : 'SELESAI · TELAT')
        : 'SELESAI · TEPAT WAKTU',
      headline: 'Presensi hari ini lengkap',
      subtitle: 'Catatan presensi masuk dan pulang Anda hari ini sudah tersimpan di sistem.',
      mode: 'static',
      footerMeta: shiftMeta,
    };
  }

  if (status === 'Belum Presensi Pulang') {
    const canCheckOutNow = isCheckoutWindowReached(data.today.work_date, shift?.end_shift, nowMs);
    const entryTag = isLateToday
      ? (hasLateDuration ? `MASUK TERCATAT · TELAT ${lateDurationText}` : 'MASUK TERCATAT · TELAT')
      : 'MASUK TERCATAT · TEPAT WAKTU';

    if (canCheckOutNow) {
      return {
        tone: isLateToday ? 'warning' : 'default',
        statusTag: entryTag,
        headline: 'Waktunya presensi pulang',
        subtitle: `Jam pulang shift (${checkoutTime}) telah tiba. Ambil foto wajah untuk menyelesaikan sesi hari ini.`,
        mode: 'navigate',
        ctaLabel: 'Catat Presensi Pulang',
        footerMeta: shiftMeta,
      };
    }

    return {
      tone: isLateToday ? 'warning' : 'default',
      statusTag: entryTag,
      headline: `Pulang dibuka ${checkoutTime}`,
      subtitle: 'Presensi masuk Anda sudah tercatat. Kembali ke halaman ini saat jam pulang shift tiba.',
      mode: 'static',
      footerMeta: shiftMeta,
    };
  }

  if (status === 'Tidak Hadir') {
    return {
      tone: 'danger',
      statusTag: 'TIDAK HADIR',
      headline: 'Sesi presensi hari ini berakhir',
      subtitle: 'Tidak ada catatan kehadiran hingga batas waktu shift berakhir.',
      mode: 'static',
      footerMeta: shiftMeta,
    };
  }

  if (status === 'Belum Presensi' && data.today.is_open_today) {
    if (data.today.check_in_window_open === false) {
      if (data.today.check_in_window_status === 'closed') {
        return {
          tone: 'danger',
          statusTag: 'PRESENSI DITUTUP',
          headline: 'Presensi masuk sudah ditutup',
          subtitle: `Batas presensi masuk berakhir pukul ${checkoutTime} sesuai jam pulang shift.`,
          mode: 'static',
          footerMeta: shiftMeta,
        };
      }
      const openTime = shift?.check_in_open_time
        ? `${shift.check_in_open_time.slice(0, 5)} WIB`
        : shift?.start_shift
          ? `${shift.start_shift.slice(0, 5)} WIB`
          : 'jam buka shift';
      return {
        tone: 'muted',
        statusTag: 'BELUM DIBUKA',
        headline: `Presensi dibuka ${openTime}`,
        subtitle: 'Kamera presensi akan aktif otomatis saat jam buka shift dimulai.',
        mode: 'static',
        footerMeta: shiftMeta,
      };
    }

    return {
      tone: 'default',
      statusTag: 'SIAP PRESENSI MASUK',
      headline: 'Catat presensi masuk hari ini',
      subtitle: 'Ambil foto wajah di dalam area kantor terdaftar untuk memulai sesi kerja.',
      mode: 'navigate',
      ctaLabel: 'Catat Presensi Masuk',
      footerMeta: shiftMeta,
    };
  }

  if (status === 'Izin') {
    return {
      tone: 'warning',
      statusTag: `${(data.today.leave_type ?? 'IZIN').toUpperCase()} DISETUJUI`,
      headline: `${data.today.leave_type ?? 'Izin'} hari ini aktif`,
      subtitle: data.today.leave_reason ?? 'Pengajuan izin Anda untuk hari ini telah disetujui.',
      mode: 'static',
      footerMeta: shiftMeta,
    };
  }

  return {
    tone: 'muted',
    statusTag: 'DI LUAR JADWAL',
    headline: shift ? 'Hari libur operasional shift' : 'Belum ada shift aktif',
    subtitle: 'Presensi kamera hanya tersedia pada hari operasional shift aktif.',
    mode: 'static',
    footerMeta: shiftMeta,
  };
}
