import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import gsap from 'gsap';
import {
  detectFaceOnCanvas,
  warmupClientFaceDetector,
  type ClientFaceDetectionResult,
} from '../utils/faceDetector';
import styles from '../styles/pesertaPage/KameraPresensiPage.module.css';

export type AttendanceCameraActionMode = 'check_in' | 'check_out' | 'missed_checkout';

export type AttendanceCameraShiftInfo = {
  nama_shift: string;
  start_shift: string;
  end_shift: string;
  late_tolerance_minutes: number;
  allow_checkout_outside_radius: boolean;
  radius_meters: string;
  location_latitude?: string;
  location_longitude?: string;
};

export type AttendanceCameraMissedLocation = {
  latitude: string;
  longitude: string;
  radius_meters: number;
  allow_checkout_outside_radius: boolean;
};

export type AttendanceCameraPayload = {
  photoDataUrl: string;
  capturedAt: string;
  latitude: number;
  longitude: number;
  accuracyMeters: number;
  lateReason?: string;
  idempotencyKey: string;
};

type GeoSample = {
  latitude: number;
  longitude: number;
  accuracyMeters: number;
};

export type AttendanceCameraCaptureProps = {
  actionMode: AttendanceCameraActionMode;
  workDate: string;
  shift: AttendanceCameraShiftInfo | null;
  missedCheckoutLocation?: AttendanceCameraMissedLocation | null;
  headerNotice?: string;
  cancelLabel?: string;
  onSubmit: (payload: AttendanceCameraPayload) => Promise<void>;
  onCancel: () => void;
};

export function formatFullJakartaDate(isoDate?: string): string {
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

export function formatWibClock(now: Date): string {
  const hhmm = new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Jakarta',
  }).format(now);
  return `${hhmm} WIB`;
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

function CameraIcon({ name }: { name: 'camera' | 'flip' | 'pin' | 'checkCircle' | 'alertCircle' | 'send' }) {
  if (name === 'camera') {
    return (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M4 7h3l2-2h6l2 2h3a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2Z" />
        <circle cx="12" cy="13" r="3.2" />
      </svg>
    );
  }
  if (name === 'flip') {
    return (
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M4 7h3l2-2h6l2 2h3a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2Z" />
        <path d="M9.5 12.2a2.5 2.5 0 0 1 4.4-1.4l.6.7M14.5 11.8a2.5 2.5 0 0 1-4.4 1.4l-.6-.7" />
        <path d="M7 20c2.2 1.2 7.8 1.2 10 0" />
      </svg>
    );
  }
  if (name === 'pin') {
    return (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <path d="M12 2.5a6.5 6.5 0 0 0-6.5 6.5c0 4.6 6.5 12.5 6.5 12.5S18.5 13.6 18.5 9A6.5 6.5 0 0 0 12 2.5Zm0 8.8a2.3 2.3 0 1 1 0-4.6 2.3 2.3 0 0 1 0 4.6Z" />
      </svg>
    );
  }
  if (name === 'checkCircle') {
    return (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle cx="12" cy="12" r="9.5" />
        <path d="m8.5 12.3 2.3 2.3 4.8-4.8" />
      </svg>
    );
  }
  if (name === 'alertCircle') {
    return (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle cx="12" cy="12" r="9.5" />
        <path d="M12 8v5" />
        <path d="M12 16.2h.01" />
      </svg>
    );
  }
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M3.4 20.4 21 12 3.4 3.6 3.3 10l12 2-12 2 .1 6.4Z" />
    </svg>
  );
}

function FaceGuideSilhouette({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 220 260"
      fill="none"
      stroke="currentColor"
      strokeWidth="5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M110 18 C158 18 190 56 186 116 C199 120 203 134 198 150 C194 163 187 171 177 169 C167 210 142 244 110 244 C78 244 53 210 43 169 C33 171 26 163 22 150 C17 134 21 120 34 116 C30 56 62 18 110 18 Z" />
    </svg>
  );
}

