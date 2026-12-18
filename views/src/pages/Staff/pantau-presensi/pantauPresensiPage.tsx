import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { formatLateDurationHms } from '../../../utils/lateDuration';
import UsersPageShell from '../../../components/usersPageShell';
import BlueScrollArea from '../../../components/BlueScrollArea';
import PresensiFeedback, { type PresensiFeedbackNotice } from '../../../components/PresensiFeedback';
import EvidencePreviewModal, { AttendanceEvidenceCards, type EvidencePreviewTarget } from '../../../components/EvidencePreviewModal';
import SearchInput from '../../../components/SearchInput';
import SelectDropdown, { type SelectDropdownOption } from '../../../components/SelectDropdown';
import TimePickerDropdown, { padTwoDigits } from '../../../components/TimePickerDropdown';
import AttendanceCalendarCard from './AttendanceCalendarCard';
import PengajuanIzinSection, { type LeaveRequestMetrics } from '../pengajuan-izin/PengajuanIzinSection';
import { formatShiftDaysSummary, type ShiftDay } from '../jadwal-lokasi/jadwalLokasiCreatePage';
import extStyles from '../../../styles/ShiftScheduleExtension.module.css';
import '../../../styles/AdminDashboard.css';
import editOrUpdateIcon from '../../../assets/icons/icon-edit-or-update.svg';
import searchIcon from '../../../assets/icons/icons-search.svg';

type TodayParticipantStatus = 'Hadir' | 'Hadir (Telat)' | 'Belum Presensi Pulang' | 'Izin' | 'Tidak Hadir' | 'Belum Presensi';
type AttendanceModeValue = 'check_in' | 'check_out';
type UpdateStatusValue = 'hadir' | 'hadir_telat' | 'izin' | 'tidak_hadir';
type LeaveTypeOption = 'Izin' | 'Sakit';
type CheckoutLocationOption = 'in_office' | 'outside_office';

const STATUS_FILTER_OPTIONS: readonly SelectDropdownOption<'all' | TodayParticipantStatus>[] = [
  { value: 'all', label: 'Semua status' },
  { value: 'Hadir', label: 'Hadir' },
  { value: 'Hadir (Telat)', label: 'Hadir (Telat)' },
  { value: 'Izin', label: 'Izin' },
  { value: 'Belum Presensi', label: 'Belum Presensi' },
  { value: 'Belum Presensi Pulang', label: 'Belum Presensi Pulang' },
  { value: 'Tidak Hadir', label: 'Tidak Hadir' },
];

type TodayParticipant = {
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

type Attendance = { name: string; institution_type: string; institution_name: string; program_type: string; phone: string };
type AbsentParticipant = { name: string; institution_name: string; program_type: string; phone: string };
type ActiveShift = {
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

type StaffStats = {
  selectedDate: string;
  todayDate: string;
  participants: number;
  checkedIn: number;
  notPresent: number;
  attendance: Attendance[];
  absentParticipants: AbsentParticipant[];
  todayParticipants: TodayParticipant[];
  activeShift: ActiveShift | null;
  attendanceSystemActive: boolean;
  attendanceOpenToday: boolean;
};

function currentJakartaDate(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date());
}

function formatDisplayDate(isoDate: string): string {
  const parsed = new Date(`${isoDate}T00:00:00+07:00`);
  if (Number.isNaN(parsed.getTime())) return isoDate;
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'Asia/Jakarta',
  }).format(parsed);
}

type UpdateFormState = {
  attendanceMode: AttendanceModeValue;
  status: UpdateStatusValue;
  lateMinutes: number;
  reason: string;
  leaveType: LeaveTypeOption;
  checkoutLocation: CheckoutLocationOption;
};

function MonitorIcon({ type }: { type: 'users' | 'check' | 'clock' }) {
  const paths = {
    users: 'M16 19v-1.4a3.6 3.6 0 0 0-3.6-3.6H6.6A3.6 3.6 0 0 0 3 17.6V19m6-7a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Zm5.4-6.2a3.5 3.5 0 0 1 0 6.4M15.4 14a3.6 3.6 0 0 1 4.6 3.4V19',
    check: 'm5 12 4 4L19 6',
    clock: 'M12 6v6l4 2M21 12a9 9 0 1 1-18 0a9 9 0 0 1 18 0Z',
  };
  return <svg className="dashboard-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[type]} /></svg>;
}

const MAX_LATE_DURATION_MINUTES = 720;

function formatLateDurationLabel(totalMinutes: number): string {
  const safeMinutes = Math.max(1, Math.min(MAX_LATE_DURATION_MINUTES, Math.floor(Number.isFinite(totalMinutes) ? totalMinutes : 1)));
  return formatLateDurationHms(null, safeMinutes);
}

