import type { SharedCalendarDayRecord, SharedCalendarSummary } from '../components/AttendanceCalendarBoard';

export type LeaveItem = {
  id: string;
  type: string;
  start_date: string;
  end_date: string;
  reason: string;
  status: 'pending' | 'approved' | 'rejected' | 'cancelled';
  decision_reason: string | null;
};

export type DashboardResponse = {
  month: string;
  today_date: string;
  participant: {
    user_id: string;
    user_name: string;
    nama_lengkap: string;
    jenis_institut_pendidikan: string;
    nama_institut_pendidikan: string;
    jenis_prakerin: string;
    mulai_prakerin: string;
    selesai_prakerin: string;
    placement_status: 'Aktif' | 'Selesai';
    staff_name: string | null;
  };
  today: {
    work_date: string;
    status: string;
    is_open_today: boolean;
    check_in_window_open?: boolean;
    check_in_window_status?: 'open' | 'not_open' | 'closed';
    check_in_at: string | null;
    check_out_at: string | null;
    is_late: boolean;
    late_minutes: number;
    late_seconds?: number;
    late_duration_label?: string;
    late_duration_compact_label?: string;
    current_late_minutes?: number;
    current_late_seconds?: number;
    current_late_duration_label?: string;
    late_reason: string | null;
    checkout_outside_radius: boolean;
    leave_type: string | null;
    leave_reason: string | null;
    active_shift: {
      nama_shift: string;
      check_in_open_time?: string;
      start_shift: string;
      end_shift: string;
      hari: string[];
      late_tolerance_minutes: number;
      allow_checkout_outside_radius: boolean;
      alamat: string;
      radius_meters: string;
    } | null;
  };
  missedCheckout: {
    work_date: string;
    check_in_at: string;
    location: { alamat: string };
  } | null;
  summary: SharedCalendarSummary;
  days: SharedCalendarDayRecord[];
  recentLeaves: LeaveItem[];
};

export type CalendarCardMode = 'calendar' | 'all';
export type RecapStatusFilter = 'all' | 'hadir' | 'telat' | 'tidak_hadir' | 'izin';

export type AttendanceRecapMetrics = SharedCalendarSummary & {
  attendanceRate: number;
};

export type MonthlyBreakdownItem = {
  month: string;
  label: string;
  summary: AttendanceRecapMetrics;
};

export async function fetchPesertaDashboard(
  targetMonth: string,
  errorFallback = 'Statistik kehadiran peserta gagal dimuat',
): Promise<DashboardResponse> {
  const response = await fetch(`/api/peserta/dashboard?month=${encodeURIComponent(targetMonth)}`, {
    credentials: 'include',
    cache: 'no-store',
  });
  const json = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(typeof json.message === 'string' ? json.message : errorFallback);
  }
  return json as DashboardResponse;
}
