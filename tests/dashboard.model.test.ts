import { afterAll, describe, expect, it } from 'vitest';
import { pool } from '../config/database.js';
import { DashboardModel } from '../models/DashboardModel.js';

describe('Dashboard Drizzle model', () => {
  it('keeps dashboard response shape', async () => {
    const result = await DashboardModel.getStats();
    expect(result.metrics).toEqual(expect.objectContaining({ participants: expect.any(Number), staff: expect.any(Number), photos: expect.any(Number), overload: expect.stringMatching(/^(safe|warning|danger)$/) }));
    expect(result.attendanceTrend).toHaveLength(7);
    expect(result.storage).toEqual(expect.any(Array));
  });
});

afterAll(async () => { await pool.end(); });
