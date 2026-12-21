import { useEffect, useLayoutEffect, useRef, type PointerEvent } from 'react';
import gsap from 'gsap';
import folderIcon from '../assets/icons/folder-sidebar.svg';
import homeIcon from '../assets/icons/home-sidebar.svg';
import logoutIcon from '../assets/icons/logout-sidebar.svg';
import logoIcon from '../assets/icons/logo-sementara.svg';
import { logoutAndRedirect } from '../api/authSession';
import settingsIcon from '../assets/icons/settings-sidebar.svg';
import userIcon from '../assets/icons/user-sidebar.svg';
import staffJadwal from '../assets/icons/STAFF-jadwal-dan-lokasi-sidebar.svg';
import staffPantau from '../assets/icons/STAFF-pantau-presensi-sidebar.svg';
import staffPengajuan from '../assets/icons/STAFF-pengajuan-izin-sidebar.svg';
import staffPenilaian from '../assets/icons/STAFF-penilaian-peserta.png';
import staffPeserta from '../assets/icons/STAFF-peserta-penempatan-sidebar.svg';
import institutPendidikanIcon from '../assets/icons/institut-pendidikan-sidebar.png';
import pesertaJadwalIcon from '../assets/icons/PESERTA-Jadwal.png';
import pesertaPresensiIcon from '../assets/icons/PESERTA-presensi.svg';

import styles from '../styles/components-reusable/Sidebar.module.css';

export type UserRole = 'peserta' | 'staff_presensi';

type IconName =
  | 'Dashboard'
  | 'users'
  | 'institutPendidikan'
  | 'data'
  | 'settings'
  | 'profile'
  | 'logout'
  | 'clock'
  | 'history'
  | 'request'
  | 'jadwal'
  | 'pesertaPresensi'
  | 'pesertaJadwal'
  | 'staffPantau'
  | 'staffPeserta'
  | 'staffJadwal'
  | 'staffPengajuan'
  | 'staffPenilaian';

type NavigationItem = {
  label: string;
  mobileLabel?: string;
  href: string;
  icon: IconName;
  aliases?: string[];
};

type SidebarProps = {
  currentPath: string;
  isOpen: boolean;
  onClose: () => void;
  role: UserRole;
  hideMobileBottomNav?: boolean;
};

type DesktopIndicatorSnapshot = {
  role: UserRole;
  activeKey: string;
};

type MobileIndicatorSnapshot = {
  x: number;
  y: number;
  width: number;
  height: number;
};

const MOBILE_BREAKPOINT_PX = 800;

// Persist last active route across page remounts so the curved pill animates cleanly right-to-left on route changes.
let previousDesktopIndicator: DesktopIndicatorSnapshot | null = null;
let previousMobileIndicator: MobileIndicatorSnapshot | null = null;
const animatedDesktopRoles = new Set<UserRole>();

function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function isMobileViewport(): boolean {
  return typeof window !== 'undefined' && window.innerWidth <= MOBILE_BREAKPOINT_PX;
}

function JadwalIcon({ className }: { className: string }) {
  return (
    <svg
      className={className}
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M8 2.75V5.5M15 2.75V5.5M4.5 9.25h11.5M11.5 19.25H6.25a2.25 2.25 0 0 1-2.25-2.25V7a2.25 2.25 0 0 1 2.25-2.25h10.5A2.25 2.25 0 0 1 19 7v3.25" />
      <circle cx="16.5" cy="16.5" r="4.25" />
      <path d="M16.5 14.5v2.2l1.45 1.05" />
    </svg>
  );
}

