import SessionExpiredState from '../../../components/SessionExpiredState';
import { useEffect, useRef, useState } from 'react';
import { ArcElement, BarController, BarElement, CategoryScale, Chart, Legend, LinearScale, PieController, Tooltip } from 'chart.js';
import Sidebar from '../../../components/sidebar';
import type { UserRole } from '../../../components/sidebar';
import Header from '../../../components/header';
import BlueScrollArea from '../../../components/BlueScrollArea';
import { cacheUser, getCachedUser } from '../../../api/authSession';
import '../../../styles/AdminDashboard.css';

Chart.register(ArcElement, BarController, BarElement, CategoryScale, Legend, LinearScale, PieController, Tooltip);

type SuperAdminUser = { id: string; name: string; email: string | null; role: string };
type AuthResponse = { user: SuperAdminUser };
type DashboardIconName = 'users' | 'person' | 'folder' | 'alert' | 'clock' | 'check' | 'building' | 'pin';
type SuperAdminActivity = {
  id: string;
  action: string;
  label: string;
  category: DashboardIconName;
  actorName: string;
  occurredAt: string;
};
type DashboardStats = {
  metrics: { participants: number; staff: number; photos: number; overload: 'safe' | 'warning' | 'danger' };
  attendanceTrend: { day: string; total: number }[];
  storage: { status: string; total: number }[];
  activities?: SuperAdminActivity[];
};

type DashboardMetric = { label: string; value: number; icon: DashboardIconName; tone: 'amber' | 'teal' | 'gold' | 'navy' };

function formatActivityTime(occurredAt: string): string {
  const date = new Date(occurredAt);
  if (Number.isNaN(date.getTime())) return '-';
  const todayIso = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date());
  const eventIso = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(date);
  const timeText = new Intl.DateTimeFormat('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: 'Asia/Jakarta',
  }).format(date);
  if (todayIso === eventIso) return timeText;
  const dateText = new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    timeZone: 'Asia/Jakarta',
  }).format(date);
  return `${dateText} · ${timeText}`;
}

function DashboardIcon({ name }: { name: DashboardIconName }) {
  const paths: Record<DashboardIconName, string> = {
    users: 'M16 19v-1.4a3.6 3.6 0 0 0-3.6-3.6H6.6A3.6 3.6 0 0 0 3 17.6V19m6-7a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Zm5.4-6.2a3.5 3.5 0 0 1 0 6.4M15.4 14a3.6 3.6 0 0 1 4.6 3.4V19',
    person: 'M12 13a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7 7a7 7 0 0 1 14 0',
    folder: 'M3 6.5h6l2 2h10v9.8A1.7 1.7 0 0 1 19.3 20H4.7A1.7 1.7 0 0 1 3 18.3V6.5Z',
    alert: 'M12 3 22 20H2L12 3Zm0 6v5m0 3h.01',
    check: 'm5 12 4 4L19 6',
    clock: 'M12 6v6l4 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z',
    building: 'M3 20.5H21M5 20.5V8.5L12 4L19 8.5V20.5M8 20.5V14.5H16V20.5M8 9.5H8.01M12 9.5H12.01M16 9.5H16.01',
    pin: 'M12 21s7-6.2 7-12A7 7 0 0 0 5 9c0 5.8 7 12 7 12Zm0-9a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z',
  };

  return <svg className="dashboard-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[name]} /></svg>;
}

