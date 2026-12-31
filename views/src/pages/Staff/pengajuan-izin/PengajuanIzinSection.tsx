import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import gsap from 'gsap';
import BlueScrollArea from '../../../components/BlueScrollArea';
import LocationFeedback from '../../../components/LocationFeedback';
import SearchInput from '../../../components/SearchInput';
import SelectDropdown, { type SelectDropdownOption } from '../../../components/SelectDropdown';
import '../../../styles/AppShell.css';
import PengajuanIzinEdit, { type LeaveRequest } from './pengajuanIzinEdit';
import editOrUpdateIcon from '../../../assets/icons/icon-edit-or-update.svg';

type Filter = 'Semua' | LeaveRequest['status'];
type LeaveTypeFilter = 'Semua' | 'Izin' | 'Sakit';

export type LeaveRequestMetrics = {
  total: number;
  pending: number;
  approved: number;
  rejected: number;
};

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

export default function PengajuanIzinSection({
  onMetricsChange,
  onLeaveDecided,
}: {
  onMetricsChange?: (metrics: LeaveRequestMetrics) => void;
  onLeaveDecided?: () => void | Promise<void>;
}) {
  const [requests, setRequests] = useState<LeaveRequest[]>([]);
  const [filter, setFilter] = useState<Filter>('Semua');
  const [leaveTypeFilter, setLeaveTypeFilter] = useState<LeaveTypeFilter>('Semua');
  const [dateFilter, setDateFilter] = useState('');
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<LeaveRequest | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState<LeaveFeedbackState | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useLayoutEffect(() => {
    const root = containerRef.current;
    if (!root || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;

    const ctx = gsap.context(() => {
      const filtersEl = root.querySelector<HTMLElement>('[data-gsap-leave-filters]');
      const cardEl = root.querySelector<HTMLElement>('[data-gsap-leave-card]');
      const rows = Array.from(root.querySelectorAll<HTMLElement>('[data-gsap-leave-row]')).slice(0, 8);

      const tl = gsap.timeline({ defaults: { duration: 0.42, ease: 'power3.out' } });
      if (filtersEl) tl.fromTo(filtersEl, { opacity: 0, y: 10 }, { opacity: 1, y: 0, clearProps: 'transform,opacity' }, 0);
      if (cardEl) tl.fromTo(cardEl, { opacity: 0, y: 14 }, { opacity: 1, y: 0, clearProps: 'transform,opacity' }, 0.08);
      if (rows.length > 0) tl.fromTo(rows, { opacity: 0, y: 8 }, { opacity: 1, y: 0, stagger: 0.03, clearProps: 'transform,opacity' }, 0.14);
    }, root);

    return () => ctx.revert();
  }, []);

  const loadLeaveRequests = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch('/api/staff/leave-requests', { credentials: 'include', cache: 'no-store' });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(typeof data.message === 'string' ? data.message : 'Pengajuan izin gagal dimuat');
      }
      setRequests(Array.isArray(data.requests) ? data.requests : []);
      setError('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Pengajuan izin gagal dimuat');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadLeaveRequests();
  }, [loadLeaveRequests]);

  useEffect(() => {
    if (!onMetricsChange) return;
    onMetricsChange({
      total: requests.length,
      pending: requests.filter((item) => item.status === 'Menunggu').length,
      approved: requests.filter((item) => item.status === 'Disetujui').length,
      rejected: requests.filter((item) => item.status === 'Ditolak').length,
    });
  }, [onMetricsChange, requests]);

  const visible = useMemo(
    () =>
      requests.filter((request) => {
        const matchesDate = !dateFilter || (
          request.start_date && request.end_date
            ? request.start_date <= dateFilter && request.end_date >= dateFilter
            : request.request_date.slice(0, 10) === dateFilter
        );
        return (
          matchesDate
          && (filter === 'Semua' || request.status === filter)
          && (leaveTypeFilter === 'Semua' || request.leave_type.toLowerCase() === leaveTypeFilter.toLowerCase())
          && `${request.participant_name} ${request.leave_type} ${request.reason}`.toLowerCase().includes(query.toLowerCase())
        );
      }),
    [dateFilter, filter, leaveTypeFilter, query, requests],
  );

  async function saveRequest(request: LeaveRequest) {
    setRequests((current) => current.map((item) => (item.id === request.id ? request : item)));
    setSelected(null);
    setFeedback(buildFeedbackForLeave(request));
    await onLeaveDecided?.();
  }

  return (
    <div ref={containerRef}>
      {error && <p className="dashboard-stats-note" role="alert">{error}</p>}

      <section className="staff-monitor-table-card staff-participants-card" data-gsap-leave-card>
        <div className="staff-monitor-card-heading">
          <h2>Pengajuan Izin</h2>
          <span className="staff-dashboard-count">{visible.length} pengajuan</span>
        </div>

        <div className="staff-monitor-toolbar" role="search" aria-label="Filter pengajuan izin" data-gsap-leave-filters>
          <SearchInput
            ariaLabel="Cari pengajuan"
            className="staff-monitor-search-input"
            value={query}
            onChange={setQuery}
            placeholder="Cari peserta atau alasan..."
            size="sm"
          />
          <div className="staff-participants-filter-pair">
            <SelectDropdown
              ariaLabel="Filter jenis izin"
              className="staff-monitor-status-filter"
              value={leaveTypeFilter}
              options={LEAVE_TYPE_FILTER_OPTIONS}
              onChange={setLeaveTypeFilter}
              size="sm"
            />
            <SelectDropdown
              ariaLabel="Filter status pengajuan"
              className="staff-monitor-status-filter"
              value={filter}
              options={LEAVE_STATUS_FILTER_OPTIONS}
              onChange={setFilter}
              size="sm"
            />
          </div>
          <input
            type="date"
            aria-label="Filter tanggal pengajuan izin"
            value={dateFilter}
            onChange={(event) => setDateFilter(event.target.value)}
          />
        </div>

        <BlueScrollArea className="staff-participants-table-wrap staff-participants-list-wrap staff-monitor-table-wrap">
          <div className="staff-participants-hscroll">
          <table className="staff-participants-table staff-participants-manage-table staff-leave-table">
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
                  <td colSpan={6} className="staff-participants-empty">Memuat pengajuan...</td>
                </tr>
              ) : visible.length ? (
                visible.map((request) => (
                  <tr key={request.id} data-gsap-leave-row>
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
                      <div className="staff-participant-actions staff-monitor-link-actions">
                        <button
                          className="table-edit-action staff-action-icon-btn staff-action-edit-icon"
                          type="button"
                          onClick={() => setSelected(request)}
                          aria-label={`Update pengajuan izin ${request.participant_name}`}
                          title="Update"
                        >
                          <img src={editOrUpdateIcon} alt="" aria-hidden="true" className="staff-action-icon-svg" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={6} className="staff-participants-empty staff-leave-empty">
                    <strong>{requests.length ? 'Pengajuan tidak ditemukan' : 'Belum ada pengajuan izin'}</strong>
                    <span>
                      {requests.length
                        ? 'Coba ubah kata kunci, tanggal, atau filter status.'
                        : 'Pengajuan peserta akan muncul di sini saat tersedia.'}
                    </span>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
          </div>
        </BlueScrollArea>
      </section>

      {selected && (
        <PengajuanIzinEdit
          request={selected}
          onClose={() => setSelected(null)}
          onSaved={(updated) => { void saveRequest(updated); }}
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
    </div>
  );
}
