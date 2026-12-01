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
  history: HistoryItem[];
};

type GeoSample = {
  latitude: number;
  longitude: number;
  accuracyMeters: number;
  capturedAt: string;
};

function currentJakartaMonth(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date()).slice(0, 7);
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

function statusBadgeClass(status: string): string {
  if (status === 'Hadir') return styles.statusSuccess;
  if (status === 'Hadir (Telat)' || status === 'Belum Presensi Pulang' || status === 'Izin') return styles.statusWarning;
  if (status === 'Tidak Hadir') return styles.statusDanger;
  if (status === 'Belum Presensi') return styles.statusInfo;
  return styles.statusMuted;
}

export default function PesertaPresensiPage() {
  const [month, setMonth] = useState(currentJakartaMonth);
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
    const dataUrl = canvas.toDataURL('image/jpeg', 0.84);
    setPhotoDataUrl(dataUrl);
    setPhotoCapturedAt(new Date().toISOString());
    setIdempotencyKey(crypto.randomUUID());
    stopCameraStream();
  }

  function detectLocation() {
    setGeoError('');
    if (!navigator.geolocation) {
      setGeoError('Browser tidak mendukung Geolocation API.');
      return;
    }
    setGeoLoading(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setGeo({
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
          accuracyMeters: position.coords.accuracy,
          capturedAt: new Date(position.timestamp).toISOString(),
        });
        setGeoLoading(false);
      },
      (geoErr) => {
        setGeoLoading(false);
        if (geoErr.code === geoErr.PERMISSION_DENIED) {
          setGeoError('Izin akses lokasi ditolak. Aktifkan lokasi di pengaturan browser.');
        } else if (geoErr.code === geoErr.TIMEOUT) {
          setGeoError('Deteksi lokasi melebihi batas waktu. Coba lagi di tempat dengan sinyal GPS lebih baik.');
        } else {
          setGeoError('Gagal mendeteksi koordinat lokasi perangkat.');
        }
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 15000 },
    );
  }

  async function submitAttendance() {
    if (!actionMode) return;
    setError('');
    setFeedback('');

    if (!photoDataUrl) {
      setError('Ambil foto bukti terlebih dahulu.');
      return;
    }
    if (!geo) {
      setError('Deteksi lokasi perangkat terlebih dahulu sebelum mengirim presensi.');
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
          latitude: geo.latitude,
          longitude: geo.longitude,
          accuracyMeters: geo.accuracyMeters,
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
          ? 'Presensi masuk berhasil dicatat oleh server.'
          : 'Presensi pulang berhasil dicatat oleh server.',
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
        <section className={styles.headerCard}>
          <div>
            <p className={styles.kicker}>PRESENSI KEHADIRAN</p>
            <h1 className={styles.title}>Presensi &amp; Riwayat</h1>
            <p className={styles.subtitle}>
              {activeShift
                ? `${activeShift.nama_shift} (${activeShift.start_shift.slice(0, 5)} – ${activeShift.end_shift.slice(0, 5)} WIB) · ${activeShift.alamat}`
                : 'Belum ada jadwal shift aktif yang ditetapkan.'}
            </p>
          </div>
          {data && (
            <span className={`${styles.statusBadge} ${statusBadgeClass(data.today.status)}`}>
              {data.today.status}
            </span>
          )}
        </section>

        {feedback && <p className={styles.feedbackSuccess} role="status">{feedback}</p>}
        {error && <p className={styles.feedbackError} role="alert">{error}</p>}

        {data?.missedCheckout && (
          <section className={styles.missedBanner} role="status">
            <div className={styles.missedCopy}>
              <strong>Presensi pulang kemarin ({formatDate(data.missedCheckout.work_date)}) masih tertunda</strong>
              <span>
                Masuk tercatat pukul {formatClock(data.missedCheckout.check_in_at)}. Selesaikan presensi pulang H+1 sekarang.
              </span>
            </div>
            <button
              type="button"
              className={styles.warningButton}
              onClick={() => void submitMissedCheckout()}
              disabled={missedSubmitting}
            >
              {missedSubmitting ? 'Memproses...' : 'Pulang Susulan H+1'}
            </button>
          </section>
        )}

        {actionMode ? (
          <section className={styles.attendanceGrid} aria-label="Formulir presensi hari ini">
            <article className={styles.card}>
              <div className={styles.cardHeading}>
                <div>
                  <p className={styles.kicker}>LANGKAH 1</p>
                  <h2>Ambil Foto Bukti ({actionMode === 'check_in' ? 'Masuk' : 'Pulang'})</h2>
                </div>
              </div>

              <p className={styles.privacyNote}>
                Foto dikirim sebagai bukti dokumentasi privat untuk pemeriksaan Staff Presensi, bukan pengenalan biometrik wajah.
              </p>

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
                    <strong>Kamera belum aktif</strong>
                    <span>Klik &ldquo;Buka Kamera&rdquo; untuk mengambil foto bukti kehadiran baru.</span>
                  </div>
                )}
                <canvas ref={canvasRef} className={styles.hiddenCanvas} />
              </div>

              {cameraError && <p className={styles.feedbackError} role="alert">{cameraError}</p>}

              <div className={styles.actionRow}>
                {!cameraActive && !photoDataUrl && (
                  <button type="button" className={styles.primaryButton} onClick={() => void startCamera()}>
                    Buka Kamera
                  </button>
                )}
                {cameraActive && (
                  <>
                    <button type="button" className={styles.primaryButton} onClick={capturePhoto}>
                      Ambil Foto
                    </button>
                    <button type="button" className={styles.secondaryButton} onClick={stopCameraStream}>
                      Matikan Kamera
                    </button>
                  </>
                )}
                {photoDataUrl && (
                  <button type="button" className={styles.secondaryButton} onClick={() => void startCamera()}>
                    Ulangi Foto
                  </button>
                )}
              </div>
            </article>

            <article className={styles.card}>
              <div className={styles.cardHeading}>
                <div>
                  <p className={styles.kicker}>LANGKAH 2</p>
                  <h2>Deteksi Lokasi &amp; Kirim Presensi</h2>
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

              <div className={styles.locationInfoBox}>
                <div className={styles.locationMetaRow}>
                  <span>Koordinat GPS</span>
                  <strong>{geo ? `${geo.latitude.toFixed(6)}, ${geo.longitude.toFixed(6)}` : 'Belum terdeteksi'}</strong>
                </div>
                <div className={styles.locationMetaRow}>
                  <span>Akurasi GPS</span>
                  <strong>{geo ? `± ${Math.round(geo.accuracyMeters)} meter` : '-'}</strong>
                </div>
                <div className={styles.locationMetaRow}>
                  <span>Estimasi Jarak Kantor</span>
                  <strong>
                    {previewDistanceMeters !== null && activeShift
                      ? `${previewDistanceMeters} m (Batas ${Math.round(Number(activeShift.radius_meters))} m)`
                      : '-'}
                  </strong>
                </div>
              </div>

              {geoError && <p className={styles.feedbackError} role="alert">{geoError}</p>}

              {showLateField && (
                <label className={styles.lateField} htmlFor="peserta-late-reason">
                  <span>Keterangan Keterlambatan (Wajib)</span>
                  <textarea
                    id="peserta-late-reason"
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

              <div className={styles.actionRow}>
                <button
                  type="button"
                  className={styles.secondaryButton}
                  onClick={detectLocation}
                  disabled={geoLoading || submitting}
                >
                  {geoLoading ? 'Mendeteksi...' : geo ? 'Perbarui Lokasi GPS' : 'Deteksi Lokasi GPS'}
                </button>
                <button
                  type="button"
                  className={styles.primaryButton}
                  onClick={() => void submitAttendance()}
                  disabled={submitting || !photoDataUrl || !geo}
                >
                  {submitting
                    ? 'Mengirim...'
                    : actionMode === 'check_in'
                      ? 'Kirim Presensi Masuk'
                      : 'Kirim Presensi Pulang'}
                </button>
              </div>
            </article>
          </section>
        ) : data ? (
          <section className={styles.card}>
            <div className={styles.cardHeading}>
              <div>
                <p className={styles.kicker}>STATUS HARI INI</p>
                <h2>Ringkasan Sesi {formatDate(data.today.work_date)}</h2>
              </div>
            </div>
            <div className={styles.receiptCard}>
              <h3>Status: {data.today.status}</h3>
              <p>
                Masuk: {formatClock(data.today.check_in_at)} · Pulang: {formatClock(data.today.check_out_at)}
              </p>
              {data.today.is_late && (
                <p>Terlambat {data.today.late_minutes} menit ({data.today.late_reason ?? '-'})</p>
              )}
              {data.today.leave_reason && (
                <p>{data.today.leave_type ?? 'Izin'}: {data.today.leave_reason}</p>
              )}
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
                      Lihat Foto Masuk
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
                      Lihat Foto Pulang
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
              <p className={styles.kicker}>RIWAYAT PRESENSI</p>
              <h2>Daftar Kehadiran Bulanan</h2>
            </div>
            <label className={styles.monthLabel}>
              <span>Periode Bulan</span>
              <input
                type="month"
                className={styles.monthInput}
                value={month}
                onChange={(event) => event.target.value && setMonth(event.target.value)}
              />
            </label>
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
                  <th>Bukti</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan={6} className={styles.emptyCell}>Memuat riwayat presensi...</td>
                  </tr>
                ) : data?.history.length ? (
                  data.history.map((item) => (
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
                        <span className={`${styles.statusBadge} ${statusBadgeClass(item.status)}`}>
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
                    <td colSpan={6} className={styles.emptyCell}>Belum ada catatan presensi pada bulan ini.</td>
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
