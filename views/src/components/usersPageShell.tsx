import SessionExpiredState from './SessionExpiredState';
import { useEffect, useState, type ReactNode } from 'react';
import Sidebar from './sidebar';
import type { UserRole } from './sidebar';
import Header from './header';
import PasswordReminderModal from './PasswordReminderModal';
import '../styles/AppShell.css';
import '../styles/components-reusable/Modal.css';
import '../styles/staffPage/StaffDashboard.css';
import '../styles/staffPage/PantauPresensi.css';
import '../styles/staffPage/PesertaPenempatan.css';
import '../styles/staffPage/PengajuanIzinStaff.css';
import '../styles/components-reusable/Header.css';
import {
  cacheUser,
  dismissPasswordReminder,
  getCachedUser,
  isPasswordReminderDismissed,
} from '../api/authSession';

type CurrentUser = {
  id: string;
  name: string;
  email: string | null;
  role: UserRole;
  password_changed?: boolean;
};

function isParticipantProfilePath(pathname: string): boolean {
  const clean = pathname.toLowerCase().replace(/\/+$/, '');
  return clean === '/peserta/profile' || clean === '/peserta/profil' || clean === '/peserta/settings';
}

type UsersPageShellProps = {
  children: ReactNode;
  eyebrow: string;
  title: string;
  description: string;
  role?: UserRole;
  immersiveMobile?: boolean;
};

export default function UsersPageShell({ children, eyebrow, title, description, role = 'staff_presensi', immersiveMobile = false }: UsersPageShellProps) {
  const [user, setUser] = useState<CurrentUser | null>(() => getCachedUser<CurrentUser>());
  const [error, setError] = useState('');
  const [isSidebarOpen, setSidebarOpen] = useState(false);
  const [reminderDismissed, setReminderDismissed] = useState(() => {
    const cached = getCachedUser<CurrentUser>();
    return cached ? isPasswordReminderDismissed(cached.id) : false;
  });

  useEffect(() => {
    const syncCachedUser = () => {
      const nextUser = getCachedUser<CurrentUser>();
      if (nextUser) setUser(nextUser);
    };
    window.addEventListener('sigma:current-user-updated', syncCachedUser);
    return () => window.removeEventListener('sigma:current-user-updated', syncCachedUser);
  }, []);

  useEffect(() => {
    fetch('/api/auth/currentUser', { credentials: 'include' })
      .then(async (response) => {
        if (!response.ok) throw new Error('Sesi tidak valid');
        return response.json() as Promise<{ user: CurrentUser }>;
      })
      .then(({ user: currentUser }) => {
        if (currentUser.role !== role) throw new Error(role === 'peserta' ? 'Akses hanya untuk Peserta' : 'Akses hanya untuk Staff Presensi');
        cacheUser(currentUser);
        setUser(currentUser);
        setReminderDismissed(isPasswordReminderDismissed(currentUser.id));
      })
      .catch((reason: Error) => setError(reason.message));
  }, [role]);

  useEffect(() => {
    const onPasswordChanged = () => {
      setUser((current) => {
        if (!current) return current;
        const updated = { ...current, password_changed: true };
        cacheUser(updated);
        return updated;
      });
    };
    window.addEventListener('sigma:participant-password-changed', onPasswordChanged);
    return () => window.removeEventListener('sigma:participant-password-changed', onPasswordChanged);
  }, []);

  if (error) return <SessionExpiredState />;


  if (!user) {
    return (
      <main className="admin-shell admin-shell-message" aria-busy="true">
        <section className="admin-panel" role="status" aria-live="polite">
          <div className="admin-panel-icon" aria-hidden="true">
            <span className="admin-panel-spinner" />
          </div>
          <p className="admin-kicker">{role === 'peserta' ? 'SIGMA / PESERTA' : 'SIGMA / STAFF PRESENSI'}</p>
          <h1>Memuat halaman...</h1>
          <p>Menyiapkan sesi dan tampilan terbaru untuk Anda.</p>
        </section>
      </main>
    );
  }

  const showPasswordReminder =
    role === 'peserta'
    && user.password_changed === false
    && !reminderDismissed
    && !isParticipantProfilePath(window.location.pathname);

  function handleDismissReminder() {
    if (!user) return;
    dismissPasswordReminder(user.id);
    setReminderDismissed(true);
  }

  function handleNavigateChangePassword() {
    window.history.pushState({}, '', '/peserta/profile#ganti-password');
    window.dispatchEvent(new PopStateEvent('popstate'));
    window.scrollTo({ top: 0, behavior: 'auto' });
  }

  return (
    <div className={immersiveMobile ? 'admin-shell admin-shell-immersive-mobile' : 'admin-shell'}>
      <Sidebar currentPath={window.location.pathname} isOpen={isSidebarOpen} onClose={() => setSidebarOpen(false)} role={role} hideMobileBottomNav={immersiveMobile} />
      <div className={role === 'peserta' ? 'admin-main admin-main-peserta' : 'admin-main'}>
        <Header userName={user.name} role={role} onMenuToggle={() => setSidebarOpen(true)} />
        <main className="admin-content">
          {children}
        </main>
        <PasswordReminderModal
          open={showPasswordReminder}
          onDismiss={handleDismissReminder}
          onChangePassword={handleNavigateChangePassword}
        />
      </div>
    </div>
  );
}
