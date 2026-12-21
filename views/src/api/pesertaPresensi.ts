import type { AttendanceCameraActionMode, AttendanceCameraPayload } from '../components/AttendanceCameraCapture';

export type ShiftInfo = {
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

export type HistoryItem = {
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

export type MissedCheckoutInfo = {
  work_date: string;
  check_in_at: string;
  allow_checkout_outside_radius: boolean;
  location: {
    id?: string;
    alamat: string;
    latitude: string;
    longitude: string;
    radius_meters: number;
  };
};

export type PresensiOverview = {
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

export type AttendanceSubmitResult = {
  occurred_at?: string;
  check_out_at?: string;
  work_date?: string;
  is_late?: boolean;
  late_minutes?: number;
  late_seconds?: number;
  late_duration_label?: string;
  checkout_outside_radius?: boolean;
};

export async function fetchPesertaPresensiOverview(
  targetMonth: string,
  errorFallback = 'Data presensi gagal dimuat.',
): Promise<PresensiOverview> {
  const response = await fetch(`/api/peserta/presensi?month=${encodeURIComponent(targetMonth)}`, {
    credentials: 'include',
    cache: 'no-store',
  });
  const json = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(typeof json.message === 'string' ? json.message : errorFallback);
  }
  return json as PresensiOverview;
}

export async function submitPesertaAttendance(
  actionMode: AttendanceCameraActionMode,
  payload: AttendanceCameraPayload,
  missedCheckoutWorkDate?: string,
): Promise<AttendanceSubmitResult | undefined> {
  const isMissedCheckout = actionMode === 'missed_checkout';
  const endpoint = isMissedCheckout
    ? '/api/peserta/missed-checkout'
    : actionMode === 'check_in'
      ? '/api/peserta/presensi/check-in'
      : '/api/peserta/presensi/check-out';

  const payloadBody = isMissedCheckout
    ? {
        workDate: missedCheckoutWorkDate,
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
  return json?.attendance as AttendanceSubmitResult | undefined;
}
