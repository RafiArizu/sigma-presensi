import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import UsersPageShell from '../../Admin/users/usersPageShell';
import BlueScrollArea from '../../../components/BlueScrollArea';
import LocationMap from '../../../components/LocationMap';
import styles from '../../../styles/PresensiPage.module.css';

type ShiftInfo = {
  shift_id: string;
  nama_shift: string;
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
    active_shift: ShiftInfo | null;
    check_in_at: string | null;
    check_out_at: string | null;
    is_late: boolean;
    late_minutes: number;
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

type GeoSample = {
  latitude: number;
  longitude: number;
  accuracyMeters: number;
};

function currentJakartaMonth(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date()).slice(0, 7);
}

function shiftMonth(month: string, delta: number): string {
  const [y, m] = month.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
}

function formatMonthTitle(month: string): string {
  const date = new Date(`${month}-01T00:00:00+07:00`);
  if (Number.isNaN(date.getTime())) return month;
  return new Intl.DateTimeFormat('id-ID', { month: 'long', year: 'numeric', timeZone: 'Asia/Jakarta' }).format(date);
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
  return `${new Intl.DateTimeFormat('id-ID', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta' }).format(date)} WIB`;
}

function calculatePreviewDistanceMeters(
  originLat: number,
  originLng: number,
  targetLat: number,
  targetLng: number,
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(targetLat - originLat);
  const dLon = toRad(targetLng - originLng);
  const a =
    Math.sin(dLat / 2) ** 2
    + Math.cos(toRad(originLat)) * Math.cos(toRad(targetLat)) * Math.sin(dLon / 2) ** 2;
  return Math.round(6_371_000 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

function statusPillClass(status: string): string {
  if (status === 'Hadir') return styles.toneOk;
  if (status === 'Hadir (Telat)' || status === 'Belum Presensi Pulang' || status === 'Izin') return styles.toneWarn;
  if (status === 'Tidak Hadir') return styles.toneAlert;
  if (status === 'Belum Presensi') return styles.tonePending;
  return styles.toneOff;
}

function Icon({ name }: { name: 'in' | 'out' | 'count' | 'camera' | 'calendar' | 'retry' | 'check' }) {
  if (name === 'camera') {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M4 7h3l2-2h6l2 2h3a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2Z" />
        <circle cx="12" cy="13" r="3.2" />
      </svg>
    );
  }
  if (name === 'retry') {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
        <polyline points="3 3 3 8 8 8" />
      </svg>
    );
  }
  const paths: Record<'in' | 'out' | 'count' | 'calendar' | 'check', string> = {
    in: 'M12 6v6l4 2M21 12a9 9 0 1 1-18 0a9 9 0 0 1 18 0Z',
    out: 'M20 6 9 17l-5-5',
    check: 'M20 6 9 17l-5-5',
    count: 'M8 2v4m8-4v4M3 10h18M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z',
    calendar: 'M8 2v4m8-4v4M3 10h18M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z',
  };
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={paths[name]} />
    </svg>
  );
}

