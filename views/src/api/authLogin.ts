import { formatLateDurationHms } from '../utils/lateDuration';
import {
  formatWibClock,
  type AttendanceCameraPayload,
  type AttendanceCameraShiftInfo,
} from '../components/AttendanceCameraCapture';

export type AuthTab = 'login' | 'quick_attendance';
export type QuickAction = 'check_in' | 'check_out';

export type LoginUser = {
  id: string;
  name: string;
  user_name: string;
  email: string | null;
  role: string;
  password_changed?: boolean;
};

type LoginResponse = {
  user: LoginUser;
};

export type QuickChallengeState = {
  challengeToken: string;
  expiresAt: string;
  action: QuickAction;
  work_date: string;
  shift: AttendanceCameraShiftInfo;
};

export type QuickReceiptState = {
  action: QuickAction;
  workDate: string;
  recordedClock: string;
  statusDetail: string;
};

export type QuickSubmitResult =
  | { status: 'ok'; receipt: QuickReceiptState }
  | { status: 'challenge_invalid'; message: string };

const INVALID_CHALLENGE_CODES = new Set([
  'CHALLENGE_EXPIRED',
  'CHALLENGE_ALREADY_USED',
  'INVALID_QUICK_CHALLENGE',
]);

export async function loginWithCredentials(identifier: string, password: string): Promise<LoginUser> {
  const response = await fetch('/api/auth/login', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ identifier, password }),
  });

  const rawResponse = await response.text();
  let data: (LoginResponse & { message?: string }) | null = null;
  if (rawResponse.trim()) {
    try {
      data = JSON.parse(rawResponse) as LoginResponse & { message?: string };
    } catch {
      data = null;
    }
  }

  if (!response.ok) {
    throw new Error(data?.message ?? `Server gagal memproses login (HTTP ${response.status}).`);
  }
  if (!data?.user) {
    throw new Error('Response login tidak valid. Coba muat ulang halaman.');
  }
  return data.user;
}

export async function requestQuickAttendanceChallenge(
  identifier: string,
  password: string,
  action: QuickAction,
): Promise<QuickChallengeState> {
  const response = await fetch('/api/auth/quick-attendance/challenge', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ identifier, password, action }),
  });

  const json = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(typeof json.message === 'string' ? json.message : 'Verifikasi presensi cepat gagal.');
  }

  return json as QuickChallengeState;
}

export async function submitQuickAttendance(
  challenge: QuickChallengeState,
  payload: AttendanceCameraPayload,
): Promise<QuickSubmitResult> {
  const response = await fetch('/api/auth/quick-attendance/submit', {
    method: 'POST',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      'Idempotency-Key': payload.idempotencyKey,
    },
    body: JSON.stringify({
      challengeToken: challenge.challengeToken,
      action: challenge.action,
      photoDataUrl: payload.photoDataUrl,
      capturedAt: payload.capturedAt,
      latitude: payload.latitude,
      longitude: payload.longitude,
      accuracyMeters: payload.accuracyMeters,
      lateReason: payload.lateReason,
      idempotencyKey: payload.idempotencyKey,
    }),
  });

  const json = await response.json().catch(() => ({}));
  if (!response.ok) {
    const code = typeof json.code === 'string' ? json.code : undefined;
    if (code && INVALID_CHALLENGE_CODES.has(code)) {
      return {
        status: 'challenge_invalid',
        message: typeof json.message === 'string'
          ? json.message
          : 'Token presensi cepat kedaluwarsa. Silakan verifikasi ulang.',
      };
    }
    throw Object.assign(
      new Error(typeof json.message === 'string' ? json.message : 'Presensi cepat gagal disimpan.'),
      { code },
    );
  }

  const attendance = json?.attendance as {
    occurred_at?: string;
    work_date?: string;
    is_late?: boolean;
    late_minutes?: number;
    late_seconds?: number;
    late_duration_label?: string;
    checkout_outside_radius?: boolean;
  } | undefined;

  const recordedClock = attendance?.occurred_at
    ? formatWibClock(new Date(attendance.occurred_at))
    : formatWibClock(new Date());

  const statusDetail = challenge.action === 'check_in'
    ? attendance?.is_late
      ? `Hadir (Telat ${attendance.late_duration_label ?? formatLateDurationHms(attendance.late_seconds, attendance.late_minutes)})`
      : 'Tepat Waktu · Dalam Area Kantor'
    : attendance?.checkout_outside_radius
      ? 'Pulang Di Luar Area Kantor'
      : 'Pulang Dalam Area Kantor';

  return {
    status: 'ok',
    receipt: {
      action: challenge.action,
      workDate: attendance?.work_date ?? challenge.work_date,
      recordedClock,
      statusDetail,
    },
  };
}