export default function AttendanceCameraCapture({
  actionMode,
  workDate,
  shift,
  missedCheckoutLocation = null,
  headerNotice,
  cancelLabel = 'Batal',
  onSubmit,
  onCancel,
}: AttendanceCameraCaptureProps) {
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

  const [liveFace, setLiveFace] = useState<ClientFaceDetectionResult>({
    status: 'idle',
    faceCount: 0,
    confidence: 0,
    faceWidthRatio: 0,
    message: 'Menunggu verifikasi lokasi terlebih dahulu.',
  });
  const [capturedFace, setCapturedFace] = useState<ClientFaceDetectionResult | null>(null);
  const [capturing, setCapturing] = useState(false);

  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const probeCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const pendingGeoRef = useRef<Promise<GeoSample> | null>(null);
  const lateReasonRef = useRef<HTMLTextAreaElement>(null);
  const workspaceRef = useRef<HTMLElement | null>(null);
  const flashRef = useRef<HTMLDivElement | null>(null);
  const previousReviewRef = useRef(false);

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

  const startCamera = useCallback(async (targetFacing: 'user' | 'environment' = facingMode) => {
    setCameraError('');
    setSubmitError('');
    setPhotoDataUrl('');
    setPhotoCapturedAt('');
    setIdempotencyKey('');
    setCapturedFace(null);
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
    if (photoDataUrl) return undefined;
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
  }, [facingMode, photoDataUrl, stopCameraStream]);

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

  const checkoutWindowInfo = useMemo(() => {
    if (actionMode !== 'check_out' || !shift) {
      return { notStarted: false, startTimeLabel: '' };
    }
    const endShift = shift.end_shift;
    const normalizedEnd = endShift.length === 5 ? `${endShift}:00` : endShift.slice(0, 8);
    const startMs = new Date(`${workDate}T${normalizedEnd}+07:00`).getTime();
    return {
      notStarted: !Number.isNaN(startMs) && nowClock.getTime() < startMs,
      startTimeLabel: normalizedEnd.slice(0, 5),
    };
  }, [actionMode, nowClock, shift, workDate]);

  const locationSummary = useMemo(() => {
    if (geoLoading) {
      return {
        tone: 'neutral' as const,
        allowed: false,
        headline: 'Memeriksa lokasi presensi...',
        detail: 'Mengambil koordinat GPS perangkat saat ini.',
        badge: 'Memeriksa Lokasi',
      };
    }
    if (geoError || !geo) {
      return {
        tone: 'danger' as const,
        allowed: false,
        headline: 'Lokasi GPS belum terbaca',
        detail: geoError || 'Aktifkan izin lokasi untuk melanjutkan deteksi wajah.',
        badge: 'Lokasi Belum Terbaca',
      };
    }

    const officeLat = missedCheckoutLocation
      ? Number(missedCheckoutLocation.latitude)
      : shift?.location_latitude !== undefined
        ? Number(shift.location_latitude)
        : Number.NaN;
    const officeLon = missedCheckoutLocation
      ? Number(missedCheckoutLocation.longitude)
      : shift?.location_longitude !== undefined
        ? Number(shift.location_longitude)
        : Number.NaN;
    const radiusMeters = missedCheckoutLocation
      ? Number(missedCheckoutLocation.radius_meters)
      : shift
        ? Number(shift.radius_meters)
        : Number.NaN;

    if (!Number.isFinite(officeLat) || !Number.isFinite(officeLon) || !Number.isFinite(radiusMeters)) {
      return {
        tone: 'success' as const,
        allowed: true,
        headline: 'Lokasi presensi terverifikasi',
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
        allowed: true,
        headline: 'Lokasi Di Area Kantor',
        detail: `±${Math.round(distance)} m dari kantor (batas ${Math.round(radiusMeters)} m)`,
        badge: 'Dalam Area Presensi',
      };
    }

    const allowedOutside = actionMode === 'missed_checkout'
      ? Boolean(missedCheckoutLocation?.allow_checkout_outside_radius)
      : actionMode === 'check_out' && Boolean(shift?.allow_checkout_outside_radius);

    return {
      tone: allowedOutside ? ('warning' as const) : ('danger' as const),
      allowed: allowedOutside,
      headline: 'Lokasi Di Luar Area Kantor',
      detail: allowedOutside
        ? `±${Math.round(distance)} m dari kantor · luar kantor diizinkan`
        : `±${Math.round(distance)} m · melebihi batas ${Math.round(radiusMeters)} m`,
      badge: allowedOutside ? 'Di Luar Area (Diizinkan)' : 'Di Luar Area Presensi',
    };
  }, [actionMode, geo, geoError, geoLoading, missedCheckoutLocation, shift]);

  // Step 1 (verification_location): run GPS verification immediately on mount.
  useEffect(() => {
    void requestGeoSample().catch(() => undefined);
  }, [requestGeoSample]);

  // Step 2 (face_detection): activate MediaPipe live scanning only after Step 1 location passes.
  useEffect(() => {
    if (photoDataUrl || !cameraActive || checkoutWindowInfo.notStarted) return undefined;

    if (!locationSummary.allowed) {
      setLiveFace({
        status: 'idle',
        faceCount: 0,
        confidence: 0,
        faceWidthRatio: 0,
        message: geoLoading
          ? 'Menunggu verifikasi lokasi selesai...'
          : 'Verifikasi lokasi belum lolos. Pastikan Anda di area presensi.',
      });
      return undefined;
    }

    let cancelled = false;
    let timerId: number | null = null;

    async function runLoop() {
      setLiveFace((current) => (current.status === 'matched'
        ? current
        : {
            status: 'loading',
            faceCount: 0,
            confidence: 0,
            faceWidthRatio: 0,
            message: 'Menyiapkan detektor pola wajah...',
          }));

      const ready = await warmupClientFaceDetector();
      if (cancelled) return;
      if (!ready) {
        setLiveFace({
          status: 'unavailable',
          faceCount: 0,
          confidence: 0,
          faceWidthRatio: 0,
          message: 'Detektor browser tidak tersedia; pola wajah akan diverifikasi di server.',
        });
        return;
      }

      if (!probeCanvasRef.current) {
        probeCanvasRef.current = document.createElement('canvas');
      }

      const tick = async () => {
        if (cancelled) return;
        const video = videoRef.current;
        const probe = probeCanvasRef.current;
        if (video && probe && video.readyState >= 2 && video.videoWidth > 0 && video.videoHeight > 0) {
          const targetWidth = 320;
          const targetHeight = Math.max(180, Math.round((video.videoHeight / video.videoWidth) * targetWidth));
          if (probe.width !== targetWidth || probe.height !== targetHeight) {
            probe.width = targetWidth;
            probe.height = targetHeight;
          }
          const ctx = probe.getContext('2d');
          if (ctx) {
            ctx.drawImage(video, 0, 0, probe.width, probe.height);
            const result = await detectFaceOnCanvas(probe);
            if (!cancelled) {
              setLiveFace(result);
            }
          }
        }
        if (!cancelled) {
          timerId = window.setTimeout(() => {
            void tick();
          }, 260);
        }
      };

      void tick();
    }

    void runLoop();
    return () => {
      cancelled = true;
      if (timerId !== null) window.clearTimeout(timerId);
    };
  }, [cameraActive, checkoutWindowInfo.notStarted, geoLoading, locationSummary.allowed, photoDataUrl]);

  async function capturePhoto() {
    if (checkoutWindowInfo.notStarted || !locationSummary.allowed || capturing) return;
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || video.videoWidth === 0 || video.videoHeight === 0) {
      setCameraError('Kamera belum siap. Tunggu sesaat lalu coba lagi.');
      return;
    }

    setCapturing(true);
    setSubmitError('');
    try {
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

      const snapshotDetection = await detectFaceOnCanvas(canvas);
      setCapturedFace(snapshotDetection);
      setPhotoDataUrl(canvas.toDataURL('image/jpeg', 0.84));
      setPhotoCapturedAt(new Date().toISOString());
      setIdempotencyKey(crypto.randomUUID());
      stopCameraStream();

      if (flashRef.current && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        gsap.fromTo(
          flashRef.current,
          { opacity: 0.82 },
          { opacity: 0, duration: 0.34, ease: 'power2.out', overwrite: 'auto' },
        );
      }
    } finally {
      setCapturing(false);
    }
  }

  const estimatedLate = useMemo(() => {
    if (actionMode !== 'check_in' || !shift) return false;
    const normalized = shift.start_shift.length === 5 ? `${shift.start_shift}:00` : shift.start_shift.slice(0, 8);
    const deadline = new Date(`${workDate}T${normalized}+07:00`).getTime() + shift.late_tolerance_minutes * 60_000;
    return Date.now() > deadline;
  }, [actionMode, shift, workDate]);

  const showLateField = Boolean(photoDataUrl) && actionMode === 'check_in' && (estimatedLate || requireLateReason);

  const isCapturedFaceBlocked = Boolean(
    capturedFace
    && (capturedFace.status === 'no_face' || capturedFace.status === 'multiple_faces' || capturedFace.status === 'too_small'),
  );

  async function handleSubmit() {
    if (!photoDataUrl || checkoutWindowInfo.notStarted || !locationSummary.allowed || isCapturedFaceBlocked) return;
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
      await onSubmit({
        photoDataUrl,
        capturedAt: photoCapturedAt,
        latitude: activeGeo.latitude,
        longitude: activeGeo.longitude,
        accuracyMeters: activeGeo.accuracyMeters,
        lateReason: actionMode === 'check_in' && lateReason.trim() ? lateReason.trim() : undefined,
        idempotencyKey: txKey,
      });
      stopCameraStream();
    } catch (reason) {
      const errCode = typeof reason === 'object' && reason !== null && 'code' in reason
        ? (reason as { code?: string }).code
        : undefined;
      const errMessage = reason instanceof Error ? reason.message : 'Presensi gagal dikirim.';

      if (errCode === 'LATE_REASON_REQUIRED') {
        setRequireLateReason(true);
        window.setTimeout(() => lateReasonRef.current?.focus(), 0);
      } else if (
        errCode === 'FACE_NOT_DETECTED'
        || errCode === 'MULTIPLE_FACES_DETECTED'
        || errCode === 'FACE_TOO_SMALL'
      ) {
        setCapturedFace({
          status: errCode === 'MULTIPLE_FACES_DETECTED'
            ? 'multiple_faces'
            : errCode === 'FACE_TOO_SMALL'
              ? 'too_small'
              : 'no_face',
          faceCount: errCode === 'MULTIPLE_FACES_DETECTED' ? 2 : errCode === 'FACE_TOO_SMALL' ? 1 : 0,
          confidence: 0,
          faceWidthRatio: 0,
          message: errMessage,
        });
      }
      setSubmitError(errMessage);
    } finally {
      setSubmitting(false);
    }
  }

  function handleCancelClick() {
    stopCameraStream();
    onCancel();
  }

  const isReviewMode = Boolean(photoDataUrl);
  const pageModeLabel = actionMode === 'missed_checkout'
    ? 'Presensi Pulang Susulan (H+1)'
    : actionMode === 'check_out'
      ? 'Presensi Pulang'
      : 'Presensi Masuk';
  const shiftLabel = shift?.nama_shift ?? '-';
  const shiftHours = shift ? `${shift.start_shift.slice(0, 5)}–${shift.end_shift.slice(0, 5)} WIB` : '';

  useLayoutEffect(() => {
    const root = workspaceRef.current;
    if (!root || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;

    const ctx = gsap.context(() => {
      const blocks = root.querySelectorAll<HTMLElement>('[data-gsap-cam-block]');
      if (blocks.length > 0) {
        gsap.fromTo(
          blocks,
          { opacity: 0, y: 12 },
          { opacity: 1, y: 0, duration: 0.48, stagger: 0.06, ease: 'power3.out', clearProps: 'transform,opacity' },
        );
      }
    }, root);

    return () => ctx.revert();
  }, []);

  useLayoutEffect(() => {
    const root = workspaceRef.current;
    if (!root || previousReviewRef.current === isReviewMode) {
      previousReviewRef.current = isReviewMode;
      return undefined;
    }
    previousReviewRef.current = isReviewMode;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;

    const ctx = gsap.context(() => {
      const swapItems = root.querySelectorAll<HTMLElement>('[data-gsap-cam-swap]');
      if (swapItems.length > 0) {
        gsap.fromTo(
          swapItems,
          { opacity: 0.35, y: 10 },
          { opacity: 1, y: 0, duration: 0.36, stagger: 0.05, ease: 'power3.out', clearProps: 'transform,opacity' },
        );
      }
    }, root);

    return () => ctx.revert();
  }, [isReviewMode]);

  const activeFaceState = isReviewMode ? (capturedFace ?? liveFace) : liveFace;
  const faceSummary = useMemo(() => {
    if (!locationSummary.allowed) {
      return {
        tone: 'neutral' as const,
        headline: 'Menunggu Verifikasi Lokasi',
        detail: 'Deteksi pola wajah aktif otomatis setelah lokasi terverifikasi.',
        pill: 'Tahap 2 · Menunggu',
      };
    }
    if (activeFaceState.status === 'loading' || activeFaceState.status === 'idle') {
      return {
        tone: 'neutral' as const,
        headline: 'Memeriksa Pola Wajah...',
        detail: activeFaceState.message,
        pill: 'Memindai Wajah',
      };
    }
    if (activeFaceState.status === 'matched') {
      const pct = Math.round(activeFaceState.confidence * 100);
      return {
        tone: 'success' as const,
        headline: 'Pola Wajah Terdeteksi',
        detail: pct > 0
          ? `1 wajah terdeteksi jelas (${pct}%). Siap lanjut presensi.`
          : '1 wajah terdeteksi jelas. Siap lanjut presensi.',
        pill: 'Wajah Terdeteksi',
      };
    }
    if (activeFaceState.status === 'unavailable') {
      return {
        tone: 'warning' as const,
        headline: 'Verifikasi Wajah di Server',
        detail: activeFaceState.message,
        pill: 'Verifikasi Server',
      };
    }
    return {
      tone: 'danger' as const,
      headline: activeFaceState.status === 'multiple_faces'
        ? 'Lebih Dari 1 Wajah'
        : activeFaceState.status === 'too_small'
          ? 'Wajah Terlalu Jauh'
          : 'Wajah Tidak Terdeteksi',
      detail: activeFaceState.message,
      pill: 'Gagal · Ulangi',
    };
  }, [activeFaceState, locationSummary.allowed]);

  const canCaptureLive = Boolean(
    cameraActive
    && !checkoutWindowInfo.notStarted
    && locationSummary.allowed
    && !capturing
    && (liveFace.status === 'matched' || liveFace.status === 'unavailable'),
  );

  return (
    <section ref={workspaceRef} className={styles.workspaceCard} aria-labelledby="kamera-presensi-heading">
      <div className={styles.cameraColumn} data-gsap-cam-block>
        <div className={`${styles.viewfinderFrame} ${isReviewMode ? styles.viewfinderFrameReview : ''}`}>
          <div ref={flashRef} className={styles.shutterFlash} aria-hidden="true" />
          {photoDataUrl ? (
            <img className={styles.photoPreview} src={photoDataUrl} alt="Pratinjau foto bukti presensi" />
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
              <div
                className={`${styles.faceLivePill} ${
                  faceSummary.tone === 'success'
                    ? styles.faceLivePillSuccess
                    : faceSummary.tone === 'danger'
                      ? styles.faceLivePillDanger
                      : faceSummary.tone === 'warning'
                        ? styles.faceLivePillWarning
                        : styles.faceLivePillNeutral
                }`}
                role="status"
                aria-live="polite"
              >
                <span>{faceSummary.headline}</span>
              </div>
              <div
                className={`${styles.faceGuideOverlay} ${
                  locationSummary.allowed
                    ? liveFace.status === 'matched'
                      ? styles.faceGuideMatched
                      : liveFace.status === 'no_face' || liveFace.status === 'multiple_faces' || liveFace.status === 'too_small'
                        ? styles.faceGuideFailed
                        : ''
                    : ''
                }`}
                aria-hidden="true"
              >
                <FaceGuideSilhouette className={styles.faceGuideSvg} />
              </div>
              <div
                className={`${styles.bracketsOverlay} ${
                  locationSummary.allowed
                    ? liveFace.status === 'matched'
                      ? styles.bracketsMatched
                      : liveFace.status === 'no_face' || liveFace.status === 'multiple_faces' || liveFace.status === 'too_small'
                        ? styles.bracketsFailed
                        : ''
                    : ''
                }`}
                aria-hidden="true"
              >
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
                <CameraIcon name="flip" />
              </button>
            </>
          )}

          {!cameraActive && !photoDataUrl && (
            <div className={styles.cameraFallback} role="status">
              <CameraIcon name="camera" />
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
      </div>

      <div className={styles.panelColumn}>
        <div className={styles.intro} data-gsap-cam-block data-gsap-cam-swap>
          <p className={styles.dateText}>{formatFullJakartaDate(workDate)}</p>
          <h1 id="kamera-presensi-heading" className={styles.pageTitle}>
            {isReviewMode ? 'Periksa Foto Presensi' : `Ambil Foto ${pageModeLabel}`}
          </h1>
          <p className={`${styles.subtitle} ${headerNotice ? styles.subtitleNotice : ''}`}>
            {headerNotice
              ? headerNotice
              : isReviewMode
                ? 'Pastikan wajah terlihat jelas sebelum mengirim presensi.'
                : 'Arahkan wajah ke bingkai kamera hingga pola terdeteksi.'}
          </p>
        </div>

        {!isReviewMode ? (
          <div className={styles.metaCard} data-gsap-cam-block data-gsap-cam-swap>
            <div className={styles.metaGrid}>
              <div className={styles.metaCell}>
                <span className={styles.metaLabel}>Waktu saat ini</span>
                <strong className={styles.metaValue}>{formatWibClock(nowClock)}</strong>
              </div>
              <div className={`${styles.metaCell} ${styles.metaCellWithDivider}`}>
                <span className={styles.metaLabel}>Shift aktif</span>
                <strong className={styles.metaValueShift}>{shiftLabel}</strong>
                {shiftHours && <span className={styles.metaSubValue}>{shiftHours}</span>}
              </div>
            </div>
            <div className={styles.locationRow}>
              <span className={styles.locationIcon}>
                <CameraIcon name="pin" />
              </span>
              <span>{locationSummary.detail || locationSummary.headline}</span>
              {!geoLoading && !locationSummary.allowed && (
                <button
                  type="button"
                  className={styles.locationRetry}
                  onClick={() => void requestGeoSample().catch(() => undefined)}
                >
                  Coba Lagi
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className={styles.metaCard} data-gsap-cam-block data-gsap-cam-swap>
            <div className={styles.reviewMetaTop}>
              <div className={styles.metaCell}>
                <span className={styles.metaLabel}>Waktu saat ini</span>
                <strong className={styles.metaValue}>{formatWibClock(nowClock)}</strong>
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
            <div className={styles.locationRow}>
              <span
                className={`${styles.locationIcon} ${
                  locationSummary.tone === 'success'
                    ? styles.statusToneSuccess
                    : locationSummary.tone === 'warning'
                      ? styles.statusToneWarning
                      : locationSummary.tone === 'danger'
                        ? styles.statusToneDanger
                        : ''
                }`}
              >
                <CameraIcon name={locationSummary.tone === 'danger' || locationSummary.tone === 'warning' ? 'alertCircle' : 'checkCircle'} />
              </span>
              <span>{locationSummary.detail || locationSummary.headline}</span>
              {!geoLoading && !locationSummary.allowed && (
                <button
                  type="button"
                  className={styles.locationRetry}
                  onClick={() => void requestGeoSample().catch(() => undefined)}
                >
                  Coba Lagi
                </button>
              )}
            </div>
          </div>
        )}

        {checkoutWindowInfo.notStarted && (
          <div className={styles.checkoutNoticeCard} role="status" aria-live="polite">
            <span className={styles.checkoutNoticeBadge}>
              <CameraIcon name="alertCircle" />
              <span>Presensi pulang belum dimulai</span>
            </span>
            <small className={styles.checkoutNoticeHint}>
              Jadwal presensi pulang dimulai pukul {checkoutWindowInfo.startTimeLabel} WIB.
            </small>
          </div>
        )}

        {(cameraError || submitError || (isReviewMode && isCapturedFaceBlocked)) && (
          <p className={styles.feedbackError} role="alert">
            {submitError || cameraError || capturedFace?.message}
          </p>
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

        <div className={styles.actionFooter} data-gsap-cam-block data-gsap-cam-swap>
          {!isReviewMode ? (
            <div className={styles.actionButtons}>
              <button
                type="button"
                className={styles.primaryButton}
                onClick={() => void capturePhoto()}
                disabled={!canCaptureLive}
              >
                <CameraIcon name="camera" />
                <span>{capturing ? 'Memeriksa Foto...' : 'Ambil Foto'}</span>
              </button>
              <button
                type="button"
                className={styles.cancelButton}
                onClick={handleCancelClick}
                disabled={submitting}
              >
                {cancelLabel}
              </button>
            </div>
          ) : (
            <div className={styles.reviewActionGroup}>
              {isCapturedFaceBlocked ? (
                <>
                  <button
                    type="button"
                    className={styles.primaryButton}
                    onClick={() => void startCamera(facingMode)}
                    disabled={submitting}
                  >
                    <CameraIcon name="camera" />
                    <span>Ulangi Foto Wajah</span>
                  </button>
                  <button
                    type="button"
                    className={styles.cancelButton}
                    onClick={handleCancelClick}
                    disabled={submitting}
                  >
                    {cancelLabel}
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    className={styles.primaryButton}
                    onClick={() => void handleSubmit()}
                    disabled={submitting || geoLoading || !locationSummary.allowed || checkoutWindowInfo.notStarted}
                    aria-busy={submitting}
                  >
                    <span>{submitting ? 'Memverifikasi & Mengirim...' : 'Kirim Presensi'}</span>
                    <CameraIcon name="send" />
                  </button>
                  <div className={styles.secondaryActionsRow}>
                    <button
                      type="button"
                      className={styles.cancelButton}
                      onClick={() => void startCamera(facingMode)}
                      disabled={submitting}
                    >
                      Ambil Ulang
                    </button>
                    <button
                      type="button"
                      className={styles.cancelButton}
                      onClick={handleCancelClick}
                      disabled={submitting}
                    >
                      {cancelLabel}
                    </button>
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
