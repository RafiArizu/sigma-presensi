import { Suspense, lazy, useEffect, useState } from 'react';
import PageLoadingState from './components/PageLoadingState';

const StaffDashboard = lazy(() => import('./pages/Staff/dashboard/dashboardPage'));
const StaffAttendanceMonitorPage = lazy(() => import('./pages/Staff/pantau-presensi/pantauPresensiPage'));
const StaffParticipantsPage = lazy(() => import('./pages/Staff/peserta/pesertaPenempatanPage'));
const StaffScheduleLocationPage = lazy(() => import('./pages/Staff/jadwal-lokasi/jadwalLokasiPage'));
const StaffEvaluationPage = lazy(() => import('./pages/Staff/penilaian/penilaianPage'));
const StaffNotifikasiPage = lazy(() => import('./pages/Staff/notifikasi/notifikasiPage'));
const StaffNotifikasiDetailPage = lazy(() => import('./pages/Staff/notifikasi/notifikasiDetailPage'));
const StaffSettingPage = lazy(() => import('./pages/Staff/settings/staffSettingPage'));
const Login = lazy(() => import('./pages/Auth/loginPage'));
const ForgetPasswordPage = lazy(() => import('./pages/Auth/forget-password'));
const ResetPasswordPage = lazy(() => import('./pages/Auth/reset-password'));
const PesertaHomePage = lazy(() => import('./pages/Peserta/home/homePage'));
const PesertaPresensiPage = lazy(() => import('./pages/Peserta/presensi/presensiPage'));
const PesertaKameraPresensiPage = lazy(() => import('./pages/Peserta/kamera-presensi/kameraPresensiPage'));
const PesertaPengajuanIzinPage = lazy(() => import('./pages/Peserta/pengajuan-izin/pengajuanIzinPage'));
const PesertaProfilePage = lazy(() => import('./pages/Peserta/profile/profilePage'));
const PesertaJadwalPage = lazy(() => import('./pages/Peserta/jadwal/jadwalPage'));
const PesertaNotifikasiPage = lazy(() => import('./pages/Peserta/notifikasi/notifikasiPage'));
const PesertaNotifikasiDetailPage = lazy(() => import('./pages/Peserta/notifikasi/notifikasiDetailPage'));

type Page = 'forgot-password' | 'reset-password' | 'login' | 'staff-dashboard' | 'staff-monitor' | 'staff-participants' | 'staff-institutions' | 'staff-leave' | 'staff-schedule-location' | 'staff-penilaian' | 'staff-notifications' | 'staff-notification-detail' | 'staff-settings' | 'peserta-home' | 'peserta-presensi' | 'peserta-kamera-presensi' | 'peserta-leave' | 'peserta-profile' | 'peserta-jadwal' | 'peserta-notifications' | 'peserta-notification-detail' | 'not-found';

function getPage(pathname: string): Page {
  const path = pathname.toLowerCase();
  if (path === '/login' || path === '/auth/login' || path === '/') return 'login';
  if (path === '/auth/forget-password' || path === '/forget-password') return 'forgot-password';
  if (path === '/auth/reset-password' || path === '/reset-password') return 'reset-password';
  if (path === '/staff/dashboard' || path === '/staff/dashboard/') return 'staff-dashboard';
  if (path === '/staff/pantau-presensi' || path === '/staff/pantau-presensi/') return 'staff-monitor';
  if (path === '/staff/peserta' || path === '/staff/peserta/') return 'staff-participants';
  if (path === '/staff/institut-pendidikan' || path === '/staff/institut-pendidikan/') return 'staff-institutions';
  if (path === '/staff/izin-kehadiran' || path === '/staff/izin-kehadiran/') return 'staff-leave';
  if (path === '/staff/jadwal-lokasi' || path === '/staff/jadwal-lokasi/') return 'staff-schedule-location';
  if (path === '/staff/penilaian' || path === '/staff/penilaian/') return 'staff-penilaian';
  if (path === '/staff/notifikasi' || path === '/staff/notifikasi/') return 'staff-notifications';
  if (path === '/staff/notifikasi/detail' || path === '/staff/notifikasi/detail/') return 'staff-notification-detail';
  if (path === '/staff/settings' || path === '/staff/settings/') return 'staff-settings';
  if (path === '/peserta/dashboard' || path === '/peserta/dashboard/' || path === '/peserta/home' || path === '/peserta/home/') return 'peserta-home';
  if (path === '/peserta/presensi' || path === '/peserta/presensi/' || path === '/peserta/riwayat' || path === '/peserta/riwayat/') return 'peserta-presensi';
  if (path === '/peserta/kamera-presensi' || path === '/peserta/kamera-presensi/') return 'peserta-kamera-presensi';
  if (path === '/peserta/pengajuan-izin' || path === '/peserta/pengajuan-izin/' || path === '/peserta/izin' || path === '/peserta/izin/') return 'peserta-leave';
  if (path === '/peserta/jadwal' || path === '/peserta/jadwal/') return 'peserta-jadwal';
  if (path === '/peserta/notifikasi' || path === '/peserta/notifikasi/') return 'peserta-notifications';
  if (path === '/peserta/notifikasi/detail' || path === '/peserta/notifikasi/detail/') return 'peserta-notification-detail';
  if (path === '/peserta/profile' || path === '/peserta/profile/' || path === '/peserta/profil' || path === '/peserta/profil/' || path === '/peserta/settings') return 'peserta-profile';
  return 'not-found';
}

