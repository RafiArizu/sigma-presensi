import { useCallback, useEffect, useMemo, useState } from 'react';
import styles from '../styles/components-styles/NotificationBoard.module.css';

export type NotificationRole = 'peserta' | 'staff_presensi';
export type NotificationCategory = 'presensi' | 'izin' | 'jadwal' | 'peserta' | 'akun';
export type NotificationSeverity = 'info' | 'warning' | 'success' | 'danger';

export type NotificationItem = {
  id: string;
  category: NotificationCategory;
  severity: NotificationSeverity;
  title: string;
  message: string;
  occurred_at: string;
  action_label: string;
  action_href: string;
  requires_action: boolean;
};

type NotificationsFeedPayload = {
  owner_id: string;
  generated_at: string;
  items: NotificationItem[];
};

type ReadStatusFilter = 'all' | 'unread' | 'read';

type NotificationBoardProps = {
  role: NotificationRole;
  endpoint: string;
};

const CATEGORY_LABELS: Record<NotificationCategory, string> = {
  presensi: 'Presensi',
  izin: 'Izin & Sakit',
  jadwal: 'Jadwal',
  peserta: 'Peserta',
  akun: 'Akun',
};

function storageKeyFor(role: NotificationRole, ownerId: string): string {
  return `sigma.notifications.read.${role}.${ownerId}`;
}

function seenStorageKeyFor(role: NotificationRole, ownerId: string): string {
  return `sigma.notifications.seen.${role}.${ownerId}`;
}

function loadStoredIds(storageKey: string): Set<string> {
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return new Set();
    return new Set(parsed.filter((item): item is string => typeof item === 'string'));
  } catch {
    return new Set();
  }
}

function saveSeenIds(storageKey: string, items: NotificationItem[]): void {
  try {
    const existing = loadStoredIds(storageKey);
    for (const item of items) {
      existing.add(item.id);
    }
    localStorage.setItem(storageKey, JSON.stringify(Array.from(existing)));
  } catch {
    // Ignore storage quota errors cleanly.
  }
}

function persistReadIds(storageKey: string, readIds: Set<string>): void {
  try {
    localStorage.setItem(storageKey, JSON.stringify(Array.from(readIds)));
  } catch {
    // Ignore storage quota errors cleanly.
  }
}

function formatOccurredAt(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return isoString;
  return `${new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: 'Asia/Jakarta',
  }).format(date)} WIB`;
}