export default function PesertaPresensiPage() {
  const [month, setMonth] = useState(currentJakartaMonth);
  const [statusFilter, setStatusFilter] = useState('all');
  const [data, setData] = useState<PresensiOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');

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
  const [missedSubmitting, setMissedSubmitting] = useState(false);
  const [previewPhotoUrl, setPreviewPhotoUrl] = useState<{ title: string; url: string } | null>(null);

  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const lateReasonRef = useRef<HTMLTextAreaElement>(null);
  const monthInputRef = useRef<HTMLInputElement>(null);
  const pendingGeoRef = useRef<Promise<GeoSample> | null>(null);
  const geoAutoAttemptedRef = useRef(false);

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

  useEffect(() => () => stopCameraStream(), [stopCameraStream]);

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

  const actionMode: 'check_in' | 'check_out' | null = useMemo(() => {
    if (!data) return null;
    if (data.today.status === 'Belum Presensi' && data.today.is_open_today) return 'check_in';
    if (data.today.status === 'Belum Presensi Pulang') return 'check_out';
    return null;
  }, [data]);

  const estimatedLate = useMemo(() => {
    if (actionMode !== 'check_in' || !data?.today.active_shift) return false;
    const shift = data.today.active_shift;
    const normalized = shift.start_shift.length === 5 ? `${shift.start_shift}:00` : shift.start_shift.slice(0, 8);
    const deadline = new Date(`${data.today.work_date}T${normalized}+07:00`).getTime() + shift.late_tolerance_minutes * 60_000;
    return Date.now() > deadline;
  }, [actionMode, data]);

  const previewDistanceMeters = useMemo(() => {
    if (!geo || !data?.today.active_shift) return null;
    return calculatePreviewDistanceMeters(
      Number(data.today.active_shift.location_latitude),
      Number(data.today.active_shift.location_longitude),
      geo.latitude,
      geo.longitude,
    );
  }, [data, geo]);

  const visibleHistory = useMemo(() => {
    const rows = data?.history ?? [];
    if (statusFilter === 'all') return rows;
    return rows.filter((item) => item.status === statusFilter);
  }, [data?.history, statusFilter]);

  async function startCamera() {
    setCameraError('');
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
        video: { facingMode: 'user', width: { ideal: 720 }, height: { ideal: 540 } },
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
  }

  function capturePhoto() {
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
  }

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

  function detectLocation() {
    void requestGeoSample().catch(() => undefined);
  }

  useEffect(() => {
    if (!actionMode || geo || geoAutoAttemptedRef.current) return;
    geoAutoAttemptedRef.current = true;
    void requestGeoSample().catch(() => undefined);
  }, [actionMode, geo, requestGeoSample]);

  async function submitAttendance() {
    if (!actionMode) return;
    setError('');
    setFeedback('');

    if (!photoDataUrl) {
      setError('Ambil foto bukti terlebih dahulu.');
      return;
    }
    if ((estimatedLate || requireLateReason) && actionMode === 'check_in' && !lateReason.trim()) {
      setRequireLateReason(true);
      setError('Keterangan keterlambatan wajib diisi karena sudah melewati batas toleransi shift.');
      window.setTimeout(() => lateReasonRef.current?.focus(), 0);
      return;
    }

    const txKey = idempotencyKey || crypto.randomUUID();
    if (!idempotencyKey) setIdempotencyKey(txKey);

    setSubmitting(true);
    try {
      const activeGeo = geo ?? await requestGeoSample();
      const endpoint = actionMode === 'check_in' ? '/api/peserta/presensi/check-in' : '/api/peserta/presensi/check-out';
      const response = await fetch(endpoint, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': txKey,
        },
        body: JSON.stringify({
          photoDataUrl,
          capturedAt: photoCapturedAt,
          latitude: activeGeo.latitude,
          longitude: activeGeo.longitude,
          accuracyMeters: activeGeo.accuracyMeters,
          lateReason: actionMode === 'check_in' && lateReason.trim() ? lateReason.trim() : undefined,
          idempotencyKey: txKey,
        }),
      });
      const json = await response.json().catch(() => ({}));
      if (!response.ok) {
        if (json.code === 'LATE_REASON_REQUIRED') {
          setRequireLateReason(true);
          window.setTimeout(() => lateReasonRef.current?.focus(), 0);
        }
        throw new Error(typeof json.message === 'string' ? json.message : 'Presensi gagal disimpan.');
      }

      setPhotoDataUrl('');
      setPhotoCapturedAt('');
      setLateReason('');
      setRequireLateReason(false);
      setIdempotencyKey('');
      setFeedback(
        actionMode === 'check_in'
          ? 'Presensi masuk berhasil dicatat.'
          : 'Presensi pulang berhasil dicatat.',
      );
      await loadOverview(month);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Presensi gagal dikirim.');
    } finally {
      setSubmitting(false);
    }
  }

  async function submitMissedCheckout() {
    if (!data?.missedCheckout) return;
    setError('');
    setFeedback('');

    const sendRequest = async (coords?: { latitude: number; longitude: number }) => {
      setMissedSubmitting(true);
      try {
        const response = await fetch('/api/peserta/missed-checkout', {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            workDate: data.missedCheckout!.work_date,
            latitude: coords?.latitude,
            longitude: coords?.longitude,
          }),
        });
        const json = await response.json().catch(() => ({}));
        if (!response.ok) {
          throw new Error(typeof json.message === 'string' ? json.message : 'Presensi pulang susulan gagal diproses.');
        }
        setFeedback(`Presensi pulang susulan untuk ${formatDate(data.missedCheckout!.work_date)} berhasil dicatat.`);
        await loadOverview(month);
      } catch (reason) {
        setError(reason instanceof Error ? reason.message : 'Presensi pulang susulan gagal diproses.');
      } finally {
        setMissedSubmitting(false);
      }
    };

    if (geo) {
      await sendRequest({ latitude: geo.latitude, longitude: geo.longitude });
      return;
    }
    if (data.missedCheckout.allow_checkout_outside_radius) {
      await sendRequest(undefined);
      return;
    }
    if (!navigator.geolocation) {
      setError('Aktifkan GPS untuk menyelesaikan presensi pulang susulan.');
      return;
    }
    setMissedSubmitting(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        void sendRequest({ latitude: position.coords.latitude, longitude: position.coords.longitude });
      },
      () => {
        setMissedSubmitting(false);
        setError('Lokasi GPS wajib aktif untuk menyelesaikan presensi pulang susulan.');
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 15000 },
    );
  }

  const activeShift = data?.today.active_shift ?? null;
  const showLateField = actionMode === 'check_in' && (estimatedLate || requireLateReason);

  return (
    <UsersPageShell role="peserta" eyebrow="PESERTA" title="Presensi" description="Ambil foto bukti, deteksi lokasi, dan pantau riwayat kehadiran Anda.">
      <div className={styles.page}>
        <section className={styles.intro}>
          <div className={styles.introCopy}>
            <h1 className={styles.introTitle}>Presensi saya</h1>
          </div>
          {data && (
            <span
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

        {data?.missedCheckout && (
          <section className={styles.missedStrip} role="status">
            <div className={styles.missedCopy}>
              <strong>Presensi pulang kemarin ({formatDate(data.missedCheckout.work_date)}) belum tercatat</strong>
              <span>Anda masih dapat menyelesaikan presensi pulang susulan sebelum batas waktu berakhir.</span>
            </div>
            <button
              type="button"
              className={styles.warningButton}
              onClick={() => void submitMissedCheckout()}
              disabled={missedSubmitting}
            >
              {missedSubmitting ? 'Memproses...' : 'Selesaikan H+1'}
            </button>
          </section>
        )}

        <section className={styles.metrics} aria-label="Ringkasan presensi saya">
          <article className={styles.metric}>
            <span className={`${styles.metricIcon} ${styles.tonePurple}`}><Icon name="in" /></span>
            <div className={styles.metricBody}>
              <span className={styles.metricLabel}>Masuk hari ini</span>
              <strong className={styles.metricValue}>{formatClock(data?.today.check_in_at ?? null)}</strong>
            </div>
          </article>
          <article className={styles.metric}>
            <span className={`${styles.metricIcon} ${styles.toneTeal}`}><Icon name="out" /></span>
            <div className={styles.metricBody}>
              <span className={styles.metricLabel}>Pulang hari ini</span>
              <strong className={styles.metricValue}>{formatClock(data?.today.check_out_at ?? null)}</strong>
            </div>
          </article>
          <article className={styles.metric}>
            <span className={`${styles.metricIcon} ${styles.toneGold}`}><Icon name="count" /></span>
            <div className={styles.metricBody}>
              <span className={styles.metricLabel}>Hadir bulan ini</span>
              <strong className={styles.metricValue}>
                {data ? `${data.summary.hadir} / ${data.summary.totalTerjadwal} hari` : '0 hari'}
              </strong>
            </div>
          </article>
        </section>

        {feedback && <p className={styles.feedbackSuccess} role="status">{feedback}</p>}
        {error && <p className={styles.feedbackError} role="alert">{error}</p>}

        {actionMode ? (
          <section className={styles.attendanceGrid} aria-label="Formulir presensi hari ini">
            <article className={styles.card}>
              <div className={styles.cardHeading}>
                <div>
                  <span className={styles.kicker}>LANGKAH 1 · KAMERA</span>
                  <h2>Foto bukti ({actionMode === 'check_in' ? 'Masuk' : 'Pulang'})</h2>
                </div>
                {actionMode === 'check_out' && data?.today.check_in_at && (
                  <span className={`${styles.statusPill} ${styles.toneOk}`}>
                    Masuk {formatClock(data.today.check_in_at)}
                  </span>
                )}
              </div>

              <div className={styles.cameraStage}>
                {photoDataUrl ? (
                  <img className={styles.photoPreview} src={photoDataUrl} alt="Pratinjau foto bukti presensi" />
                ) : (
                  <video
                    ref={videoRef}
                    className={styles.cameraFeed}
                    autoPlay
                    playsInline
                    muted
                    hidden={!cameraActive}
                  />
                )}
                {!cameraActive && !photoDataUrl && (
                  <div className={styles.cameraPlaceholder}>
                    <Icon name="camera" />
                    <strong>Kamera belum aktif</strong>
                    <span>Klik &ldquo;Buka kamera&rdquo; untuk mengambil foto bukti.</span>
                  </div>
                )}
                <canvas ref={canvasRef} className={styles.hiddenCanvas} />
              </div>

              <p className={styles.subtleCaption}>
                {photoDataUrl
                  ? 'Tekan ikon ulangi untuk foto ulang atau ikon ceklis untuk konfirmasi & mencatat presensi.'
                  : 'Foto disimpan privat sebagai bukti dokumentasi kehadiran, bukan pengenalan biometrik wajah.'}
              </p>

              {cameraError && <p className={styles.feedbackError} role="alert">{cameraError}</p>}

              <div className={styles.actionRow}>
                {!cameraActive && !photoDataUrl && (
                  <button type="button" className={styles.primaryButton} onClick={() => void startCamera()}>
                    Buka kamera
                  </button>
                )}
                {cameraActive && (
                  <>
                    <button type="button" className={styles.primaryButton} onClick={capturePhoto}>
                      Ambil foto
                    </button>
                    <button type="button" className={styles.secondaryButton} onClick={stopCameraStream}>
                      Matikan kamera
                    </button>
                  </>
                )}
                {photoDataUrl && (
                  <>
                    <button
                      type="button"
                      className={`${styles.iconActionButton} ${styles.iconButtonRetry}`}
                      onClick={() => void startCamera()}
                      disabled={submitting}
                      aria-label="Ulangi foto"
                      title="Ulangi foto"
                    >
                      <Icon name="retry" />
                    </button>
                    <button
                      type="button"
                      className={`${styles.iconActionButton} ${styles.iconButtonConfirm}`}
                      onClick={() => void submitAttendance()}
                      disabled={submitting}
                      aria-busy={submitting}
                      aria-label={submitting ? 'Memproses presensi' : 'Konfirmasi foto dan catat presensi'}
                      title={submitting ? 'Memproses presensi...' : 'Konfirmasi foto & presensi'}
                    >
                      <Icon name="check" />
                    </button>
                  </>
                )}
              </div>
            </article>

            <article className={styles.card}>
              <div className={styles.cardHeading}>
                <div>
                  <span className={styles.kicker}>LANGKAH 2 · LOKASI</span>
                  <h2>Validasi GPS &amp; jarak kantor</h2>
                </div>
              </div>

              {activeShift && (
                <div className={styles.mapWrap}>
                  <LocationMap
                    latitude={Number(activeShift.location_latitude)}
                    longitude={Number(activeShift.location_longitude)}
                    radiusMeters={Number(activeShift.radius_meters)}
                    interactive={false}
                    zoom={16}
                    onChange={() => undefined}
                  />
                </div>
              )}

              <div className={styles.geoSummary}>
                <div className={styles.geoCell}>
                  <small>Koordinat</small>
                  <strong>{geo ? `${geo.latitude.toFixed(5)}, ${geo.longitude.toFixed(5)}` : geoLoading ? 'Mendeteksi...' : 'Belum terdeteksi'}</strong>
                </div>
                <div className={styles.geoCell}>
                  <small>Akurasi GPS</small>
                  <strong>{geo ? `± ${Math.round(geo.accuracyMeters)} m` : '-'}</strong>
                </div>
                <div className={styles.geoCell}>
                  <small>Jarak kantor</small>
                  <strong>
                    {previewDistanceMeters !== null && activeShift
                      ? `${previewDistanceMeters} / ${Math.round(Number(activeShift.radius_meters))} m`
                      : activeShift
                        ? `Batas ${Math.round(Number(activeShift.radius_meters))} m`
                        : '-'}
                  </strong>
                </div>
              </div>

              {geoError && <p className={styles.feedbackError} role="alert">{geoError}</p>}

              {showLateField && (
                <label className={styles.lateField} htmlFor="peserta-late-reason">
                  <span>Keterangan keterlambatan (wajib)</span>
                  <textarea
                    id="peserta-late-reason"
                    ref={lateReasonRef}
                    className={styles.lateTextarea}
                    rows={2}
                    maxLength={300}
                    value={lateReason}
                    onChange={(event) => setLateReason(event.target.value)}
                    placeholder="Jelaskan alasan keterlambatan presensi masuk..."
                  />
                </label>
              )}

              <div className={styles.actionRow}>
                <button
                  type="button"
                  className={styles.secondaryButton}
                  onClick={detectLocation}
                  disabled={geoLoading || submitting}
                >
                  {geoLoading ? 'Mendeteksi...' : geo ? 'Perbarui lokasi' : 'Deteksi lokasi'}
                </button>
              </div>
            </article>
          </section>
        ) : data ? (
          <section className={styles.card}>
            <div className={styles.cardHeading}>
              <div>
                <span className={styles.kicker}>SESI HARI INI</span>
                <h2>Ringkasan sesi {formatDate(data.today.work_date)}</h2>
              </div>
              <span className={`${styles.statusPill} ${statusPillClass(data.today.status)}`}>
                {data.today.status}
              </span>
            </div>

            <div className={styles.receiptRow}>
              <div className={styles.receiptCopy}>
                <strong>Masuk {formatClock(data.today.check_in_at)} · Pulang {formatClock(data.today.check_out_at)}</strong>
                <span>
                  {data.today.is_late
                    ? `Terlambat ${data.today.late_minutes} menit (${data.today.late_reason ?? '-'})`
                    : data.today.leave_reason
                      ? `${data.today.leave_type ?? 'Izin'}: ${data.today.leave_reason}`
                      : data.today.checkout_outside_radius
                        ? 'Presensi pulang dari luar area kantor diizinkan oleh kebijakan shift.'
                        : 'Catatan sesi kerja hari ini tersimpan pada server.'}
                </span>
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
                      Lihat foto masuk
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
                      Lihat foto pulang
                    </button>
                  )}
                </div>
              )}
            </div>
          </section>
        ) : null}

        <section className={styles.card} aria-label="Riwayat presensi peserta">
          <div className={styles.cardHeading}>
            <div>
              <span className={styles.kicker}>RIWAYAT KEHADIRAN</span>
              <h2>Daftar presensi bulanan</h2>
            </div>

            <div className={styles.toolbar}>
              <select
                aria-label="Filter status riwayat"
                className={styles.statusSelect}
                value={statusFilter}
                onChange={(event) => setStatusFilter(event.target.value)}
              >
                <option value="all">Semua status</option>
                <option value="Hadir">Hadir</option>
                <option value="Izin">Izin</option>
                <option value="Tidak Hadir">Tidak Hadir</option>
                <option value="Belum Presensi">Belum Presensi</option>
                <option value="Belum Presensi Pulang">Belum Presensi Pulang</option>
              </select>

              <div className={styles.monthControls}>
                <div className={styles.calendarPickerAnchor}>
                  <button
                    type="button"
                    className={styles.calendarPickerButton}
                    disabled={loading}
                    aria-label="Pilih bulan dari kalender"
                    title="Pilih bulan"
                    onClick={() => {
                      const input = monthInputRef.current as (HTMLInputElement & { showPicker?: () => void }) | null;
                      if (!input) return;
                      try {
                        if (typeof input.showPicker === 'function') input.showPicker();
                        else input.click();
                      } catch {
                        input.focus();
                        input.click();
                      }
                    }}
                  >
                    <Icon name="calendar" />
                  </button>
                  <input
                    ref={monthInputRef}
                    type="month"
                    tabIndex={-1}
                    aria-hidden="true"
                    className={styles.hiddenMonthInput}
                    value={month}
                    disabled={loading}
                    onChange={(event) => {
                      if (event.target.value) setMonth(event.target.value);
                    }}
                  />
                </div>
                <button
                  type="button"
                  className={styles.monthButton}
                  onClick={() => setMonth((current) => shiftMonth(current, -1))}
                  disabled={loading}
                  aria-label="Bulan sebelumnya"
                >
                  ‹
                </button>
                <span className={styles.monthLabel}>{formatMonthTitle(month)}</span>
                <button
                  type="button"
                  className={styles.monthButton}
                  onClick={() => setMonth((current) => shiftMonth(current, 1))}
                  disabled={loading}
                  aria-label="Bulan berikutnya"
                >
                  ›
                </button>
              </div>
            </div>
          </div>

          <BlueScrollArea className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>Tanggal</th>
                  <th>Shift &amp; Lokasi</th>
                  <th>Masuk</th>
                  <th>Pulang</th>
                  <th>Status</th>
                  <th>Bukti Foto</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan={6} className={styles.emptyCell}>Memuat riwayat presensi...</td>
                  </tr>
                ) : visibleHistory.length ? (
                  visibleHistory.map((item) => (
                    <tr key={item.work_date}>
                      <td><strong>{formatDate(item.work_date)}</strong></td>
                      <td>
                        <strong>{item.shift_name}</strong>
                        <small>{item.location_name}</small>
                      </td>
                      <td>
                        <strong>{formatClock(item.check_in_at)}</strong>
                        {item.is_late && <small>Telat {item.late_minutes} mnt</small>}
                      </td>
                      <td>
                        <strong>{formatClock(item.check_out_at)}</strong>
                        {item.checkout_outside_radius && <small>Luar radius kantor</small>}
                      </td>
                      <td>
                        <span className={`${styles.statusPill} ${statusPillClass(item.status)}`}>
                          {item.status}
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
                              className={styles.photoLinkButton}
                              onClick={() => setPreviewPhotoUrl({
                                title: `Foto Masuk (${formatDate(item.work_date)})`,
                                url: `/api/peserta/presensi/photos/${item.check_in_photo_id}`,
                              })}
                            >
                              Masuk
                            </button>
                          )}
                          {item.check_out_photo_id && (
                            <button
                              type="button"
                              className={styles.photoLinkButton}
                              onClick={() => setPreviewPhotoUrl({
                                title: `Foto Pulang (${formatDate(item.work_date)})`,
                                url: `/api/peserta/presensi/photos/${item.check_out_photo_id}`,
                              })}
                            >
                              Pulang
                            </button>
                          )}
                          {!item.check_in_photo_id && !item.check_out_photo_id && <span>-</span>}
                        </div>
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={6} className={styles.emptyCell}>
                      {data?.history.length ? 'Tidak ada catatan sesuai filter status.' : 'Belum ada catatan presensi pada bulan ini.'}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </BlueScrollArea>
        </section>
      </div>

      {previewPhotoUrl && (
        <div
          className={styles.modalBackdrop}
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setPreviewPhotoUrl(null);
          }}
        >
          <section className={styles.modalCard} role="dialog" aria-modal="true" aria-labelledby="photo-preview-title">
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
    </UsersPageShell>
  );
}
