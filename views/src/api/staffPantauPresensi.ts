import type { ShiftDay } from '../pages/Staff/jadwal-lokasi/jadwalLokasiCreatePage';
import type { LeaveRequestMetrics } from '../pages/Staff/pengajuan-izin/PengajuanIzinSection';

export type TodayParticipantStatus =
  | 'Hadir'
  | 'Hadir (Telat)'
  | 'Belum Presensi Pulang'
  | 'Izin'
  | 'Tidak Hadir'
  | 'Belum Presensi';

export type AttendanceModeValue = 'check_in' | 'check_out';
export type UpdateStatusValue = 'hadir' | 'hadir_telat' | 'izin' | 'tidak_hadir';
export type LeaveTypeOption = 'Izin' | 'Sakit';
export type CheckoutLocationOption = 'in_office' | 'outside_office';

export type TodayParticipant = {
  participant_user_id: string;
  name: string;
  user_name: string;
  institution_type: string;
  institution_name: string;
  program_type: string;
  phone: string;
  status: TodayParticipantStatus;
  is_late: boolean;
  late_minutes: number;
  late_seconds?: number;
  late_duration_label?: string;
  late_duration_compact_label?: string;
  late_reason: string | null;
  leave_type: string | null;
  leave_reason: string | null;
  check_in_at: string | null;
  check_out_at: string | null;
  check_in_photo_id?: string | null;
  check_out_photo_id?: string | null;
  check_in_by_staff?: boolean;
  check_out_by_staff?: boolean;
  checkout_outside_radius: boolean;
};

export type AttendanceSummaryRow = {
  name: string;
  institution_type: string;
  institution_name: string;
  program_type: string;
  phone: string;
};

export type AbsentParticipant = {
  name: string;
  institution_name: string;
  program_type: string;
  phone: string;
};

export type ActiveShift = {
  shift_id: string;
  nama_shift: string;
  start_shift: string;
  end_shift: string;
  hari: ShiftDay[];
  late_tolerance_minutes?: number;
  alamat: string;
  is_open_today: boolean;
  today_day: string;
};

export type StaffStats = {
  selectedDate: string;
  todayDate: string;
  participants: number;
  checkedIn: number;
  notPresent: number;
  attendance: AttendanceSummaryRow[];
  absentParticipants: AbsentParticipant[];
  todayParticipants: TodayParticipant[];
  activeShift: ActiveShift | null;
  attendanceSystemActive: boolean;
  attendanceOpenToday: boolean;
};

export async function fetchStaffDashboardStats(targetDate: string, fallbackTodayDate: string): Promise<StaffStats> {
  const params = new URLSearchParams();
  if (targetDate) params.set('date', targetDate);
  const response = await fetch(`/api/staff/dashboard/stats?${params.toString()}`, {
    credentials: 'include',
    cache: 'no-store',
  });
  if (!response.ok) throw new Error('Data presensi gagal dimuat');
  const payload = await response.json() as {
    selectedDate?: string;
    todayDate?: string;
    metrics: { participants: number; checkedIn: number; notPresent: number };
    attendance: AttendanceSummaryRow[];
    absentParticipants: AbsentParticipant[];
    todayParticipants?: TodayParticipant[];
    activeShift: ActiveShift | null;
    attendanceSystemActive: boolean;
    attendanceOpenToday: boolean;
  };
  return {
    selectedDate: payload.selectedDate ?? targetDate,
    todayDate: payload.todayDate ?? fallbackTodayDate,
    ...payload.metrics,
    attendance: payload.attendance,
    absentParticipants: payload.absentParticipants,
    todayParticipants: payload.todayParticipants ?? [],
    activeShift: payload.activeShift,
    attendanceSystemActive: payload.attendanceSystemActive,
    attendanceOpenToday: payload.attendanceOpenToday,
  };
}

export async function fetchStaffLeaveMetrics(): Promise<LeaveRequestMetrics | null> {
  const response = await fetch('/api/staff/leave-requests', {
    credentials: 'include',
    cache: 'no-store',
  });
  if (!response.ok) return null;
  const data = (await response.json().catch(() => ({}))) as { requests?: Array<{ status?: string }> };
  if (!Array.isArray(data.requests)) return null;
  return {
    total: data.requests.length,
    pending: data.requests.filter((item) => item.status === 'Menunggu').length,
    approved: data.requests.filter((item) => item.status === 'Disetujui').length,
    rejected: data.requests.filter((item) => item.status === 'Ditolak').length,
  };
}

export async function updateStaffAttendanceToday(
  participantUserId: string,
  requestBody: Record<string, unknown>,
): Promise<void> {
  const response = await fetch(`/api/staff/attendance-today/${participantUserId}`, {
    method: 'PUT',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(requestBody),
  });
  const data = await response.json().catch(() => ({})) as { message?: string };
  if (!response.ok) {
    throw new Error(typeof data.message === 'string' ? data.message : 'Status presensi gagal diperbarui');
  }
}
