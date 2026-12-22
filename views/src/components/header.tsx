import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { logoutAndRedirect } from '../api/authSession';
import type { UserRole } from './sidebar';

type HeaderProps = {
  userName: string;
  role: UserRole;
  onMenuToggle: () => void;
};

const roleLabels: Record<UserRole, string> = {
  peserta: 'Peserta',
  staff_presensi: 'Staff Presensi',
};

const settingsPaths: Record<UserRole, string> = {
  peserta: '/peserta/profile',
  staff_presensi: '/staff/settings',
};

export default function Header({ userName, role, onMenuToggle }: HeaderProps) {
  const [now, setNow] = useState(() => new Date());
  const [unreadCount, setUnreadCount] = useState(0);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [accountMenuMounted, setAccountMenuMounted] = useState(false);
  const accountMenuRef = useRef<HTMLDivElement>(null);
  const accountAvatarRef = useRef<HTMLSpanElement>(null);
  const accountDropdownRef = useRef<HTMLDivElement>(null);
  const accountMenuTlRef = useRef<gsap.core.Timeline | null>(null);

  const notificationHref = role === 'staff_presensi' ? '/staff/notifikasi' : '/peserta/notifikasi';
  const settingsHref = settingsPaths[role];
  const currentPathname = typeof window !== 'undefined' ? window.location.pathname.toLowerCase().replace(/\/+$/, '') : '';
  const isNotificationPage = currentPathname.startsWith(notificationHref);
  const isSettingsPage = role === 'peserta'
    ? currentPathname === '/peserta/profile' || currentPathname === '/peserta/profil' || currentPathname === '/peserta/settings'
    : currentPathname === '/staff/settings';

  useEffect(() => {
    if (!accountMenuOpen) return undefined;
    const handlePointerDown = (event: MouseEvent) => {
      if (accountMenuRef.current && !accountMenuRef.current.contains(event.target as Node)) {
        setAccountMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setAccountMenuOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [accountMenuOpen]);

  useEffect(() => {
    if (accountMenuOpen) {
      setAccountMenuMounted(true);
    }
  }, [accountMenuOpen]);

  useLayoutEffect(() => {
    if (!accountMenuMounted) return undefined;
    const dropdownEl = accountDropdownRef.current;
    if (!dropdownEl) return undefined;

    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    accountMenuTlRef.current?.kill();

    if (reduced) {
      if (!accountMenuOpen) setAccountMenuMounted(false);
      return undefined;
    }

    const menuItems = dropdownEl.querySelectorAll<HTMLElement>('[data-gsap-account-item]');
    const tl = gsap.timeline({
      onComplete: () => {
        if (!accountMenuOpen) {
          setAccountMenuMounted(false);
        }
      },
    });

    if (accountMenuOpen) {
      gsap.set(dropdownEl, { transformOrigin: 'top right' });
      tl.fromTo(
        dropdownEl,
        { opacity: 0, y: -8, scale: 0.94 },
        { opacity: 1, y: 0, scale: 1, duration: 0.28, ease: 'power3.out', clearProps: 'transform,opacity' },
        0,
      );
      if (menuItems.length > 0) {
        tl.fromTo(
          menuItems,
          { opacity: 0, y: -4 },
          { opacity: 1, y: 0, duration: 0.22, stagger: 0.04, ease: 'power2.out', clearProps: 'transform,opacity' },
          0.06,
        );
      }
    } else {
      gsap.set(dropdownEl, { transformOrigin: 'top right' });
      tl.to(dropdownEl, {
        opacity: 0,
        y: -6,
        scale: 0.96,
        duration: 0.16,
        ease: 'power2.in',
      });
    }

    accountMenuTlRef.current = tl;
    return () => {
      tl.kill();
    };
  }, [accountMenuOpen, accountMenuMounted]);

  const handleAccountToggle = () => {
    const avatarEl = accountAvatarRef.current;
    if (avatarEl && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      gsap.killTweensOf(avatarEl);
      gsap.fromTo(
        avatarEl,
        { scale: 0.88 },
        { scale: 1, duration: 0.28, ease: 'back.out(2)', clearProps: 'transform' },
      );
    }
    setAccountMenuOpen((open) => !open);
  };

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    let active = true;
    const endpoint = role === 'staff_presensi' ? '/api/staff/notifications' : '/api/peserta/notifications';

    const fetchNotificationBadge = () => {
      fetch(endpoint, { credentials: 'include', cache: 'no-store' })
        .then(async (response) => {
          if (!response.ok) return null;
          return response.json() as Promise<{ owner_id?: string; items?: Array<{ id: string }> }>;
        })
        .then((payload) => {
          if (!active || !payload?.items) return;
          if (isNotificationPage) {
            setUnreadCount(0);
            return;
          }
          const seenStorageKey = `sigma.notifications.seen.${role}.${String(payload.owner_id ?? '')}`;
          let seenSet = new Set<string>();
          try {
            const raw = localStorage.getItem(seenStorageKey);
            if (raw) {
              const parsed = JSON.parse(raw);
              if (Array.isArray(parsed)) {
                seenSet = new Set(parsed.filter((entry): entry is string => typeof entry === 'string'));
              }
            }
          } catch {
            seenSet = new Set();
          }
          setUnreadCount(payload.items.filter((item) => !seenSet.has(item.id)).length);
        })
        .catch(() => {
          // Ignore transient badge fetch errors cleanly.
        });
    };

    fetchNotificationBadge();

    const onReadUpdate = (event: Event) => {
      const custom = event as CustomEvent<{ badgeCount?: number }>;
      if (typeof custom.detail?.badgeCount === 'number') {
        setUnreadCount(custom.detail.badgeCount);
      }
    };
    const onRefresh = () => {
      fetchNotificationBadge();
    };
    window.addEventListener('sigma:notifications-read-updated', onReadUpdate);
    window.addEventListener('sigma:notifications-refresh', onRefresh);

    return () => {
      active = false;
      window.removeEventListener('sigma:notifications-read-updated', onReadUpdate);
      window.removeEventListener('sigma:notifications-refresh', onRefresh);
    };
  }, [role, isNotificationPage]);

  const dateLabel = new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(now);

  const notificationAriaLabel = unreadCount > 0 && !isNotificationPage
    ? `Buka halaman notifikasi (${unreadCount} belum dilihat)`
    : 'Buka halaman notifikasi';

  return (
    <header className="dashboard-header">
      <div className="header-leading">
        <button className="menu-button" type="button" aria-label="Buka navigasi" onClick={onMenuToggle}>
          <span />
          <span />
          <span />
        </button>
        <p className="header-date-live">{dateLabel}</p>
      </div>

      <div className="header-account">
        <a
          className={`header-notification ${isNotificationPage ? 'header-notification-active' : ''}`}
          href={notificationHref}
          aria-label={notificationAriaLabel}
          title={notificationAriaLabel}
          aria-current={isNotificationPage ? 'page' : undefined}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M18 9a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9ZM10 21h4" />
          </svg>
          {unreadCount > 0 && !isNotificationPage && (
            <span className="header-notification-badge" aria-hidden="true">
              {unreadCount > 99 ? '99+' : unreadCount}
            </span>
          )}
        </a>
        <span className="header-divider" aria-hidden="true" />
        <div className="account-menu-anchor" ref={accountMenuRef}>
          <button
            type="button"
            className={`account-trigger ${accountMenuOpen ? 'account-trigger-open' : ''}`}
            aria-haspopup="menu"
            aria-expanded={accountMenuOpen}
            aria-label="Menu akun: Profil dan Keluar"
            onClick={handleAccountToggle}
          >
            <span className="account-avatar" ref={accountAvatarRef} aria-hidden="true">
              <svg viewBox="0 0 24 24"><path d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7 8a7 7 0 0 1 14 0H5Z" /></svg>
            </span>
            <div className="account-copy">
              <span className="account-name">{userName}</span>
              <span className="account-role">{roleLabels[role]}</span>
            </div>
          </button>

          {accountMenuMounted && (
            <div className="account-dropdown" ref={accountDropdownRef} role="menu" aria-label="Menu profil">
              <div className="account-dropdown-header" data-gsap-account-item>
                <strong>{userName}</strong>
                <span>{roleLabels[role]}</span>
              </div>
              <a
                className={`account-dropdown-item ${isSettingsPage ? 'account-dropdown-item-active' : ''}`}
                href={settingsHref}
                role="menuitem"
                data-gsap-account-item
                aria-current={isSettingsPage ? 'page' : undefined}
                onClick={() => setAccountMenuOpen(false)}
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <circle cx="12" cy="8" r="4" />
                  <path d="M4.5 20a7.5 7.5 0 0 1 15 0" />
                </svg>
                <span>Profil</span>
              </a>
              <button
                type="button"
                className="account-dropdown-item account-dropdown-logout"
                role="menuitem"
                data-gsap-account-item
                onClick={() => {
                  setAccountMenuOpen(false);
                  void logoutAndRedirect();
                }}
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M13 5h6v14h-6" />
                  <path d="m10 16 4-4-4-4" />
                  <path d="M14 12H3" />
                </svg>
                <span>Keluar</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
