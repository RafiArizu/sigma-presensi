import { useCallback, useEffect, useMemo, useState } from 'react';
import UsersPageShell from '../../../components/usersPageShell';
import AttendanceCameraCapture, {
  formatWibClock,
  type AttendanceCameraActionMode,
  type AttendanceCameraPayload,
} from '../../../components/AttendanceCameraCapture';
import { savePresensiFeedbackFlash } from '../../../components/PresensiFeedback';
import logoIcon from '../../../assets/icons/logo-sementara.svg';
import styles from '../../../styles/KameraPresensiPage.module.css';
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
  location_latitude?: string;
  location_longitude?: string;
};

type MissedCheckoutInfo = {
  work_date: string;
  check_in_at: string;
  allow_checkout_outside_radius: boolean;
  location: {
    id: string;
    alamat: string;
    latitude: string;
    longitude: string;
    radius_meters: number;
  };
};

type PresensiOverviewResponse = {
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
  };
  missedCheckout?: MissedCheckoutInfo | null;
};

function currentJakartaMonth(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date()).slice(0, 7);
}

function navigateToPresensi() {
  window.history.pushState({}, '', '/peserta/presensi');
  window.dispatchEvent(new PopStateEvent('popstate'));
  window.scrollTo({ top: 0, behavior: 'auto' });
}

function BackIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="m15 18-6-6 6-6" />
    </svg>
  );
}

