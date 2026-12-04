import { useEffect, useState } from 'react';
import AdminDashboard from './pages/Admin/dashboard/dashboardPage';
import StaffDashboard from './pages/Staff/dashboard/dashboardPage';
import StaffAttendanceMonitorPage from './pages/Staff/pantau-presensi/pantauPresensiPage';
import StaffParticipantsPage from './pages/Staff/peserta/pesertaPenempatanPage';
import PengajuanIzinPage from './pages/Staff/pengajuan-izin/pengajuanIzinPage';
import StaffScheduleLocationPage from './pages/Staff/jadwal-lokasi/jadwalLokasiPage';
import DataGovernancePage from './pages/Admin/data-governance/dataGovernancePage';
import UserListPage from './pages/Admin/users/userListPage';
import UserCreatePage from './pages/Admin/users/userCreatePage';
import UserEditPage from './pages/Admin/users/userEditPage';
import SettingPage from './pages/Admin/settings/settingPage';
import LokasiPage from './pages/Admin/lokasi/lokasiPage';
import LokasiCreatePage from './pages/Admin/lokasi/lokasiCreatePage';
import LokasiDetailPage from './pages/Admin/lokasi/lokasiDetailPage';
import LokasiEditPage from './pages/Admin/lokasi/lokasiEditPage';
import Login from './pages/Auth/loginPage';
import ForgetPasswordPage from './pages/Auth/forget-password';
import ResetPasswordPage from './pages/Auth/reset-password';
import InstitutPendidikanPage from './pages/Staff/institut-pendidikan/institutPendidikanPage';
import InstitutPendidikanAdminPage from './pages/Admin/institut-pendidikan-admin/institutPendidikanAdminPage';
import InstitutPendidikanAdminCreatePage from './pages/Admin/institut-pendidikan-admin/institutPendidikanAdminCreatePage';
import InstitutPendidikanAdminEditPage from './pages/Admin/institut-pendidikan-admin/institutPendidikanAdminEditPage';
import PesertaHomePage from './pages/Peserta/home/homePage';
import PesertaPresensiPage from './pages/Peserta/presensi/presensiPage';
import PesertaKameraPresensiPage from './pages/Peserta/kamera-presensi/kameraPresensiPage';
import PesertaPengajuanIzinPage from './pages/Peserta/pengajuan-izin/pengajuanIzinPage';
import PesertaProfilePage from './pages/Peserta/profile/profilePage';
import PesertaJadwalPage from './pages/Peserta/jadwal/jadwalPage';

type Page = 'forgot-password' | 'reset-password' | 'login' | 'admin-dashboard' | 'staff-dashboard' | 'staff-monitor' | 'staff-participants' | 'staff-institutions' | 'admin-institutions' | 'admin-institutions-create' | 'admin-institutions-edit' | 'staff-leave' | 'staff-schedule-location' | 'data-governance' | 'lokasi' | 'lokasi-create' | 'lokasi-detail' | 'lokasi-edit' | 'users' | 'user-create' | 'user-edit' | 'settings' | 'peserta-home' | 'peserta-presensi' | 'peserta-kamera-presensi' | 'peserta-leave' | 'peserta-profile' | 'peserta-jadwal' | 'not-found';

