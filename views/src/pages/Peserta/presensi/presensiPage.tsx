import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import gsap from 'gsap';
import {
  MonthNavigatorField,
  getCurrentJakartaMonth,
} from '../../../components/AttendanceCalendarBoard';
import UsersPageShell from '../../../components/usersPageShell';
import BlueScrollArea, { useTableMaxRowsStyle } from '../../../components/BlueScrollArea';
import PresensiFeedback, { consumePresensiFeedbackFlash, type PresensiFeedbackNotice } from '../../../components/PresensiFeedback';
import styles from '../../../styles/PresensiPage.module.css';
import { formatLateDurationHms } from '../../../utils/lateDuration';

type ShiftInfo = {
  shift_id: string;
  nama_shift: string;
  check_in_open_time?: string;
  start_shift: string;
  end_shift: string;
  hari: string[];
  late_tolerance_minutes: number;
  allow_checkout_outside_radius: boolean;
  alamat: string;
  radius_meters: string;
  location_latitude: string;
  location_longitude: string;
};

type HistoryItem = {
  work_date: string;
  shift_name: string;
  location_name: string;
  status: string;
  check_in_at: string | null;
  check_out_at: string | null;
  is_late: boolean;
  late_minutes: number;
  late_seconds?: number;
  late_duration_label?: string;
  late_duration_compact_label?: string;
  late_reason: string | null;
  checkout_outside_radius: boolean;
  leave_type: string | null;
  leave_reason: string | null;
  check_in_photo_id: string | null;
  check_out_photo_id: string | null;
  attendance_note: string | null;
};

type MissedCheckoutInfo = {
  work_date: string;
  check_in_at: string;
  allow_checkout_outside_radius: boolean;
  location: {
    alamat: string;
    latitude: string;
    longitude: string;
    radius_meters: number;
  };
};

type PresensiOverview = {
  month: string;
  today_date: string;
  today: {
    work_date: string;
    status: string;
    is_open_today: boolean;
    check_in_window_open?: boolean;
    check_in_window_status?: 'open' | 'not_open' | 'closed';
    active_shift: ShiftInfo | null;
    check_in_at: string | null;
    check_out_at: string | null;
    is_late: boolean;
    late_minutes: number;
    late_seconds?: number;
    late_duration_label?: string;
    late_duration_compact_label?: string;
    late_reason: string | null;
    checkout_outside_radius: boolean;
    leave_type: string | null;
    leave_reason: string | null;
    check_in_photo_id: string | null;
    check_out_photo_id: string | null;
  };
  missedCheckout: MissedCheckoutInfo | null;
  summary: {
    hadir: number;
    izin: number;
    tidakHadir: number;
    belumPresensi: number;
    totalTerjadwal: number;
  };
  history: HistoryItem[];
};

const PRESENSI_ANIMATION_DURATION = 0.55;

function formatLongDate(isoDate: string): string {
  const date = new Date(`${isoDate}T00:00:00+07:00`);
  if (Number.isNaN(date.getTime())) return isoDate;
  return new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Jakarta' }).format(date);
}

function formatTableTime(timestamp: string | null): string {
  if (!timestamp) return '-';
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return '-';
  return new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta' }).format(date);
}

