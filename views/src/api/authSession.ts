export type CachedUser = {
  id: string;
  name: string;
  user_name?: string;
  email: string | null;
  role: string;
  password_changed?: boolean;
};

const CACHE_KEY = 'sigma.currentUser';
const PASSWORD_REMINDER_DISMISSED_KEY = 'sigma.passwordReminderDismissed';

export function getCachedUser<T extends CachedUser>(): T | null {
  try {
    const value = sessionStorage.getItem(CACHE_KEY);
    return value ? JSON.parse(value) as T : null;
  } catch {
    return null;
  }
}

export function cacheUser(user: CachedUser): void {
  try {
    sessionStorage.setItem(CACHE_KEY, JSON.stringify(user));
  } catch {
  }
}

export function clearCachedUser(): void {
  try {
    sessionStorage.removeItem(CACHE_KEY);
    sessionStorage.removeItem(PASSWORD_REMINDER_DISMISSED_KEY);
  } catch {
  }
}

export function isPasswordReminderDismissed(userId: string): boolean {
  try {
    return sessionStorage.getItem(PASSWORD_REMINDER_DISMISSED_KEY) === String(userId);
  } catch {
    return false;
  }
}

export function dismissPasswordReminder(userId: string): void {
  try {
    sessionStorage.setItem(PASSWORD_REMINDER_DISMISSED_KEY, String(userId));
  } catch {
  }
}

export function clearPasswordReminderDismissed(): void {
  try {
    sessionStorage.removeItem(PASSWORD_REMINDER_DISMISSED_KEY);
  } catch {
  }
}

export async function logoutAndRedirect(): Promise<void> {
  await fetch('/api/auth/logout', { method: 'POST', credentials: 'include' });
  clearCachedUser();
  window.location.assign('/login');
}