function SeverityIcon({ severity }: { severity: NotificationSeverity }) {
  if (severity === 'success') {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle cx="12" cy="12" r="9" />
        <path d="m8.8 12.2 2.2 2.2 4.3-4.6" />
      </svg>
    );
  }
  if (severity === 'danger') {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle cx="12" cy="12" r="9" />
        <line x1="12" y1="8" x2="12" y2="12.5" />
        <circle cx="12" cy="16" r="0.6" fill="currentColor" />
      </svg>
    );
  }
  if (severity === 'warning') {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M12 4 3.5 19h17L12 4Z" />
        <line x1="12" y1="10" x2="12" y2="14" />
        <circle cx="12" cy="16.8" r="0.5" fill="currentColor" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="9" />
      <line x1="12" y1="11" x2="12" y2="16" />
      <circle cx="12" cy="8" r="0.6" fill="currentColor" />
    </svg>
  );
}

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
  const [statusFilter, setStatusFilter] = useState<ReadStatusFilter>('all');
  const [categoryFilter, setCategoryFilter] = useState<'all' | NotificationCategory>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadNotifications = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const response = await fetch(endpoint, { credentials: 'include', cache: 'no-store' });
      const json = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(typeof json.message === 'string' ? json.message : 'Notifikasi gagal dimuat.');
      }
      const payload = json as NotificationsFeedPayload;
      const nextItems = Array.isArray(payload.items) ? payload.items : [];
      const nextOwnerId = String(payload.owner_id ?? '');
      const key = storageKeyFor(role, nextOwnerId);
      const nextReadIds = loadStoredIds(key);

      if (nextOwnerId) {
        saveSeenIds(seenStorageKeyFor(role, nextOwnerId), nextItems);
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
  const readCount = items.length - unreadCount;

  const visibleItems = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      const isRead = readIds.has(item.id);
      if (statusFilter === 'unread' && isRead) return false;
      if (statusFilter === 'read' && !isRead) return false;
      if (categoryFilter !== 'all' && item.category !== categoryFilter) return false;
      if (query && !`${item.title} ${item.message} ${CATEGORY_LABELS[item.category]}`.toLowerCase().includes(query)) {
        return false;
      }
      return true;
    });
  }, [items, readIds, statusFilter, categoryFilter, searchQuery]);

  const hasActiveFilter = statusFilter !== 'all' || categoryFilter !== 'all' || searchQuery.trim().length > 0;

  function markItemAsRead(itemId: string) {
    if (!ownerId || readIds.has(itemId)) return;
    const key = storageKeyFor(role, ownerId);
    const next = new Set(readIds);
    next.add(itemId);
    setReadIds(next);
    persistReadIds(key, next);
  }

  function markAllRead() {
    if (!ownerId || unreadCount === 0) return;
    const key = storageKeyFor(role, ownerId);
    const next = new Set(readIds);
    for (const item of items) {
      next.add(item.id);
    }
    setReadIds(next);
    persistReadIds(key, next);
  }

  function resetFilters() {
    setStatusFilter('all');
    setCategoryFilter('all');
    setSearchQuery('');
  }

  const availableCategories: NotificationCategory[] = role === 'staff_presensi'
    ? ['presensi', 'izin', 'peserta']
    : ['presensi', 'izin', 'jadwal', 'akun'];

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

      <section className={styles.toolbarCard} aria-label="Filter notifikasi">
        <div className={styles.tabs} role="tablist" aria-label="Status baca notifikasi">
          <button
            type="button"
            role="tab"
            aria-selected={statusFilter === 'all'}
            className={`${styles.tabButton} ${statusFilter === 'all' ? styles.tabButtonActive : ''}`}
            onClick={() => setStatusFilter('all')}
          >
            <span>Semua</span>
            <span className={styles.tabCount}>{items.length}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={statusFilter === 'unread'}
            className={`${styles.tabButton} ${statusFilter === 'unread' ? styles.tabButtonActive : ''}`}
            onClick={() => setStatusFilter('unread')}
          >
            <span>Belum dibaca</span>
            <span className={styles.tabCount}>{unreadCount}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={statusFilter === 'read'}
            className={`${styles.tabButton} ${statusFilter === 'read' ? styles.tabButtonActive : ''}`}
            onClick={() => setStatusFilter('read')}
          >
            <span>Sudah dibaca</span>
            <span className={styles.tabCount}>{readCount}</span>
          </button>
        </div>

        <div className={styles.filterControls}>
          <select
            aria-label="Filter kategori notifikasi"
            className={styles.selectInput}
            value={categoryFilter}
            onChange={(event) => setCategoryFilter(event.target.value as 'all' | NotificationCategory)}
          >
            <option value="all">Semua kategori</option>
            {availableCategories.map((category) => (
              <option key={category} value={category}>
                {CATEGORY_LABELS[category]}
              </option>
            ))}
          </select>

          <input
            type="search"
            aria-label="Cari notifikasi"
            className={styles.searchInput}
            value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)}
            placeholder="Cari judul atau isi notifikasi..."
          />

          {hasActiveFilter && (
            <button type="button" className={styles.secondaryButton} onClick={resetFilters}>
              Reset filter
            </button>
          )}
        </div>
      </section>

      <section aria-label="Daftar notifikasi">
        {loading && items.length === 0 ? (
          <div className={styles.emptyCard} role="status">
            <span className={styles.emptyIcon} aria-hidden="true">
              <MetricIcon kind="unread" />
            </span>
            <h2 className={styles.emptyTitle}>Memuat notifikasi...</h2>
            <p className={styles.emptyCopy}>Mengambil pembaruan presensi, jadwal, dan pengajuan izin terbaru.</p>
          </div>
        ) : visibleItems.length === 0 ? (
          <div className={styles.emptyCard}>
            <span className={styles.emptyIcon} aria-hidden="true">
              <MetricIcon kind={items.length === 0 ? 'read' : 'total'} />
            </span>
            <h2 className={styles.emptyTitle}>
              {items.length === 0 ? 'Belum ada notifikasi' : 'Tidak ada notifikasi sesuai filter'}
            </h2>
            <p className={styles.emptyCopy}>
              {items.length === 0
                ? 'Pemberitahuan penting terkait presensi, jadwal, dan pengajuan izin akan muncul di halaman ini.'
                : 'Ubah status baca, kategori, atau kata kunci pencarian untuk melihat notifikasi lainnya.'}
            </p>
            {hasActiveFilter && (
              <button type="button" className={styles.secondaryButton} onClick={resetFilters}>
                Tampilkan semua notifikasi
              </button>
            )}
          </div>
        ) : (
          <div className={styles.feedList}>
            {visibleItems.map((item) => {
              const isRead = readIds.has(item.id);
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
                    <SeverityIcon severity={item.severity} />
                  </span>

                  <div className={styles.itemContent}>
                    <div className={styles.itemMetaRow}>
                      <time className={styles.timestamp} dateTime={item.occurred_at}>
                        {formatOccurredAt(item.occurred_at)}
                      </time>
                    </div>

                    <h2
                      className={`${styles.itemTitle} ${
                        item.id === 'peserta:default-password-reminder' ? styles.itemTitleDanger : ''
                      }`}
                    >
                      {item.title}
                    </h2>
                    <p className={styles.itemMessage}>{item.message}</p>
                  </div>

                  <div
                    className={`${styles.itemActions} ${isRead ? styles.itemActionsHidden : ''}`}
                    aria-hidden={isRead}
                  >
                    <button
                      type="button"
                      className={styles.itemReadToggle}
                      tabIndex={isRead ? -1 : 0}
                      disabled={isRead}
                      onClick={() => markItemAsRead(item.id)}
                    >
                      Tandai dibaca
                    </button>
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
