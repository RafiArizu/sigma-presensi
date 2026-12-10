import { useEffect, useState } from 'react';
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

export default function Header({ userName, role, onMenuToggle }: HeaderProps) {
  const [now, setNow] = useState(() => new Date());
  const [unreadCount, setUnreadCount] = useState(0);

  const notificationHref = role === 'staff_presensi' ? '/staff/notifikasi' : '/peserta/notifikasi';
  const isNotificationPage = typeof window !== 'undefined' && window.location.pathname.toLowerCase().startsWith(notificationHref);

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
        <span className="account-avatar" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7 8a7 7 0 0 1 14 0H5Z" /></svg></span>
        <div className="account-copy">
          <span className="account-name">{userName}</span>
          <span className="account-role">{roleLabels[role]}</span>
        </div>
      </div>
    </header>
  );
}
