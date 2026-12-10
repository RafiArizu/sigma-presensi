import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import UsersPageShell from '../../../components/usersPageShell';
import { savePresensiFeedbackFlash } from '../../../components/PresensiFeedback';
import logoIcon from '../../../assets/icons/logo-sementara.svg';
import styles from '../../../styles/KameraPresensiPage.module.css';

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
    active_shift: ShiftInfo | null;
    check_in_at: string | null;
    check_out_at: string | null;
  };
  missedCheckout?: MissedCheckoutInfo | null;
};

type GeoSample = {
  latitude: number;
  longitude: number;
  accuracyMeters: number;
};

function currentJakartaMonth(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date()).slice(0, 7);
}

function formatFullJakartaDate(isoDate?: string): string {
  const date = isoDate ? new Date(`${isoDate}T00:00:00+07:00`) : new Date();
  if (Number.isNaN(date.getTime())) return isoDate ?? '-';
  return new Intl.DateTimeFormat('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'Asia/Jakarta',
  }).format(date);
}

function formatWibClock(now: Date): string {
  const hhmm = new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Jakarta',
  }).format(now);
  return `${hhmm} WIB`;
}

function navigateToPresensi() {
  window.history.pushState({}, '', '/peserta/presensi');
  window.dispatchEvent(new PopStateEvent('popstate'));
  window.scrollTo({ top: 0, behavior: 'auto' });
}

function calculateDistanceMeters(
  origin: { latitude: number; longitude: number },
  target: { latitude: number; longitude: number },
): number {
  const earthRadiusMeters = 6_371_000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(target.latitude - origin.latitude);
  const dLon = toRad(target.longitude - origin.longitude);
  const lat1 = toRad(origin.latitude);
  const lat2 = toRad(target.latitude);
  const haversine =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return earthRadiusMeters * 2 * Math.atan2(Math.sqrt(haversine), Math.sqrt(1 - haversine));
}

function Icon({ name }: { name: 'back' | 'camera' | 'flip' | 'pin' | 'checkCircle' | 'alertCircle' | 'send' }) {
  if (name === 'back') {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="m15 18-6-6 6-6" />
      </svg>
    );
  }
  if (name === 'camera') {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M4 7h3l2-2h6l2 2h3a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2Z" />
        <circle cx="12" cy="13" r="3.2" />
      </svg>
    );
  }
  if (name === 'flip') {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M4 7h3l2-2h6l2 2h3a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2Z" />
        <path d="M9.5 12.2a2.5 2.5 0 0 1 4.4-1.4l.6.7M14.5 11.8a2.5 2.5 0 0 1-4.4 1.4l-.6-.7" />
        <path d="M7 20c2.2 1.2 7.8 1.2 10 0" />
      </svg>
    );
  }
  if (name === 'pin') {
    return (
      <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <path d="M12 2.5a6.5 6.5 0 0 0-6.5 6.5c0 4.6 6.5 12.5 6.5 12.5S18.5 13.6 18.5 9A6.5 6.5 0 0 0 12 2.5Zm0 8.8a2.3 2.3 0 1 1 0-4.6 2.3 2.3 0 0 1 0 4.6Z" />
      </svg>
    );
  }
  if (name === 'checkCircle') {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle cx="12" cy="12" r="9.5" />
        <path d="m8.5 12.3 2.3 2.3 4.8-4.8" />
      </svg>
    );
  }
  if (name === 'alertCircle') {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle cx="12" cy="12" r="9.5" />
        <path d="M12 8v5" />
        <path d="M12 16.2h.01" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M3.4 20.4 21 12 3.4 3.6 3.3 10l12 2-12 2 .1 6.4Z" />
    </svg>
  );
}

