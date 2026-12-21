import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import {
  NOTIFICATION_CATEGORY_LABELS,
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
import styles from '../styles/components-reusable/NotificationDetail.module.css';

type NotificationDetailProps = {
  role: NotificationRole;
  endpoint: string;
};

const NOTIF_DETAIL_ANIMATION_DURATION = 0.55;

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
  const pageRef = useRef<HTMLDivElement>(null);
  const hasPlayedEntranceRef = useRef<string | null>(null);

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
  const hasInitialContent = !(loading && !item);

  useLayoutEffect(() => {
    const root = pageRef.current;
    if (!root) return undefined;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;

    const ctx = gsap.context(() => {
      const introEl = root.querySelector<HTMLElement>('[data-gsap-intro]');
      if (introEl) {
        gsap.fromTo(
          introEl,
          { opacity: 0, y: 10 },
          { opacity: 1, y: 0, duration: NOTIF_DETAIL_ANIMATION_DURATION, ease: 'power3.out', clearProps: 'transform,opacity' },
        );
      }
    }, root);

    return () => ctx.revert();
  }, []);

  useLayoutEffect(() => {
    const root = pageRef.current;
    const animKey = `${notificationId}:${item ? 'item' : 'empty'}`;
    if (!root || !hasInitialContent || hasPlayedEntranceRef.current === animKey) return undefined;

    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      hasPlayedEntranceRef.current = animKey;
      return undefined;
    }

    const ctx = gsap.context(() => {
      const cardEl = root.querySelector<HTMLElement>('[data-gsap-detail-card]');
      const itemEls = root.querySelectorAll<HTMLElement>('[data-gsap-detail-item]');

      const tl = gsap.timeline({
        defaults: { duration: NOTIF_DETAIL_ANIMATION_DURATION, ease: 'power3.out' },
        onComplete: () => {
          hasPlayedEntranceRef.current = animKey;
        },
      });

      if (cardEl) {
        tl.fromTo(
          cardEl,
          { opacity: 0, y: 16 },
          { opacity: 1, y: 0, duration: NOTIF_DETAIL_ANIMATION_DURATION, clearProps: 'transform,opacity' },
          0.04,
        );
      }

      if (itemEls.length > 0) {
        tl.fromTo(
          itemEls,
          { opacity: 0, y: 10 },
          { opacity: 1, y: 0, duration: 0.42, stagger: 0.06, clearProps: 'transform,opacity' },
          0.14,
        );
      }
    }, root);

    return () => ctx.revert();
  }, [hasInitialContent, notificationId, item]);

  return (
    <div ref={pageRef} className={styles.page}>
      <section className={styles.intro} data-gsap-intro>
        <div className={styles.introCopy}>
          <h1 className={styles.introTitle}>Detail Notifikasi</h1>
        </div>
        <a className={styles.backButton} href={listHref}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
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
        <section className={styles.loadingCard} role="status" aria-live="polite" aria-busy="true">
          <div className={styles.loadingHeader}>
            <span className={styles.loadingSpinner} aria-hidden="true" />
            <div className={styles.loadingCopy}>
              <strong>Memuat detail notifikasi...</strong>
              <span>Mengambil informasi terbaru dari sistem.</span>
            </div>
          </div>
          <span className={`${styles.skeletonBox} ${styles.skeletonBody}`} aria-hidden="true" />
        </section>
      ) : !item ? (
        <section className={styles.stateCard} data-gsap-detail-card>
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
        <article className={styles.detailCard} data-gsap-detail-card>
          <header className={styles.detailHeader} data-gsap-detail-item>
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

          <section className={styles.messageBox} aria-label="Isi detail notifikasi" data-gsap-detail-item>
            <p className={styles.messageText}>{item.message}</p>
          </section>

          {item.action_href && item.action_label && (
            <footer className={styles.actions} data-gsap-detail-item>
              <a className={styles.primaryButton} href={item.action_href}>
                <span>{item.action_label}</span>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M5 12h14m-6-6 6 6-6 6" />
                </svg>
              </a>
            </footer>
          )}
        </article>
      )}
    </div>
  );
}
