import 'dotenv/config';
import fs from 'node:fs/promises';
import path from 'node:path';
import pg from 'pg';

const { Client } = pg;
const host = process.env.PGHOST ?? '127.0.0.1';
const port = Number(process.env.PGPORT ?? 5432);
const user = process.env.PGUSER ?? 'postgres';
const password = process.env.PGPASSWORD ?? '';
const database = process.env.PGDATABASE ?? 'sigma_presensi';

async function ensureDatabase(): Promise<void> {
  const client = new Client({ host, port, user, password, database: 'postgres' });
  await client.connect();
  try {
    const result = await client.query('SELECT 1 FROM pg_database WHERE datname = $1', [database]);
    if (result.rowCount === 0) {
      await client.query(`CREATE DATABASE "${database.replaceAll('"', '""')}" OWNER "${user.replaceAll('"', '""')}"`);
      console.log(`Created database: ${database}`);
    } else console.log(`Database exists: ${database}`);
  } finally {
    await client.end();
  }
}

async function run(): Promise<void> {
  await ensureDatabase();
  const client = new Client({ host, port, user, password, database, options: '-c timezone=UTC' });
  await client.connect();
  try {
    await client.query(`CREATE TABLE IF NOT EXISTS public.schema_migrations (version VARCHAR(255) PRIMARY KEY, applied_at TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6))`);
    for (const file of ['001_baseline.sql', '002_security_hardening.sql', '003_peserta.sql', '004_location_simplify.sql', '005_location_soft_delete.sql', '006_location_status.sql', '007_peserta_institut_name.sql', '008_staff_participant_accounts.sql', '009_remove_placement_institution_name.sql', '010_remove_placement_period.sql', '011_normalize_shifts_attendance_statuses.sql', '012_active_placement_constraint.sql', '013_remove_redundant_session_unique.sql', '014_placement_status_enum.sql', '015_institut_pendidikan_fk_bridge.sql', '016_users_phone.sql', '017_users_account_name.sql', '018_shifts_hari.sql', '019_shifts_hari_default_sabtu.sql', '020_drop_shifts_time_window_check.sql', '021_shift_late_and_checkout_policy.sql', '022_users_email_not_null.sql', '023_idempotency_result_reference_text.sql', '024_remove_super_admin_role.sql', '025_shift_check_in_open_time.sql', '026_shift_late_tolerance_hours_minutes.sql', '027_participant_evaluations_and_profile_fields.sql', '028_peserta_divisi_enum.sql', '029_attendance_late_seconds.sql', '030_drop_peserta_divisi.sql', '031_drop_legacy_tables.sql', '032_account_tokens_failed_attempts.sql']) {
      const applied = await client.query('SELECT 1 FROM public.schema_migrations WHERE version = $1', [file]);
      if (applied.rowCount) { console.log(`Skipped: ${file}`); continue; }
      const sql = await fs.readFile(path.join(process.cwd(), 'database', 'migrations', file), 'utf8');
      await client.query('BEGIN');
      try {
        await client.query(sql);
        await client.query('INSERT INTO public.schema_migrations (version) VALUES ($1)', [file]);
        await client.query('COMMIT');
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      }
      console.log(`Applied: ${file}`);
    }
    const result = await client.query<{ count: string }>(
      `SELECT COUNT(*)::text AS count FROM information_schema.tables
       WHERE table_schema = 'sigma_presensi' AND table_type = 'BASE TABLE'`,
    );
    const tableCount = Number(result.rows[0]?.count ?? 0);
    if (tableCount !== 17) throw new Error(`Expected 17 sigma_presensi tables, found ${tableCount}.`);
    console.log(`Verified: ${tableCount} tables in sigma_presensi`);
  } finally {
    await client.end();
  }
}

run().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'PostgreSQL migration failed.');
  process.exitCode = 1;
});