const PREVIOUS_PAGE_STORAGE_KEY = 'sigma.previousPagePath';

function isNotificationPath(pathname: string): boolean {
  const clean = pathname.toLowerCase().replace(/\/+$/, '');
  return (
    clean === '/peserta/notifikasi'
    || clean.startsWith('/peserta/notifikasi/')
    || clean === '/staff/notifikasi'
    || clean.startsWith('/staff/notifikasi/')
  );
}

function savePreviousAppLocation(locationPath: string): void {
  const pathOnly = locationPath.split(/[?#]/)[0] ?? '';
  if (!pathOnly || isNotificationPath(pathOnly)) return;
  try {
    sessionStorage.setItem(PREVIOUS_PAGE_STORAGE_KEY, locationPath);
  } catch {
    // Ignore storage errors cleanly.
  }
}

function RouteLoadingFallback() {
  return (
    <main style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', padding: 24 }}>
      <PageLoadingState title="Memuat halaman..." description="Menyiapkan tampilan halaman..." />
    </main>
  );
}

export function App() {
  const [pathname, setPathname] = useState(() => window.location.pathname);
  const page = getPage(pathname);

  useEffect(() => {
    const currentFull = `${window.location.pathname}${window.location.search}${window.location.hash}`;
    if (!isNotificationPath(window.location.pathname)) {
      savePreviousAppLocation(currentFull);
    }

    const onPopState = () => {
      const nextPath = window.location.pathname;
      if (!isNotificationPath(nextPath)) {
        savePreviousAppLocation(`${nextPath}${window.location.search}${window.location.hash}`);
      }
      setPathname(nextPath);
    };
    const onDocumentClick = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      const link = target?.closest('a[href]') as HTMLAnchorElement | null;
      if (!link || link.target === '_blank' || link.hasAttribute('download')) return;
      const url = new URL(link.href, window.location.origin);
      if (url.origin !== window.location.origin) return;
      event.preventDefault();
      if (url.pathname === window.location.pathname && url.search === window.location.search) return;
      savePreviousAppLocation(`${window.location.pathname}${window.location.search}${window.location.hash}`);
      window.history.pushState({}, '', `${url.pathname}${url.search}${url.hash}`);
      setPathname(url.pathname);
      window.scrollTo({ top: 0, behavior: 'auto' });
    };

    window.addEventListener('popstate', onPopState);
    document.addEventListener('click', onDocumentClick);
    return () => {
      window.removeEventListener('popstate', onPopState);
      document.removeEventListener('click', onDocumentClick);
    };
  }, []);

  let activeView: React.ReactNode;
  if (page === 'login') activeView = <Login />;
  else if (page === 'forgot-password') activeView = <ForgetPasswordPage />;
  else if (page === 'reset-password') activeView = <ResetPasswordPage />;
  else if (page === 'staff-dashboard') activeView = <StaffDashboard />;
  else if (page === 'staff-monitor') activeView = <StaffAttendanceMonitorPage initialTab="presensi" />;
  else if (page === 'staff-participants') activeView = <StaffParticipantsPage initialTab="peserta" />;
  else if (page === 'staff-institutions') activeView = <StaffParticipantsPage initialTab="institusi" />;
  else if (page === 'staff-leave') activeView = <StaffAttendanceMonitorPage initialTab="izin" />;
  else if (page === 'staff-schedule-location') activeView = <StaffScheduleLocationPage />;
  else if (page === 'staff-penilaian') activeView = <StaffEvaluationPage />;
  else if (page === 'staff-notifications') activeView = <StaffNotifikasiPage />;
  else if (page === 'staff-notification-detail') activeView = <StaffNotifikasiDetailPage />;
  else if (page === 'staff-settings') activeView = <StaffSettingPage />;
  else if (page === 'peserta-home') activeView = <PesertaHomePage />;
  else if (page === 'peserta-presensi') activeView = <PesertaPresensiPage />;
  else if (page === 'peserta-kamera-presensi') activeView = <PesertaKameraPresensiPage />;
  else if (page === 'peserta-leave') activeView = <PesertaPengajuanIzinPage />;
  else if (page === 'peserta-jadwal') activeView = <PesertaJadwalPage />;
  else if (page === 'peserta-notifications') activeView = <PesertaNotifikasiPage />;
  else if (page === 'peserta-notification-detail') activeView = <PesertaNotifikasiDetailPage />;
  else if (page === 'peserta-profile') activeView = <PesertaProfilePage />;
  else {
    return (
      <main className="not-found-page">
        <section className="not-found-card" aria-labelledby="not-found-title">
          <div className="not-found-mark" aria-hidden="true">404</div>
          <p className="not-found-kicker">SIGMA / HALAMAN ERROR</p>
          <h1 id="not-found-title">Halaman tidak ditemukan.</h1>
          <p className="not-found-copy">Alamat yang kamu buka tidak tersedia atau sudah dipindahkan.</p>
          <a className="not-found-action" href="/login">Kembali ke login</a>
        </section>
      </main>
    );
  }

  return <Suspense fallback={<RouteLoadingFallback />}>{activeView}</Suspense>;
}
