import crypto from 'node:crypto';
import fsSync from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import pino, { type DestinationStream, type Logger } from 'pino';

export type LogChannel = 'audit' | 'error';

export type ActivityLogInput = {
  actorUserId: number | null;
  authorityScope: string;
  action: string;
  entityType: string;
  entityId: string | null;
  requestId?: string;
  safeChanges?: Record<string, unknown> | null;
};

export type ServerErrorContext = {
  scope?: string;
  method?: string;
  path?: string;
  requestId?: string;
  actorUserId?: number | null;
  statusCode?: number;
};

type RotatingDestination = DestinationStream & {
  ready?: boolean;
  once?: (event: string, listener: (...args: unknown[]) => void) => void;
  flush?: (cb?: (err?: Error | null) => void) => void;
  flushSync?: () => void;
  end?: () => void;
};

type ChannelState = {
  dateKey: string;
  logDir: string;
  filePath: string;
  destination: RotatingDestination;
  logger: Logger;
};

const DEFAULT_RETENTION_DAYS = 90;
const LOG_FILE_PATTERN = /^(audit|error)-(\d{4}-\d{2}-\d{2})\.jsonl$/;

const REDACT_PATHS = [
  'password',
  'passwordHash',
  'currentPassword',
  'newPassword',
  'confirmPassword',
  'otp',
  'token',
  'resetToken',
  'challengeToken',
  'secret',
  'authorization',
  'cookie',
  '*.password',
  '*.passwordHash',
  '*.currentPassword',
  '*.newPassword',
  '*.confirmPassword',
  '*.otp',
  '*.token',
  '*.resetToken',
  '*.challengeToken',
  '*.secret',
  '*.authorization',
  '*.cookie',
  'safeChanges.*.password',
  'safeChanges.*.token',
  'safeChanges.*.otp',
  'safeChanges.*.resetToken',
  'safeChanges.*.challengeToken',
  'safeChanges.*.secret',
];

const channels: Record<LogChannel, ChannelState | null> = {
  audit: null,
  error: null,
};

let lastCleanupDateKey: string | null = null;

function formatJakartaDate(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: process.env.OPERATING_TIMEZONE || 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

export function resolveLogDir(): string {
  const configured = process.env.LOG_DIR?.trim();
  if (!configured) {
    return path.resolve(process.cwd(), 'logs');
  }
  return path.isAbsolute(configured)
    ? configured
    : path.resolve(process.cwd(), configured);
}

export function resolveLogRetentionDays(): number {
  const parsed = Number(process.env.LOG_RETENTION_DAYS ?? DEFAULT_RETENTION_DAYS);
  if (!Number.isFinite(parsed) || parsed < 1) {
    return DEFAULT_RETENTION_DAYS;
  }
  return Math.floor(parsed);
}

export function getActivityLogFilePath(channel: LogChannel, dateKey: string = formatJakartaDate()): string {
  return path.join(resolveLogDir(), `${channel}-${dateKey}.jsonl`);
}

function waitForFlush(destination: RotatingDestination): Promise<void> {
  return new Promise((resolve) => {
    const runFlush = () => {
      if (typeof destination.flush === 'function') {
        try {
          destination.flush(() => resolve());
          return;
        } catch {
          // Fall through to resolve.
        }
      }
      resolve();
    };

    if (destination.ready === false && typeof destination.once === 'function') {
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        runFlush();
      };
      destination.once('ready', done);
      destination.once('error', () => {
        if (!settled) {
          settled = true;
          resolve();
        }
      });
      return;
    }

    runFlush();
  });
}

function closeChannelState(state: ChannelState | null): void {
  if (!state) return;
  try {
    state.destination.end?.();
  } catch {
    // Ignore end errors on already-closed streams.
  }
}