function MobileBottomNavIcon({ name }: { name: IconName }) {
  if (name === 'jadwal' || name === 'pesertaJadwal') {
    return <JadwalIcon className={styles.mobileNavSvg} />;
  }

  const paths: Partial<Record<IconName, string>> = {
    Dashboard: 'M4 10.5 12 4l8 6.5v8.25a1.25 1.25 0 0 1-1.25 1.25h-4.5v-5h-4.5v5h-4.5A1.25 1.25 0 0 1 4 18.75V10.5Z',
    clock: 'M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18Zm0 4v5l3.5 2',
    pesertaPresensi: 'M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18Zm0 4v5l3.5 2',
    request: 'M6 3.5h12a1.5 1.5 0 0 1 1.5 1.5v14A1.5 1.5 0 0 1 18 20.5H6A1.5 1.5 0 0 1 4.5 19V5A1.5 1.5 0 0 1 6 3.5Zm3 4h6m-6 4h6m-6 4h3',
    staffPengajuan: 'M6 3.5h12a1.5 1.5 0 0 1 1.5 1.5v14A1.5 1.5 0 0 1 18 20.5H6A1.5 1.5 0 0 1 4.5 19V5A1.5 1.5 0 0 1 6 3.5Zm3 4h6m-6 4h6m-6 4h3',
  };

  return (
    <svg
      className={styles.mobileNavSvg}
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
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
    users: 'M15.5 19.5v-1.25A3.25 3.25 0 0 0 12.25 15H6.75a3.25 3.25 0 0 0-3.25 3.25v1.25M9.5 11.5a3.25 3.25 0 1 0 0-6.5 3.25 3.25 0 0 0 0 6.5ZM16 5.25a3.25 3.25 0 0 1 0 6.32M16.75 15a3.25 3.25 0 0 1 3.75 3.25v1.25',
    data: 'M4 5.5h16M4 12h16M4 18.5h16',
    settings: 'M12 8.75a3.25 3.25 0 1 0 0 6.5 3.25 3.25 0 0 0 0-6.5ZM19.25 12a7.3 7.3 0 0 0-.1-1.15l1.6-1.25-1.75-3.02-1.9.8a7.3 7.3 0 0 0-1.98-1.15L14.85 4h-3.5l-.3 2.23a7.3 7.3 0 0 0-1.98 1.15l-1.9-.8-1.75 3.02 1.6 1.25a7.3 7.3 0 0 0 0 2.3l-1.6 1.25 1.75 3.02 1.9-.8a7.3 7.3 0 0 0 1.98 1.15l.3 2.23h3.5l.3-2.23a7.3 7.3 0 0 0 1.98-1.15l1.9.8 1.75-3.02-1.6-1.25c.07-.37.1-.76.1-1.15Z',
    profile: 'M12 11.25a3.75 3.75 0 1 0 0-7.5 3.75 3.75 0 0 0 0 7.5ZM4.75 19.75a7.25 7.25 0 0 1 14.5 0',
    logout: 'M13 5h6v14h-6M10 16l4-4-4-4M14 12H3',
    clock: 'M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18Zm0 4v5l3.5 2',
    history: 'M4 12a8 8 0 1 0 2.35-5.65L4 8.7M4 4v4.7h4.7',
    request: 'M6 3.5h12a1.5 1.5 0 0 1 1.5 1.5v14A1.5 1.5 0 0 1 18 20.5H6A1.5 1.5 0 0 1 4.5 19V5A1.5 1.5 0 0 1 6 3.5Zm3 4h6m-6 4h6m-6 4h3',
  };

  const iconAssets: Partial<Record<IconName, string>> = {
    Dashboard: homeIcon,
    users: userIcon,
    institutPendidikan: institutPendidikanIcon,
    data: folderIcon,
    settings: settingsIcon,
    logout: logoutIcon,
    pesertaPresensi: pesertaPresensiIcon,
    pesertaJadwal: pesertaJadwalIcon,
    staffPantau,
    staffPeserta,
    staffJadwal,
    staffPengajuan,
    staffPenilaian,
  };
  const asset = iconAssets[name];

  if (asset) return <img className={styles.navIconImage} src={asset} alt="" aria-hidden="true" />;

  return (
    <svg
      className={styles.navIconSvg}
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={paths[name] ?? paths.clock} />
    </svg>
  );
}

const navigationByRole: Record<UserRole, NavigationItem[]> = {
  peserta: [
    { label: 'Home', href: '/peserta/dashboard', icon: 'Dashboard', aliases: ['/peserta/home'] },
    { label: 'Presensi', href: '/peserta/presensi', icon: 'pesertaPresensi', aliases: ['/peserta/riwayat', '/peserta/kamera-presensi'] },
    { label: 'Pengajuan Izin', mobileLabel: 'Izin', href: '/peserta/pengajuan-izin', icon: 'staffPengajuan', aliases: ['/peserta/izin'] },
    { label: 'Jadwal', href: '/peserta/jadwal', icon: 'pesertaJadwal' },
  ],
  staff_presensi: [
    { label: 'Dashboard', href: '/staff/dashboard', icon: 'Dashboard' },
    { label: 'Pantau Presensi', href: '/staff/pantau-presensi', icon: 'staffPantau', aliases: ['/staff/izin-kehadiran'] },
    { label: 'Peserta dan Penempatan', href: '/staff/peserta', icon: 'staffPeserta', aliases: ['/staff/institut-pendidikan'] },
    { label: 'Jadwal dan Lokasi', href: '/staff/jadwal-lokasi', icon: 'staffJadwal' },
    { label: 'Penilaian Peserta', href: '/staff/penilaian', icon: 'staffPenilaian' },
  ],
};

