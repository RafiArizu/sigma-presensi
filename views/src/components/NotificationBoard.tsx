import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  NOTIFICATION_CATEGORY_LABELS,
  buildNotificationDetailHref,
  cacheSelectedNotification,
  fetchNotificationsFeed,
  formatNotificationTime,
  loadStoredNotificationIds,
  notificationReadStorageKey,
  notificationSeenStorageKey,
  persistReadNotificationIds,
  saveSeenNotificationIds,
  type NotificationItem,
  type NotificationRole,
} from '../api/notifications';
import NotificationSeverityIcon from './NotificationSeverityIcon';
import styles from '../styles/components-styles/NotificationBoard.module.css';

type NotificationBoardProps = {
  role: NotificationRole;
  endpoint: string;
};

function MetricIcon({ kind }: { kind: 'total' | 'unread' | 'action' | 'read' }) {
  if (kind === 'unread') {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M18 9a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9" />
        <path d="M10 21h4" />
      </svg>
    );
  }
  if (kind === 'action') {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle cx="12" cy="12" r="9" />
        <polyline points="12 7 12 12 15 14" />
      </svg>
    );
  }
  if (kind === 'read') {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <polyline points="20 6 9 17 4 12" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <polyline points="3 7 12 13 21 7" />
    </svg>
  );
}

