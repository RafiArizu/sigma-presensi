export type ShiftStatus = 'Aktif' | 'Non Aktif';

export type ScheduleItem = {
  shift_id: string;
  nama_shift: string;
  check_in_open_time?: string;
  start_shift: string;
  end_shift: string;
  hari: string[];
  late_tolerance_minutes: number;
  allow_checkout_outside_radius: boolean;
  shift_status: ShiftStatus;
  location_id: string;
  alamat: string;
  radius_meters: string;
};

export type ActiveScheduleItem = ScheduleItem & {
  is_open_today: boolean;
  today_day: string;
};

export type ScheduleOverview = {
  activeShift: ActiveScheduleItem | null;
  schedules: ScheduleItem[];
  summary: {
    total: number;
    active: number;
    inactive: number;
  };
  currentMonth: string;
};

export async function fetchPesertaSchedules(): Promise<ScheduleOverview> {
  const response = await fetch('/api/peserta/schedules', {
    credentials: 'include',
    cache: 'no-store',
  });
  const json = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(typeof json.message === 'string' ? json.message : 'Data jadwal prakerin gagal dimuat.');
  }
  return json as ScheduleOverview;
}