export default function AdminDashboard() {
  const [user, setUser] = useState<SuperAdminUser | null>(() => getCachedUser<SuperAdminUser>());
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [authError, setAuthError] = useState('');
  const [statsError, setStatsError] = useState('');
  const [isSidebarOpen, setSidebarOpen] = useState(false);
  const attendanceChartRef = useRef<HTMLCanvasElement>(null);
  const storageChartRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    fetch('/api/auth/currentUser', { credentials: 'include' })
      .then(async (response) => { if (!response.ok) throw new Error('Sesi tidak valid'); return response.json() as Promise<AuthResponse>; })
      .then((data) => { if (data.user.role !== 'super_admin') throw new Error('Akses hanya untuk Super Admin'); cacheUser(data.user); setUser(data.user); })
      .catch((reason: Error) => setAuthError(reason.message));
  }, []);

  useEffect(() => {
    fetch('/api/admin/dashboard/stats', { credentials: 'include' })
      .then(async (response) => { if (!response.ok) throw new Error('Statistik dashboard gagal dimuat'); return response.json() as Promise<DashboardStats>; })
      .then(setStats)
      .catch((reason: Error) => setStatsError(reason.message));
  }, []);

  useEffect(() => {
    if (!stats || !attendanceChartRef.current || !storageChartRef.current) return;
    const attendanceChart = new Chart(attendanceChartRef.current, {
      type: 'bar',
      data: {
        labels: stats.attendanceTrend.map((item) => new Intl.DateTimeFormat('id-ID', { weekday: 'short', timeZone: 'Asia/Jakarta' }).format(new Date(`${item.day}T12:00:00+07:00`))),
        datasets: [{ label: 'Presensi', data: stats.attendanceTrend.map((item) => item.total), backgroundColor: '#2C58A2', borderRadius: 4, borderSkipped: false }],
      },
      options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false }, tooltip: { enabled: true } }, scales: { y: { beginAtZero: true, ticks: { precision: 0 }, grid: { color: '#BCCFEF' } }, x: { grid: { display: false } } } },
    });
    const storageLabels = stats.storage.length ? stats.storage.map((item) => item.status) : ['Belum ada foto'];
    const storageValues = stats.storage.length ? stats.storage.map((item) => item.total) : [1];
    const storageColors = stats.storage.length ? ['#244E96', '#D7A156', '#7C8CA8', '#56A77A'] : ['#BCCFEF'];
    const storageChart = new Chart(storageChartRef.current, {
      type: 'pie',
      data: {
        labels: storageLabels,
        datasets: [{ data: storageValues, backgroundColor: storageColors, borderColor: '#EEF3F9', borderWidth: 3 }],
      },
      options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { position: 'bottom' } } },
    });
    return () => { attendanceChart.destroy(); storageChart.destroy(); };
  }, [stats]);

  if (authError) return <SessionExpiredState />;
  if (!user) return null;

  const dashboardMetrics: DashboardMetric[] = [
    { label: 'Total Peserta Prakerin', value: stats?.metrics.participants ?? 0, icon: 'person', tone: 'navy' },
    { label: 'Total Staff Presensi', value: stats?.metrics.staff ?? 0, icon: 'person', tone: 'teal' },
    { label: 'Data Foto Presensi', value: stats?.metrics.photos ?? 0, icon: 'folder', tone: 'gold' },
  ];
  const overload = stats?.metrics.overload ?? 'safe';
  const overloadIcon: DashboardIconName = overload === 'safe' ? 'check' : 'alert';
  const activities = stats?.activities ?? [];

  return <div className="admin-shell">
    <Sidebar currentPath={window.location.pathname} isOpen={isSidebarOpen} onClose={() => setSidebarOpen(false)} role={user.role as UserRole} />
    <div className="admin-main">
      <Header userName={user.name} role={user.role as UserRole} onMenuToggle={() => setSidebarOpen(true)} />
      <main className="admin-content">
        <div className="dashboard-page dashboard-figma">
          <section className="users-page-heading dashboard-page-heading"><h1>Dashboard Super Admin</h1></section>
          <section className="dashboard-summary-grid" aria-label="Ringkasan data SIGMA">
            {dashboardMetrics.map((metric) => <article className="dashboard-summary-card" key={metric.label}><span className={`dashboard-summary-icon dashboard-summary-icon-${metric.tone}`}><DashboardIcon name={metric.icon} /></span><div><p>{metric.label}</p><strong>{metric.value.toLocaleString('id-ID')}</strong></div></article>)}
            <article className="dashboard-summary-card dashboard-overload-card"><span className={`dashboard-summary-icon dashboard-overload-icon dashboard-overload-${overload}`}><DashboardIcon name={overloadIcon} /></span><div><div className="dashboard-overload-status"><span>{overload === 'safe' ? 'Penyimpanan Aman Terkendali' : overload === 'warning' ? 'Penyimpanan mulai menumpuk' : 'Penyimpanan overload, segera hapus foto!'}</span></div><strong>{(stats?.metrics.photos ?? 0).toLocaleString('id-ID')} foto tercatat</strong></div><a className={`dashboard-overload-action dashboard-overload-action-${overload}`} href="/super-admin/data-governance">Kelola Data</a></article>
          </section>
          <section className="dashboard-main-grid" aria-label="Ringkasan operasional">
            <article className="dashboard-chart-card"><div className="dashboard-card-heading"><h2>Grafik Presensi</h2><span className="dashboard-chart-caption">7 hari terakhir</span></div><div className="dashboard-chart-canvas"><canvas ref={attendanceChartRef} aria-label="Grafik presensi tujuh hari terakhir" role="img" /></div></article>
            <article className="dashboard-chart-card dashboard-deviation-card"><div className="dashboard-card-heading"><h2>Grafik Penyimpanan Data</h2><span className="dashboard-chart-caption">Status foto</span></div><div className="dashboard-chart-canvas dashboard-pie-canvas"><canvas ref={storageChartRef} aria-label="Grafik status penyimpanan data foto" role="img" /></div></article>
          </section>
          {statsError && <p className="dashboard-stats-note">Data statistik belum dapat dimuat. Nilai kartu menampilkan data sementara.</p>}
          <section className="dashboard-bottom-grid"><article className="dashboard-activity-panel"><h2>Log Activity</h2><BlueScrollArea className="dashboard-activity-list">{activities.length ? activities.map((item) => <div className="dashboard-activity-row" key={item.id} title={`Oleh ${item.actorName}`}><DashboardIcon name={item.category} /><span>{item.label}</span><time dateTime={item.occurredAt}>{formatActivityTime(item.occurredAt)}</time></div>) : <p className="dashboard-activity-empty">Belum ada riwayat aktivitas Super Admin.</p>}</BlueScrollArea></article><article className="dashboard-actions-panel"><h2>Aksi Cepat</h2><div className="dashboard-action-list"><a href="/super-admin/users?create=1"><span className="dashboard-action-icon"><DashboardIcon name="users" /></span><span className="dashboard-action-copy">Tambah User</span><b aria-hidden="true">↗</b></a><a href="/super-admin/institut-pendidikan?create=1"><span className="dashboard-action-icon"><DashboardIcon name="building" /></span><span className="dashboard-action-copy">Tambah Institut Pendidikan</span><b aria-hidden="true">↗</b></a><a href="/super-admin/data-governance"><span className="dashboard-action-icon"><DashboardIcon name="clock" /></span><span className="dashboard-action-copy">Atur Retensi</span><b aria-hidden="true">↗</b></a></div></article></section>
        </div>
      </main>
    </div>
  </div>;
}

