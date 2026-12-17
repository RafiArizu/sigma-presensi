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

export type NotificationsFeedPayload = {
  owner_id: string;
  generated_at: string;
  items: NotificationItem[];
};

type CachedDetailRecord = {
  role: NotificationRole;
  ownerId: string;
  item: NotificationItem;
};

const DETAIL_CACHE_STORAGE_KEY = 'sigma.notifications.selectedDetail';

export const NOTIFICATION_CATEGORY_LABELS: Record<NotificationCategory, string> = {
  presensi: 'Presensi',
  izin: 'Izin & Sakit',
  jadwal: 'Jadwal',
  peserta: 'Peserta',
  akun: 'Akun',
};

export const NOTIFICATION_SEVERITY_LABELS: Record<NotificationSeverity, string> = {
  info: 'Informasi',
  warning: 'Peringatan',
  success: 'Selesai',
  danger: 'Perhatian Penting',
};

export function notificationReadStorageKey(role: NotificationRole, ownerId: string): string {
  return `sigma.notifications.read.${role}.${ownerId}`;
}

export function notificationSeenStorageKey(role: NotificationRole, ownerId: string): string {
  return `sigma.notifications.seen.${role}.${ownerId}`;
}

export function loadStoredNotificationIds(storageKey: string): Set<string> {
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

export function saveSeenNotificationIds(storageKey: string, items: NotificationItem[]): void {
  try {
    const existing = loadStoredNotificationIds(storageKey);
    for (const item of items) {
      existing.add(item.id);
    }
    localStorage.setItem(storageKey, JSON.stringify(Array.from(existing)));
  } catch {
    // Ignore storage quota errors cleanly.
  }
}

export function persistReadNotificationIds(storageKey: string, readIds: Set<string>): void {
  try {
    localStorage.setItem(storageKey, JSON.stringify(Array.from(readIds)));
  } catch {
    // Ignore storage quota errors cleanly.
  }
}

export function markSingleNotificationAsRead(
  role: NotificationRole,
  ownerId: string,
  itemId: string,
  currentReadIds?: Set<string>,
): Set<string> {
  const next = new Set(currentReadIds ?? loadStoredNotificationIds(notificationReadStorageKey(role, ownerId)));
  if (ownerId && !next.has(itemId)) {
    next.add(itemId);
    persistReadNotificationIds(notificationReadStorageKey(role, ownerId), next);
  }
  return next;
}

export function formatNotificationTime(isoString: string, includeWeekday = false): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return isoString;
  return `${new Intl.DateTimeFormat('id-ID', {
    ...(includeWeekday ? { weekday: 'long' as const } : {}),
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: 'Asia/Jakarta',
  }).format(date)} WIB`;
}

export function buildNotificationDetailHref(role: NotificationRole, itemId: string): string {
  const basePath = role === 'staff_presensi' ? '/staff/notifikasi/detail' : '/peserta/notifikasi/detail';
  return `${basePath}?id=${encodeURIComponent(itemId)}`;
}

export function cacheSelectedNotification(role: NotificationRole, ownerId: string, item: NotificationItem): void {
  try {
    const payload: CachedDetailRecord = { role, ownerId, item };
    sessionStorage.setItem(DETAIL_CACHE_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota errors cleanly.
  }
}

export function readCachedSelectedNotification(
  role: NotificationRole,
  itemId: string,
): { ownerId: string; item: NotificationItem } | null {
  try {
    const raw = sessionStorage.getItem(DETAIL_CACHE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CachedDetailRecord>;
    if (parsed.role !== role || !parsed.item || parsed.item.id !== itemId) return null;
    return {
      ownerId: String(parsed.ownerId ?? ''),
      item: parsed.item,
    };
  } catch {
    return null;
  }
}

export async function fetchNotificationsFeed(endpoint: string): Promise<NotificationsFeedPayload> {
  const response = await fetch(endpoint, { credentials: 'include', cache: 'no-store' });
  const json = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(typeof json.message === 'string' ? json.message : 'Notifikasi gagal dimuat.');
  }
  return json as NotificationsFeedPayload;
}
