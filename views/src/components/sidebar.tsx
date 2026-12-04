import folderIcon from '../assets/icons/folder-sidebar.svg';
import homeIcon from '../assets/icons/home-sidebar.svg';
import logoutIcon from '../assets/icons/logout-sidebar.svg';
import lokasiIcon from '../assets/icons/lokasi-sidebar.svg';
import logoIcon from '../assets/icons/logo-sementara.svg';
import { clearCachedUser } from '../api/authSession';
import settingsIcon from '../assets/icons/settings-sidebar.svg';
import userIcon from '../assets/icons/user-sidebar.svg';
import staffJadwal from '../assets/icons/STAFF-jadwal-dan-lokasi-sidebar.svg';
import staffPantau from '../assets/icons/STAFF-pantau-presensi-sidebar.svg';
import staffPengajuan from '../assets/icons/STAFF-pengajuan-izin-sidebar.svg';
import staffPeserta from '../assets/icons/STAFF-peserta-penempatan-sidebar.svg';
import institutPendidikanIcon from '../assets/icons/institut-pendidikan-sidebar.png';

import styles from '../styles/Sidebar.module.css';

export type UserRole = 'peserta' | 'staff_presensi' | 'super_admin';

type IconName = 'Dashboard' | 'users' | 'lokasi' | 'institutPendidikan' | 'data' | 'settings' | 'logout' | 'clock' | 'history' | 'request' | 'jadwal' | 'staffPantau' | 'staffPeserta' | 'staffJadwal' | 'staffPengajuan';
type NavigationItem = { label: string; href: string; icon: IconName; aliases?: string[] };
type SidebarProps = { currentPath: string; isOpen: boolean; onClose: () => void; role: UserRole; hideMobileBottomNav?: boolean };



function JadwalIcon({ className }: { className: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M8 2.75V5.5M15 2.75V5.5M4.5 9.25h11.5M11.5 19.25H6.25a2.25 2.25 0 0 1-2.25-2.25V7a2.25 2.25 0 0 1 2.25-2.25h10.5A2.25 2.25 0 0 1 19 7v3.25" />
      <circle cx="16.5" cy="16.5" r="4.25" />
      <path d="M16.5 14.5v2.2l1.45 1.05" />
    </svg>
  );
}

function MobileBottomNavIcon({ name }: { name: IconName }) {
  if (name === 'jadwal') {
    return <JadwalIcon className={styles.mobileNavSvg} />;
  }

  const paths: Partial<Record<IconName, string>> = {
    Dashboard: 'M4 10.5 12 4l8 6.5v8.25a1.25 1.25 0 0 1-1.25 1.25h-4.5v-5h-4.5v5h-4.5A1.25 1.25 0 0 1 4 18.75V10.5Z',
    clock: 'M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18Zm0 4v5l3.5 2',
    request: 'M6 3.5h12a1.5 1.5 0 0 1 1.5 1.5v14A1.5 1.5 0 0 1 18 20.5H6A1.5 1.5 0 0 1 4.5 19V5A1.5 1.5 0 0 1 6 3.5Zm3 4h6m-6 4h6m-6 4h3',
  };

  return (
    <svg className={styles.mobileNavSvg} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={paths[name] ?? paths.clock} />
    </svg>
  );
}

