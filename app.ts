import 'dotenv/config';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import session from 'express-session';
import connectPgSimple from 'connect-pg-simple';
import rateLimit from 'express-rate-limit';
import { logServerError } from './adapters/activityLogger.js';
import { pool } from './config/database.js';
import { sessionConfig } from './config/session.js';
import { requireSameOrigin } from './middlewares/security.middleware.js';
import { healthRouter } from './routes/health.routes.js';

const PgSession = connectPgSimple(session);
const frontendOrigin = process.env.FRONTEND_ORIGIN ?? 'http://localhost:5173';
const rateLimitWindowMs = Number(process.env.RATE_LIMIT_WINDOW_MINUTES ?? 15) * 60 * 1000;
const loginRateLimiter = rateLimit({
  windowMs: rateLimitWindowMs,
  limit: Number(process.env.RATE_LIMIT_LOGIN_MAX_REQUESTS ?? 10),
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { code: 'LOGIN_RATE_LIMITED', message: 'Terlalu banyak percobaan login. Coba lagi nanti.' },
});
const recoveryRateLimiter = rateLimit({
  windowMs: rateLimitWindowMs,
  limit: Number(process.env.RATE_LIMIT_RECOVERY_MAX_REQUESTS ?? 8),
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { code: 'RECOVERY_RATE_LIMITED', message: 'Terlalu banyak permintaan reset password. Coba lagi nanti.' },
});
const quickSubmitRateLimiter = rateLimit({
  windowMs: rateLimitWindowMs,
  limit: Number(process.env.RATE_LIMIT_QUICK_SUBMIT_MAX_REQUESTS ?? 20),
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { code: 'QUICK_SUBMIT_RATE_LIMITED', message: 'Terlalu banyak pengiriman presensi cepat. Coba lagi nanti.' },
});
const passwordChangeRateLimiter = rateLimit({
  windowMs: rateLimitWindowMs,
  limit: Number(process.env.RATE_LIMIT_PASSWORD_CHANGE_MAX_REQUESTS ?? 10),
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { code: 'PASSWORD_CHANGE_RATE_LIMITED', message: 'Terlalu banyak percobaan ubah password. Coba lagi nanti.' },
});

export const app = express();

app.set('trust proxy', process.env.TRUST_PROXY === 'true' ? 1 : false);
app.use(helmet());
app.use(cors({ origin: frontendOrigin, credentials: true, methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'] }));
app.use('/api', requireSameOrigin);
app.use('/api/auth/login', loginRateLimiter);
app.use('/api/auth/forgot-password', recoveryRateLimiter);
app.use('/api/auth/reset-password', recoveryRateLimiter);
app.use('/api/auth/quick-attendance/challenge', loginRateLimiter);
app.use('/api/auth/quick-attendance/submit', quickSubmitRateLimiter);
app.use('/api/staff/profile/password', passwordChangeRateLimiter);
app.use('/api/peserta/profile/password', passwordChangeRateLimiter);
app.use('/api/peserta/leave-requests', express.json({ limit: '8mb' }));
app.use(express.json({ limit: '2mb' }));
app.use(session({
  store: new PgSession({ pool, tableName: 'express_sessions', createTableIfMissing: false }),
  name: sessionConfig.cookieName,
  secret: sessionConfig.secret,
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    secure: sessionConfig.secure,
    sameSite: sessionConfig.sameSite,
    maxAge: sessionConfig.lifetimeMinutes * 60 * 1000,
  },
}));

app.use('/api', healthRouter);
app.use((_request, response) => response.status(404).json({ code: 'NOT_FOUND', message: 'Route tidak ditemukan' }));

// global error handler
app.use((error: unknown, request: express.Request, response: express.Response, _next: express.NextFunction) => {
  const errObj = typeof error === 'object' && error !== null ? (error as { type?: string; status?: number }) : null;
  if (errObj?.type === 'entity.too.large' || errObj?.status === 413) {
    response.status(413).json({ code: 'PAYLOAD_TOO_LARGE', message: 'Ukuran data yang dikirim melebihi batas server (maksimal 2 MB).' });
    return;
  }
  if (errObj?.type === 'entity.parse.failed' || errObj?.status === 400) {
    response.status(400).json({ code: 'INVALID_JSON', message: 'Format JSON permintaan tidak valid.' });
    return;
  }
  logServerError(error, {
    scope: 'http',
    method: request.method,
    path: request.originalUrl,
    statusCode: 500,
  });
  console.error(error);
  response.status(500).json({ code: 'INTERNAL_ERROR', message: 'Terjadi kesalahan server' });
});
