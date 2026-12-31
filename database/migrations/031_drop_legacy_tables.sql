-- Prune 5 legacy/unused tables from sigma_presensi (22 -> 17 base tables):
-- 1. consent_records: unused legacy table.
-- 2. shift_participants: superseded by single global active shift (SSOT).
-- 3. sigma_presensi.sessions: superseded by public.express_sessions (connect-pg-simple).
-- 4. correction_request: superseded by direct staff attendance adjustments.
-- 5. audit_events: superseded by daily Pino JSONL logs (adapters/activityLogger.ts).

ALTER TABLE sigma_presensi.attendance_document
  DROP CONSTRAINT IF EXISTS fk_attachment_correction,
  DROP COLUMN IF EXISTS correction_request_id;

DROP TABLE IF EXISTS sigma_presensi.consent_records;
DROP TABLE IF EXISTS sigma_presensi.shift_participants;
DROP TABLE IF EXISTS sigma_presensi.sessions;
DROP TABLE IF EXISTS sigma_presensi.correction_request;
DROP TABLE IF EXISTS sigma_presensi.audit_events;
