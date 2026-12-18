import { useCallback, useEffect, useState } from 'react';
import {
  NOTIFICATION_CATEGORY_LABELS,
  NOTIFICATION_SEVERITY_LABELS,
  fetchNotificationsFeed,
  formatNotificationTime,
  markSingleNotificationAsRead,
  notificationSeenStorageKey,
  readCachedSelectedNotification,
  saveSeenNotificationIds,
  type NotificationItem,
  type NotificationRole,
} from '../api/notifications';
import NotificationSeverityIcon from './NotificationSeverityIcon';
import styles from '../styles/components-styles/NotificationDetail.module.css';

type NotificationDetailProps = {
  role: NotificationRole;
  endpoint: string;
};

function readNotificationIdFromLocation(): string {
  if (typeof window === 'undefined') return '';
  return new URLSearchParams(window.location.search).get('id') ?? '';
}

export default function NotificationDetail({ role, endpoint }: NotificationDetailProps) {
  const [notificationId, setNotificationId] = useState<string>(() => readNotificationIdFromLocation());
  const [item, setItem] = useState<NotificationItem | null>(() => {
    const id = readNotificationIdFromLocation();
    return id ? (readCachedSelectedNotification(role, id)?.item ?? null) : null;
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const listHref = role === 'staff_presensi' ? '/staff/notifikasi' : '/peserta/notifikasi';

  useEffect(() => {
    if (!notificationId) return;
    const cached = readCachedSelectedNotification(role, notificationId);
    if (cached?.ownerId) {
      markSingleNotificationAsRead(role, cached.ownerId, notificationId);
    }
  }, [notificationId, role]);

  useEffect(() => {
    const onPopState = () => {
      const nextId = readNotificationIdFromLocation();
      setNotificationId(nextId);
      setItem(nextId ? (readCachedSelectedNotification(role, nextId)?.item ?? null) : null);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [role]);

  const loadDetail = useCallback(async () => {
    if (!notificationId) {
      setItem(null);
      setLoading(false);
      setError('');
      return;
    }

    setLoading(true);
    setError('');
    try {
      const payload = await fetchNotificationsFeed(endpoint);
      const nextItems = Array.isArray(payload.items) ? payload.items : [];
      const ownerId = String(payload.owner_id ?? '');

      if (ownerId) {
        saveSeenNotificationIds(notificationSeenStorageKey(role, ownerId), nextItems);
      }

      const matched = nextItems.find((entry) => entry.id === notificationId) ?? null;
      if (matched) {
        if (ownerId) {
          markSingleNotificationAsRead(role, ownerId, matched.id);
        }
        setItem(matched);
      } else {
        setItem(null);
      }

      window.dispatchEvent(new CustomEvent('sigma:notifications-read-updated', { detail: { badgeCount: 0 } }));
    } catch (reasonErr) {
      setError(reasonErr instanceof Error ? reasonErr.message : 'Detail notifikasi gagal dimuat.');
    } finally {
      setLoading(false);
    }
  }, [endpoint, notificationId, role]);

  useEffect(() => {
    void loadDetail();

    const handleRefresh = () => {
      void loadDetail();
    };
    window.addEventListener('sigma:notifications-refresh', handleRefresh);
    window.addEventListener('sigma:participant-password-changed', handleRefresh);

    return () => {
      window.removeEventListener('sigma:notifications-refresh', handleRefresh);
      window.removeEventListener('sigma:participant-password-changed', handleRefresh);
    };
  }, [loadDetail]);

  const severityClass = item
    ? item.severity === 'success'
      ? styles.severitySuccess
      : item.severity === 'warning'
        ? styles.severityWarning
        : item.severity === 'danger'
          ? styles.severityDanger
          : styles.severityInfo
    : styles.severityInfo;

  return (
    <div className={styles.page}>
      <section className={styles.intro}>
        <div className={styles.introCopy}>
          <h1 className={styles.introTitle}>Detail notifikasi</h1>
        </div>
        <a className={styles.backButton} href={listHref}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M19 12H5m6-6-6 6 6 6" />
          </svg>
          <span>Kembali ke notifikasi</span>
        </a>
      </section>

      {error && (
        <div className={styles.feedbackError} role="alert">
          <span>{error}</span>
          <button type="button" className={styles.secondaryButton} onClick={() => void loadDetail()}>
            Coba lagi
          </button>
        </div>
      )}

      {loading && !item ? (
        <section className={styles.stateCard} role="status">
          <span className={`${styles.stateIcon} ${styles.severityInfo}`} aria-hidden="true">
            <NotificationSeverityIcon severity="info" />
          </span>
          <h2 className={styles.stateTitle}>Memuat detail notifikasi...</h2>
          <p className={styles.stateCopy}>Mengambil informasi terbaru dari sistem.</p>
        </section>
      ) : !item ? (
        <section className={styles.stateCard}>
          <span className={`${styles.stateIcon} ${styles.severityInfo}`} aria-hidden="true">
            <NotificationSeverityIcon severity="info" />
          </span>
          <h2 className={styles.stateTitle}>Notifikasi tidak tersedia</h2>
          <p className={styles.stateCopy}>
            Notifikasi ini mungkin sudah selesai ditindaklanjuti atau tautan detail tidak ditemukan.
          </p>
          <a className={styles.primaryButton} href={listHref}>
            Kembali ke daftar notifikasi
          </a>
        </section>
      ) : (
        <article className={styles.detailCard}>
          <header className={styles.detailHeader}>
            <span className={`${styles.iconWrap} ${severityClass}`} aria-hidden="true">
              <NotificationSeverityIcon severity={item.severity} />
            </span>

            <div className={styles.headerBody}>
              <div className={styles.badgeRow}>
                <span className={styles.categoryBadge}>
                  {NOTIFICATION_CATEGORY_LABELS[item.category]}
                </span>
                {item.requires_action && (
                  <span className={`${styles.actionBadge} ${severityClass}`}>
                    Perlu tindakan
                  </span>
                )}
                <span className={styles.readBadge}>Sudah dibaca</span>
              </div>

              <h2
                className={`${styles.title} ${
                  item.id === 'peserta:default-password-reminder' ? styles.titleDanger : ''
                }`}
              >
                {item.title}
              </h2>

              <time className={styles.timestamp} dateTime={item.occurred_at}>
                {formatNotificationTime(item.occurred_at, true)}
              </time>
            </div>
          </header>

          <section className={styles.messageBox} aria-label="Isi detail notifikasi">
            <span className={styles.sectionKicker}>DETAIL INFORMASI</span>
            <p className={styles.messageText}>{item.message}</p>
          </section>

          <section className={styles.metaGrid} aria-label="Metadata notifikasi">
            <div className={styles.metaItem}>
              <small>Kategori</small>
              <strong>{NOTIFICATION_CATEGORY_LABELS[item.category]}</strong>
            </div>
            <div className={styles.metaItem}>
              <small>Tingkat</small>
              <strong>{NOTIFICATION_SEVERITY_LABELS[item.severity]}</strong>
            </div>
            <div className={styles.metaItem}>
              <small>Waktu tercatat</small>
              <strong>{formatNotificationTime(item.occurred_at)}</strong>
            </div>
            <div className={styles.metaItem}>
              <small>Status baca</small>
              <strong>Sudah dibaca</strong>
            </div>
          </section>

          <footer className={styles.actions}>
            {item.action_href && item.action_label && (
              <a className={styles.primaryButton} href={item.action_href}>
                <span>{item.action_label}</span>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M5 12h14m-6-6 6 6-6 6" />
                </svg>
              </a>
            )}
            <a className={styles.secondaryButton} href={listHref}>
              Kembali ke daftar
            </a>
          </footer>
        </article>
      )}
    </div>
  );
}