function SidebarIcon({ name }: { name: IconName }) {
  if (name === 'jadwal') {
    return <JadwalIcon className={styles.navIconSvg} />;
  }

  const paths: Partial<Record<IconName, string>> = {
    Dashboard: 'M4 10.5 12 4l8 6.5v8.25a1.25 1.25 0 0 1-1.25 1.25h-4.5v-5h-4.5v5h-4.5A1.25 1.25 0 0 1 4 18.75V10.5Z',
    lokasi: 'M12 21s7-6.2 7-12A7 7 0 0 0 5 9c0 5.8 7 12 7 12Zm0-9a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z',
    users: 'M15.5 19.5v-1.25A3.25 3.25 0 0 0 12.25 15H6.75a3.25 3.25 0 0 0-3.25 3.25v1.25M9.5 11.5a3.25 3.25 0 1 0 0-6.5 3.25 3.25 0 0 0 0 6.5ZM16 5.25a3.25 3.25 0 0 1 0 6.32M16.75 15a3.25 3.25 0 0 1 3.75 3.25v1.25',
    data: 'M4 5.5h16M4 12h16M4 18.5h16',
    settings: 'M12 8.75a3.25 3.25 0 1 0 0 6.5 3.25 3.25 0 0 0 0-6.5ZM19.25 12a7.3 7.3 0 0 0-.1-1.15l1.6-1.25-1.75-3.02-1.9.8a7.3 7.3 0 0 0-1.98-1.15L14.85 4h-3.5l-.3 2.23a7.3 7.3 0 0 0-1.98 1.15l-1.9-.8-1.75 3.02 1.6 1.25a7.3 7.3 0 0 0 0 2.3l-1.6 1.25 1.75 3.02 1.9-.8a7.3 7.3 0 0 0 1.98 1.15l.3 2.23h3.5l.3-2.23a7.3 7.3 0 0 0 1.98-1.15l1.9.8 1.75-3.02-1.6-1.25c.07-.37.1-.76.1-1.15Z',
    logout: 'M13 5h6v14h-6M10 16l4-4-4-4M14 12H3',
    clock: 'M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18Zm0 4v5l3.5 2',
    history: 'M4 12a8 8 0 1 0 2.35-5.65L4 8.7M4 4v4.7h4.7',
    request: 'M6 3.5h12a1.5 1.5 0 0 1 1.5 1.5v14A1.5 1.5 0 0 1 18 20.5H6A1.5 1.5 0 0 1 4.5 19V5A1.5 1.5 0 0 1 6 3.5Zm3 4h6m-6 4h6m-6 4h3',

  };

  const iconAssets: Partial<Record<IconName, string>> = { Dashboard: homeIcon, users: userIcon, lokasi: lokasiIcon, institutPendidikan: institutPendidikanIcon, data: folderIcon, settings: settingsIcon, logout: logoutIcon, staffPantau: staffPantau, staffPeserta: staffPeserta, staffJadwal: staffJadwal, staffPengajuan: staffPengajuan };
  const asset = iconAssets[name];

  if (asset) return <img className={styles.navIconImage} src={asset} alt="" aria-hidden="true" />;

  return <svg className={styles.navIconSvg} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[name] ?? paths.clock} /></svg>;
}

const navigationByRole: Record<UserRole, NavigationItem[]> = {
  peserta: [
    { label: 'Home', href: '/peserta/dashboard', icon: 'Dashboard', aliases: ['/peserta/home'] },
    { label: 'Presensi', href: '/peserta/presensi', icon: 'clock', aliases: ['/peserta/riwayat', '/peserta/kamera-presensi'] },
    { label: 'Pengajuan Izin', href: '/peserta/pengajuan-izin', icon: 'request', aliases: ['/peserta/izin'] },
    { label: 'Jadwal', href: '/peserta/jadwal', icon: 'jadwal' },
  ],
  staff_presensi: [
    { label: 'Dashboard', href: '/staff/dashboard', icon: 'Dashboard' },
    { label: 'Pantau Presensi', href: '/staff/pantau-presensi', icon: 'staffPantau' },
    { label: 'Peserta dan Penempatan', href: '/staff/peserta', icon: 'staffPeserta' },
    { label: 'Data Institut Pendidikan', href: '/staff/institut-pendidikan', icon: 'institutPendidikan' },
    { label: 'Jadwal dan Lokasi', href: '/staff/jadwal-lokasi', icon: 'staffJadwal' },
    { label: 'Pengajuan Izin', href: '/staff/izin-kehadiran', icon: 'staffPengajuan' },
  ],
  super_admin: [
    { label: 'Dashboard', href: '/super-admin/dashboard', icon: 'Dashboard' },
    { label: 'Users', href: '/super-admin/users', icon: 'users' },
    { label: 'Data Institut Pendidikan', href: '/super-admin/institut-pendidikan', icon: 'institutPendidikan' },
    { label: 'Lokasi', href: '/super-admin/lokasi', icon: 'lokasi' },
    { label: 'Kelola data', href: '/super-admin/data-governance', icon: 'data' },
  ],
};