export default function NotificationBoard({ role, endpoint }: NotificationBoardProps) {
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [ownerId, setOwnerId] = useState('');
  const [readIds, setReadIds] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadNotifications = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const payload = await fetchNotificationsFeed(endpoint);
      const nextItems = Array.isArray(payload.items) ? payload.items : [];
      const nextOwnerId = String(payload.owner_id ?? '');
      const key = notificationReadStorageKey(role, nextOwnerId);
      const nextReadIds = loadStoredNotificationIds(key);

      if (nextOwnerId) {
        saveSeenNotificationIds(notificationSeenStorageKey(role, nextOwnerId), nextItems);
      }

      setOwnerId(nextOwnerId);
      setItems(nextItems);
      setReadIds(nextReadIds);

      window.dispatchEvent(new CustomEvent('sigma:notifications-read-updated', { detail: { badgeCount: 0 } }));
    } catch (reasonErr) {
      setError(reasonErr instanceof Error ? reasonErr.message : 'Notifikasi gagal dimuat.');
    } finally {
      setLoading(false);
    }
  }, [endpoint, role]);

  useEffect(() => {
    void loadNotifications();
  }, [loadNotifications]);

  const unreadCount = useMemo(
    () => items.filter((item) => !readIds.has(item.id)).length,
    [items, readIds],
  );

  function markAllRead() {
    if (!ownerId || unreadCount === 0) return;
    const key = notificationReadStorageKey(role, ownerId);
    const next = new Set(readIds);
    for (const item of items) {
      next.add(item.id);
    }
    setReadIds(next);
    persistReadNotificationIds(key, next);
  }

  function handleGoBack() {
    const rolePrefix = role === 'staff_presensi' ? '/staff/' : '/peserta/';
    const fallbackPath = role === 'staff_presensi' ? '/staff/dashboard' : '/peserta/dashboard';

    let savedPrevious: string | null = null;
    try {
      const candidate = sessionStorage.getItem('sigma.previousPagePath');
      if (
        candidate
        && candidate.startsWith(rolePrefix)
        && !candidate.toLowerCase().startsWith(`${rolePrefix}notifikasi`)
      ) {
        savedPrevious = candidate;
      }
    } catch {
      savedPrevious = null;
    }

    let sameOriginReferrer = false;
    try {
      if (document.referrer) {
        const refUrl = new URL(document.referrer);
        sameOriginReferrer =
          refUrl.origin === window.location.origin
          && refUrl.pathname.toLowerCase().startsWith(rolePrefix)
          && !refUrl.pathname.toLowerCase().startsWith(`${rolePrefix}notifikasi`);
      }
    } catch {
      sameOriginReferrer = false;
    }

    if (window.history.length > 1 && (savedPrevious || sameOriginReferrer)) {
      window.history.back();
      return;
    }

    const targetPath = savedPrevious ?? fallbackPath;
    window.history.pushState({}, '', targetPath);
    window.dispatchEvent(new PopStateEvent('popstate'));
    window.scrollTo({ top: 0, behavior: 'auto' });
  }

  return (
    <div className={styles.page}>
      <div className={styles.topBar}>
        <button type="button" className={styles.backButton} onClick={handleGoBack}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M19 12H5m6-6-6 6 6 6" />
          </svg>
          <span>Kembali</span>
        </button>
      </div>

      <section className={styles.intro}>
        <div className={styles.introCopy}>
          <h1 className={styles.introTitle}>Notifikasi</h1>
        </div>

        <div className={styles.introActions}>
          <button
            type="button"
            className={styles.secondaryButton}
            onClick={() => void loadNotifications()}
            disabled={loading}
          >
            <svg className={styles.buttonIcon} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
              <path d="M3 3v5h5" />
            </svg>
            {loading ? 'Memuat...' : 'Muat ulang'}
          </button>

          <button
            type="button"
            className={styles.primaryButton}
            onClick={markAllRead}
            disabled={loading || unreadCount === 0}
          >
            <svg className={styles.buttonIcon} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <polyline points="20 6 9 17 4 12" />
            </svg>
            Tandai semua dibaca
          </button>
        </div>
      </section>

      {error && (
        <div className={styles.feedbackError} role="alert">
          <span>{error}</span>
          <button type="button" className={styles.secondaryButton} onClick={() => void loadNotifications()}>
            Coba lagi
          </button>
        </div>
      )}

      <section aria-label="Daftar notifikasi">
        {loading && items.length === 0 ? (
          <div className={styles.emptyCard} role="status">
            <span className={styles.emptyIcon} aria-hidden="true">
              <MetricIcon kind="unread" />
            </span>
            <h2 className={styles.emptyTitle}>Memuat notifikasi...</h2>
            <p className={styles.emptyCopy}>Mengambil pembaruan presensi, jadwal, dan pengajuan izin terbaru.</p>
          </div>
        ) : items.length === 0 ? (
          <div className={styles.emptyCard}>
            <span className={styles.emptyIcon} aria-hidden="true">
              <MetricIcon kind="read" />
            </span>
            <h2 className={styles.emptyTitle}>Belum ada notifikasi</h2>
            <p className={styles.emptyCopy}>
              Pemberitahuan penting terkait presensi, jadwal, dan pengajuan izin akan muncul di halaman ini.
            </p>
          </div>
        ) : (
          <div className={styles.feedList}>
            {items.map((item) => {
              const isRead = readIds.has(item.id);
              const detailHref = buildNotificationDetailHref(role, item.id);
              const severityClass =
                item.severity === 'success'
                  ? styles.severitySuccess
                  : item.severity === 'warning'
                    ? styles.severityWarning
                    : item.severity === 'danger'
                      ? styles.severityDanger
                      : styles.severityInfo;

              return (
                <article
                  key={item.id}
                  className={`${styles.itemCard} ${isRead ? styles.itemCardRead : ''}`}
                >
                  <span className={`${styles.itemIconWrap} ${severityClass}`} aria-hidden="true">
                    <NotificationSeverityIcon severity={item.severity} />
                  </span>

                  <div className={styles.itemContent}>
                    <div className={styles.itemMetaRow}>
                      <span className={styles.categoryBadge}>
                        {NOTIFICATION_CATEGORY_LABELS[item.category]}
                      </span>
                      <time className={styles.timestamp} dateTime={item.occurred_at}>
                        {formatNotificationTime(item.occurred_at)}
                      </time>
                      <span className={styles.detailCue} aria-hidden="true">
                        Detail →
                      </span>
                    </div>

                    <h2
                      className={`${styles.itemTitle} ${
                        item.id === 'peserta:default-password-reminder' ? styles.itemTitleDanger : ''
                      }`}
                    >
                      <a
                        className={styles.itemLink}
                        href={detailHref}
                        onClick={() => cacheSelectedNotification(role, ownerId, item)}
                      >
                        {item.title}
                      </a>
                    </h2>
                    <p className={styles.itemMessage}>{item.message}</p>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
