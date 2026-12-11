import { useEffect, useMemo, useState } from 'react';
import UsersPageShell from '../../../components/usersPageShell';
import BlueScrollArea from '../../../components/BlueScrollArea';
import LocationFeedback from '../../../components/LocationFeedback';
import SearchInput from '../../../components/SearchInput';
import SelectDropdown, { type SelectDropdownOption } from '../../../components/SelectDropdown';
import '../../../styles/AdminDashboard.css';
import PengajuanIzinEdit, { type LeaveRequest } from './pengajuanIzinEdit';
import editOrUpdateIcon from '../../../assets/icons/icon-edit-or-update.svg';

type Filter = 'Semua' | LeaveRequest['status'];
type LeaveTypeFilter = 'Semua' | 'Izin' | 'Sakit';

const LEAVE_TYPE_FILTER_OPTIONS: readonly SelectDropdownOption<LeaveTypeFilter>[] = [
  { value: 'Semua', label: 'Semua jenis' },
  { value: 'Izin', label: 'Izin' },
  { value: 'Sakit', label: 'Sakit' },
];

const LEAVE_STATUS_FILTER_OPTIONS: readonly SelectDropdownOption<Filter>[] = [
  { value: 'Semua', label: 'Semua status' },
  { value: 'Menunggu', label: 'Menunggu' },
  { value: 'Disetujui', label: 'Disetujui' },
  { value: 'Ditolak', label: 'Ditolak' },
];

type LeaveFeedbackState = {
  message: string;
  subtitle: string;
  variant: 'success' | 'danger';
};

function formatDate(value: string) {
  const date = new Date(value.includes('T') ? value : `${value}T00:00:00`);
  return Number.isNaN(date.getTime())
    ? value
    : new Intl.DateTimeFormat('id-ID', { day: '2-digit', month: 'short', year: 'numeric' }).format(date);
}

function statusClass(status: LeaveRequest['status']) {
  return status === 'Disetujui' ? 'approved' : status === 'Ditolak' ? 'rejected' : 'pending';
}

function buildFeedbackForLeave(request: LeaveRequest): LeaveFeedbackState {
  if (request.status === 'Disetujui') {
    return {
      message: 'Pengajuan Izin Disetujui',
      subtitle: `Pengajuan izin milik ${request.participant_name} berhasil disetujui.`,
      variant: 'success',
    };
  }
  if (request.status === 'Ditolak') {
    return {
      message: 'Pengajuan Izin Ditolak',
      subtitle: `Pengajuan izin milik ${request.participant_name} telah ditolak dan dicatat.`,
      variant: 'danger',
    };
  }
  return {
    message: 'Pengajuan Izin Diperbarui',
    subtitle: `Status pengajuan izin milik ${request.participant_name} diubah menjadi Menunggu.`,
    variant: 'success',
  };
}

