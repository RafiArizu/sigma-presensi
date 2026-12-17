import { useEffect, useState } from 'react';
import StaffDashboard from './pages/Staff/dashboard/dashboardPage';
import StaffAttendanceMonitorPage from './pages/Staff/pantau-presensi/pantauPresensiPage';
import StaffParticipantsPage from './pages/Staff/peserta/pesertaPenempatanPage';
import StaffScheduleLocationPage from './pages/Staff/jadwal-lokasi/jadwalLokasiPage';
import StaffEvaluationPage from './pages/Staff/penilaian/penilaianPage';
import StaffNotifikasiPage from './pages/Staff/notifikasi/notifikasiPage';
import StaffNotifikasiDetailPage from './pages/Staff/notifikasi/notifikasiDetailPage';
import StaffSettingPage from './pages/Staff/settings/staffSettingPage';
import Login from './pages/Auth/loginPage';
import ForgetPasswordPage from './pages/Auth/forget-password';
import ResetPasswordPage from './pages/Auth/reset-password';
import PesertaHomePage from './pages/Peserta/home/homePage';
import PesertaPresensiPage from './pages/Peserta/presensi/presensiPage';
import PesertaKameraPresensiPage from './pages/Peserta/kamera-presensi/kameraPresensiPage';
import PesertaPengajuanIzinPage from './pages/Peserta/pengajuan-izin/pengajuanIzinPage';
import PesertaProfilePage from './pages/Peserta/profile/profilePage';
import PesertaJadwalPage from './pages/Peserta/jadwal/jadwalPage';
import PesertaNotifikasiPage from './pages/Peserta/notifikasi/notifikasiPage';
import PesertaNotifikasiDetailPage from './pages/Peserta/notifikasi/notifikasiDetailPage';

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
  if (page === 'login') return <Login />;
  if (page === 'forgot-password') return <ForgetPasswordPage />;
  if (page === 'reset-password') return <ResetPasswordPage />;
  if (page === 'staff-dashboard') return <StaffDashboard />;
  if (page === 'staff-monitor') return <StaffAttendanceMonitorPage initialTab="presensi" />;
  if (page === 'staff-participants') return <StaffParticipantsPage initialTab="peserta" />;
  if (page === 'staff-institutions') return <StaffParticipantsPage initialTab="institusi" />;
  if (page === 'staff-leave') return <StaffAttendanceMonitorPage initialTab="izin" />;
  if (page === 'staff-schedule-location') return <StaffScheduleLocationPage />;
  if (page === 'staff-penilaian') return <StaffEvaluationPage />;
  if (page === 'staff-notifications') return <StaffNotifikasiPage />;
  if (page === 'staff-notification-detail') return <StaffNotifikasiDetailPage />;
  if (page === 'staff-settings') return <StaffSettingPage />;
  if (page === 'peserta-home') return <PesertaHomePage />;
  if (page === 'peserta-presensi') return <PesertaPresensiPage />;
  if (page === 'peserta-kamera-presensi') return <PesertaKameraPresensiPage />;
  if (page === 'peserta-leave') return <PesertaPengajuanIzinPage />;
  if (page === 'peserta-jadwal') return <PesertaJadwalPage />;
  if (page === 'peserta-notifications') return <PesertaNotifikasiPage />;
  if (page === 'peserta-notification-detail') return <PesertaNotifikasiDetailPage />;
  if (page === 'peserta-profile') return <PesertaProfilePage />;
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















