import SessionExpiredState from '../../../components/SessionExpiredState';
import { useEffect, useState, type ReactNode } from 'react';
import Sidebar from '../../../components/sidebar';
import type { UserRole } from '../../../components/sidebar';
import Header from '../../../components/header';
import '../../../styles/AdminDashboard.css';
import { cacheUser, getCachedUser } from '../../../api/authSession';

type CurrentUser = { id: string; name: string; email: string | null; role: UserRole };

type UsersPageShellProps = {
  children: ReactNode;
  eyebrow: string;
  title: string;
  description: string;
  role?: UserRole;
  immersiveMobile?: boolean;
};

export default function UsersPageShell({ children, eyebrow, title, description, role = 'super_admin', immersiveMobile = false }: UsersPageShellProps) {
  const [user, setUser] = useState<CurrentUser | null>(() => getCachedUser<CurrentUser>());
  const [error, setError] = useState('');
  const [isSidebarOpen, setSidebarOpen] = useState(false);

  useEffect(() => {
    fetch('/api/auth/currentUser', { credentials: 'include' })
      .then(async (response) => {
        if (!response.ok) throw new Error('Sesi tidak valid');
        return response.json() as Promise<{ user: CurrentUser }>;
      })
      .then(({ user: currentUser }) => {
        if (currentUser.role !== role) throw new Error(role === 'peserta' ? 'Akses hanya untuk Peserta' : role === 'staff_presensi' ? 'Akses hanya untuk Staff Presensi' : 'Akses hanya untuk Super Admin');
        cacheUser(currentUser);
        setUser(currentUser);
      })
      .catch((reason: Error) => setError(reason.message));
  }, []);

  if (error) return <SessionExpiredState />;


  if (!user) return <main className="admin-shell admin-shell-message"><section className="admin-panel"><p className="admin-kicker">{role === 'peserta' ? 'SIGMA / PESERTA' : role === 'staff_presensi' ? 'SIGMA / STAFF PRESENSI' : 'SIGMA / SUPER ADMIN'}</p><h1>Memuat halaman...</h1><p>Memeriksa sesi dan akses pengguna.</p></section></main>;

  return (
    <div className={immersiveMobile ? 'admin-shell admin-shell-immersive-mobile' : 'admin-shell'}>
      <Sidebar currentPath={window.location.pathname} isOpen={isSidebarOpen} onClose={() => setSidebarOpen(false)} role={role} hideMobileBottomNav={immersiveMobile} />
      <div className={role === 'peserta' ? 'admin-main admin-main-peserta' : 'admin-main'}>
        <Header userName={user.name} role={role} onMenuToggle={() => setSidebarOpen(true)} />
        <main className="admin-content">
          {children}
        </main>
        
      </div>
    </div>
  );
}

