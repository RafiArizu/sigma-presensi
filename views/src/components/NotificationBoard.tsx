import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import gsap from 'gsap';
import {
  NOTIFICATION_CATEGORY_LABELS,
  buildNotificationDetailHref,
  cacheSelectedNotification,
  fetchNotificationsFeed,
  formatNotificationClock,
  groupNotificationsByDate,
  loadStoredNotificationIds,
  notificationReadStorageKey,
  notificationSeenStorageKey,
  persistReadNotificationIds,
  saveSeenNotificationIds,
  type NotificationCategory,
  type NotificationItem,
  type NotificationRole,
  type NotificationSeverity,
} from '../api/notifications';
import styles from '../styles/components-reusable/NotificationBoard.module.css';

type NotificationTab = 'all' | 'unread';

type NotificationBoardProps = {
  role: NotificationRole;
  endpoint: string;
};

const NOTIF_ANIMATION_DURATION = 0.55;

function CategoryIcon({ category }: { category: NotificationCategory }) {
  if (category === 'akun') {
    return (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M12 3 4.5 6.5v5.2c0 4.9 3.2 8.4 7.5 9.3 4.3-.9 7.5-4.4 7.5-9.3V6.5L12 3Z" />
        <circle cx="12" cy="11" r="1.7" />
        <path d="M12 12.7v2.6" />
      </svg>
    );
  }
  if (category === 'presensi') {
    return (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle cx="12" cy="12" r="8.5" />
        <path d="M12 7.5V12l3 2" />
      </svg>
    );
  }
  if (category === 'jadwal') {
    return (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <rect x="3.5" y="5" width="17" height="15.5" rx="2.2" />
        <path d="M8 3v4M16 3v4M3.5 9.5h17" />
        <path d="M8.5 13.5h.01M12 13.5h.01M15.5 13.5h.01M8.5 17h.01M12 17h.01" />
      </svg>
    );
  }
  if (category === 'izin') {
    return (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M6.5 3.5h8l4 4V19a1.5 1.5 0 0 1-1.5 1.5h-10.5A1.5 1.5 0 0 1 5 19V5A1.5 1.5 0 0 1 6.5 3.5Z" />
        <path d="M14.5 3.5v4h4M8.5 12h7M8.5 15.5h5" />
      </svg>
    );
  }
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="8.5" r="3.5" />
      <path d="M5 19.5a7 7 0 0 1 14 0" />
    </svg>
  );
}

function resolveCategoryIconClass(
  severity: NotificationSeverity,
  isRead: boolean,
  isDefaultPasswordReminder: boolean,
): string {
  if (isDefaultPasswordReminder) return styles.categoryIconDanger;
  if (isRead) return '';
  if (severity === 'danger') return styles.categoryIconDanger;
  if (severity === 'warning') return styles.categoryIconWarning;
  if (severity === 'success') return styles.categoryIconSuccess;
  return styles.categoryIconUnread;
}

function resolveUnreadDotClass(
  severity: NotificationSeverity,
  isDefaultPasswordReminder: boolean,
): string {
  if (isDefaultPasswordReminder || severity === 'danger') return styles.unreadDotDanger;
  if (severity === 'warning') return styles.unreadDotWarning;
  if (severity === 'success') return styles.unreadDotSuccess;
  return '';
}

