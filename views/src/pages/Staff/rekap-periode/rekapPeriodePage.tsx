import { useEffect, useMemo, useState } from 'react';
import UsersPageShell from '../../Admin/users/usersPageShell';
import BlueScrollArea from '../../../components/BlueScrollArea';
import '../../../styles/AdminDashboard.css';

type RecapRecord = {
  work_date: string;
  participant_name: string;
  institution_type: string;
  institution_name: string;
  program_type: string;
  check_in_at: string | null;
  check_out_at: string | null;
  attendance_status: 'Hadir' | 'Tidak Hadir' | 'Belum Presensi';
};
type SortBy = 'work_date' | 'participant_name' | 'institution_name' | 'program_type';
type RecapResponse = { period: { startDate: string; endDate: string }; sorting: { sortBy: SortBy; sortOrder: 'asc' | 'desc' }; records: RecapRecord[] };

function todayValue() { return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date()); }
function monthStart(value: string) { return `${value.slice(0, 8)}01`; }
function formatDate(value: string) { return new Intl.DateTimeFormat('id-ID', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Jakarta' }).format(new Date(`${value}T00:00:00+07:00`)); }
function formatTime(value: string | null) { return value ? new Intl.DateTimeFormat('id-ID', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta' }).format(new Date(value)) : '-'; }

export default function StaffPeriodRecapPage() {
  const today = useMemo(todayValue, []);
  const [startDate, setStartDate] = useState(monthStart(today));
  const [endDate, setEndDate] = useState(today);
  const [data, setData] = useState<RecapResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('Semua');
  const [sortBy, setSortBy] = useState<SortBy>('work_date');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');

  function load() {
    setLoading(true); setError('');
    const params = new URLSearchParams({ start_date: startDate, end_date: endDate, sort_by: sortBy, sort_order: sortOrder });
    fetch(`/api/staff/period-recap?${params}`, { credentials: 'include', cache: 'no-store' })
      .then(async (response) => { const body = await response.json().catch(() => ({})); if (!response.ok) throw new Error(typeof body.message === 'string' ? body.message : 'Rekap periode gagal dimuat'); return body as RecapResponse; })
      .then(setData)
      .catch((cause: unknown) => setError(cause instanceof Error ? cause.message : 'Rekap periode gagal dimuat'))
      .finally(() => setLoading(false));
  }
  useEffect(() => { load(); }, []);

  const records = data?.records.filter((record) => (status === 'Semua' || record.attendance_status === status) && `${record.participant_name} ${record.institution_name} ${record.program_type}`.toLowerCase().includes(query.toLowerCase())) ?? [];

  return <UsersPageShell role="staff_presensi" eyebrow="STAFF PRESENSI / REKAP PERIODE" title="Rekap Periode" description="Lihat dan sortir rekap presensi peserta Prakerin berdasarkan periode.">
    <div className="staff-recap-page">
      <section className="staff-recap-heading"><div><span className="admin-kicker">PUSAT DATA PERIODE</span><h1>Rekap periode peserta Prakerin</h1><p>Pilih periode untuk meninjau data presensi yang tersimpan.</p></div></section>
      {error && <p className="dashboard-stats-note" role="alert">{error}</p>}
      <section className="staff-recap-filters" aria-label="Filter dan sortir rekap periode">
        <label><span>Mulai periode</span><input type="date" value={startDate} max={endDate} onChange={(event) => setStartDate(event.target.value)} /></label>
        <label><span>Sampai periode</span><input type="date" value={endDate} min={startDate} max={today} onChange={(event) => setEndDate(event.target.value)} /></label>
        <label className="staff-recap-search"><span>Cari peserta</span><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Nama atau institusi" /></label>
        <label><span>Status presensi</span><select value={status} onChange={(event) => setStatus(event.target.value)}><option>Semua</option><option>Hadir</option><option>Tidak Hadir</option><option>Belum Presensi</option></select></label>
        <label><span>Sortir berdasarkan</span><select value={sortBy} onChange={(event) => setSortBy(event.target.value as SortBy)}><option value="work_date">Tanggal</option><option value="participant_name">Nama peserta</option><option value="institution_name">Institusi</option><option value="program_type">Jenis prakerin</option></select></label>
        <label><span>Urutan</span><select value={sortOrder} onChange={(event) => setSortOrder(event.target.value as 'asc' | 'desc')}><option value="desc">Terbaru / Z-A</option><option value="asc">Terlama / A-Z</option></select></label>
        <button className="primary-action staff-recap-filter-button" type="button" onClick={load} disabled={loading}>{loading ? 'Memuat...' : 'Tampilkan data'}</button>
      </section>
      <section className="staff-recap-card"><div className="staff-recap-card-heading"><div><span className="admin-kicker">DATA PRESENSI PRAKERIN</span><h2>Riwayat periode peserta</h2></div><span className="staff-recap-period">{startDate} – {endDate}</span></div><BlueScrollArea className="staff-recap-table-wrap"><table className="staff-recap-table"><thead><tr><th>Tanggal</th><th>Peserta</th><th>Institut pendidikan</th><th>Jenis prakerin</th><th>Jam masuk</th><th>Jam pulang</th><th>Status</th></tr></thead><tbody>{loading ? <tr><td colSpan={7} className="staff-recap-empty">Memuat data rekap periode...</td></tr> : records.length ? records.map((record) => <tr key={`${record.work_date}-${record.participant_name}`}><td>{formatDate(record.work_date)}</td><td><strong>{record.participant_name}</strong></td><td><strong>{record.institution_name}</strong><small>{record.institution_type}</small></td><td>{record.program_type}</td><td>{formatTime(record.check_in_at)}</td><td>{formatTime(record.check_out_at)}</td><td><span className={`staff-recap-status staff-recap-status-${record.attendance_status === 'Hadir' ? 'present' : record.attendance_status === 'Tidak Hadir' ? 'absent' : 'pending'}`}>{record.attendance_status}</span></td></tr>) : <tr><td colSpan={7} className="staff-recap-empty"><strong>Tidak ada data periode</strong><span>Data sesuai periode, status, dan pencarian akan muncul di sini.</span></td></tr>}</tbody></table></BlueScrollArea></section>
    </div>
  </UsersPageShell>;
}