export default function PesertaKameraPresensiPage() {
  const [data, setData] = useState<PresensiOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [nowClock, setNowClock] = useState(() => new Date());

  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [photoDataUrl, setPhotoDataUrl] = useState('');
  const [photoCapturedAt, setPhotoCapturedAt] = useState('');
  const [idempotencyKey, setIdempotencyKey] = useState('');

  const [geo, setGeo] = useState<GeoSample | null>(null);
  const [geoLoading, setGeoLoading] = useState(false);
  const [geoError, setGeoError] = useState('');

  const [lateReason, setLateReason] = useState('');
  const [requireLateReason, setRequireLateReason] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');

  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const pendingGeoRef = useRef<Promise<GeoSample> | null>(null);
  const lateReasonRef = useRef<HTMLTextAreaElement>(null);

  const stopCameraStream = useCallback(() => {
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) track.stop();
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
  }, []);

  useEffect(() => {
    const interval = window.setInterval(() => setNowClock(new Date()), 15_000);
    return () => window.clearInterval(interval);
  }, []);

  useEffect(() => () => stopCameraStream(), [stopCameraStream]);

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

  const actionMode: 'check_in' | 'check_out' | 'missed_checkout' | null = useMemo(() => {
    if (!data) return null;
    if (data.missedCheckout) return 'missed_checkout';
    if (data.today.status === 'Belum Presensi' && data.today.is_open_today && data.today.check_in_window_open !== false) {
      return 'check_in';
    }
    if (data.today.status === 'Belum Presensi Pulang') return 'check_out';
    return null;
  }, [data]);

  const startCamera = useCallback(async (targetFacing: 'user' | 'environment' = facingMode) => {
    setCameraError('');
    setSubmitError('');
    setPhotoDataUrl('');
    setPhotoCapturedAt('');
    setIdempotencyKey('');
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError('Browser tidak mendukung akses kamera.');
      return;
    }
    try {
      stopCameraStream();
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: targetFacing, width: { ideal: 720 }, height: { ideal: 540 } },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
      }
      setCameraActive(true);
    } catch {
      setCameraError('Izin kamera ditolak atau perangkat kamera tidak tersedia.');
    }
  }, [facingMode, stopCameraStream]);

  useEffect(() => {
    if (!actionMode || photoDataUrl) return undefined;
    let cancelled = false;

    async function initStream() {
      if (!navigator.mediaDevices?.getUserMedia) {
        if (!cancelled) setCameraError('Browser tidak mendukung akses kamera.');
        return;
      }
      try {
        stopCameraStream();
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode, width: { ideal: 720 }, height: { ideal: 540 } },
          audio: false,
        });
        if (cancelled) {
          for (const track of stream.getTracks()) track.stop();
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }
        setCameraError('');
        setCameraActive(true);
      } catch {
        if (!cancelled) setCameraError('Izin kamera ditolak atau perangkat kamera tidak tersedia.');
      }
    }

    void initStream();
    return () => {
      cancelled = true;
      stopCameraStream();
    };
  }, [actionMode, facingMode, photoDataUrl, stopCameraStream]);

  const requestGeoSample = useCallback((): Promise<GeoSample> => {
    if (pendingGeoRef.current) return pendingGeoRef.current;

    setGeoError('');
    if (!navigator.geolocation) {
      const msg = 'Browser tidak mendukung Geolocation API.';
      setGeoError(msg);
      return Promise.reject(new Error(msg));
    }

    setGeoLoading(true);
    const pending = new Promise<GeoSample>((resolve, reject) => {
      navigator.geolocation.getCurrentPosition(
        (position) => {
          const sample: GeoSample = {
            latitude: position.coords.latitude,
            longitude: position.coords.longitude,
            accuracyMeters: position.coords.accuracy,
          };
          setGeo(sample);
          setGeoLoading(false);
          pendingGeoRef.current = null;
          resolve(sample);
        },
        (geoErr) => {
          const msg = geoErr.code === geoErr.PERMISSION_DENIED
            ? 'Izin akses lokasi ditolak. Aktifkan lokasi di pengaturan browser.'
            : geoErr.code === geoErr.TIMEOUT
              ? 'Deteksi lokasi melebihi batas waktu. Coba lagi di tempat dengan sinyal GPS lebih baik.'
              : 'Gagal mendeteksi koordinat lokasi perangkat.';
          setGeoLoading(false);
          setGeoError(msg);
          pendingGeoRef.current = null;
          reject(new Error(msg));
        },
        { enableHighAccuracy: true, timeout: 15000, maximumAge: 15000 },
      );
    });

    pendingGeoRef.current = pending;
    return pending;
  }, []);

  function capturePhoto() {
    if (checkoutWindowInfo.notStarted) return;
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || video.videoWidth === 0 || video.videoHeight === 0) {
      setCameraError('Kamera belum siap. Tunggu sesaat lalu coba lagi.');
      return;
    }
    const maxWidth = 720;
    const scale = video.videoWidth > maxWidth ? maxWidth / video.videoWidth : 1;
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    const context = canvas.getContext('2d');
    if (!context) {
      setCameraError('Gagal memproses frame kamera.');
      return;
    }
    context.drawImage(video, 0, 0, canvas.width, canvas.height);
    setPhotoDataUrl(canvas.toDataURL('image/jpeg', 0.84));
    setPhotoCapturedAt(new Date().toISOString());
    setIdempotencyKey(crypto.randomUUID());
    stopCameraStream();
    void requestGeoSample().catch(() => undefined);
  }

  const estimatedLate = useMemo(() => {
    if (actionMode !== 'check_in' || !data?.today.active_shift) return false;
    const shift = data.today.active_shift;
    const normalized = shift.start_shift.length === 5 ? `${shift.start_shift}:00` : shift.start_shift.slice(0, 8);
    const deadline = new Date(`${data.today.work_date}T${normalized}+07:00`).getTime() + shift.late_tolerance_minutes * 60_000;
    return Date.now() > deadline;
  }, [actionMode, data]);

  const showLateField = Boolean(photoDataUrl) && actionMode === 'check_in' && (estimatedLate || requireLateReason);

  async function submitAttendance() {
    if (!actionMode || !photoDataUrl || checkoutWindowInfo.notStarted) return;
    setSubmitError('');

    if (showLateField && !lateReason.trim()) {
      setRequireLateReason(true);
      setSubmitError('Keterangan keterlambatan wajib diisi karena sudah melewati batas toleransi shift.');
      window.setTimeout(() => lateReasonRef.current?.focus(), 0);
      return;
    }

    const txKey = idempotencyKey || crypto.randomUUID();
    if (!idempotencyKey) setIdempotencyKey(txKey);

    setSubmitting(true);
    try {
      const activeGeo = geo ?? await requestGeoSample();
      const isMissedCheckout = actionMode === 'missed_checkout';
      const endpoint = isMissedCheckout
        ? '/api/peserta/missed-checkout'
        : actionMode === 'check_in'
          ? '/api/peserta/presensi/check-in'
          : '/api/peserta/presensi/check-out';
      const payloadBody = isMissedCheckout
        ? {
            workDate: data?.missedCheckout?.work_date,
            photoDataUrl,
            capturedAt: photoCapturedAt,
            latitude: activeGeo.latitude,
            longitude: activeGeo.longitude,
            accuracyMeters: activeGeo.accuracyMeters,
          }
        : {
            photoDataUrl,
            capturedAt: photoCapturedAt,
            latitude: activeGeo.latitude,
            longitude: activeGeo.longitude,
            accuracyMeters: activeGeo.accuracyMeters,
            lateReason: actionMode === 'check_in' && lateReason.trim() ? lateReason.trim() : undefined,
            idempotencyKey: txKey,
          };
      const response = await fetch(endpoint, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...(isMissedCheckout ? {} : { 'Idempotency-Key': txKey }),
        },
        body: JSON.stringify(payloadBody),
      });
      const json = await response.json().catch(() => ({}));
      if (!response.ok) {
        if (json.code === 'LATE_REASON_REQUIRED') {
          setRequireLateReason(true);
          window.setTimeout(() => lateReasonRef.current?.focus(), 0);
        }
        throw new Error(typeof json.message === 'string' ? json.message : 'Presensi gagal disimpan.');
      }

      const attendance = json?.attendance as {
        occurred_at?: string;
        check_out_at?: string;
        work_date?: string;
        is_late?: boolean;
        late_minutes?: number;
        late_duration_label?: string;
        within_radius?: boolean;
        checkout_outside_radius?: boolean;
      } | undefined;
      const recordedClock = attendance?.occurred_at
        ? formatWibClock(new Date(attendance.occurred_at))
        : attendance?.check_out_at
          ? formatWibClock(new Date(attendance.check_out_at))
          : formatWibClock(new Date());
      const statusDetail = actionMode === 'check_in'
        ? attendance?.is_late
          ? `${recordedClock} · Hadir (Telat ${attendance.late_duration_label ?? `${attendance.late_minutes ?? 0} menit`})`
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
          ? `Presensi pulang susulan untuk ${attendance?.work_date ?? data?.missedCheckout?.work_date ?? ''} berhasil tercatat.`
          : actionMode === 'check_in'
            ? 'Presensi masuk Anda hari ini telah tercatat pada sistem SIGMA.'
            : 'Presensi pulang Anda hari ini telah tercatat pada sistem SIGMA.',
        detail: statusDetail,
      });

      stopCameraStream();
      navigateToPresensi();
    } catch (reason) {
      setSubmitError(reason instanceof Error ? reason.message : 'Presensi gagal dikirim.');
    } finally {
      setSubmitting(false);
    }
  }

  function handleCancel() {
    stopCameraStream();
    navigateToPresensi();
  }

  const isReviewMode = Boolean(photoDataUrl);
  const pageModeLabel = actionMode === 'missed_checkout'
    ? 'Presensi Pulang Susulan (H+1)'
    : actionMode === 'check_out'
      ? 'Presensi Pulang'
      : 'Presensi Masuk';
  const shiftLabel = data?.today.active_shift?.nama_shift ?? '-';
  const checkoutWindowInfo = useMemo(() => {
    if (actionMode !== 'check_out' || !data?.today.active_shift) {
      return { notStarted: false, startTimeLabel: '' };
    }
    const endShift = data.today.active_shift.end_shift;
    const normalizedEnd = endShift.length === 5 ? `${endShift}:00` : endShift.slice(0, 8);
    const startMs = new Date(`${data.today.work_date}T${normalizedEnd}+07:00`).getTime();
    return {
      notStarted: !Number.isNaN(startMs) && nowClock.getTime() < startMs,
      startTimeLabel: normalizedEnd.slice(0, 5),
    };
  }, [actionMode, data, nowClock]);
  const locationSummary = useMemo(() => {
    if (!photoDataUrl) {
      return {
        tone: 'neutral' as const,
        headline: 'Lokasi foto diambil setelah foto diambil',
        detail: '',
        badge: '',
      };
    }
    if (geoLoading) {
      return {
        tone: 'neutral' as const,
        headline: 'Memeriksa lokasi presensi...',
        detail: 'Mengambil koordinat GPS perangkat saat ini.',
        badge: 'Memeriksa Lokasi',
      };
    }
    if (geoError || !geo) {
      return {
        tone: 'danger' as const,
        headline: 'Lokasi GPS belum terbaca',
        detail: geoError || 'Aktifkan izin lokasi untuk mengirim presensi.',
        badge: 'Lokasi Belum Terbaca',
      };
    }
    const missedLoc = actionMode === 'missed_checkout' ? data?.missedCheckout?.location : null;
    const shift = data?.today.active_shift;
    const officeLat = missedLoc
      ? Number(missedLoc.latitude)
      : shift?.location_latitude !== undefined
        ? Number(shift.location_latitude)
        : Number.NaN;
    const officeLon = missedLoc
      ? Number(missedLoc.longitude)
      : shift?.location_longitude !== undefined
        ? Number(shift.location_longitude)
        : Number.NaN;
    const radiusMeters = missedLoc
      ? Number(missedLoc.radius_meters)
      : shift
        ? Number(shift.radius_meters)
        : Number.NaN;
    if (!Number.isFinite(officeLat) || !Number.isFinite(officeLon) || !Number.isFinite(radiusMeters)) {
      return {
        tone: 'success' as const,
        headline: 'Lokasi foto tercatat',
        detail: `Koordinat perangkat tercatat (akurasi ±${Math.round(geo.accuracyMeters)} m)`,
        badge: 'Lokasi Tercatat',
      };
    }
    const distance = calculateDistanceMeters(
      { latitude: geo.latitude, longitude: geo.longitude },
      { latitude: officeLat, longitude: officeLon },
    );
    if (distance <= radiusMeters) {
      return {
        tone: 'success' as const,
        headline: 'Lokasi Di Area kantor',
        detail: 'Lokasi sudah sesuai di area kantor',
        badge: 'Dalam Area Presensi',
      };
    }
    const allowedOutside = actionMode === 'missed_checkout'
      ? Boolean(data?.missedCheckout?.allow_checkout_outside_radius)
      : actionMode === 'check_out' && Boolean(shift?.allow_checkout_outside_radius);
    return {
      tone: allowedOutside ? ('warning' as const) : ('danger' as const),
      headline: 'Lokasi Di Luar Area Kantor',
      detail: allowedOutside
        ? `Jarak ±${Math.round(distance)} m dari kantor (pulang luar kantor diizinkan)`
        : `Jarak ±${Math.round(distance)} m melebihi batas radius ${Math.round(radiusMeters)} m`,
      badge: allowedOutside ? 'Di Luar Area (Diizinkan)' : 'Di Luar Area Presensi',
    };
  }, [actionMode, data, geo, geoError, geoLoading, photoDataUrl]);

  return (
    <UsersPageShell
      role="peserta"
      eyebrow="PESERTA"
      title={pageModeLabel}
      description="Ambil foto bukti presensi dengan kamera."
      immersiveMobile
    >
      <header className={styles.mobileTopBar}>
        <a
          className={styles.mobileBackLink}
          href="/peserta/presensi"
          onClick={() => stopCameraStream()}
        >
          <Icon name="back" />
          <span>{pageModeLabel}</span>
        </a>
        <img className={styles.mobileBrandLogo} src={logoIcon} alt="" aria-hidden="true" />
      </header>

      <div className={styles.page}>
        <div className={styles.desktopTopBar}>
          <a
            className={styles.backLink}
            href="/peserta/presensi"
            onClick={() => stopCameraStream()}
          >
            <Icon name="back" />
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
            <button type="button" className={styles.cancelButton} onClick={handleCancel}>
              Batal
            </button>
          </section>
        ) : !actionMode ? (
          <section className={styles.stateCard}>
            <h2>Presensi kamera tidak tersedia</h2>
            <p>
              {data?.today.status === 'Belum Presensi' && data.today.is_open_today && data.today.check_in_window_open === false
                ? `Presensi masuk belum dibuka. Jadwal presensi masuk dibuka pukul ${(data.today.active_shift?.check_in_open_time ?? data.today.active_shift?.start_shift ?? '07:00').slice(0, 5)} WIB.`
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
          <section className={styles.workspaceCard} aria-labelledby="kamera-presensi-heading">
            <div className={styles.cameraColumn}>
              <div className={styles.viewfinderFrame}>
                {photoDataUrl ? (
                  <>
                    <span className={styles.previewBadge}>Pratinjau Foto</span>
                    <img className={styles.photoPreview} src={photoDataUrl} alt="Pratinjau foto bukti presensi" />
                  </>
                ) : (
                  <video
                    ref={videoRef}
                    className={`${styles.cameraFeed} ${facingMode === 'user' ? styles.cameraFeedMirrored : ''}`}
                    autoPlay
                    playsInline
                    muted
                    hidden={!cameraActive}
                  />
                )}

                {cameraActive && !photoDataUrl && (
                  <>
                    <div className={styles.bracketsOverlay} aria-hidden="true">
                      <span className={styles.bracketTopLeft} />
                      <span className={styles.bracketTopRight} />
                      <span className={styles.bracketBottomLeft} />
                      <span className={styles.bracketBottomRight} />
                    </div>
                    <button
                      type="button"
                      className={styles.flipButton}
                      onClick={() => setFacingMode((current) => (current === 'user' ? 'environment' : 'user'))}
                      aria-label="Ganti kamera depan atau belakang"
                      title="Ganti kamera"
                    >
                      <Icon name="flip" />
                    </button>
                  </>
                )}

                {!cameraActive && !photoDataUrl && (
                  <div className={styles.cameraFallback} role="status">
                    <Icon name="camera" />
                    <strong>{cameraError ? 'Kamera belum aktif' : 'Menyiapkan kamera...'}</strong>
                    {cameraError && (
                      <button
                        type="button"
                        className={styles.retryCameraButton}
                        onClick={() => void startCamera(facingMode)}
                      >
                        Aktifkan Kamera
                      </button>
                    )}
                  </div>
                )}

                <canvas ref={canvasRef} className={styles.hiddenCanvas} />
              </div>

              {isReviewMode && (
                <div className={styles.retakeRow}>
                  <button
                    type="button"
                    className={styles.retakeButton}
                    onClick={() => void startCamera(facingMode)}
                    disabled={submitting}
                  >
                    Ambil Ulang
                  </button>
                </div>
              )}
            </div>

            <div className={styles.panelColumn}>
              <div className={styles.intro}>
                <p className={styles.dateText}>{formatFullJakartaDate(data?.today_date)}</p>
                <h1 id="kamera-presensi-heading" className={styles.pageTitle}>
                  {isReviewMode ? 'Periksa Foto' : `Ambil Foto ${pageModeLabel}`}
                </h1>
                <p className={styles.subtitle}>
                  {isReviewMode ? 'Pastikan foto sudah jelas sebelum dikirim.' : 'Pastikan wajah terlihat jelas'}
                </p>
              </div>

              {!isReviewMode ? (
                <div className={styles.metaCard}>
                  <div className={styles.metaGrid}>
                    <div className={styles.metaCell}>
                      <span className={styles.metaLabel}>Waktu Saat ini</span>
                      <strong className={styles.metaValue}>{formatWibClock(nowClock)}</strong>
                    </div>
                    <div className={`${styles.metaCell} ${styles.metaCellWithDivider}`}>
                      <span className={styles.metaLabel}>Jadwal :</span>
                      <strong className={styles.metaValue}>{shiftLabel}</strong>
                    </div>
                  </div>
                  <div className={styles.locationRow}>
                    <span className={styles.locationIcon}>
                      <Icon name="pin" />
                    </span>
                    <span>{locationSummary.headline}</span>
                  </div>
                </div>
              ) : (
                <div className={styles.metaCard}>
                  <div className={styles.reviewTimeBlock}>
                    <span className={styles.metaLabel}>Waktu Saat ini</span>
                    <strong className={styles.metaValue}>{formatWibClock(nowClock)}</strong>
                  </div>
                  <div className={styles.reviewLocationBlock}>
                    <span className={styles.reviewSectionTitle}>Lokasi Presensi</span>
                    <div
                      className={`${styles.reviewLocationStatus} ${
                        locationSummary.tone === 'success'
                          ? styles.statusToneSuccess
                          : locationSummary.tone === 'warning'
                            ? styles.statusToneWarning
                            : locationSummary.tone === 'danger'
                              ? styles.statusToneDanger
                              : ''
                      }`}
                    >
                      <span className={styles.reviewLocationIcon}>
                        <Icon name={locationSummary.tone === 'danger' || locationSummary.tone === 'warning' ? 'alertCircle' : 'checkCircle'} />
                      </span>
                      <div className={styles.reviewLocationCopy}>
                        <strong>{locationSummary.headline}</strong>
                        {locationSummary.detail && <span>{locationSummary.detail}</span>}
                      </div>
                      {geoError && !geoLoading && (
                        <button
                          type="button"
                          className={styles.locationRetry}
                          onClick={() => void requestGeoSample().catch(() => undefined)}
                        >
                          Coba Lagi
                        </button>
                      )}
                    </div>
                    {locationSummary.badge && (
                      <span
                        className={`${styles.locationPill} ${
                          locationSummary.tone === 'success'
                            ? styles.locationPillSuccess
                            : locationSummary.tone === 'warning'
                              ? styles.locationPillWarning
                              : locationSummary.tone === 'danger'
                                ? styles.locationPillDanger
                                : styles.locationPillNeutral
                        }`}
                      >
                        {locationSummary.badge}
                      </span>
                    )}
                  </div>
                </div>
              )}

              {checkoutWindowInfo.notStarted && (
                <div className={styles.checkoutNoticeCard} role="status" aria-live="polite">
                  <span className={styles.checkoutNoticeBadge}>
                    <Icon name="alertCircle" />
                    <span>Presensi pulang belum dimulai</span>
                  </span>
                  <small className={styles.checkoutNoticeHint}>
                    Jadwal presensi pulang dimulai pukul {checkoutWindowInfo.startTimeLabel} WIB.
                  </small>
                </div>
              )}

              {(cameraError || submitError) && (
                <p className={styles.feedbackError} role="alert">{submitError || cameraError}</p>
              )}

              {showLateField && (
                <label className={styles.lateField} htmlFor="kamera-late-reason">
                  <span>Keterangan keterlambatan (wajib)</span>
                  <textarea
                    id="kamera-late-reason"
                    ref={lateReasonRef}
                    className={styles.lateTextarea}
                    rows={3}
                    maxLength={300}
                    value={lateReason}
                    onChange={(event) => setLateReason(event.target.value)}
                    placeholder="Jelaskan alasan keterlambatan presensi masuk..."
                  />
                </label>
              )}

              <div className={styles.actionFooter}>
                {!isReviewMode ? (
                  <div className={styles.actionButtons}>
                    <button
                      type="button"
                      className={styles.primaryButton}
                      onClick={capturePhoto}
                      disabled={!cameraActive || checkoutWindowInfo.notStarted}
                    >
                      <Icon name="camera" />
                      <span>Ambil Foto</span>
                    </button>
                  </div>
                ) : (
                  <div className={styles.reviewActionGroup}>
                    <p className={styles.captureHint}>Waktu presensi dicatat saat dikirim</p>
                    <button
                      type="button"
                      className={styles.primaryButton}
                      onClick={() => void submitAttendance()}
                      disabled={submitting || geoLoading || checkoutWindowInfo.notStarted}
                      aria-busy={submitting}
                    >
                      <span>{submitting ? 'Mengirim Presensi...' : 'Kirim Presensi'}</span>
                      <Icon name="send" />
                    </button>
                  </div>
                )}

                <button
                  type="button"
                  className={styles.cancelButton}
                  onClick={handleCancel}
                  disabled={submitting}
                >
                  Batal
                </button>

                {!isReviewMode && <p className={styles.footerNote}>Foto digunakan sebagai bukti presensi</p>}
              </div>
            </div>
          </section>
        )}
      </div>
    </UsersPageShell>
  );
}
