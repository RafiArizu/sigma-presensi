import { formatLateDurationHms } from '../../../utils/lateDuration';
import type { SelectDropdownOption } from '../../../components/SelectDropdown';
import type {
  AttendanceModeValue,
  CheckoutLocationOption,
  LeaveTypeOption,
  TodayParticipant,
  TodayParticipantStatus,
  UpdateStatusValue,
} from '../../../api/staffPantauPresensi';

export const MAX_LATE_DURATION_MINUTES = 720;

export const STATUS_FILTER_OPTIONS: readonly SelectDropdownOption<'all' | TodayParticipantStatus>[] = [
  { value: 'all', label: 'Semua status' },
  { value: 'Hadir', label: 'Hadir' },
  { value: 'Hadir (Telat)', label: 'Hadir (Telat)' },
  { value: 'Izin', label: 'Izin' },
  { value: 'Belum Presensi', label: 'Belum Presensi' },
  { value: 'Belum Presensi Pulang', label: 'Belum Presensi Pulang' },
  { value: 'Tidak Hadir', label: 'Tidak Hadir' },
];

export type UpdateFormState = {
  attendanceMode: AttendanceModeValue;
  status: UpdateStatusValue;
  lateMinutes: number;
  reason: string;
  leaveType: LeaveTypeOption;
  checkoutLocation: CheckoutLocationOption;
};

export function currentJakartaDate(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date());
}

export function formatDisplayDate(isoDate: string): string {
  const parsed = new Date(`${isoDate}T00:00:00+07:00`);
  if (Number.isNaN(parsed.getTime())) return isoDate;
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'Asia/Jakarta',
  }).format(parsed);
}

export function formatLateDurationLabel(totalMinutes: number): string {
  const safeMinutes = Math.max(1, Math.min(MAX_LATE_DURATION_MINUTES, Math.floor(Number.isFinite(totalMinutes) ? totalMinutes : 1)));
  return formatLateDurationHms(null, safeMinutes);
}

export function formatClock(value: string | null): string {
  if (!value) return '-';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return '-';
  return new Intl.DateTimeFormat('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Jakarta',
  }).format(parsed);
}

export function statusClass(status: TodayParticipantStatus): string {
  if (status === 'Hadir') return 'staff-monitor-badge staff-monitor-status-present';
  if (status === 'Hadir (Telat)') return 'staff-monitor-badge staff-monitor-status-late';
  if (status === 'Belum Presensi Pulang') return 'staff-monitor-badge staff-monitor-status-pending-checkout';
  if (status === 'Izin') return 'staff-monitor-badge staff-monitor-status-leave';
  if (status === 'Tidak Hadir') return 'staff-monitor-badge staff-monitor-status-absent';
  return 'staff-monitor-badge staff-monitor-status-pending';
}

export function formatStatusLabel(participant: TodayParticipant): string {
  if (participant.status === 'Hadir (Telat)') {
    const duration = participant.late_duration_label ?? formatLateDurationHms(participant.late_seconds, participant.late_minutes);
    return `Hadir (Telat ${duration})`;
  }
  if (participant.status === 'Izin' && participant.leave_type) return participant.leave_type;
  return participant.status;
}

export function initialUpdateForm(participant: TodayParticipant, defaultTolerance: number): UpdateFormState {
  const checkoutLocation: CheckoutLocationOption = participant.checkout_outside_radius ? 'outside_office' : 'in_office';
  if (participant.status === 'Belum Presensi Pulang') {
    return {
      attendanceMode: 'check_out',
      status: participant.is_late ? 'hadir_telat' : 'hadir',
      lateMinutes: Math.max(1, Math.min(MAX_LATE_DURATION_MINUTES, participant.late_minutes || defaultTolerance || 5)),
      reason: participant.late_reason ?? '',
      leaveType: 'Izin',
      checkoutLocation,
    };
  }
  if (participant.status === 'Hadir (Telat)') {
    return {
      attendanceMode: 'check_in',
      status: 'hadir_telat',
      lateMinutes: Math.max(1, Math.min(MAX_LATE_DURATION_MINUTES, participant.late_minutes || defaultTolerance || 5)),
      reason: participant.late_reason ?? '',
      leaveType: 'Izin',
      checkoutLocation,
    };
  }
  if (participant.status === 'Izin') {
    return {
      attendanceMode: 'check_in',
      status: 'izin',
      lateMinutes: Math.max(1, Math.min(MAX_LATE_DURATION_MINUTES, defaultTolerance || 5)),
      reason: participant.leave_reason ?? '',
      leaveType: participant.leave_type === 'Sakit' ? 'Sakit' : 'Izin',
      checkoutLocation,
    };
  }
  if (participant.status === 'Tidak Hadir') {
    return {
      attendanceMode: 'check_in',
      status: 'tidak_hadir',
      lateMinutes: Math.max(1, Math.min(MAX_LATE_DURATION_MINUTES, defaultTolerance || 5)),
      reason: '',
      leaveType: 'Izin',
      checkoutLocation,
    };
  }
  return {
    attendanceMode: 'check_in',
    status: 'hadir',
    lateMinutes: Math.max(1, defaultTolerance || 5),
    reason: '',
    leaveType: 'Izin',
    checkoutLocation,
  };
}