function formatDate(isoDate: string): string {
  const date = new Date(`${isoDate}T00:00:00+07:00`);
  if (Number.isNaN(date.getTime())) return isoDate;
  return new Intl.DateTimeFormat('id-ID', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Jakarta' }).format(date);
}

function formatClock(timestamp: string | null): string {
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

function resolveDisplayHistoryStatus(item: HistoryItem): string {
  if (item.status === 'Hadir' && item.is_late) return 'Hadir (Telat)';
  if (item.status === 'Izin' && item.leave_type) return item.leave_type;
  return item.status;
}

function statusTextClass(status: string, isLate = false): string {
  if (status === 'Hadir' && !isLate) return styles.statusTextOk;
  if (status === 'Hadir (Telat)' || (status === 'Hadir' && isLate) || status === 'Izin') return styles.statusTextWarn;
  if (status === 'Belum Presensi' || status === 'Belum Presensi Pulang') return styles.statusTextNavy;
  if (status === 'Tidak Hadir') return styles.statusTextAlert;
  return styles.statusTextMuted;
}

function statusPillClass(status: string, isLate = false): string {
  if (status === 'Hadir' && !isLate) return styles.toneOk;
  if (status === 'Hadir (Telat)' || (status === 'Hadir' && isLate) || status === 'Izin') return styles.toneWarn;
  if (status === 'Tidak Hadir') return styles.toneAlert;
  if (status === 'Belum Presensi' || status === 'Belum Presensi Pulang') return styles.tonePending;
  return styles.toneOff;
}

type CameraStageConfig = {
  tone: 'default' | 'success' | 'warning' | 'danger' | 'muted';
  statusTag: string;
  headline: string;
  subtitle: string;
  mode: 'navigate' | 'static';
  ctaLabel?: string;
  footerMeta?: string;
};

function resolveCameraStageConfig(data: PresensiOverview, nowMs: number): CameraStageConfig {
  const shift = data.today.active_shift;
  const shiftMeta = shift
    ? `Shift ${shift.nama_shift} · ${shift.start_shift.slice(0, 5)}–${shift.end_shift.slice(0, 5)} WIB`
    : 'Belum ada shift aktif';
  const checkoutTime = shift?.end_shift
    ? `${shift.end_shift.slice(0, 5)} WIB`
    : 'jam pulang shift';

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

function stageTagToneClass(tone: CameraStageConfig['tone']): string {
  if (tone === 'success') return styles.stageTagSuccess;
  if (tone === 'warning') return styles.stageTagWarning;
  if (tone === 'danger') return styles.stageTagDanger;
  if (tone === 'muted') return styles.stageTagMuted;
  return styles.stageTagDefault;
}

function Icon({ name }: { name: 'in' | 'out' | 'count' | 'photo' | 'camera' }) {
  if (name === 'camera') {
    return (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3Z" />
        <circle cx="12" cy="13" r="3.5" />
      </svg>
    );
  }
  if (name === 'photo') {
    return (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <rect x="3" y="5" width="18" height="14" rx="2" />
        <circle cx="8.5" cy="10" r="1.4" />
        <path d="m21 15-4.5-4.5L7 19" />
      </svg>
    );
  }
  const paths: Record<'in' | 'out' | 'count', string> = {
    in: 'M12 6v6l4 2M21 12a9 9 0 1 1-18 0a9 9 0 0 1 18 0Z',
    out: 'M12 6v6l4 2M21 12a9 9 0 1 1-18 0a9 9 0 0 1 18 0Z',
    count: 'M8 2v4m8-4v4M3 10h18M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z',
  };
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={paths[name]} />
    </svg>
  );
}

export default function PesertaPresensiPage() {
  const [month, setMonth] = useState(getCurrentJakartaMonth);
  const [statusFilter, setStatusFilter] = useState('all');
  const [data, setData] = useState<PresensiOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [feedbackNotice, setFeedbackNotice] = useState<PresensiFeedbackNotice | null>(null);
  const [previewPhotoUrl, setPreviewPhotoUrl] = useState<{ title: string; url: string } | null>(null);
  const historyTableRef = useRef<HTMLTableElement>(null);
  const pageRef = useRef<HTMLDivElement | null>(null);
  const modalRef = useRef<HTMLDivElement | null>(null);
  const hasPlayedEntranceRef = useRef(false);
  const previousHistoryKeyRef = useRef('');
  const previousLoadedMonthRef = useRef('');

  useEffect(() => {
    const flash = consumePresensiFeedbackFlash();
    if (flash) {
      setFeedbackNotice(flash);
    }
  }, []);

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!previewPhotoUrl) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setPreviewPhotoUrl(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [previewPhotoUrl]);

  const loadOverview = useCallback(async (targetMonth: string) => {
    setLoading(true);
    setError('');
    try {
      const response = await fetch(`/api/peserta/presensi?month=${encodeURIComponent(targetMonth)}`, {
        credentials: 'include',
        cache: 'no-store',
      });
      const json = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(typeof json.message === 'string' ? json.message : 'Data presensi gagal dimuat.');
      }
      setData(json as PresensiOverview);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Data presensi gagal dimuat.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadOverview(month);
  }, [loadOverview, month]);

  const visibleHistory = useMemo(() => {
    const rows = data?.history ?? [];
    if (statusFilter === 'all') return rows;
    if (statusFilter === 'Hadir (Telat)') {
      return rows.filter((item) => item.status === 'Hadir (Telat)' || Boolean(item.is_late));
    }
    if (statusFilter === 'Hadir') {
      return rows.filter((item) => item.status === 'Hadir' && !item.is_late);
    }
    return rows.filter((item) => item.status === statusFilter);
  }, [data?.history, statusFilter]);

  const historyScrollStyle = useTableMaxRowsStyle(
    historyTableRef,
    visibleHistory.length,
    '--history-max-height',
    5,
    loading,
  );

  const cameraStageConfig = useMemo(
    () => (data ? resolveCameraStageConfig(data, nowMs) : null),
    [data, nowMs],
  );

  const activeShift = data?.today.active_shift ?? null;
  const todayStatusLabel = data
    ? data.today.status === 'Hadir' && data.today.is_late
      ? 'Hadir (Telat)'
      : data.today.status
    : '';
  const hasInitialContent = !(loading && !data);
  const historyContentKey = loading ? `loading:${month}` : `ready:${month}:${statusFilter}`;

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
          { opacity: 1, y: 0, duration: PRESENSI_ANIMATION_DURATION, ease: 'power3.out', clearProps: 'transform,opacity' },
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
      const shiftPillEl = root.querySelector<HTMLElement>('[data-gsap-shift-pill]');
      const metricEls = root.querySelectorAll<HTMLElement>('[data-gsap-metric]');
      const todayCardEl = root.querySelector<HTMLElement>('[data-gsap-today-card]');
      const todayPanels = root.querySelectorAll<HTMLElement>('[data-gsap-today-panel]');
      const historyCardEl = root.querySelector<HTMLElement>('[data-gsap-history-card]');

      const tl = gsap.timeline({
        defaults: { duration: PRESENSI_ANIMATION_DURATION, ease: 'power3.out' },
        onComplete: () => {
          hasPlayedEntranceRef.current = true;
        },
      });

      if (shiftPillEl) {
        tl.fromTo(
          shiftPillEl,
          { opacity: 0, y: 10 },
          { opacity: 1, y: 0, duration: PRESENSI_ANIMATION_DURATION, clearProps: 'transform,opacity' },
          0,
        );
      }

      if (metricEls.length > 0) {
        tl.fromTo(
          metricEls,
          { opacity: 0, y: 14 },
          { opacity: 1, y: 0, duration: PRESENSI_ANIMATION_DURATION, stagger: 0.06, clearProps: 'transform,opacity' },
          0.06,
        );
      }

      if (todayCardEl) {
        tl.fromTo(
          todayCardEl,
          { opacity: 0, y: 16 },
          { opacity: 1, y: 0, duration: PRESENSI_ANIMATION_DURATION, clearProps: 'transform,opacity' },
          0.14,
        );
      }

      if (todayPanels.length > 0) {
        tl.fromTo(
          todayPanels,
          { opacity: 0, y: 12 },
          { opacity: 1, y: 0, duration: PRESENSI_ANIMATION_DURATION, stagger: 0.08, clearProps: 'transform,opacity' },
          0.2,
        );
      }

      if (historyCardEl) {
        tl.fromTo(
          historyCardEl,
          { opacity: 0, y: 16 },
          { opacity: 1, y: 0, duration: PRESENSI_ANIMATION_DURATION, clearProps: 'transform,opacity' },
          0.22,
        );
      }
    }, root);

    return () => ctx.revert();
  }, [hasInitialContent]);

  // Smooth GSAP transition when changing month or status filter in Riwayat Kehadiran
  useLayoutEffect(() => {
    const root = pageRef.current;
    if (!root || !hasInitialContent) return undefined;

    if (!previousHistoryKeyRef.current || previousHistoryKeyRef.current === historyContentKey) {
      previousHistoryKeyRef.current = historyContentKey;
      if (!loading && data?.month) previousLoadedMonthRef.current = data.month;
      return undefined;
    }

    previousHistoryKeyRef.current = historyContentKey;

    if (!hasPlayedEntranceRef.current) {
      if (!loading && data?.month) previousLoadedMonthRef.current = data.month;
      return undefined;
    }

    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      if (!loading && data?.month) previousLoadedMonthRef.current = data.month;
      return undefined;
    }

    const monthChanged = !loading && Boolean(data?.month) && previousLoadedMonthRef.current !== data?.month;
    if (!loading && data?.month) previousLoadedMonthRef.current = data.month;

    const ctx = gsap.context(() => {
      const historyBodyEl = root.querySelector<HTMLElement>('[data-gsap-history-body]');
      const totalHadirEl = root.querySelector<HTMLElement>('[data-gsap-total-hadir]');

      if (historyBodyEl) {
        gsap.fromTo(
          historyBodyEl,
          { opacity: 0.35, y: 12 },
          { opacity: 1, y: 0, duration: PRESENSI_ANIMATION_DURATION, ease: 'power3.out', overwrite: 'auto', clearProps: 'transform,opacity' },
        );
      }

      if (monthChanged && totalHadirEl) {
        gsap.fromTo(
          totalHadirEl,
          { opacity: 0.4, y: 6 },
          { opacity: 1, y: 0, duration: PRESENSI_ANIMATION_DURATION, ease: 'power3.out', overwrite: 'auto', clearProps: 'transform,opacity' },
        );
      }
    }, root);

    return () => ctx.revert();
  }, [historyContentKey, hasInitialContent, loading, data?.month]);

  // Subtle GSAP entrance for photo evidence preview modal
  useLayoutEffect(() => {
    const backdropEl = modalRef.current;
    if (!previewPhotoUrl || !backdropEl) return undefined;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;

    const ctx = gsap.context(() => {
      const dialogEl = backdropEl.querySelector<HTMLElement>('[data-gsap-modal-card]');
      gsap.fromTo(
        backdropEl,
        { opacity: 0 },
        { opacity: 1, duration: 0.22, ease: 'power2.out', clearProps: 'opacity' },
      );
      if (dialogEl) {
        gsap.fromTo(
          dialogEl,
          { opacity: 0, y: 12, scale: 0.96 },
          { opacity: 1, y: 0, scale: 1, duration: 0.32, ease: 'power3.out', clearProps: 'transform,opacity' },
        );
      }
    }, backdropEl);

    return () => ctx.revert();
  }, [previewPhotoUrl]);

  return (
    <UsersPageShell role="peserta" eyebrow="PESERTA" title="Presensi" description="Ambil foto bukti, deteksi lokasi, dan pantau riwayat kehadiran Anda.">
      <div ref={pageRef} className={styles.page}>
        <section className={styles.intro} data-gsap-intro>
          <div className={styles.introCopy}>
            <h1 className={styles.introTitle}>Presensi Saya</h1>
          </div>
          {data && (
            <span
              data-gsap-shift-pill
              className={`${styles.shiftPill} ${
                !activeShift
                  ? styles.shiftInactive
                  : data.today.is_open_today
                    ? styles.shiftOpen
                    : styles.shiftClosed
              }`}
            >
              {!activeShift
                ? 'Shift Non Aktif'
                : data.today.is_open_today
                  ? `${activeShift.nama_shift} · ${activeShift.start_shift.slice(0, 5)}–${activeShift.end_shift.slice(0, 5)} WIB`
                  : 'Di luar jadwal hari ini'}
            </span>
          )}
        </section>

        {loading && !data ? (
          <div className={styles.loadingShell} role="status" aria-live="polite" aria-busy="true">
            <div className={styles.loadingBanner}>
              <span className={styles.loadingSpinner} aria-hidden="true" />
              <div className={styles.loadingCopy}>
                <strong>Memuat data presensi...</strong>
                <span>Menyiapkan status kehadiran hari ini dan daftar riwayat bulanan Anda.</span>
              </div>
            </div>

            <div className={styles.metrics} aria-hidden="true">
              {[0, 1, 2].map((item) => (
                <div className={`${styles.metric} ${styles.skeletonMetric}`} key={item}>
                  <span className={`${styles.skeletonBox} ${styles.skeletonIcon}`} />
                  <div className={styles.skeletonMetricBody}>
                    <span className={`${styles.skeletonBox} ${styles.skeletonLineSm}`} />
                    <span className={`${styles.skeletonBox} ${styles.skeletonLineLg}`} />
                  </div>
                </div>
              ))}
            </div>

            <div className={styles.card} aria-hidden="true">
              <div className={styles.skeletonHeaderRow}>
                <span className={`${styles.skeletonBox} ${styles.skeletonTitle}`} />
                <span className={`${styles.skeletonBox} ${styles.skeletonPill}`} />
              </div>
              <div className={styles.todayGrid}>
                <span className={`${styles.skeletonBox} ${styles.skeletonPanelLg}`} />
                <span className={`${styles.skeletonBox} ${styles.skeletonPanelMd}`} />
              </div>
            </div>

            <div className={styles.card} aria-hidden="true">
              <div className={styles.skeletonHeaderRow}>
                <span className={`${styles.skeletonBox} ${styles.skeletonTitle}`} />
                <span className={`${styles.skeletonBox} ${styles.skeletonControl}`} />
              </div>
              <span className={`${styles.skeletonBox} ${styles.skeletonTable}`} />
            </div>
          </div>
        ) : (
          <>
            <section className={styles.metrics} aria-label="Ringkasan presensi hari ini">
              <article className={styles.metric} data-gsap-metric>
                <span className={`${styles.metricIcon} ${styles.toneIn}`}><Icon name="in" /></span>
                <div className={styles.metricBody}>
                  <span className={styles.metricLabel}>Masuk hari ini</span>
                  <strong className={`${styles.metricValue} ${!data?.today.check_in_at ? styles.metricValueMuted : ''}`}>
                    {data?.today.check_in_at ? `${formatTableTime(data.today.check_in_at)} WIB` : 'Belum'}
                  </strong>
                </div>
              </article>
              <article className={styles.metric} data-gsap-metric>
                <span className={`${styles.metricIcon} ${styles.toneOut}`}><Icon name="out" /></span>
                <div className={styles.metricBody}>
                  <span className={styles.metricLabel}>Pulang hari ini</span>
                  <strong className={`${styles.metricValue} ${!data?.today.check_out_at ? styles.metricValueMuted : ''}`}>
                    {data?.today.check_out_at ? `${formatTableTime(data.today.check_out_at)} WIB` : 'Belum'}
                  </strong>
                </div>
              </article>
              <article className={styles.metric} data-gsap-metric>
                <span className={`${styles.metricIcon} ${styles.tonePresent}`}><Icon name="count" /></span>
                <div className={styles.metricBody}>
                  <span className={styles.metricLabel}>Total hadir bulan ini</span>
                  <strong className={styles.metricValue} data-gsap-total-hadir>{data?.summary.hadir ?? 0}</strong>
                </div>
              </article>
            </section>

            {error && <p className={styles.feedbackError} role="alert">{error}</p>}

            {data && cameraStageConfig && (
              <section className={styles.card} aria-label="Presensi hari ini" data-gsap-today-card>
                <div className={styles.cardHeading}>
                  <h2 className={styles.cardTitle}>Presensi Hari Ini</h2>
                  <span className={`${styles.statusPill} ${statusPillClass(todayStatusLabel, data.today.is_late)}`}>
                    {todayStatusLabel}
                  </span>
                </div>

                <div className={styles.todayGrid}>
                  <div className={styles.cameraPanel} role="status" data-gsap-today-panel>
                    <div className={styles.cameraPanelMain}>
                      <span className={`${styles.stageTag} ${stageTagToneClass(cameraStageConfig.tone)}`}>
                        <span className={styles.stageTagDot} aria-hidden="true" />
                        {cameraStageConfig.statusTag}
                      </span>
                      <h3 className={styles.cameraHeadline}>{cameraStageConfig.headline}</h3>
                      <p className={styles.cameraSubtitle}>{cameraStageConfig.subtitle}</p>
                    </div>

                    <div className={styles.cameraPanelFooter}>
                      {cameraStageConfig.mode === 'navigate' && (
                        <a
                          className={`${styles.cameraActionButton} ${
                            cameraStageConfig.tone === 'warning' ? styles.cameraActionButtonWarn : ''
                          }`}
                          href="/peserta/kamera-presensi"
                        >
                          <Icon name="camera" />
                          <span>{cameraStageConfig.ctaLabel ?? 'Buka Kamera Presensi'}</span>
                        </a>
                      )}
                      {cameraStageConfig.footerMeta && (
                        <span className={styles.cameraFooterMeta}>{cameraStageConfig.footerMeta}</span>
                      )}
                    </div>
                  </div>

                  <div className={styles.todaySummaryPanel} data-gsap-today-panel>
                    <dl className={styles.todayClockGrid}>
                      <div className={styles.todayClockCell}>
                        <dt>Jam masuk</dt>
                        <dd>{formatClock(data.today.check_in_at)}</dd>
                      </div>
                      <div className={styles.todayClockCell}>
                        <dt>Jam pulang</dt>
                        <dd>{formatClock(data.today.check_out_at)}</dd>
                      </div>
                    </dl>

                    <div className={styles.todayNoteBlock}>
                      <span className={styles.todayNoteLabel}>Catatan sesi</span>
                      <p className={styles.todayNoteValue}>
                        {data.today.is_late
                          ? `Terlambat ${data.today.late_duration_label ?? formatLateDurationHms(data.today.late_seconds, data.today.late_minutes)}${data.today.late_reason ? ` · ${data.today.late_reason}` : ''}`
                          : data.today.leave_reason
                            ? `${data.today.leave_type ?? 'Izin'}: ${data.today.leave_reason}`
                            : data.today.checkout_outside_radius
                              ? 'Presensi pulang dari luar area kantor diizinkan oleh kebijakan shift.'
                              : activeShift
                                ? `Shift ${activeShift.nama_shift} (${activeShift.start_shift.slice(0, 5)}–${activeShift.end_shift.slice(0, 5)} WIB).`
                                : 'Belum ada jadwal shift aktif hari ini.'}
                      </p>
                    </div>

                    {(data.today.check_in_photo_id || data.today.check_out_photo_id) && (
                      <div className={styles.photoButtons}>
                        {data.today.check_in_photo_id && (
                          <button
                            type="button"
                            className={styles.photoLinkButton}
                            onClick={() => setPreviewPhotoUrl({
                              title: 'Bukti Foto Masuk Hari Ini',
                              url: `/api/peserta/presensi/photos/${data.today.check_in_photo_id}`,
                            })}
                          >
                            <Icon name="photo" />
                            <span>Foto masuk</span>
                          </button>
                        )}
                        {data.today.check_out_photo_id && (
                          <button
                            type="button"
                            className={styles.photoLinkButton}
                            onClick={() => setPreviewPhotoUrl({
                              title: 'Bukti Foto Pulang Hari Ini',
                              url: `/api/peserta/presensi/photos/${data.today.check_out_photo_id}`,
                            })}
                          >
                            <Icon name="photo" />
                            <span>Foto pulang</span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </section>
            )}

            <section className={styles.card} aria-label="Riwayat kehadiran peserta" data-gsap-history-card>
              <div className={styles.cardHeading}>
                <h2 className={styles.cardTitle}>Riwayat Kehadiran</h2>

                <div className={styles.toolbar}>
                  <div className={styles.statusSelectWrap}>
                    <select
                      aria-label="Filter status riwayat"
                      className={styles.statusSelect}
                      value={statusFilter}
                      onChange={(event) => setStatusFilter(event.target.value)}
                    >
                      <option value="all">Semua status</option>
                      <option value="Hadir">Hadir</option>
                      <option value="Hadir (Telat)">Hadir (Telat)</option>
                      <option value="Izin">Izin</option>
                      <option value="Tidak Hadir">Tidak Hadir</option>
                      <option value="Belum Presensi">Belum Presensi</option>
                      <option value="Belum Presensi Pulang">Belum Presensi Pulang</option>
                    </select>
                    <svg
                      width="14"
                      height="14"
                      className={styles.statusSelectChevron}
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
                  </div>

                  <div className={styles.monthControlWrap}>
                    <MonthNavigatorField month={month} disabled={loading} showLabel={false} comfortable onChange={setMonth} />
                  </div>
                </div>
              </div>

              <div className={styles.historyBodyWrap} data-gsap-history-body>
              <BlueScrollArea className={styles.tableWrap} style={historyScrollStyle}>
                <table ref={historyTableRef} className={styles.table}>
                  <thead>
                    <tr>
                      <th>Tanggal</th>
                      <th>Masuk</th>
                      <th>Pulang</th>
                      <th>Status</th>
                      <th>Bukti Foto</th>
                    </tr>
                  </thead>
                  <tbody>
                    {loading ? (
                      <tr>
                        <td colSpan={5} className={styles.emptyCell}>Memuat riwayat kehadiran...</td>
                      </tr>
                    ) : visibleHistory.length ? (
                      visibleHistory.map((item) => (
                        <tr key={item.work_date}>
                          <td>
                            <strong>{formatLongDate(item.work_date)}</strong>
                            <small className={styles.shiftSub}>{item.shift_name}</small>
                          </td>
                          <td className={styles.timeCell}>
                            <strong>{formatTableTime(item.check_in_at)}</strong>
                            {item.is_late && (
                              <small className={styles.lateMeta}>
                                Telat {item.late_duration_compact_label ?? formatLateDurationHms(item.late_seconds, item.late_minutes)}
                              </small>
                            )}
                          </td>
                          <td className={styles.timeCell}>
                            <strong>{formatTableTime(item.check_out_at)}</strong>
                            {item.checkout_outside_radius && <small>Luar radius</small>}
                          </td>
                          <td>
                            <span className={`${styles.statusText} ${statusTextClass(item.status, item.is_late)}`}>
                              {resolveDisplayHistoryStatus(item)}
                            </span>
                            {item.late_reason && <small>{item.late_reason}</small>}
                            {item.leave_reason && <small>{item.leave_type}: {item.leave_reason}</small>}
                            {item.attendance_note && <small>{item.attendance_note}</small>}
                          </td>
                          <td>
                            <div className={styles.photoButtons}>
                              {item.check_in_photo_id && (
                                <button
                                  type="button"
                                  className={styles.photoThumbButton}
                                  aria-label={`Lihat bukti foto masuk ${formatLongDate(item.work_date)}`}
                                  title="Lihat foto masuk"
                                  onClick={() => setPreviewPhotoUrl({
                                    title: `Foto Masuk (${formatDate(item.work_date)})`,
                                    url: `/api/peserta/presensi/photos/${item.check_in_photo_id}`,
                                  })}
                                >
                                  <Icon name="photo" />
                                  <span className={styles.photoThumbLabel}>Masuk</span>
                                </button>
                              )}
                              {item.check_out_photo_id && (
                                <button
                                  type="button"
                                  className={styles.photoThumbButton}
                                  aria-label={`Lihat bukti foto pulang ${formatLongDate(item.work_date)}`}
                                  title="Lihat foto pulang"
                                  onClick={() => setPreviewPhotoUrl({
                                    title: `Foto Pulang (${formatDate(item.work_date)})`,
                                    url: `/api/peserta/presensi/photos/${item.check_out_photo_id}`,
                                  })}
                                >
                                  <Icon name="photo" />
                                  <span className={styles.photoThumbLabel}>Pulang</span>
                                </button>
                              )}
                              {!item.check_in_photo_id && !item.check_out_photo_id && <span>-</span>}
                            </div>
                          </td>
                        </tr>
                      ))
                    ) : (
                      <tr>
                        <td colSpan={5} className={styles.emptyCell}>
                          {data?.history.length ? 'Tidak ada catatan sesuai filter status.' : 'Belum ada catatan kehadiran pada bulan ini.'}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </BlueScrollArea>
              </div>
            </section>
          </>
        )}
      </div>

      {previewPhotoUrl && (
        <div
          ref={modalRef}
          className={styles.modalBackdrop}
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setPreviewPhotoUrl(null);
          }}
        >
          <section className={styles.modalCard} role="dialog" aria-modal="true" aria-labelledby="photo-preview-title" data-gsap-modal-card>
            <div className={styles.modalHeader}>
              <h3 id="photo-preview-title">{previewPhotoUrl.title}</h3>
              <button
                type="button"
                className={styles.modalCloseButton}
                onClick={() => setPreviewPhotoUrl(null)}
                aria-label="Tutup pratinjau foto"
              >
                ×
              </button>
            </div>
            <img className={styles.modalImage} src={previewPhotoUrl.url} alt={previewPhotoUrl.title} />
          </section>
        </div>
      )}
      {feedbackNotice && (
        <PresensiFeedback
          title={feedbackNotice.title}
          kicker={feedbackNotice.kicker}
          message={feedbackNotice.message}
          detail={feedbackNotice.detail}
          onClose={() => setFeedbackNotice(null)}
        />
      )}
    </UsersPageShell>
  );
}