function getPage(pathname: string): Page {
  const path = pathname.toLowerCase();
  if (path === '/login' || path === '/auth/login' || path === '/') return 'login';
  if (path === '/auth/forget-password' || path === '/forget-password') return 'forgot-password';
  if (path === '/auth/reset-password' || path === '/reset-password') return 'reset-password';
  if (path === '/super-admin/dashboard') return 'admin-dashboard';
  if (path === '/staff/dashboard' || path === '/staff/dashboard/') return 'staff-dashboard';
  if (path === '/staff/pantau-presensi' || path === '/staff/pantau-presensi/') return 'staff-monitor';
  if (path === '/staff/peserta' || path === '/staff/peserta/') return 'staff-participants';
  if (path === '/staff/institut-pendidikan' || path === '/staff/institut-pendidikan/') return 'staff-institutions';
  if (path === '/super-admin/institut-pendidikan/create') return 'admin-institutions-create';
  if (/^\/super-admin\/institut-pendidikan\/[^/]+\/edit$/.test(path)) return 'admin-institutions-edit';
  if (path === '/super-admin/institut-pendidikan' || path === '/super-admin/institut-pendidikan/') return 'admin-institutions';
  if (path === '/staff/izin-kehadiran' || path === '/staff/izin-kehadiran/') return 'staff-leave';
  if (path === '/staff/jadwal-lokasi' || path === '/staff/jadwal-lokasi/') return 'staff-schedule-location';
  if (path === '/super-admin/data-governance' || path === '/super-admin/data-governance/') return 'data-governance';
  if (path === '/super-admin/lokasi/create') return 'lokasi-create';
  if (/^\/super-admin\/lokasi\/[^/]+\/edit$/.test(path)) return 'lokasi-edit';
  if (/^\/super-admin\/lokasi\/[^/]+$/.test(path)) return 'lokasi-detail';
  if (path === '/super-admin/lokasi' || path === '/super-admin/lokasi/') return 'lokasi';
  if (path === '/super-admin/users' || path === '/super-admin/users/') return 'users';
  if (path === '/super-admin/users/create') return 'user-create';
  if (path === '/super-admin/settings' || path === '/admin/settings') return 'settings';
  if (path === '/peserta/dashboard' || path === '/peserta/dashboard/' || path === '/peserta/home' || path === '/peserta/home/') return 'peserta-home';
  if (path === '/peserta/presensi' || path === '/peserta/presensi/' || path === '/peserta/riwayat' || path === '/peserta/riwayat/') return 'peserta-presensi';
  if (path === '/peserta/kamera-presensi' || path === '/peserta/kamera-presensi/') return 'peserta-kamera-presensi';
  if (path === '/peserta/pengajuan-izin' || path === '/peserta/pengajuan-izin/' || path === '/peserta/izin' || path === '/peserta/izin/') return 'peserta-leave';
  if (path === '/peserta/jadwal' || path === '/peserta/jadwal/') return 'peserta-jadwal';
  if (path === '/peserta/profile' || path === '/peserta/profile/' || path === '/peserta/profil' || path === '/peserta/profil/' || path === '/peserta/settings') return 'peserta-profile';
  if (/^\/super-admin\/users\/[^/]+\/edit$/.test(path)) return 'user-edit';
  return 'not-found';
}

export function App() {
  const [pathname, setPathname] = useState(() => window.location.pathname);
  const page = getPage(pathname);

  useEffect(() => {
    const onPopState = () => setPathname(window.location.pathname);
    const onDocumentClick = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      const link = target?.closest('a[href]') as HTMLAnchorElement | null;
      if (!link || link.target === '_blank' || link.hasAttribute('download')) return;
      const url = new URL(link.href, window.location.origin);
      if (url.origin !== window.location.origin) return;
      event.preventDefault();
      if (url.pathname === window.location.pathname && url.search === window.location.search) return;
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
  if (page === 'admin-dashboard') return <AdminDashboard />;
  if (page === 'staff-dashboard') return <StaffDashboard />;
  if (page === 'staff-monitor') return <StaffAttendanceMonitorPage />;
  if (page === 'staff-participants') return <StaffParticipantsPage />;
  if (page === 'staff-institutions') return <InstitutPendidikanPage role='staff_presensi' />;
  if (page === 'admin-institutions') return <InstitutPendidikanAdminPage />;
  if (page === 'admin-institutions-create') return <InstitutPendidikanAdminCreatePage />;
  if (page === 'admin-institutions-edit') return <InstitutPendidikanAdminEditPage />;
  if (page === 'staff-leave') return <PengajuanIzinPage />;
  if (page === 'staff-schedule-location') return <StaffScheduleLocationPage />;
  if (page === 'data-governance') return <DataGovernancePage />;
  if (page === 'lokasi-create') return <LokasiCreatePage />;
  if (page === 'lokasi-detail') return <LokasiDetailPage />;
  if (page === 'lokasi-edit') return <LokasiEditPage />;
  if (page === 'lokasi') return <LokasiPage />;
  if (page === 'users') return <UserListPage />;
  if (page === 'user-create') return <UserCreatePage />;
  if (page === 'user-edit') return <UserEditPage />;
  if (page === 'settings') return <SettingPage />;
  if (page === 'peserta-home') return <PesertaHomePage />;
  if (page === 'peserta-presensi') return <PesertaPresensiPage />;
  if (page === 'peserta-kamera-presensi') return <PesertaKameraPresensiPage />;
  if (page === 'peserta-leave') return <PesertaPengajuanIzinPage />;
  if (page === 'peserta-jadwal') return <PesertaJadwalPage />;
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