const settingsPaths: Record<UserRole, string[]> = {
  peserta: ['/peserta/profile', '/peserta/profil', '/peserta/settings'],
  staff_presensi: ['/staff/settings'],
};

const roleLabels: Record<UserRole, string> = {
  peserta: 'Peserta',
  staff_presensi: 'Staff Presensi',
};

export default function Sidebar({ currentPath, isOpen, onClose, role, hideMobileBottomNav = false }: SidebarProps) {
  const sidebarRef = useRef<HTMLElement | null>(null);
  const backdropRef = useRef<HTMLButtonElement | null>(null);
  const activeIndicatorRef = useRef<HTMLDivElement | null>(null);
  const mobileNavRef = useRef<HTMLElement | null>(null);
  const mobilePillRef = useRef<HTMLDivElement | null>(null);
  const drawerInitializedRef = useRef(false);

  const navigationItems = navigationByRole[role];
  const roleLabel = roleLabels[role];
  const settingsHref = settingsPaths[role][0];
  const isSettingsActive = settingsPaths[role].some(
    (candidate) => currentPath === candidate || currentPath.startsWith(`${candidate}/`),
  );
  const linkClass = (active: boolean) => `${styles.navLink} ${active ? styles.navLinkActive : ''}`;
  const mobileHiddenClass = role === 'peserta' ? styles.hideOnMobile : '';

  // 1. Desktop active curved pill right-to-left reveal + one-time calm entrance per role session
  useLayoutEffect(() => {
    const asideEl = sidebarRef.current;
    const indicatorEl = activeIndicatorRef.current;
    if (!asideEl || !indicatorEl) return undefined;

    const reduced = prefersReducedMotion();
    let rafId = 0;

    const ctx = gsap.context(() => {
      const activeEl = asideEl.querySelector<HTMLElement>('[data-sidebar-active="true"]');

      const measureTarget = (target: HTMLElement) => {
        const asideRect = asideEl.getBoundingClientRect();
        const targetRect = target.getBoundingClientRect();
        return {
          y: Math.round(targetRect.top - asideRect.top),
          height: Math.round(targetRect.height),
        };
      };

      const isFirstDesktopVisit = !reduced && !isMobileViewport() && !animatedDesktopRoles.has(role);

      if (isFirstDesktopVisit) {
        const brandEl = asideEl.querySelector<HTMLElement>('[data-sidebar-brand]');
        const items = asideEl.querySelectorAll<HTMLElement>('[data-sidebar-item]');

        if (brandEl) {
          gsap.from(brandEl, {
            opacity: 0,
            y: -6,
            duration: 0.28,
            ease: 'power2.out',
            clearProps: 'transform,opacity',
          });
        }
        if (items.length > 0) {
          gsap.from(items, {
            opacity: 0,
            x: -10,
            duration: 0.26,
            stagger: 0.03,
            ease: 'power2.out',
            clearProps: 'transform,opacity',
            onComplete: () => {
              animatedDesktopRoles.add(role);
            },
          });
        }
      }

      if (!activeEl) {
        gsap.set(indicatorEl, { autoAlpha: 0 });
        rafId = window.requestAnimationFrame(() => {
          previousDesktopIndicator = null;
        });
      } else {
        const nextMetric = measureTarget(activeEl);
        const activeKey = activeEl.getAttribute('href') ?? currentPath;
        const prev = previousDesktopIndicator;
        const routeChanged = prev === null || prev.role !== role || prev.activeKey !== activeKey;

        if (!reduced && (routeChanged || isFirstDesktopVisit)) {
          gsap.fromTo(
            indicatorEl,
            {
              y: nextMetric.y,
              height: nextMetric.height,
              xPercent: 100,
              autoAlpha: 1,
            },
            {
              y: nextMetric.y,
              height: nextMetric.height,
              xPercent: 0,
              autoAlpha: 1,
              duration: 0.42,
              delay: isFirstDesktopVisit ? 0.06 : 0,
              ease: 'power3.out',
              overwrite: 'auto',
              onComplete: () => {
                previousDesktopIndicator = { role, activeKey };
              },
            },
          );

          const activeIcon = activeEl.querySelector<HTMLElement>('[data-nav-icon]');
          const activeLabel = activeEl.querySelector<HTMLElement>('[data-nav-label]');
          if (activeIcon && !isFirstDesktopVisit) {
            gsap.fromTo(
              activeIcon,
              { x: 6, scale: 0.92 },
              { x: 0, scale: 1, duration: 0.32, ease: 'power3.out', overwrite: 'auto' },
            );
          }
          if (activeLabel && !isFirstDesktopVisit) {
            gsap.fromTo(
              activeLabel,
              { x: 6, opacity: 0.75 },
              { x: 0, opacity: 1, duration: 0.32, ease: 'power3.out', overwrite: 'auto' },
            );
          }
        } else {
          gsap.set(indicatorEl, {
            y: nextMetric.y,
            height: nextMetric.height,
            xPercent: 0,
            autoAlpha: 1,
          });
          rafId = window.requestAnimationFrame(() => {
            previousDesktopIndicator = { role, activeKey };
          });
        }
      }
    }, asideEl);

    const handleResize = () => {
      if (!sidebarRef.current || !activeIndicatorRef.current) return;
      if (!isMobileViewport()) {
        gsap.set(sidebarRef.current, { clearProps: 'xPercent,transform' });
      }
      const activeEl = sidebarRef.current.querySelector<HTMLElement>('[data-sidebar-active="true"]');
      if (!activeEl) return;
      const asideRect = sidebarRef.current.getBoundingClientRect();
      const targetRect = activeEl.getBoundingClientRect();
      const y = Math.round(targetRect.top - asideRect.top);
      const height = Math.round(targetRect.height);
      gsap.set(activeIndicatorRef.current, { y, height, xPercent: 0, autoAlpha: 1 });
    };

    window.addEventListener('resize', handleResize);
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', handleResize);
      ctx.revert();
    };
  }, [currentPath, role]);

  // 2. Mobile drawer smooth open/close (staff_presensi <= 800px)
  useEffect(() => {
    const asideEl = sidebarRef.current;
    const backdropEl = backdropRef.current;
    if (!asideEl || !backdropEl || role === 'peserta') return;
    if (!isMobileViewport()) {
      gsap.set(asideEl, { clearProps: 'xPercent,transform' });
      gsap.set(backdropEl, { clearProps: 'opacity,visibility' });
      drawerInitializedRef.current = false;
      return;
    }

    const reduced = prefersReducedMotion();
    if (!drawerInitializedRef.current) {
      drawerInitializedRef.current = true;
      gsap.set(asideEl, { xPercent: isOpen ? 0 : -105 });
      gsap.set(backdropEl, { autoAlpha: isOpen ? 1 : 0 });
      return;
    }

    if (reduced) {
      gsap.set(asideEl, { xPercent: isOpen ? 0 : -105 });
      gsap.set(backdropEl, { autoAlpha: isOpen ? 1 : 0 });
      return;
    }

    if (isOpen) {
      gsap.to(backdropEl, { autoAlpha: 1, duration: 0.22, ease: 'power2.out', overwrite: 'auto' });
      gsap.to(asideEl, { xPercent: 0, duration: 0.28, ease: 'power3.out', overwrite: 'auto' });
      const items = asideEl.querySelectorAll<HTMLElement>('[data-sidebar-item]');
      if (items.length > 0) {
        gsap.fromTo(
          items,
          { opacity: 0, x: -12 },
          {
            opacity: 1,
            x: 0,
            duration: 0.22,
            stagger: 0.025,
            delay: 0.06,
            ease: 'power2.out',
            overwrite: 'auto',
            clearProps: 'transform,opacity',
          },
        );
      }
    } else {
      gsap.to(asideEl, { xPercent: -105, duration: 0.2, ease: 'power2.in', overwrite: 'auto' });
      gsap.to(backdropEl, { autoAlpha: 0, duration: 0.18, ease: 'power2.in', overwrite: 'auto' });
    }
  }, [isOpen, role]);

  // 3. Mobile floating bottom navigation active pill glide (peserta <= 800px)
  useLayoutEffect(() => {
    const navEl = mobileNavRef.current;
    const pillEl = mobilePillRef.current;
    if (!navEl || !pillEl || role !== 'peserta' || hideMobileBottomNav) return undefined;

    const reduced = prefersReducedMotion();
    let rafId = 0;

    const ctx = gsap.context(() => {
      const syncMobilePill = (animate: boolean) => {
        const activeEl = navEl.querySelector<HTMLElement>('[data-mobile-active="true"]');
        if (!activeEl) {
          gsap.set(pillEl, { autoAlpha: 0 });
          rafId = window.requestAnimationFrame(() => {
            previousMobileIndicator = null;
          });
          return;
        }
        const navRect = navEl.getBoundingClientRect();
        const activeRect = activeEl.getBoundingClientRect();
        if (navRect.width === 0 || activeRect.width === 0) return;

        const nextMetric: MobileIndicatorSnapshot = {
          x: Math.round(activeRect.left - navRect.left),
          y: Math.round(activeRect.top - navRect.top),
          width: Math.round(activeRect.width),
          height: Math.round(activeRect.height),
        };
        const prev = previousMobileIndicator;

        if (animate && !reduced && prev && Math.abs(prev.x - nextMetric.x) > 1) {
          gsap.fromTo(
            pillEl,
            { x: prev.x, y: prev.y, width: prev.width, height: prev.height, autoAlpha: 1 },
            {
              x: nextMetric.x,
              y: nextMetric.y,
              width: nextMetric.width,
              height: nextMetric.height,
              autoAlpha: 1,
              duration: 0.28,
              ease: 'power3.out',
              overwrite: 'auto',
              onComplete: () => {
                previousMobileIndicator = nextMetric;
              },
            },
          );
          const icon = activeEl.querySelector<SVGElement>('svg');
          if (icon) {
            gsap.fromTo(
              icon,
              { scale: 0.88, y: 1 },
              { scale: 1, y: 0, duration: 0.22, ease: 'power2.out', overwrite: 'auto' },
            );
          }
        } else {
          gsap.set(pillEl, {
            x: nextMetric.x,
            y: nextMetric.y,
            width: nextMetric.width,
            height: nextMetric.height,
            autoAlpha: 1,
          });
          rafId = window.requestAnimationFrame(() => {
            previousMobileIndicator = nextMetric;
          });
        }
      };

      syncMobilePill(true);
      const onResize = () => syncMobilePill(false);
      window.addEventListener('resize', onResize);
      return () => window.removeEventListener('resize', onResize);
    }, navEl);

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      ctx.revert();
    };
  }, [currentPath, role, hideMobileBottomNav]);

  function handleItemPointerEnter(event: PointerEvent<HTMLElement>) {
    if (prefersReducedMotion() || event.pointerType === 'touch') return;
    const item = event.currentTarget;
    const icon = item.querySelector<HTMLElement>('[data-nav-icon]');
    const label = item.querySelector<HTMLElement>('[data-nav-label]');

    if (icon) {
      gsap.to(icon, { y: -2, scale: 1.12, duration: 0.18, ease: 'power2.out', overwrite: 'auto' });
    }
    if (label) {
      gsap.to(label, { x: 4, duration: 0.18, ease: 'power2.out', overwrite: 'auto' });
    }
  }

  function handleItemPointerLeave(event: PointerEvent<HTMLElement>) {
    if (prefersReducedMotion()) return;
    const item = event.currentTarget;
    const icon = item.querySelector<HTMLElement>('[data-nav-icon]');
    const label = item.querySelector<HTMLElement>('[data-nav-label]');

    gsap.to(item, { scale: 1, duration: 0.16, ease: 'power2.out', overwrite: 'auto' });
    if (icon) {
      gsap.to(icon, { y: 0, scale: 1, duration: 0.16, ease: 'power2.out', overwrite: 'auto' });
    }
    if (label) {
      gsap.to(label, { x: 0, duration: 0.16, ease: 'power2.out', overwrite: 'auto' });
    }
  }

  function handleItemPointerDown(event: PointerEvent<HTMLElement>) {
    if (prefersReducedMotion()) return;
    gsap.to(event.currentTarget, { scale: 0.98, duration: 0.08, ease: 'power2.out', overwrite: 'auto' });
  }

  function handleItemPointerUp(event: PointerEvent<HTMLElement>) {
    if (prefersReducedMotion()) return;
    gsap.to(event.currentTarget, { scale: 1, duration: 0.16, ease: 'power2.out', overwrite: 'auto' });
  }

  return (
    <>
      <button
        ref={backdropRef}
        className={`${styles.backdrop} ${isOpen ? styles.backdropVisible : ''} ${mobileHiddenClass}`.trim()}
        type="button"
        aria-label="Tutup navigasi"
        onClick={onClose}
      />
      <aside
        ref={sidebarRef}
        className={`${styles.sidebar} ${isOpen ? styles.sidebarOpen : ''} ${mobileHiddenClass}`.trim()}
        aria-label={`Navigasi ${roleLabel}`}
      >
        <div ref={activeIndicatorRef} className={styles.activeIndicator} aria-hidden="true" />
        <div className={styles.brand} data-sidebar-brand>
          <div className={styles.brandContent}>
            <img className={styles.brandLogo} src={logoIcon} alt="" aria-hidden="true" />
            <p className={styles.brandName}>SIGMA</p>
          </div>
          <button className={styles.closeButton} type="button" aria-label="Tutup navigasi" onClick={onClose}>
            ×
          </button>
        </div>
        <nav className={styles.nav}>
          {navigationItems.map((item) => {
            const candidates = [item.href, ...(item.aliases ?? [])];
            const isActive = candidates.some(
              (candidate) => currentPath === candidate || currentPath.startsWith(`${candidate}/`),
            );
            return (
              <a
                className={linkClass(isActive)}
                href={item.href}
                key={item.href}
                aria-current={isActive ? 'page' : undefined}
                data-sidebar-item
                data-sidebar-active={isActive ? 'true' : undefined}
                onClick={onClose}
                onPointerEnter={handleItemPointerEnter}
                onPointerLeave={handleItemPointerLeave}
                onPointerDown={handleItemPointerDown}
                onPointerUp={handleItemPointerUp}
                onPointerCancel={handleItemPointerLeave}
              >
                <span className={styles.navIcon} data-nav-icon>
                  <SidebarIcon name={item.icon} />
                </span>
                <span data-nav-label>{item.label}</span>
              </a>
            );
          })}
        </nav>
        <div className={styles.note} />
        <div className={styles.accountActions}>
          <a
            className={`${styles.accountLink} ${isSettingsActive ? styles.accountLinkActive : ''}`}
            href={settingsHref}
            aria-current={isSettingsActive ? 'page' : undefined}
            data-sidebar-item
            data-sidebar-active={isSettingsActive ? 'true' : undefined}
            onClick={onClose}
            onPointerEnter={handleItemPointerEnter}
            onPointerLeave={handleItemPointerLeave}
            onPointerDown={handleItemPointerDown}
            onPointerUp={handleItemPointerUp}
            onPointerCancel={handleItemPointerLeave}
          >
            <span className={styles.navIcon} data-nav-icon>
              <SidebarIcon name="profile" />
            </span>
            <span data-nav-label>Profil</span>
          </a>
          <button
            className={`${styles.accountLink} ${styles.logoutButton}`}
            type="button"
            data-sidebar-item
            onClick={() => {
              void logoutAndRedirect();
            }}
            onPointerEnter={handleItemPointerEnter}
            onPointerLeave={handleItemPointerLeave}
            onPointerDown={handleItemPointerDown}
            onPointerUp={handleItemPointerUp}
            onPointerCancel={handleItemPointerLeave}
          >
            <span className={styles.navIcon} data-nav-icon>
              <SidebarIcon name="logout" />
            </span>
            <span data-nav-label>Keluar</span>
          </button>
        </div>
      </aside>
      {role === 'peserta' && !hideMobileBottomNav && (
        <nav ref={mobileNavRef} className={styles.mobileBottomNav} aria-label="Navigasi cepat peserta">
          <div ref={mobilePillRef} className={styles.mobileActivePill} aria-hidden="true" />
          {navigationItems.map((item) => {
            const candidates = [item.href, ...(item.aliases ?? [])];
            const isActive = candidates.some(
              (candidate) => currentPath === candidate || currentPath.startsWith(`${candidate}/`),
            );
            return (
              <a
                className={`${styles.mobileNavLink} ${isActive ? styles.mobileNavLinkActive : ''}`}
                href={item.href}
                key={`mobile-${item.href}`}
                aria-current={isActive ? 'page' : undefined}
                data-mobile-active={isActive ? 'true' : undefined}
              >
                <MobileBottomNavIcon name={item.icon} />
                <span>{item.mobileLabel ?? item.label}</span>
              </a>
            );
          })}
        </nav>
      )}
    </>
  );
}