const settingsPaths: Record<UserRole, string> = { peserta: '/peserta/profile', staff_presensi: '/admin/settings', super_admin: '/super-admin/settings' };
const roleLabels: Record<UserRole, string> = { peserta: 'Peserta', staff_presensi: 'Staff Presensi', super_admin: 'Super Admin' };

export default function Sidebar({ currentPath, isOpen, onClose, role, hideMobileBottomNav = false }: SidebarProps) {
  const navigationItems = navigationByRole[role];
  const roleLabel = roleLabels[role];
  const linkClass = (active: boolean) => `${styles.navLink} ${active ? styles.navLinkActive : ''}`;

  return (
    <>
      <button className={`${styles.backdrop} ${isOpen ? styles.backdropVisible : ''}`} type="button" aria-label="Tutup navigasi" onClick={onClose} />
      <aside className={`${styles.sidebar} ${isOpen ? styles.sidebarOpen : ''}`} aria-label={`Navigasi ${roleLabel}`}>
        <div className={styles.brand}>
          <div className={styles.brandContent}><img className={styles.brandLogo} src={logoIcon} alt="" aria-hidden="true" /><p className={styles.brandName}>SIGMA</p></div>
          <button className={styles.closeButton} type="button" aria-label="Tutup navigasi" onClick={onClose}>×</button>
        </div>
        <nav className={styles.nav}>
          {navigationItems.map((item) => {
            const candidates = [item.href, ...(item.aliases ?? [])];
            const isActive = candidates.some((candidate) => currentPath === candidate || currentPath.startsWith(`${candidate}/`));
            return <a className={linkClass(isActive)} href={item.href} key={item.href} aria-current={isActive ? 'page' : undefined} onClick={onClose}><span className={styles.navIcon}><SidebarIcon name={item.icon} /></span><span>{item.label}</span></a>;
          })}
        </nav>
        <div className={styles.note} />
        <div className={styles.accountActions}>
          <a className={`${styles.accountLink} ${currentPath === settingsPaths[role] ? styles.accountLinkActive : ''}`} href={settingsPaths[role]} onClick={onClose}><span className={styles.navIcon}><SidebarIcon name="settings" /></span><span>Settings</span></a>
          <button className={`${styles.accountLink} ${styles.logoutButton}`} type="button" onClick={async () => { await fetch('/api/auth/logout', { method: 'POST', credentials: 'include' }); clearCachedUser(); window.location.assign('/login'); }}><span className={styles.navIcon}><SidebarIcon name="logout" /></span><span>Keluar</span></button>
        </div>
      </aside>
      {role === 'peserta' && !hideMobileBottomNav && (
        <nav className={styles.mobileBottomNav} aria-label="Navigasi cepat peserta">
          {navigationItems.map((item) => {
            const candidates = [item.href, ...(item.aliases ?? [])];
            const isActive = candidates.some((candidate) => currentPath === candidate || currentPath.startsWith(`${candidate}/`));
            return (
              <a
                className={`${styles.mobileNavLink} ${isActive ? styles.mobileNavLinkActive : ''}`}
                href={item.href}
                key={`mobile-${item.href}`}
                aria-current={isActive ? 'page' : undefined}
              >
                <MobileBottomNavIcon name={item.icon} />
                <span>{item.label}</span>
              </a>
            );
          })}
        </nav>
      )}
    </>
  );
}