export default function PengajuanIzinPage() {
  const [requests, setRequests] = useState<LeaveRequest[]>([]);
  const [filter, setFilter] = useState<Filter>('Semua');
  const [leaveTypeFilter, setLeaveTypeFilter] = useState<LeaveTypeFilter>('Semua');
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<LeaveRequest | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState<LeaveFeedbackState | null>(null);

  useEffect(() => {
    fetch('/api/staff/leave-requests', { credentials: 'include', cache: 'no-store' })
      .then(async (response) => {
        const data = await response.json().catch(() => ({}));
        if (!response.ok) {
          throw new Error(typeof data.message === 'string' ? data.message : 'Pengajuan izin gagal dimuat');
        }
        setRequests(Array.isArray(data.requests) ? data.requests : []);
      })
      .catch((cause) => setError(cause instanceof Error ? cause.message : 'Pengajuan izin gagal dimuat'))
      .finally(() => setLoading(false));
  }, []);

  const visible = useMemo(
    () =>
      requests.filter(
        (request) =>
          (filter === 'Semua' || request.status === filter) &&
          (leaveTypeFilter === 'Semua' || request.leave_type.toLowerCase() === leaveTypeFilter.toLowerCase()) &&
          `${request.participant_name} ${request.leave_type} ${request.reason}`.toLowerCase().includes(query.toLowerCase()),
      ),
    [filter, leaveTypeFilter, query, requests],
  );

  function saveRequest(request: LeaveRequest) {
    setRequests((current) => current.map((item) => (item.id === request.id ? request : item)));
    setSelected(null);
    setFeedback(buildFeedbackForLeave(request));
  }

  return (
    <UsersPageShell
      role="staff_presensi"
      eyebrow="STAFF PRESENSI"
      title="Pengajuan Izin"
      description="Tinjau dan kelola pengajuan izin kehadiran peserta."
    >
      <div className="staff-leave-page">
        <section className="staff-input-card">
          <div>
            <span className="staff-input-card-kicker">KONTROL PENGAJUAN</span>
            <h1>Pengajuan Izin</h1>
            <p>Periksa alasan, tanggal, dan status pengajuan peserta.</p>
          </div>
          <div className="staff-leave-summary">
            <strong>{requests.filter((item) => item.status === 'Menunggu').length}</strong>
            <span>menunggu ditinjau</span>
          </div>
        </section>

        {error && <p className="dashboard-stats-note" role="alert">{error}</p>}

        <section className="staff-recap-filters staff-participant-filters staff-institution-filters" aria-label="Filter pengajuan izin">
          <SearchInput
            label="Cari Pengajuan"
            value={query}
            onChange={setQuery}
            placeholder="Cari peserta atau alasan"
            size="md"
          />
          <SelectDropdown
            label="Jenis Izin"
            value={leaveTypeFilter}
            options={LEAVE_TYPE_FILTER_OPTIONS}
            onChange={setLeaveTypeFilter}
            size="md"
          />
          <SelectDropdown
            label="Status Pengajuan"
            value={filter}
            options={LEAVE_STATUS_FILTER_OPTIONS}
            onChange={setFilter}
            size="md"
          />
        </section>

        <section className="staff-leave-card">
          <div className="staff-leave-toolbar">
            <div>
              <span className="admin-kicker">DAFTAR PENGAJUAN</span>
              <h2>Pengajuan izin peserta</h2>
            </div>
          </div>

          <BlueScrollArea className="staff-leave-table-wrap">
            <table className="staff-leave-table">
              <thead>
                <tr>
                  <th>Peserta</th>
                  <th>Jenis izin</th>
                  <th>Tanggal</th>
                  <th>Alasan</th>
                  <th>Status</th>
                  <th>Aksi</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan={6} className="staff-leave-empty">Memuat pengajuan...</td>
                  </tr>
                ) : visible.length ? (
                  visible.map((request) => (
                    <tr key={request.id}>
                      <td><strong>{request.participant_name}</strong></td>
                      <td>{request.leave_type}</td>
                      <td>{formatDate(request.request_date)}</td>
                      <td className="staff-leave-reason">{request.reason}</td>
                      <td>
                        <span className={`staff-leave-status staff-leave-status-${statusClass(request.status)}`}>
                          {request.status}
                        </span>
                      </td>
                      <td>
                        <button
                          className="table-edit-action staff-action-icon-btn staff-action-edit-icon"
                          type="button"
                          onClick={() => setSelected(request)}
                          aria-label={`Update pengajuan izin ${request.participant_name}`}
                          title="Update"
                        >
                          <img src={editOrUpdateIcon} alt="" aria-hidden="true" className="staff-action-icon-svg" />
                        </button>
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={6} className="staff-leave-empty">
                      <strong>{requests.length ? 'Pengajuan tidak ditemukan' : 'Belum ada pengajuan izin'}</strong>
                      <span>
                        {requests.length
                          ? 'Coba ubah kata kunci atau filter status.'
                          : 'Pengajuan peserta akan muncul di sini saat tersedia.'}
                      </span>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </BlueScrollArea>
        </section>
      </div>

      {selected && (
        <PengajuanIzinEdit
          request={selected}
          onClose={() => setSelected(null)}
          onSaved={saveRequest}
        />
      )}

      {feedback && (
        <LocationFeedback
          resource="leave"
          variant={feedback.variant}
          message={feedback.message}
          subtitle={feedback.subtitle}
          onClose={() => setFeedback(null)}
        />
      )}
    </UsersPageShell>
  );
}