export default function NotificationBoard({ role, endpoint }: NotificationBoardProps) {
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [ownerId, setOwnerId] = useState('');
  const [readIds, setReadIds] = useState<Set<string>>(new Set());
  const [activeTab, setActiveTab] = useState<NotificationTab>('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const allTabRef = useRef<HTMLButtonElement>(null);
  const unreadTabRef = useRef<HTMLButtonElement>(null);
  const pageRef = useRef<HTMLDivElement>(null);
  const badgeRef = useRef<HTMLSpanElement>(null);
  const hasPlayedEntranceRef = useRef(false);
  const previousTabRef = useRef<NotificationTab>('all');
  const previousUnreadCountRef = useRef<number | null>(null);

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

    const handleRefresh = () => {
      void loadNotifications();
    };
    window.addEventListener('sigma:notifications-refresh', handleRefresh);
    window.addEventListener('sigma:participant-password-changed', handleRefresh);

    return () => {
      window.removeEventListener('sigma:notifications-refresh', handleRefresh);
      window.removeEventListener('sigma:participant-password-changed', handleRefresh);
    };
  }, [loadNotifications]);

  useEffect(() => {
    if (!ownerId) return undefined;
    const readKey = notificationReadStorageKey(role, ownerId);
    const handleStorage = (event: StorageEvent) => {
      if (event.key === readKey) {
        setReadIds(loadStoredNotificationIds(readKey));
      }
    };
    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, [ownerId, role]);

  const unreadCount = useMemo(
    () => items.filter((item) => !readIds.has(item.id)).length,
    [items, readIds],
  );

  const visibleItems = useMemo(
    () => (activeTab === 'unread' ? items.filter((item) => !readIds.has(item.id)) : items),
    [activeTab, items, readIds],
  );

  const dateGroups = useMemo(
    () => groupNotificationsByDate(visibleItems),
    [visibleItems],
  );

  const hasInitialContent = !(loading && items.length === 0);

  // GSAP Option 1 — Quiet Hierarchical Cascade on initial mount
  useLayoutEffect(() => {
    const root = pageRef.current;
    if (!root) return undefined;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;

    const ctx = gsap.context(() => {
      const introEl = root.querySelector<HTMLElement>('[data-gsap-intro]');
      const controlsEl = root.querySelector<HTMLElement>('[data-gsap-controls]');
      const tl = gsap.timeline({ defaults: { ease: 'power3.out' } });
      if (introEl) {
        tl.fromTo(
          introEl,
          { opacity: 0, y: 10 },
          { opacity: 1, y: 0, duration: NOTIF_ANIMATION_DURATION, clearProps: 'transform,opacity' },
          0,
        );
      }
      if (controlsEl) {
        tl.fromTo(
          controlsEl,
          { opacity: 0, y: 8 },
          { opacity: 1, y: 0, duration: 0.45, clearProps: 'transform,opacity' },
          0.06,
        );
      }
    }, root);

    return () => ctx.revert();
  }, []);

  useLayoutEffect(() => {
    const root = pageRef.current;
    if (!root || !hasInitialContent || hasPlayedEntranceRef.current) return undefined;

    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      hasPlayedEntranceRef.current = true;
      return undefined;
    }

    const ctx = gsap.context(() => {
      const groupEls = root.querySelectorAll<HTMLElement>('[data-gsap-group]');
      const rowEls = root.querySelectorAll<HTMLElement>('[data-gsap-row]');
      const emptyEl = root.querySelector<HTMLElement>('[data-gsap-empty]');

      const tl = gsap.timeline({
        defaults: { ease: 'power3.out' },
        onComplete: () => {
          hasPlayedEntranceRef.current = true;
        },
      });

      if (groupEls.length > 0) {
        tl.fromTo(
          groupEls,
          { opacity: 0, y: 16 },
          { opacity: 1, y: 0, duration: NOTIF_ANIMATION_DURATION, stagger: 0.07, clearProps: 'transform,opacity' },
          0.08,
        );
      }

      if (rowEls.length > 0) {
        tl.fromTo(
          rowEls,
          { opacity: 0, y: 10 },
          { opacity: 1, y: 0, duration: 0.42, stagger: { amount: 0.24, from: 'start' }, clearProps: 'transform,opacity' },
          0.14,
        );
      }

      if (emptyEl) {
        tl.fromTo(
          emptyEl,
          { opacity: 0, y: 14 },
          { opacity: 1, y: 0, duration: NOTIF_ANIMATION_DURATION, clearProps: 'transform,opacity' },
          0.08,
        );
      }
    }, root);

    return () => ctx.revert();
  }, [hasInitialContent]);

  // Smooth GSAP panel reveal when switching between Semua and Belum dibaca
  useLayoutEffect(() => {
    const root = pageRef.current;
    if (!root || !hasInitialContent) return undefined;
    if (previousTabRef.current === activeTab) return undefined;
    previousTabRef.current = activeTab;

    if (!hasPlayedEntranceRef.current) return undefined;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;

    const ctx = gsap.context(() => {
      const panelEl = root.querySelector<HTMLElement>('[data-gsap-panel]');
      const rowEls = root.querySelectorAll<HTMLElement>('[data-gsap-row]');
      const emptyEl = root.querySelector<HTMLElement>('[data-gsap-empty]');

      const tl = gsap.timeline({ defaults: { ease: 'power3.out', overwrite: 'auto' } });
      if (panelEl) {
        tl.fromTo(
          panelEl,
          { opacity: 0, y: 10 },
          { opacity: 1, y: 0, duration: 0.34, clearProps: 'transform,opacity' },
          0,
        );
      }
      if (rowEls.length > 0) {
        tl.fromTo(
          rowEls,
          { opacity: 0, y: 8 },
          { opacity: 1, y: 0, duration: 0.32, stagger: { amount: 0.16, from: 'start' }, clearProps: 'transform,opacity' },
          0.04,
        );
      }
      if (emptyEl) {
        tl.fromTo(
          emptyEl,
          { opacity: 0, scale: 0.98 },
          { opacity: 1, scale: 1, duration: 0.32, clearProps: 'transform,opacity' },
          0.04,
        );
      }
    }, root);

    return () => ctx.revert();
  }, [activeTab, hasInitialContent]);

  // Subtle badge pop when unreadCount changes (e.g. Mark all read)
  useEffect(() => {
    if (!hasInitialContent) return;
    if (previousUnreadCountRef.current === null) {
      previousUnreadCountRef.current = unreadCount;
      return;
    }
    if (previousUnreadCountRef.current === unreadCount) return;
    previousUnreadCountRef.current = unreadCount;

    const badgeEl = badgeRef.current;
    if (!badgeEl || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    gsap.killTweensOf(badgeEl, 'scale');
    gsap.fromTo(
      badgeEl,
      { scale: 0.78 },
      { scale: 1, duration: 0.28, ease: 'back.out(2)', clearProps: 'transform' },
    );
  }, [unreadCount, hasInitialContent]);

  function markAllRead() {
    if (!ownerId || unreadCount === 0) return;
    const key = notificationReadStorageKey(role, ownerId);
    const next = new Set(readIds);
    for (const item of items) {
      next.add(item.id);
    }
    setReadIds(next);
    persistReadNotificationIds(key, next);
    window.dispatchEvent(new CustomEvent('sigma:notifications-read-updated', { detail: { badgeCount: 0 } }));
  }

  function handleTabKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
    event.preventDefault();
    if (activeTab === 'all') {
      setActiveTab('unread');
      unreadTabRef.current?.focus();
    } else {
      setActiveTab('all');
      allTabRef.current?.focus();
    }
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
    <div ref={pageRef} className={styles.page}>
      <section className={styles.intro} data-gsap-intro>
        <div className={styles.introCopy}>
          <h1 className={styles.introTitle}>Notifikasi</h1>
        </div>

        <div className={styles.introActions}>
          <button type="button" className={styles.backButton} onClick={handleGoBack}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M19 12H5m6-6-6 6 6 6" />
            </svg>
            <span>Kembali</span>
          </button>

          <button
            type="button"
            className={styles.markAllButton}
            onClick={markAllRead}
            disabled={loading || unreadCount === 0}
          >
            <svg width="16" height="16" className={styles.buttonIcon} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M18 6 7 17l-5-5" />
              <path d="m22 10-7.5 7.5L13 16" />
            </svg>
            <span>Tandai semua dibaca</span>
          </button>
        </div>
      </section>

      <div className={styles.controlsBar} data-gsap-controls>
        <div className={styles.tabs} role="tablist" aria-label="Filter status notifikasi">
          <button
            ref={allTabRef}
            id="notif-tab-all"
            type="button"
            role="tab"
            aria-selected={activeTab === 'all'}
            aria-controls="notif-panel"
            tabIndex={activeTab === 'all' ? 0 : -1}
            className={`${styles.tabButton} ${activeTab === 'all' ? styles.tabButtonActive : ''}`}
            onClick={() => setActiveTab('all')}
            onKeyDown={handleTabKeyDown}
          >
            Semua
          </button>
          <button
            ref={unreadTabRef}
            id="notif-tab-unread"
            type="button"
            role="tab"
            aria-selected={activeTab === 'unread'}
            aria-controls="notif-panel"
            tabIndex={activeTab === 'unread' ? 0 : -1}
            className={`${styles.tabButton} ${activeTab === 'unread' ? styles.tabButtonActive : ''}`}
            onClick={() => setActiveTab('unread')}
            onKeyDown={handleTabKeyDown}
          >
            <span>Belum dibaca</span>
            <span
              ref={badgeRef}
              className={`${styles.tabBadge} ${unreadCount === 0 ? styles.tabBadgeMuted : ''}`}
            >
              {unreadCount}
            </span>
          </button>
        </div>
      </div>

      {error && (
        <div className={styles.feedbackError} role="alert">
          <span>{error}</span>
          <button type="button" className={styles.retryButton} onClick={() => void loadNotifications()}>
            Coba lagi
          </button>
        </div>
      )}

      <section
        id="notif-panel"
        role="tabpanel"
        aria-labelledby={activeTab === 'all' ? 'notif-tab-all' : 'notif-tab-unread'}
        data-gsap-panel
      >
        {loading && items.length === 0 ? (
          <div className={styles.loadingShell} role="status" aria-live="polite" aria-busy="true">
            <div className={styles.loadingBanner}>
              <span className={styles.loadingSpinner} aria-hidden="true" />
              <div className={styles.loadingCopy}>
                <strong>Memuat notifikasi...</strong>
                <span>Mengambil pembaruan presensi, jadwal, dan pengajuan izin terbaru.</span>
              </div>
            </div>
            <div className={styles.skeletonList} aria-hidden="true">
              {[0, 1, 2].map((idx) => (
                <div className={styles.skeletonRow} key={idx}>
                  <span className={`${styles.skeletonBox} ${styles.skeletonIcon}`} />
                  <div className={styles.skeletonRowBody}>
                    <span className={`${styles.skeletonBox} ${styles.skeletonLineSm}`} />
                    <span className={`${styles.skeletonBox} ${styles.skeletonLineMd}`} />
                    <span className={`${styles.skeletonBox} ${styles.skeletonLineLg}`} />
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : dateGroups.length === 0 ? (
          <div className={styles.emptyCard} data-gsap-empty>
            <span className={styles.emptyIcon} aria-hidden="true">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="20 6 9 17 4 12" />
              </svg>
            </span>
            <h2 className={styles.emptyTitle}>
              {activeTab === 'unread' && items.length > 0
                ? 'Semua notifikasi sudah dibaca'
                : 'Belum ada notifikasi'}
            </h2>
            <p className={styles.emptyCopy}>
              {activeTab === 'unread' && items.length > 0
                ? 'Tidak ada notifikasi belum dibaca saat ini. Buka tab Semua untuk meninjau riwayat notifikasi.'
                : 'Pemberitahuan terkait presensi, jadwal, dan pengajuan izin akan muncul di halaman ini.'}
            </p>
            {activeTab === 'unread' && items.length > 0 && (
              <button type="button" className={styles.retryButton} onClick={() => setActiveTab('all')}>
                Lihat semua notifikasi
              </button>
            )}
          </div>
        ) : (
          <div className={styles.groupsStack}>
            {dateGroups.map((group) => (
              <section
                key={group.dateKey}
                className={styles.dateGroup}
                aria-labelledby={`notif-group-${group.dateKey}`}
                data-gsap-group
              >
                <h2 id={`notif-group-${group.dateKey}`} className={styles.groupHeading}>
                  {group.label}
                </h2>
                <ul className={styles.groupList}>
                  {group.items.map((item) => {
                    const isRead = readIds.has(item.id);
                    const isDefaultPasswordReminder = item.id === 'peserta:default-password-reminder';
                    const detailHref = buildNotificationDetailHref(role, item.id);

                    return (
                      <li
                        key={item.id}
                        className={`${styles.row} ${!isRead ? styles.rowUnread : ''}`}
                        data-gsap-row
                      >
                        <span
                          className={`${styles.categoryIconBox} ${resolveCategoryIconClass(item.severity, isRead, isDefaultPasswordReminder)}`}
                          aria-hidden="true"
                        >
                          <CategoryIcon category={item.category} />
                        </span>

                        <div className={styles.rowBody}>
                          <span className={styles.rowCategory}>
                            {NOTIFICATION_CATEGORY_LABELS[item.category]}
                          </span>

                          <h3
                            className={`${styles.rowTitle} ${
                              isDefaultPasswordReminder ? styles.rowTitleDanger : ''
                            }`}
                          >
                            <a
                              className={styles.rowLink}
                              href={detailHref}
                              onClick={() => cacheSelectedNotification(role, ownerId, item)}
                            >
                              <span>{item.title}</span>
                              {!isRead && (
                                <>
                                  <span
                                    className={`${styles.unreadDot} ${resolveUnreadDotClass(item.severity, isDefaultPasswordReminder)}`}
                                    aria-hidden="true"
                                  />
                                  <span className={styles.srOnly}> — Belum dibaca</span>
                                </>
                              )}
                            </a>
                          </h3>

                          <p className={styles.rowSummary}>{item.message}</p>
                        </div>

                        <div className={styles.rowAside}>
                          <time className={styles.rowTime} dateTime={item.occurred_at}>
                            {formatNotificationClock(item.occurred_at)}
                          </time>
                          <span className={styles.rowDetailCue} aria-hidden="true">
                            <span>Detail</span>
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
                              <path d="M5 12h14m-6-6 6 6-6 6" />
                            </svg>
                          </span>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