export default function PesertaKameraPresensiPage() {
  const [data, setData] = useState<PresensiOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const loadTodayStatus = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const response = await fetch(`/api/peserta/presensi?month=${encodeURIComponent(currentJakartaMonth())}`, {
        credentials: 'include',
        cache: 'no-store',
      });
      const json = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(typeof json.message === 'string' ? json.message : 'Status presensi gagal dimuat.');
      }
      setData(json as PresensiOverviewResponse);
    } catch (reason) {
      setLoadError(reason instanceof Error ? reason.message : 'Status presensi gagal dimuat.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadTodayStatus();
  }, [loadTodayStatus]);

  const actionMode: AttendanceCameraActionMode | null = useMemo(() => {
    if (!data) return null;
    if (data.missedCheckout) return 'missed_checkout';
    if (data.today.status === 'Belum Presensi' && data.today.is_open_today && data.today.check_in_window_open !== false) {
      return 'check_in';
    }
    if (data.today.status === 'Belum Presensi Pulang') return 'check_out';
    return null;
  }, [data]);

  const handleSubmit = useCallback(async (payload: AttendanceCameraPayload) => {
    if (!actionMode || !data) return;
    const isMissedCheckout = actionMode === 'missed_checkout';
    const endpoint = isMissedCheckout
      ? '/api/peserta/missed-checkout'
      : actionMode === 'check_in'
        ? '/api/peserta/presensi/check-in'
        : '/api/peserta/presensi/check-out';

    const payloadBody = isMissedCheckout
      ? {
          workDate: data.missedCheckout?.work_date,
          photoDataUrl: payload.photoDataUrl,
          capturedAt: payload.capturedAt,
          latitude: payload.latitude,
          longitude: payload.longitude,
          accuracyMeters: payload.accuracyMeters,
        }
      : {
          photoDataUrl: payload.photoDataUrl,
          capturedAt: payload.capturedAt,
          latitude: payload.latitude,
          longitude: payload.longitude,
          accuracyMeters: payload.accuracyMeters,
          lateReason: payload.lateReason,
          idempotencyKey: payload.idempotencyKey,
        };

    const response = await fetch(endpoint, {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        ...(isMissedCheckout ? {} : { 'Idempotency-Key': payload.idempotencyKey }),
      },
      body: JSON.stringify(payloadBody),
    });
    const json = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw Object.assign(
        new Error(typeof json.message === 'string' ? json.message : 'Presensi gagal disimpan.'),
        { code: typeof json.code === 'string' ? json.code : undefined },
      );
    }

    const attendance = json?.attendance as {
      occurred_at?: string;
      check_out_at?: string;
      work_date?: string;
      is_late?: boolean;
      late_minutes?: number;
      late_seconds?: number;
      late_duration_label?: string;
      checkout_outside_radius?: boolean;
    } | undefined;
    const recordedClock = attendance?.occurred_at
      ? formatWibClock(new Date(attendance.occurred_at))
      : attendance?.check_out_at
        ? formatWibClock(new Date(attendance.check_out_at))
        : formatWibClock(new Date());
    const statusDetail = actionMode === 'check_in'
      ? attendance?.is_late
        ? `${recordedClock} · Hadir (Telat ${attendance.late_duration_label ?? formatLateDurationHms(attendance.late_seconds, attendance.late_minutes)})`
        : `${recordedClock} · Dalam Area Presensi`
      : attendance?.checkout_outside_radius
        ? `${recordedClock} · Pulang Di Luar Area`
        : `${recordedClock} · Dalam Area Kantor`;

    savePresensiFeedbackFlash({
      title: 'Presensi Berhasil',
      kicker: isMissedCheckout
        ? 'PULANG SUSULAN H+1'
        : actionMode === 'check_in'
          ? 'PRESENSI MASUK'
          : 'PRESENSI PULANG',
      message: isMissedCheckout
        ? `Presensi pulang susulan untuk ${attendance?.work_date ?? data.missedCheckout?.work_date ?? ''} berhasil tercatat.`
        : actionMode === 'check_in'
          ? 'Presensi masuk Anda hari ini telah tercatat pada sistem SIGMA.'
          : 'Presensi pulang Anda hari ini telah tercatat pada sistem SIGMA.',
      detail: statusDetail,
    });

    navigateToPresensi();
  }, [actionMode, data]);

  const pageModeLabel = actionMode === 'missed_checkout'
    ? 'Presensi Pulang Susulan (H+1)'
    : actionMode === 'check_out'
      ? 'Presensi Pulang'
      : 'Presensi Masuk';

  return (
    <UsersPageShell
      role="peserta"
      eyebrow="PESERTA"
      title={pageModeLabel}
      description="Ambil foto bukti presensi dengan kamera."
      immersiveMobile
    >
      <header className={styles.mobileTopBar}>
        <a className={styles.mobileBackLink} href="/peserta/presensi">
          <BackIcon />
          <span>{pageModeLabel}</span>
        </a>
        <img className={styles.mobileBrandLogo} src={logoIcon} alt="" aria-hidden="true" />
      </header>

      <div className={styles.page}>
        <div className={styles.desktopTopBar}>
          <a className={styles.backLink} href="/peserta/presensi">
            <BackIcon />
            <span>Kembali ke Presensi Saya</span>
          </a>
          <span className={styles.modePill}>
            {pageModeLabel}{data?.today.active_shift ? ` · ${data.today.active_shift.nama_shift}` : ''}
          </span>
        </div>

        {loading ? (
          <section className={styles.stateCard} role="status">
            <h2>Memuat kamera presensi...</h2>
            <p>Memeriksa jadwal shift dan status presensi hari ini.</p>
          </section>
        ) : loadError ? (
          <section className={styles.stateCard} role="alert">
            <h2>Gagal memuat status presensi</h2>
            <p>{loadError}</p>
            <button type="button" className={styles.primaryButton} onClick={() => void loadTodayStatus()}>
              Muat Ulang
            </button>
            <button type="button" className={styles.cancelButton} onClick={navigateToPresensi}>
              Batal
            </button>
          </section>
        ) : !actionMode || !data ? (
          <section className={styles.stateCard}>
            <h2>Presensi kamera tidak tersedia</h2>
            <p>
              {data?.today.status === 'Belum Presensi' && data.today.is_open_today && data.today.check_in_window_open === false
                ? data.today.check_in_window_status === 'closed'
                  ? `Presensi masuk hari ini sudah ditutup. Batas waktu presensi masuk berakhir pukul ${(data.today.active_shift?.end_shift ?? '17:00').slice(0, 5)} WIB.`
                  : `Presensi masuk belum dibuka. Jadwal presensi masuk dibuka pukul ${(data.today.active_shift?.check_in_open_time ?? data.today.active_shift?.start_shift ?? '07:00').slice(0, 5)} WIB.`
                : data?.today.status === 'Hadir' || data?.today.status === 'Hadir (Telat)'
                  ? 'Presensi masuk dan pulang hari ini sudah tercatat.'
                  : data?.today.status === 'Izin'
                    ? `Status hari ini tercatat ${data.today.status}.`
                    : 'Saat ini belum ada sesi presensi aktif yang terbuka untuk Anda.'}
            </p>
            <a className={styles.primaryButton} href="/peserta/presensi">
              Kembali ke Presensi Saya
            </a>
          </section>
        ) : (
          <AttendanceCameraCapture
            actionMode={actionMode}
            workDate={data.today.work_date}
            shift={data.today.active_shift}
            missedCheckoutLocation={
              data.missedCheckout
                ? {
                    latitude: data.missedCheckout.location.latitude,
                    longitude: data.missedCheckout.location.longitude,
                    radius_meters: data.missedCheckout.location.radius_meters,
                    allow_checkout_outside_radius: data.missedCheckout.allow_checkout_outside_radius,
                  }
                : null
            }
            onSubmit={handleSubmit}
            onCancel={navigateToPresensi}
          />
        )}
      </div>
    </UsersPageShell>
  );
}
