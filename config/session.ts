import 'dotenv/config';

const nodeEnv = (process.env.NODE_ENV ?? '').trim();
const isExplicitDevOrTest = nodeEnv === 'development' || nodeEnv === 'test';
const secret = (process.env.SESSION_SECRET ?? '').trim();

const ALLOWED_SAME_SITE = new Set(['lax', 'strict', 'none'] as const);
const rawSameSite = (process.env.SESSION_COOKIE_SAME_SITE ?? 'lax').trim().toLowerCase();
if (!ALLOWED_SAME_SITE.has(rawSameSite as 'lax' | 'strict' | 'none')) {
  throw new Error('SESSION_COOKIE_SAME_SITE must be one of: lax, strict, none');
}
const sameSite = rawSameSite as 'lax' | 'strict' | 'none';

if (!isExplicitDevOrTest && secret.length < 32) {
  throw new Error('SESSION_SECRET must contain at least 32 characters outside development/test');
}

const secure = !isExplicitDevOrTest || process.env.SESSION_COOKIE_SECURE === 'true';
if (sameSite === 'none' && !secure) {
  throw new Error('SESSION_COOKIE_SAME_SITE=none requires secure HTTPS cookies');
}

const parsedLifetime = Number(process.env.SESSION_LIFETIME_MINUTES ?? 120);
const lifetimeMinutes = Number.isFinite(parsedLifetime) && parsedLifetime >= 5
  ? Math.min(1440, Math.floor(parsedLifetime))
  : 120;

export const sessionConfig = {
  cookieName: (process.env.SESSION_COOKIE_NAME ?? 'sigma_session').trim() || 'sigma_session',
  secret: secret || 'development-only-session-secret-change-me',
  lifetimeMinutes,
  secure,
  sameSite,
  isDevOrTest: isExplicitDevOrTest,
};