function getChannelLogger(channel: LogChannel): Logger {
  const dateKey = formatJakartaDate();
  const logDir = resolveLogDir();
  const current = channels[channel];

  if (current && current.dateKey === dateKey && current.logDir === logDir) {
    return current.logger;
  }

  closeChannelState(current);
  fsSync.mkdirSync(logDir, { recursive: true });

  const filePath = path.join(logDir, `${channel}-${dateKey}.jsonl`);
  const destination = pino.destination({
    dest: filePath,
    append: true,
    sync: false,
  }) as RotatingDestination;

  const logger = pino(
    {
      level: process.env.LOG_LEVEL?.trim() || 'info',
      base: { service: 'sigma-presensi', channel },
      timestamp: pino.stdTimeFunctions.isoTime,
      redact: {
        paths: REDACT_PATHS,
        censor: '[REDACTED]',
      },
    },
    destination,
  );

  channels[channel] = { dateKey, logDir, filePath, destination, logger };

  if (lastCleanupDateKey !== `${logDir}:${dateKey}`) {
    lastCleanupDateKey = `${logDir}:${dateKey}`;
    void cleanupExpiredLogFiles({ logDir }).catch(() => {
      // Never allow background log retention cleanup to impact request processing.
    });
  }

  return logger;
}

/** Records a structured user or system activity event asynchronously to daily JSONL audit logs. */
export function logActivity(input: ActivityLogInput): void {
  try {
    const logger = getChannelLogger('audit');
    logger.info({
      eventType: 'audit',
      requestId: input.requestId ?? crypto.randomUUID(),
      actorUserId: input.actorUserId,
      authorityScope: input.authorityScope,
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId,
      safeChanges: input.safeChanges ?? null,
    });
  } catch {
    // Logging must never break committed domain operations.
  }
}

/** Records a structured server/scheduler error asynchronously to daily JSONL error logs. */
export function logServerError(error: unknown, context: ServerErrorContext = {}): void {
  try {
    const logger = getChannelLogger('error');
    const serializedError = error instanceof Error
      ? {
          name: error.name,
          message: error.message,
          code: (error as { code?: unknown }).code ?? null,
          stack: error.stack,
        }
      : { message: String(error) };

    logger.error({
      eventType: 'server_error',
      scope: context.scope ?? 'http',
      method: context.method ?? null,
      path: context.path ?? null,
      requestId: context.requestId ?? null,
      actorUserId: context.actorUserId ?? null,
      statusCode: context.statusCode ?? null,
      err: serializedError,
    });
  } catch {
    // Fallback silently so error reporting never causes recursive crashes.
  }
}

/** Removes daily audit/error JSONL files older than the configured retention window. */
export async function cleanupExpiredLogFiles(options?: {
  logDir?: string;
  retentionDays?: number;
  now?: Date;
}): Promise<{ checkedCount: number; deletedCount: number }> {
  const logDir = options?.logDir ?? resolveLogDir();
  const retentionDays = options?.retentionDays ?? resolveLogRetentionDays();
  const now = options?.now ?? new Date();
  const cutoffDate = new Date(now.getTime() - retentionDays * 24 * 60 * 60 * 1000);
  const cutoffKey = formatJakartaDate(cutoffDate);

  let entries: string[];
  try {
    entries = await fs.readdir(logDir);
  } catch (error) {
    const code = (error as NodeJS.ErrnoException | null)?.code;
    if (code === 'ENOENT') {
      return { checkedCount: 0, deletedCount: 0 };
    }
    throw error;
  }

  let checkedCount = 0;
  let deletedCount = 0;

  for (const entry of entries) {
    const match = LOG_FILE_PATTERN.exec(entry);
    if (!match) continue;
    checkedCount += 1;

    const fileDateKey = match[2]!;
    if (fileDateKey < cutoffKey) {
      try {
        await fs.unlink(path.join(logDir, entry));
        deletedCount += 1;
      } catch {
        // Ignore race condition if already deleted.
      }
    }
  }

  return { checkedCount, deletedCount };
}

/** Flushes buffered async log writes to disk (used for graceful shutdown, CLI, and tests). */
export async function flushActivityLogs(): Promise<void> {
  await Promise.all(
    (['audit', 'error'] as const).map(async (channel) => {
      const state = channels[channel];
      if (!state) return;
      await waitForFlush(state.destination);
    }),
  );
}

/** Flushes and closes active file destinations cleanly. */
export async function closeActivityLoggers(): Promise<void> {
  await flushActivityLogs();
  for (const channel of ['audit', 'error'] as const) {
    closeChannelState(channels[channel]);
    channels[channel] = null;
  }
  lastCleanupDateKey = null;
}
