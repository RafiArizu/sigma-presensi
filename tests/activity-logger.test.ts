import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  cleanupExpiredLogFiles,
  closeActivityLoggers,
  flushActivityLogs,
  getActivityLogFilePath,
  logActivity,
  logServerError,
} from '../adapters/activityLogger.js';

describe('activityLogger (JSONL file logging with daily rotation)', () => {
  let tempLogDir: string;
  let previousLogDir: string | undefined;

  beforeEach(async () => {
    previousLogDir = process.env.LOG_DIR;
    tempLogDir = await fs.mkdtemp(path.join(os.tmpdir(), 'sigma-activity-log-'));
    process.env.LOG_DIR = tempLogDir;
    await closeActivityLoggers();
  });

  afterEach(async () => {
    await closeActivityLoggers();
    if (previousLogDir === undefined) {
      delete process.env.LOG_DIR;
    } else {
      process.env.LOG_DIR = previousLogDir;
    }
    await fs.rm(tempLogDir, { recursive: true, force: true });
  });

  it('writes structured audit events to daily JSONL and redacts sensitive fields', async () => {
    logActivity({
      actorUserId: 42,
      authorityScope: 'peserta',
      action: 'participant_check_in',
      entityType: 'attendance_record',
      entityId: '999',
      safeChanges: {
        workDate: '2026-12-22',
        password: 'super-secret-value',
        token: 'raw-token-value',
      },
    });

    await flushActivityLogs();
    const auditFile = getActivityLogFilePath('audit');
    const content = await fs.readFile(auditFile, 'utf8');
    const lines = content.trim().split('\n').filter(Boolean);

    expect(lines).toHaveLength(1);
    const parsed = JSON.parse(lines[0]!) as Record<string, unknown>;
    expect(parsed.service).toBe('sigma-presensi');
    expect(parsed.channel).toBe('audit');
    expect(parsed.actorUserId).toBe(42);
    expect(parsed.action).toBe('participant_check_in');
    expect(parsed.entityType).toBe('attendance_record');
    expect(parsed.entityId).toBe('999');
    expect(parsed.safeChanges).toEqual({
      workDate: '2026-12-22',
      password: '[REDACTED]',
      token: '[REDACTED]',
    });
  });

  it('writes structured server errors to the error JSONL channel', async () => {
    logServerError(new Error('Simulated failure'), {
      scope: 'http',
      method: 'POST',
      path: '/api/peserta/attendance/check-in',
      statusCode: 500,
    });

    await flushActivityLogs();
    const errorFile = getActivityLogFilePath('error');
    const content = await fs.readFile(errorFile, 'utf8');
    const parsed = JSON.parse(content.trim()) as {
      channel?: string;
      scope?: string;
      method?: string;
      path?: string;
      statusCode?: number;
      err?: { message?: string };
    };

    expect(parsed.channel).toBe('error');
    expect(parsed.scope).toBe('http');
    expect(parsed.method).toBe('POST');
    expect(parsed.path).toBe('/api/peserta/attendance/check-in');
    expect(parsed.statusCode).toBe(500);
    expect(parsed.err?.message).toBe('Simulated failure');
  });

  it('removes expired daily log files while keeping recent logs and unrelated files', async () => {
    const expiredAudit = path.join(tempLogDir, 'audit-2026-01-01.jsonl');
    const expiredError = path.join(tempLogDir, 'error-2026-02-15.jsonl');
    const recentAudit = path.join(tempLogDir, 'audit-2026-12-20.jsonl');
    const unrelatedFile = path.join(tempLogDir, 'README.txt');

    await Promise.all([
      fs.writeFile(expiredAudit, '{"old":1}\n'),
      fs.writeFile(expiredError, '{"old":2}\n'),
      fs.writeFile(recentAudit, '{"recent":1}\n'),
      fs.writeFile(unrelatedFile, 'keep me'),
    ]);

    const result = await cleanupExpiredLogFiles({
      logDir: tempLogDir,
      retentionDays: 30,
      now: new Date('2026-12-22T10:00:00Z'),
    });

    expect(result).toEqual({ checkedCount: 3, deletedCount: 2 });
    const remaining = await fs.readdir(tempLogDir);
    expect(remaining.sort()).toEqual(['README.txt', 'audit-2026-12-20.jsonl']);
  });
});
