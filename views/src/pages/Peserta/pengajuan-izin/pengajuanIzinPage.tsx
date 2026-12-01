import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import UsersPageShell from '../../Admin/users/usersPageShell';
import BlueScrollArea from '../../../components/BlueScrollArea';
import styles from '../../../styles/PengajuanIzinPage.module.css';

type LeaveStatus = 'pending' | 'approved' | 'rejected' | 'cancelled';
type LeaveType = 'Izin' | 'Sakit';

type LeaveRequestItem = {
  id: string;
  type: LeaveType | 'Cuti';
  start_date: string;
  end_date: string;
  reason: string;
  status: LeaveStatus;
  version: number;
  decision_reason: string | null;
  decided_at: string | null;
  decided_by_name: string | null;
  created_at: string;
};

type PlacementPeriod = {
  startDate: string;
  endDate: string;
};

function todayJakartaIso(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date());
}

function formatDate(isoDate: string): string {
  const date = new Date(`${isoDate}T00:00:00+07:00`);
  if (Number.isNaN(date.getTime())) return isoDate;
  return new Intl.DateTimeFormat('id-ID', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Jakarta' }).format(date);
}

function formatRange(startDate: string, endDate: string): string {
  if (startDate === endDate) return formatDate(startDate);
  return `${formatDate(startDate)} – ${formatDate(endDate)}`;
}

function statusLabel(status: LeaveStatus): string {
  if (status === 'approved') return 'Disetujui';
  if (status === 'rejected') return 'Ditolak';
  if (status === 'cancelled') return 'Dibatalkan';
  return 'Menunggu';
}

function statusClass(status: LeaveStatus): string {
  if (status === 'approved') return styles.statusApproved;
  if (status === 'rejected') return styles.statusRejected;
  if (status === 'cancelled') return styles.statusCancelled;
  return styles.statusPending;
}

export default function PesertaPengajuanIzinPage() {
  const [requests, setRequests] = useState<LeaveRequestItem[]>([]);
  const [period, setPeriod] = useState<PlacementPeriod | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');

  const [type, setType] = useState<LeaveType>('Izin');
  const [startDate, setStartDate] = useState(todayJakartaIso);
  const [endDate, setEndDate] = useState(todayJakartaIso);
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [filterStatus, setFilterStatus] = useState<'Semua' | LeaveStatus>('Semua');
  const [query, setQuery] = useState('');
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [detailItem, setDetailItem] = useState<LeaveRequestItem | null>(null);

  const loadRequests = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const response = await fetch('/api/peserta/leave-requests', { credentials: 'include', cache: 'no-store' });
      const json = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(typeof json.message === 'string' ? json.message : 'Daftar pengajuan izin gagal dimuat.');
      }
      const nextPeriod = (json.placementPeriod as PlacementPeriod | undefined) ?? null;
      setPeriod(nextPeriod);
      setRequests(Array.isArray(json.requests) ? (json.requests as LeaveRequestItem[]) : []);
    } catch (reasonErr) {
      setError(reasonErr instanceof Error ? reasonErr.message : 'Daftar pengajuan izin gagal dimuat.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadRequests();
  }, [loadRequests]);

  useEffect(() => {
    if (!detailItem) return undefined;
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') setDetailItem(null);
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [detailItem]);

  const counts = useMemo(() => ({
    total: requests.length,
    pending: requests.filter((item) => item.status === 'pending').length,
    approved: requests.filter((item) => item.status === 'approved').length,
    rejected: requests.filter((item) => item.status === 'rejected').length,
  }), [requests]);

  const visibleRequests = useMemo(() => (
    requests.filter((item) => {
      const matchesStatus = filterStatus === 'Semua' || item.status === filterStatus;
      const matchesQuery = `${item.type} ${item.reason} ${item.decision_reason ?? ''} ${item.start_date} ${item.end_date}`
        .toLowerCase()
        .includes(query.toLowerCase());
      return matchesStatus && matchesQuery;
    })
  ), [filterStatus, query, requests]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setFeedback('');

    if (endDate < startDate) {
      setError('Tanggal selesai izin tidak boleh lebih awal dari tanggal mulai.');
      return;
    }
    if (reason.trim().length < 5) {
      setError('Alasan pengajuan minimal 5 karakter.');
      return;
    }

    setSubmitting(true);
    try {
      const response = await fetch('/api/peserta/leave-requests', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type,
          startDate,
          endDate,
          reason: reason.trim(),
        }),
      });
      const json = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(typeof json.message === 'string' ? json.message : 'Pengajuan izin gagal dikirim.');
      }
      setReason('');
      setFeedback('Pengajuan izin berhasil dikirim dan menunggu peninjauan Staff Presensi.');
      await loadRequests();
    } catch (reasonErr) {
      setError(reasonErr instanceof Error ? reasonErr.message : 'Pengajuan izin gagal dikirim.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCancel(item: LeaveRequestItem) {
    setError('');
    setFeedback('');
    setCancellingId(item.id);
    try {
      const response = await fetch(`/api/peserta/leave-requests/${item.id}/cancel`, {
        method: 'POST',
        credentials: 'include',
      });
      const json = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(typeof json.message === 'string' ? json.message : 'Pengajuan gagal dibatalkan.');
      }
      setFeedback('Pengajuan izin berstatus Menunggu berhasil dibatalkan.');
      await loadRequests();
    } catch (reasonErr) {
      setError(reasonErr instanceof Error ? reasonErr.message : 'Pengajuan gagal dibatalkan.');
    } finally {
      setCancellingId(null);
    }
  }

  return (
    <UsersPageShell role="peserta" eyebrow="PESERTA" title="Pengajuan Izin" description="Ajukan izin atau sakit dan pantau status keputusannya.">
      <div className={styles.page}>
        <section className={styles.intro}>
          <div className={styles.introCopy}>
            <h1 className={styles.introTitle}>Pengajuan izin saya</h1>
          </div>
          {period && (
            <span className={styles.periodPill}>
              Periode {formatRange(period.startDate, period.endDate)}
            </span>
          )}
        </section>

        <section className={styles.metrics} aria-label="Ringkasan pengajuan izin">
          <article className={styles.metric}>
            <span className={`${styles.metricIcon} ${styles.tonePurple}`} aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                <polyline points="14 2 14 8 20 8" />
                <line x1="8" y1="13" x2="16" y2="13" />
                <line x1="8" y1="17" x2="13" y2="17" />
              </svg>
            </span>
            <div className={styles.metricBody}>
              <span className={styles.metricLabel}>Total pengajuan</span>
              <strong className={styles.metricValue}>{counts.total}</strong>
            </div>
          </article>

          <article className={styles.metric}>
            <span className={`${styles.metricIcon} ${styles.toneGold}`} aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="12" cy="12" r="9" />
                <polyline points="12 7 12 12 15 14" />
              </svg>
            </span>
            <div className={styles.metricBody}>
              <span className={styles.metricLabel}>Menunggu</span>
              <strong className={styles.metricValue}>{counts.pending}</strong>
            </div>
          </article>

          <article className={styles.metric}>
            <span className={`${styles.metricIcon} ${styles.toneTeal}`} aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="12" cy="12" r="9" />
                <path d="m8.8 12.2 2.2 2.2 4.3-4.6" />
              </svg>
            </span>
            <div className={styles.metricBody}>
              <span className={styles.metricLabel}>Disetujui</span>
              <strong className={styles.metricValue}>{counts.approved}</strong>
            </div>
          </article>

          <article className={styles.metric}>
            <span className={`${styles.metricIcon} ${styles.toneDanger}`} aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="12" cy="12" r="9" />
                <line x1="9.5" y1="9.5" x2="14.5" y2="14.5" />
                <line x1="14.5" y1="9.5" x2="9.5" y2="14.5" />
              </svg>
            </span>
            <div className={styles.metricBody}>
              <span className={styles.metricLabel}>Ditolak</span>
              <strong className={styles.metricValue}>{counts.rejected}</strong>
            </div>
          </article>
        </section>

        {feedback && <p className={styles.feedbackSuccess} role="status">{feedback}</p>}
        {error && <p className={styles.feedbackError} role="alert">{error}</p>}

        <section className={styles.mainGrid}>
          <article className={styles.card}>
            <div>
              <p className={styles.kicker}>PENGAJUAN</p>
              <h2 className={styles.cardTitle}>Ajukan izin atau sakit</h2>
            </div>

            <p className={styles.subtleCaption}>
              Berstatus Menunggu hingga ditinjau Staff Presensi dan dapat dibatalkan sebelum diputuskan.
            </p>

            <form className={styles.form} onSubmit={handleSubmit}>
              <label className={styles.field}>
                <span className={styles.fieldLabel}>Jenis Pengajuan</span>
                <select
                  className={styles.select}
                  value={type}
                  onChange={(event) => setType(event.target.value as LeaveType)}
                >
                  <option value="Izin">Izin</option>
                  <option value="Sakit">Sakit</option>
                </select>
              </label>

              <div className={styles.dateRow}>
                <label className={styles.field}>
                  <span className={styles.fieldLabel}>Tanggal Mulai</span>
                  <input
                    type="date"
                    className={styles.input}
                    required
                    min={period?.startDate}
                    max={period?.endDate}
                    value={startDate}
                    onChange={(event) => {
                      const nextStart = event.target.value;
                      setStartDate(nextStart);
                      if (endDate < nextStart) setEndDate(nextStart);
                    }}
                  />
                </label>
                <label className={styles.field}>
                  <span className={styles.fieldLabel}>Tanggal Selesai</span>
                  <input
                    type="date"
                    className={styles.input}
                    required
                    min={startDate || period?.startDate}
                    max={period?.endDate}
                    value={endDate}
                    onChange={(event) => setEndDate(event.target.value)}
                  />
                </label>
              </div>

              <label className={styles.field}>
                <span className={styles.fieldLabel}>Alasan Ketidakhadiran</span>
                <textarea
                  className={styles.textarea}
                  required
                  minLength={5}
                  maxLength={500}
                  value={reason}
                  onChange={(event) => setReason(event.target.value)}
                  placeholder="Tuliskan alasan izin atau kondisi sakit secara jelas..."
                />
                <span className={styles.charHint}>{reason.length}/500 karakter</span>
              </label>

              <div className={styles.formActions}>
                <button type="submit" className={styles.primaryButton} disabled={submitting}>
                  {submitting ? 'Mengirim...' : 'Kirim pengajuan'}
                </button>
              </div>
            </form>
          </article>

          <article className={styles.card}>
            <div className={styles.cardHeading}>
              <div>
                <p className={styles.kicker}>RIWAYAT</p>
                <h2 className={styles.cardTitle}>Daftar pengajuan</h2>
              </div>
              <div className={styles.filters}>
                <label className={styles.filterGroup}>
                  <span className={styles.filterLabel}>Cari</span>
                  <input
                    className={styles.filterInput}
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    placeholder="Cari alasan atau jenis..."
                  />
                </label>
                <label className={styles.filterGroup}>
                  <span className={styles.filterLabel}>Status</span>
                  <select
                    className={styles.filterSelect}
                    value={filterStatus}
                    onChange={(event) => setFilterStatus(event.target.value as 'Semua' | LeaveStatus)}
                  >
                    <option value="Semua">Semua status</option>
                    <option value="pending">Menunggu</option>
                    <option value="approved">Disetujui</option>
                    <option value="rejected">Ditolak</option>
                    <option value="cancelled">Dibatalkan</option>
                  </select>
                </label>
              </div>
            </div>

            <BlueScrollArea className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>Jenis &amp; Tanggal</th>
                    <th>Alasan</th>
                    <th>Status</th>
                    <th>Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  {loading ? (
                    <tr>
                      <td colSpan={4} className={styles.emptyCell}>Memuat riwayat pengajuan...</td>
                    </tr>
                  ) : visibleRequests.length ? (
                    visibleRequests.map((item) => (
                      <tr key={item.id}>
                        <td>
                          <strong>{item.type}</strong>
                          <small>{formatRange(item.start_date, item.end_date)}</small>
                        </td>
                        <td className={styles.reasonCell}>
                          <span className={styles.reasonText}>{item.reason}</span>
                          {item.decision_reason && <small>Keputusan: {item.decision_reason}</small>}
                        </td>
                        <td>
                          <span className={`${styles.statusBadge} ${statusClass(item.status)}`}>
                            {statusLabel(item.status)}
                          </span>
                        </td>
                        <td>
                          <div className={styles.rowActions}>
                            <button
                              type="button"
                              className={styles.detailButton}
                              onClick={() => setDetailItem(item)}
                            >
                              Detail
                            </button>
                            {item.status === 'pending' && (
                              <button
                                type="button"
                                className={styles.cancelButton}
                                onClick={() => void handleCancel(item)}
                                disabled={cancellingId === item.id}
                              >
                                {cancellingId === item.id ? 'Membatalkan...' : 'Batalkan'}
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={4} className={styles.emptyCell}>
                        {requests.length ? 'Tidak ada pengajuan yang cocok dengan filter.' : 'Belum ada pengajuan izin atau sakit.'}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </BlueScrollArea>
          </article>
        </section>
      </div>

      {detailItem && (
        <div
          className={styles.modalBackdrop}
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setDetailItem(null);
          }}
        >
          <section className={styles.modalCard} role="dialog" aria-modal="true" aria-labelledby="leave-detail-title">
            <div className={styles.modalHeader}>
              <div>
                <p className={styles.kicker}>DETAIL PENGAJUAN</p>
                <h3 id="leave-detail-title">{detailItem.type}</h3>
              </div>
              <button
                type="button"
                className={styles.modalCloseButton}
                onClick={() => setDetailItem(null)}
                aria-label="Tutup detail pengajuan"
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                  <line x1="18" y1="6" x2="6" y2="18" />
                  <line x1="6" y1="6" x2="18" y2="18" />
                </svg>
              </button>
            </div>
            <div className={styles.detailList}>
              <div className={styles.detailItem}>
                <small>Periode</small>
                <strong>{formatRange(detailItem.start_date, detailItem.end_date)}</strong>
              </div>
              <div className={styles.detailItem}>
                <small>Status</small>
                <strong>{statusLabel(detailItem.status)}</strong>
              </div>
              <div className={styles.detailItem}>
                <small>Alasan Peserta</small>
                <strong>{detailItem.reason}</strong>
              </div>
              {detailItem.decision_reason && (
                <div className={styles.detailItem}>
                  <small>Catatan Keputusan ({detailItem.decided_by_name ?? 'Staff Presensi'})</small>
                  <strong>{detailItem.decision_reason}</strong>
                </div>
              )}
            </div>
          </section>
        </div>
      )}
    </UsersPageShell>
  );
}