function formatClock(value: string | null): string {
  if (!value) return '-';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return '-';
  return new Intl.DateTimeFormat('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Jakarta',
  }).format(parsed);
}

function statusClass(status: TodayParticipantStatus): string {
  if (status === 'Hadir') return 'staff-monitor-badge staff-monitor-status-present';
  if (status === 'Hadir (Telat)') return 'staff-monitor-badge staff-monitor-status-late';
  if (status === 'Belum Presensi Pulang') return 'staff-monitor-badge staff-monitor-status-pending-checkout';
  if (status === 'Izin') return 'staff-monitor-badge staff-monitor-status-leave';
  if (status === 'Tidak Hadir') return 'staff-monitor-badge staff-monitor-status-absent';
  return 'staff-monitor-badge staff-monitor-status-pending';
}

function formatStatusLabel(participant: TodayParticipant): string {
  if (participant.status === 'Hadir (Telat)') {
    const duration = participant.late_duration_label ?? formatLateDurationHms(participant.late_seconds, participant.late_minutes);
    return `Hadir (Telat ${duration})`;
  }
  if (participant.status === 'Izin' && participant.leave_type) {
    return participant.leave_type;
  }
  return participant.status;
}

function initialUpdateForm(participant: TodayParticipant, defaultTolerance: number): UpdateFormState {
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
    const leaveType: LeaveTypeOption = participant.leave_type === 'Sakit' ? 'Sakit' : 'Izin';
    return {
      attendanceMode: 'check_in',
      status: 'izin',
      lateMinutes: Math.max(1, Math.min(MAX_LATE_DURATION_MINUTES, defaultTolerance || 5)),
      reason: participant.leave_reason ?? '',
      leaveType,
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

export type MonitorTab = 'presensi' | 'izin';

export default function StaffAttendanceMonitorPage({
  initialTab = 'presensi',
}: {
  initialTab?: MonitorTab;
}) {
  const [activeTab, setActiveTab] = useState<MonitorTab>(initialTab);
  const [leaveMetrics, setLeaveMetrics] = useState<LeaveRequestMetrics>({
    total: 0,
    pending: 0,
    approved: 0,
    rejected: 0,
  });
  const [stats, setStats] = useState<StaffStats | null>(null);
  const [error, setError] = useState('');
  const [selectedDate, setSelectedDate] = useState<string>(currentJakartaDate);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | TodayParticipantStatus>('all');
  const [viewParticipant, setViewParticipant] = useState<TodayParticipant | null>(null);
  const [editParticipant, setEditParticipant] = useState<TodayParticipant | null>(null);
  const [previewEvidence, setPreviewEvidence] = useState<EvidencePreviewTarget | null>(null);
  const [form, setForm] = useState<UpdateFormState>({
    attendanceMode: 'check_in',
    status: 'hadir',
    lateMinutes: 5,
    reason: '',
    leaveType: 'Izin',
    checkoutLocation: 'in_office',
  });
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [feedback, setFeedback] = useState<PresensiFeedbackNotice | null>(null);
  const [calendarRefreshTrigger, setCalendarRefreshTrigger] = useState(0);
  const [calendarFocus, setCalendarFocus] = useState<{ participantId: string; seq: number } | null>(null);
  const [selectedCalendarParticipantId, setSelectedCalendarParticipantId] = useState('');

  const loadStats = useCallback(async (targetDate: string = selectedDate) => {
    try {
      setError('');
      const params = new URLSearchParams();
      if (targetDate) params.set('date', targetDate);
      const response = await fetch(`/api/staff/dashboard/stats?${params.toString()}`, { credentials: 'include', cache: 'no-store' });
      if (!response.ok) throw new Error('Data presensi gagal dimuat');
      const payload = await response.json() as {
        selectedDate?: string;
        todayDate?: string;
        metrics: Omit<StaffStats, 'selectedDate' | 'todayDate' | 'attendance' | 'absentParticipants' | 'todayParticipants' | 'activeShift' | 'attendanceSystemActive' | 'attendanceOpenToday'>;
        attendance: Attendance[];
        absentParticipants: AbsentParticipant[];
        todayParticipants?: TodayParticipant[];
        activeShift: ActiveShift | null;
        attendanceSystemActive: boolean;
        attendanceOpenToday: boolean;
      };
      setStats({
        selectedDate: payload.selectedDate ?? targetDate,
        todayDate: payload.todayDate ?? currentJakartaDate(),
        ...payload.metrics,
        attendance: payload.attendance,
        absentParticipants: payload.absentParticipants,
        todayParticipants: payload.todayParticipants ?? [],
        activeShift: payload.activeShift,
        attendanceSystemActive: payload.attendanceSystemActive,
        attendanceOpenToday: payload.attendanceOpenToday,
      });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Data presensi gagal dimuat');
    }
  }, [selectedDate]);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    void loadStats(selectedDate);
  }, [loadStats, selectedDate]);

  useEffect(() => {
    let active = true;
    fetch('/api/staff/leave-requests', { credentials: 'include', cache: 'no-store' })
      .then(async (response) => {
        if (!response.ok) return;
        const data = (await response.json().catch(() => ({}))) as { requests?: Array<{ status?: string }> };
        if (!active || !Array.isArray(data.requests)) return;
        setLeaveMetrics({
          total: data.requests.length,
          pending: data.requests.filter((item) => item.status === 'Menunggu').length,
          approved: data.requests.filter((item) => item.status === 'Disetujui').length,
          rejected: data.requests.filter((item) => item.status === 'Ditolak').length,
        });
      })
      .catch(() => { /* fallback when section loads */ });
    return () => { active = false; };
  }, []);

  const handleLeaveMetricsChange = useCallback((metrics: LeaveRequestMetrics) => {
    setLeaveMetrics(metrics);
  }, []);

  const handleLeaveDecided = useCallback(async () => {
    await loadStats(selectedDate);
    setCalendarRefreshTrigger((count) => count + 1);
  }, [loadStats, selectedDate]);

  useEffect(() => {
    if (!viewParticipant && !editParticipant) return undefined;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== 'Escape') return;
      if (editParticipant && !saving) setEditParticipant(null);
      if (viewParticipant) setViewParticipant(null);
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [editParticipant, saving, viewParticipant]);

  const activeShift = stats?.activeShift ?? null;
  const todayDate = stats?.todayDate ?? currentJakartaDate();
  const isViewingToday = selectedDate === todayDate;
  const selectedDateLabel = formatDisplayDate(selectedDate);

  function focusCalendarOnParticipant(participantUserId: string) {
    setSelectedCalendarParticipantId(participantUserId);
    setCalendarFocus((current) => ({
      participantId: participantUserId,
      seq: (current?.seq ?? 0) + 1,
    }));
  }

  function toggleCalendarParticipantRow(participantUserId: string) {
    if (selectedCalendarParticipantId === participantUserId) {
      setSelectedCalendarParticipantId('');
      return;
    }
    focusCalendarOnParticipant(participantUserId);
  }

  function openDetailModal(participant: TodayParticipant) {
    focusCalendarOnParticipant(participant.participant_user_id);
    setViewParticipant(participant);
  }

  function openUpdateModal(participant: TodayParticipant) {
    setViewParticipant(null);
    setSaveError('');
    focusCalendarOnParticipant(participant.participant_user_id);
    setForm(initialUpdateForm(participant, activeShift?.late_tolerance_minutes ?? 5));
    setEditParticipant(participant);
  }

  async function submitUpdate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editParticipant) return;
    if (form.attendanceMode === 'check_in' && form.status === 'hadir_telat') {
      if (!form.lateMinutes || form.lateMinutes < 1 || form.lateMinutes > MAX_LATE_DURATION_MINUTES) {
        setSaveError('Durasi keterlambatan harus antara 1 menit sampai 12 jam (720 menit).');
        return;
      }
      if (!form.reason.trim()) {
        setSaveError('Keterangan keterlambatan wajib diisi saat status Hadir (Telat).');
        return;
      }
    }

    setSaving(true);
    setSaveError('');
    try {
      const requestBody = form.attendanceMode === 'check_out'
        ? {
            attendanceMode: 'check_out',
            workDate: selectedDate,
            checkoutLocation: form.checkoutLocation,
          }
        : {
            attendanceMode: 'check_in',
            workDate: selectedDate,
            status: form.status,
            ...(form.status === 'hadir_telat' ? { lateMinutes: form.lateMinutes } : {}),
            ...(form.status === 'izin' ? { leaveType: form.leaveType } : {}),
            ...(form.reason.trim() ? { reason: form.reason.trim() } : {}),
          };

      const response = await fetch(`/api/staff/attendance-today/${editParticipant.participant_user_id}`, {
        method: 'PUT',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(requestBody),
      });
      const data = await response.json().catch(() => ({})) as { message?: string };
      if (!response.ok) {
        throw new Error(typeof data.message === 'string' ? data.message : 'Status presensi gagal diperbarui');
      }

      const targetName = editParticipant.name;
      const isCheckout = form.attendanceMode === 'check_out';
      const statusDetail = isCheckout
        ? (form.checkoutLocation === 'outside_office' ? 'Pulang Di Luar Kantor' : 'Pulang Di Kantor')
        : form.status === 'hadir_telat'
          ? `Hadir (Telat ${formatLateDurationLabel(form.lateMinutes)})`
          : form.status === 'izin'
            ? form.leaveType
            : form.status === 'tidak_hadir'
              ? 'Tidak Hadir'
              : 'Hadir';
      setEditParticipant(null);
      await loadStats();
      setCalendarRefreshTrigger((count) => count + 1);
      setFeedback({
        title: 'Presensi Berhasil',
        kicker: isCheckout
          ? 'PRESENSI PULANG'
          : isViewingToday
            ? 'PRESENSI HARI INI'
            : `PRESENSI ${selectedDateLabel.toUpperCase()}`,
        message: isViewingToday
          ? `Presensi ${targetName} berhasil disimpan ke sistem SIGMA.`
          : `Presensi ${targetName} untuk tanggal ${selectedDateLabel} berhasil disimpan ke sistem SIGMA.`,
        detail: statusDetail,
      });
    } catch (reason) {
      setSaveError(reason instanceof Error ? reason.message : 'Status presensi gagal diperbarui');
    } finally {
      setSaving(false);
    }
  }

  const visibleParticipants = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return (stats?.todayParticipants ?? []).filter((participant) => {
      const matchesStatus = statusFilter === 'all' || participant.status === statusFilter;
      const matchesSearch = !query || `${participant.name} ${participant.user_name} ${participant.institution_name} ${participant.program_type} ${participant.phone}`
        .toLowerCase()
        .includes(query);
      return matchesStatus && matchesSearch;
    });
  }, [searchQuery, stats?.todayParticipants, statusFilter]);

  const checkedIn = stats?.checkedIn ?? 0;
  const participants = stats?.participants ?? 0;
  const progress = participants ? Math.min(100, Math.round((checkedIn / participants) * 100)) : 0;
  const isPresensiTab = activeTab === 'presensi';

  return (
    <UsersPageShell
      role="staff_presensi"
      eyebrow={isPresensiTab ? 'STAFF PRESENSI / PANTAU PRESENSI' : 'STAFF PRESENSI / PENGAJUAN IZIN'}
      title={isPresensiTab ? 'Pantau Presensi' : 'Pengajuan Izin'}
      description={isPresensiTab
        ? 'Pantau status kehadiran peserta pada hari berjalan.'
        : 'Tinjau dan kelola pengajuan izin kehadiran peserta.'}
    >
      <div className="staff-monitor-page">
        <section className="staff-monitor-heading">
          <div>
            <h1>{isPresensiTab ? 'Absensi peserta hari ini' : 'Pengajuan izin peserta'}</h1>
          </div>
          {stats && (
            <span
              className={`${extStyles.systemPill} ${
                !activeShift
                  ? extStyles.systemPillInactive
                  : activeShift.is_open_today
                    ? extStyles.systemPillOpen
                    : extStyles.systemPillClosed
              }`}
            >
              {!activeShift
                ? 'Sistem Presensi Non Aktif'
                : activeShift.is_open_today
                  ? `Aktif · ${activeShift.nama_shift} (${activeShift.start_shift.slice(0, 5)}–${activeShift.end_shift.slice(0, 5)})`
                  : `Hari ini (${activeShift.today_day}) di luar jadwal (${formatShiftDaysSummary(activeShift.hari)})`}
            </span>
          )}
        </section>

        {error && <p className="dashboard-stats-note" role="alert">{error}. Coba muat ulang halaman.</p>}

        <section className="staff-monitor-metrics" aria-label={isPresensiTab ? 'Ringkasan presensi' : 'Ringkasan pengajuan izin'}>
          {isPresensiTab ? (
            <>
              <article><span className="staff-monitor-icon staff-monitor-icon-navy"><MonitorIcon type="users" /></span><div><span>Peserta aktif</span><strong>{participants}</strong></div></article>
              <article><span className="staff-monitor-icon staff-monitor-icon-teal"><MonitorIcon type="check" /></span><div><span>Sudah Absensi</span><strong>{checkedIn}</strong></div></article>
              <article><span className="staff-monitor-icon staff-monitor-icon-red"><MonitorIcon type="clock" /></span><div><span>Belum Absensi</span><strong>{stats?.notPresent ?? 0}</strong></div></article>
            </>
          ) : (
            <>
              <article><span className="staff-monitor-icon staff-monitor-icon-navy"><MonitorIcon type="users" /></span><div><span>Total pengajuan</span><strong>{leaveMetrics.total}</strong></div></article>
              <article><span className="staff-monitor-icon staff-monitor-icon-red"><MonitorIcon type="clock" /></span><div><span>Menunggu ditinjau</span><strong>{leaveMetrics.pending}</strong></div></article>
              <article><span className="staff-monitor-icon staff-monitor-icon-teal"><MonitorIcon type="check" /></span><div><span>Disetujui</span><strong>{leaveMetrics.approved}</strong></div></article>
            </>
          )}
        </section>

        <div className={extStyles.tabBar} role="tablist" aria-label="Pantau presensi dan pengajuan izin">
          <button
            type="button"
            role="tab"
            id="tab-presensi"
            aria-selected={isPresensiTab}
            aria-controls="panel-presensi"
            className={`${extStyles.tabButton} ${isPresensiTab ? extStyles.tabButtonActive : ''}`}
            onClick={() => setActiveTab('presensi')}
          >
            <span>Pantau Presensi</span>
            <span className={extStyles.tabBadge}>{participants}</span>
          </button>
          <button
            type="button"
            role="tab"
            id="tab-izin"
            aria-selected={!isPresensiTab}
            aria-controls="panel-izin"
            className={`${extStyles.tabButton} ${!isPresensiTab ? extStyles.tabButtonActive : ''}`}
            onClick={() => setActiveTab('izin')}
          >
            <span>Pengajuan Izin</span>
            <span className={extStyles.tabBadge}>{leaveMetrics.pending}</span>
          </button>
        </div>

        {isPresensiTab ? (
          <div id="panel-presensi" role="tabpanel" aria-labelledby="tab-presensi" className={extStyles.panelContent}>

        <section className="staff-dashboard-progress" aria-label="Progress presensi hari ini">
          <div className="staff-dashboard-progress-heading">
            <div>
              <span className="admin-kicker">PROGRESS HARI INI</span>
              <h2>Presensi peserta hari ini</h2>
            </div>
            <strong>{checkedIn} / {participants} peserta</strong>
          </div>
          <div className="staff-dashboard-progress-track"><span style={{ width: `${progress}%` }} /></div>
          <div className="staff-dashboard-progress-meta">
            <span>{progress}% peserta sudah check-in</span>
            <span>{stats?.absentParticipants.length ?? 0} belum presensi</span>
          </div>
        </section>

        <section className="staff-monitor-layout">
          <article className="staff-monitor-table-card staff-participants-card">
            <div className="staff-monitor-card-heading">
              <div>
                <span className="admin-kicker">
                  {isViewingToday ? 'KELOLA PRESENSI HARI INI' : 'REKAP PRESENSI HARIAN'}
                </span>
                <h2>
                  {isViewingToday
                    ? 'Kelola Presensi Peserta Hari ini'
                    : `Rekap Presensi Peserta · ${selectedDateLabel}`}
                </h2>
              </div>
              <span className="staff-dashboard-count"><MonitorIcon type="users" /> {visibleParticipants.length} peserta</span>
            </div>

            <div className="staff-monitor-toolbar">
              <SearchInput
                ariaLabel="Cari peserta"
                size="sm"
                className="staff-monitor-search-input"
                value={searchQuery}
                onChange={(nextValue) => setSearchQuery(nextValue)}
                placeholder="Cari nama peserta atau institusi..."
              />
              <SelectDropdown
                ariaLabel="Filter status presensi"
                size="sm"
                className="staff-monitor-status-filter"
                value={statusFilter}
                options={STATUS_FILTER_OPTIONS}
                onChange={(nextValue) => setStatusFilter(nextValue)}
              />
              <input
                type="date"
                aria-label="Pilih tanggal rekap presensi"
                value={selectedDate}
                max={todayDate}
                onChange={(event) => setSelectedDate(event.target.value || todayDate)}
              />
            </div>

            <BlueScrollArea className="staff-participants-table-wrap staff-participants-list-wrap staff-monitor-table-wrap">
              <div className="staff-participants-hscroll">
                <table className={`staff-participants-table staff-monitor-manage-table ${extStyles.monitorTable}`}>
                  <thead>
                    <tr>
                      <th>Peserta</th>
                      <th>Institusi</th>
                      <th>Status</th>
                      <th>Masuk / Pulang</th>
                      <th>Aksi</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleParticipants.length ? visibleParticipants.map((participant) => {
                      const isSelected = participant.participant_user_id === selectedCalendarParticipantId;
                      return (
                        <tr
                          key={participant.participant_user_id}
                          tabIndex={0}
                          aria-selected={isSelected}
                          className={`${extStyles.locationRowSelectable} ${isSelected ? extStyles.locationRowSelected : ''}`}
                          onClick={() => toggleCalendarParticipantRow(participant.participant_user_id)}
                          onKeyDown={(event) => {
                            if (event.key === 'Enter' || event.key === ' ') {
                              event.preventDefault();
                              toggleCalendarParticipantRow(participant.participant_user_id);
                            }
                          }}
                        >
                          <td>
                            <strong>{participant.name}</strong>
                          </td>
                          <td>
                            <strong>{participant.institution_name}</strong>
                            <small>{participant.program_type}</small>
                          </td>
                          <td>
                            <span className={statusClass(participant.status)}>
                              {formatStatusLabel(participant)}
                            </span>
                            {participant.status === 'Belum Presensi Pulang' && participant.is_late && (
                              <small>Telat {participant.late_duration_compact_label ?? formatLateDurationHms(participant.late_seconds, participant.late_minutes)}</small>
                            )}
                            {participant.status === 'Tidak Hadir' && participant.check_in_at && (
                              <small>Masuk tercatat · Tidak pulang</small>
                            )}
                          </td>
                          <td>
                            <strong>Masuk {formatClock(participant.check_in_at)}</strong>
                            <small>Pulang {formatClock(participant.check_out_at)}</small>
                          </td>
                          <td>
                            <div
                              className="staff-participant-actions staff-monitor-link-actions"
                              onClick={(event) => event.stopPropagation()}
                              onKeyDown={(event) => event.stopPropagation()}
                            >
                              <button
                                type="button"
                                className="staff-action-icon-btn staff-action-detail-icon"
                                onClick={() => openDetailModal(participant)}
                                aria-label={`Detail presensi ${participant.name}`}
                                title="Detail"
                              >
                                <img src={searchIcon} alt="" aria-hidden="true" className="staff-action-icon-svg" />
                              </button>
                              <button
                                type="button"
                                className="staff-action-icon-btn staff-action-edit-icon"
                                onClick={() => openUpdateModal(participant)}
                                aria-label={`Update presensi ${participant.name}`}
                                title="Update"
                              >
                                <img src={editOrUpdateIcon} alt="" aria-hidden="true" className="staff-action-icon-svg" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    }) : (
                      <tr>
                        <td className="staff-participants-empty" colSpan={5}>
                          {stats?.todayParticipants.length
                            ? 'Peserta tidak ditemukan. Coba ubah pencarian atau filter status.'
                            : 'Belum ada peserta aktif hari ini.'}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </BlueScrollArea>
          </article>

          <aside className="staff-monitor-absent-card">
            <div className="staff-monitor-card-heading">
              <div><span className="admin-kicker">PERLU DITINDAKLANJUTI</span><h2>Belum presensi</h2></div>
              <span className="staff-dashboard-count">{stats?.absentParticipants.length ?? 0}</span>
            </div>
            {stats?.absentParticipants.length ? (
              <BlueScrollArea className="staff-monitor-absent-list">
                {stats.absentParticipants.map((participant) => (
                  <div key={`${participant.name}-${participant.phone}`}>
                    <span className="staff-monitor-absent-icon"><MonitorIcon type="users" /></span>
                    <span>
                      <strong>{participant.name}</strong>
                      <small>{participant.institution_name} · {participant.program_type}</small>
                    </span>
                  </div>
                ))}
              </BlueScrollArea>
            ) : (
              <div className="staff-monitor-empty">
                <MonitorIcon type="check" />
                <strong>Semua peserta sudah tercatat</strong>
              </div>
            )}
          </aside>
        </section>

        <AttendanceCalendarCard
          refreshTrigger={calendarRefreshTrigger}
          focusParticipant={calendarFocus}
          onParticipantChange={setSelectedCalendarParticipantId}
          onAttendanceUpdated={(notice) => {
            void loadStats();
            if (notice) setFeedback(notice);
          }}
        />
          </div>
        ) : (
          <div id="panel-izin" role="tabpanel" aria-labelledby="tab-izin" className={extStyles.panelContent}>
            <PengajuanIzinSection
              onMetricsChange={handleLeaveMetricsChange}
              onLeaveDecided={handleLeaveDecided}
            />
          </div>
        )}
      </div>

      {viewParticipant && (
        <div
          className="user-create-modal-backdrop"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setViewParticipant(null);
          }}
        >
          <BlueScrollArea className="staff-participant-modal-scroll">
            <section className="user-create-modal" role="dialog" aria-modal="true" aria-labelledby="today-status-view-title">
              <div className="staff-participant-modal-heading">
                <div>
                  <span className="admin-kicker">
                    {isViewingToday ? 'DETAIL PRESENSI HARI INI' : `DETAIL PRESENSI · ${selectedDateLabel.toUpperCase()}`}
                  </span>
                  <h2 id="today-status-view-title">{viewParticipant.name}</h2>
                </div>
                <button type="button" onClick={() => setViewParticipant(null)} aria-label="Tutup">×</button>
              </div>

              <div className="staff-participant-detail-profile">
                <span className="staff-participant-profile-icon">
                  <MonitorIcon type="clock" />
                </span>
                <div>
                  <span>Detail presensi</span>
                  <strong>{viewParticipant.name}</strong>
                </div>
              </div>

              <aside className="staff-participant-note staff-participant-password-note" role="note">
                <span className="staff-participant-note-mark" aria-hidden="true">i</span>
                <p>
                  Status hari ini : <strong>{formatStatusLabel(viewParticipant)}</strong>
                </p>
              </aside>

              <div className="staff-participant-detail-grid">
                <span className="staff-participant-detail-item">
                  <div>
                    <small>Status hari ini</small>
                    <strong>{formatStatusLabel(viewParticipant)}</strong>
                  </div>
                </span>
                <span className="staff-participant-detail-item">
                  <div>
                    <small>Keterlambatan</small>
                    <strong>
                      {viewParticipant.is_late
                        ? (viewParticipant.late_duration_label ?? formatLateDurationHms(viewParticipant.late_seconds, viewParticipant.late_minutes))
                        : 'Tidak telat'}
                    </strong>
                  </div>
                </span>
                <span className="staff-participant-detail-item">
                  <div>
                    <small>Lokasi presensi pulang</small>
                    <strong>
                      {viewParticipant.check_out_at
                        ? (viewParticipant.checkout_outside_radius ? 'Di Luar Kantor' : 'Di Kantor')
                        : '-'}
                    </strong>
                  </div>
                </span>
                <span className="staff-participant-detail-item">
                  <div>
                    <small>Keterangan</small>
                    <strong>
                      {viewParticipant.late_reason
                        || viewParticipant.leave_reason
                        || (viewParticipant.status === 'Tidak Hadir' && viewParticipant.check_in_at
                          ? 'Presensi masuk tercatat, tidak melakukan presensi pulang'
                          : viewParticipant.status === 'Belum Presensi Pulang'
                            ? 'Sudah presensi masuk, menunggu presensi pulang'
                            : '-')}
                    </strong>
                  </div>
                </span>
                <span className="staff-participant-detail-item">
                  <div>
                    <small>Jam masuk</small>
                    <strong>{formatClock(viewParticipant.check_in_at)}</strong>
                  </div>
                </span>
                <span className="staff-participant-detail-item">
                  <div>
                    <small>Jam pulang</small>
                    <strong>{formatClock(viewParticipant.check_out_at)}</strong>
                  </div>
                </span>
              </div>

              <AttendanceEvidenceCards
                checkInPhotoId={viewParticipant.check_in_photo_id}
                checkOutPhotoId={viewParticipant.check_out_photo_id}
                checkInAt={viewParticipant.check_in_at}
                checkOutAt={viewParticipant.check_out_at}
                checkInByStaff={viewParticipant.check_in_by_staff}
                checkOutByStaff={viewParticipant.check_out_by_staff}
                participantName={viewParticipant.name}
                dateLabel={isViewingToday ? undefined : selectedDateLabel}
                onSelect={setPreviewEvidence}
              />

              <div className="staff-monitor-modal-actions">
                <button type="button" className="secondary-action" onClick={() => setViewParticipant(null)}>
                  Tutup
                </button>
                <button type="button" className="primary-action" onClick={() => openUpdateModal(viewParticipant)}>
                  Update status
                </button>
              </div>
            </section>
          </BlueScrollArea>
        </div>
      )}

      {editParticipant && (
        <div
          className="user-create-modal-backdrop"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !saving) setEditParticipant(null);
          }}
        >
          <BlueScrollArea className="staff-participant-modal-scroll">
            <section className="user-create-modal" role="dialog" aria-modal="true" aria-labelledby="today-status-edit-title">
              <div className="staff-participant-modal-heading">
                <div>
                  <span className="admin-kicker">
                    {isViewingToday ? 'KELOLA PRESENSI HARI INI' : `KELOLA PRESENSI · ${selectedDateLabel.toUpperCase()}`}
                  </span>
                  <h2 id="today-status-edit-title">Update status presensi</h2>
                </div>
                <button type="button" onClick={() => { if (!saving) setEditParticipant(null); }} aria-label="Tutup">×</button>
              </div>

              <form className="user-form staff-participant-form staff-institution-form" onSubmit={submitUpdate}>
                <div>
                  <aside className="staff-participant-note" role="note">
                    <span className="staff-participant-note-mark" aria-hidden="true">i</span>
                    <p>
                      Peserta : <strong>{editParticipant.name}</strong> ({editParticipant.institution_name})
                    </p>
                  </aside>

                  <label htmlFor="today-attendance-mode">
                    <span className="staff-form-label-row">
                      Pilih Presensi<span className="staff-required-mark" aria-hidden="true">*</span>
                    </span>
                    <select
                      id="today-attendance-mode"
                      value={form.attendanceMode}
                      onChange={(event) => {
                        setSaveError('');
                        setForm((current) => ({ ...current, attendanceMode: event.target.value as AttendanceModeValue }));
                      }}
                    >
                      <option value="check_in">Presensi Masuk</option>
                      <option value="check_out">Presensi Pulang</option>
                    </select>
                  </label>

                  {form.attendanceMode === 'check_in' ? (
                    <>
                      <label htmlFor="today-status-select">
                        <span className="staff-form-label-row">
                          Status presensi hari ini<span className="staff-required-mark" aria-hidden="true">*</span>
                        </span>
                        <select
                          id="today-status-select"
                          value={form.status}
                          onChange={(event) => {
                            setSaveError('');
                            setForm((current) => ({ ...current, status: event.target.value as UpdateStatusValue }));
                          }}
                        >
                          <option value="hadir">Hadir</option>
                          <option value="hadir_telat">Hadir (Telat)</option>
                          <option value="izin">Izin</option>
                          <option value="tidak_hadir">Tidak Hadir</option>
                        </select>
                      </label>

                      {form.status === 'hadir_telat' && (
                        <>
                          <TimePickerDropdown
                            id="today-late-minutes"
                            label="Durasi telat (Jam & Menit)"
                            required
                            helperText="(maks. 12 jam)"
                            className="staff-participant-dropdown-field"
                            value={`${padTwoDigits(Math.floor(form.lateMinutes / 60))}:${padTwoDigits(form.lateMinutes % 60)}`}
                            valueHint={`(${formatLateDurationLabel(form.lateMinutes)})`}
                            minHour={0}
                            maxHour={12}
                            minTotalMinutes={1}
                            maxTotalMinutes={MAX_LATE_DURATION_MINUTES}
                            placement="up"
                            ariaLabel={`Durasi telat ${formatLateDurationLabel(form.lateMinutes)}`}
                            onChange={(nextValue) => {
                              const [rawHours = '0', rawMinutes = '0'] = nextValue.split(':');
                              const total = Math.max(1, Math.min(MAX_LATE_DURATION_MINUTES, Number(rawHours) * 60 + Number(rawMinutes)));
                              setSaveError('');
                              setForm((current) => ({ ...current, lateMinutes: total }));
                            }}
                          />
                          <label htmlFor="today-late-reason">
                            <span className="staff-form-label-row">
                              Keterangan keterlambatan<span className="staff-required-mark" aria-hidden="true">*</span>
                            </span>
                            <input
                              id="today-late-reason"
                              required
                              maxLength={300}
                              value={form.reason}
                              onChange={(event) => {
                                setSaveError('');
                                setForm((current) => ({ ...current, reason: event.target.value }));
                              }}
                              placeholder="Contoh: Kendala perjalanan / macet"
                            />
                          </label>
                        </>
                      )}

                      {form.status === 'izin' && (
                        <>
                          <label htmlFor="today-leave-type">
                            <span className="staff-form-label-row">
                              Jenis izin<span className="staff-required-mark" aria-hidden="true">*</span>
                            </span>
                            <select
                              id="today-leave-type"
                              value={form.leaveType}
                              onChange={(event) => {
                                setSaveError('');
                                setForm((current) => ({ ...current, leaveType: event.target.value as LeaveTypeOption }));
                              }}
                            >
                              <option value="Izin">Izin</option>
                              <option value="Sakit">Sakit</option>
                            </select>
                          </label>
                          <label htmlFor="today-leave-reason">
                            <span className="staff-form-label-row">Keterangan izin</span>
                            <input
                              id="today-leave-reason"
                              maxLength={300}
                              value={form.reason}
                              onChange={(event) => {
                                setSaveError('');
                                setForm((current) => ({ ...current, reason: event.target.value }));
                              }}
                              placeholder="Contoh: Keperluan keluarga / sakit"
                            />
                          </label>
                        </>
                      )}
                    </>
                  ) : (
                    <label htmlFor="today-checkout-location">
                      <span className="staff-form-label-row">
                        Lokasi absen<span className="staff-required-mark" aria-hidden="true">*</span>
                      </span>
                      <select
                        id="today-checkout-location"
                        value={form.checkoutLocation}
                        onChange={(event) => {
                          setSaveError('');
                          setForm((current) => ({ ...current, checkoutLocation: event.target.value as CheckoutLocationOption }));
                        }}
                      >
                        <option value="in_office">Di Kantor</option>
                        <option value="outside_office">Di Luar Kantor</option>
                      </select>
                    </label>
                  )}

                  {saveError && <p className="dashboard-stats-note" role="alert">{saveError}</p>}
                </div>

                <div className="staff-participant-form-actions">
                  <button type="button" className="secondary-action" disabled={saving} onClick={() => setEditParticipant(null)}>
                    Batal
                  </button>
                  <button type="submit" className="primary-action" disabled={saving}>
                    {saving ? 'Menyimpan...' : 'Simpan status'}
                  </button>
                </div>
              </form>
            </section>
          </BlueScrollArea>
        </div>
      )}

      {feedback && (
        <PresensiFeedback
          title={feedback.title}
          kicker={feedback.kicker}
          message={feedback.message}
          detail={feedback.detail}
          onClose={() => setFeedback(null)}
        />
      )}
      <EvidencePreviewModal target={previewEvidence} onClose={() => setPreviewEvidence(null)} />
    </UsersPageShell>
  );
}
