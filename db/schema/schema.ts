import { pgTable, pgSchema, index, uniqueIndex, foreignKey, check, bigint, boolean, json, date, timestamp, varchar, unique, integer, text, numeric, char, smallint, time, primaryKey } from "drizzle-orm/pg-core"
import { sql } from "drizzle-orm"

export const sigmaPresensi = pgSchema("sigma_presensi");
export const jenisInstitutPendidikanInSigmaPresensi = sigmaPresensi.enum("jenis_institut_pendidikan", ['Sekolah', 'Perguruan Tinggi'])
export const jenisPrakerinInSigmaPresensi = sigmaPresensi.enum("jenis_prakerin", ['PKL', 'Magang/Kerja Praktik'])
export const locationStatusInSigmaPresensi = sigmaPresensi.enum("location_status", ['Non Aktif', 'Aktif'])
export const recordStatusInSigmaPresensi = sigmaPresensi.enum("record_status", ['Aktif', 'Non Aktif'])
export const placementStatusInSigmaPresensi = sigmaPresensi.enum("placement_status", ['Aktif', 'Selesai'])
export const PESERTA_DIVISI_VALUES = [
  'NOC (Network Operational Center)',
  'Digital Marketing',
  'Teknisi',
  'Sales',
  'Admin',
  'Customer Service',
  'RND (Research and Development)',
] as const;
export type PesertaDivisi = (typeof PESERTA_DIVISI_VALUES)[number];
export const pesertaDivisiInSigmaPresensi = sigmaPresensi.enum("peserta_divisi", PESERTA_DIVISI_VALUES)


export const workSessionsInSigmaPresensi = sigmaPresensi.table("work_sessions", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	id: bigint({ mode: "number" }).primaryKey().generatedByDefaultAsIdentity({ name: "sigma_presensi.work_sessions_id_seq", startWith: 1, increment: 1, minValue: 1, maxValue: 9223372036854775807, cache: 1 }),
	policySnapshot: json("policy_snapshot").notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	locationId: bigint("location_id", { mode: "number" }).notNull(),
	workDate: date("work_date").notNull(),
	startAtUtc: timestamp("start_at_utc", { precision: 6, withTimezone: true, mode: 'string' }).notNull(),
	endAtUtc: timestamp("end_at_utc", { precision: 6, withTimezone: true, mode: 'string' }).notNull(),
	timezone: varchar({ length: 64 }).notNull(),
	status: varchar({ length: 32 }).default('planned').notNull(),
	createdAt: timestamp("created_at", { precision: 6, withTimezone: true, mode: 'string' }).default(sql`CURRENT_TIMESTAMP(6)`).notNull(),
	updatedAt: timestamp("updated_at", { precision: 6, withTimezone: true, mode: 'string' }).default(sql`CURRENT_TIMESTAMP(6)`).notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	shiftId: bigint("shift_id", { mode: "number" }).notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	participantUserId: bigint("participant_user_id", { mode: "number" }).notNull(),
}, (table) => [
	index("idx_work_sessions_participant_date").using("btree", table.participantUserId.asc().nullsLast().op("date_ops"), table.workDate.asc().nullsLast().op("date_ops")),
	uniqueIndex("uq_work_sessions_participant_date").using("btree", table.participantUserId.asc().nullsLast().op("int8_ops"), table.workDate.asc().nullsLast().op("int8_ops")),
	foreignKey({
		columns: [table.locationId],
		foreignColumns: [locationInSigmaPresensi.id],
		name: "fk_work_location"
	}),
	foreignKey({
		columns: [table.shiftId],
		foreignColumns: [shiftsInSigmaPresensi.id],
		name: "fk_work_shift"
	}),
	foreignKey({
		columns: [table.participantUserId],
		foreignColumns: [usersInSigmaPresensi.id],
		name: "fk_work_participant"
	}),
	check("work_sessions_status_check", sql`(status)::text = ANY ((ARRAY['planned'::character varying, 'in_progress'::character varying, 'completed'::character varying, 'cancelled'::character varying])::text[])`),
]);

export const attendanceRecordsInSigmaPresensi = sigmaPresensi.table("attendance_records", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	id: bigint({ mode: "number" }).primaryKey().generatedByDefaultAsIdentity({ name: "sigma_presensi.attendance_records_id_seq", startWith: 1, increment: 1, minValue: 1, maxValue: 9223372036854775807, cache: 1 }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	workSessionId: bigint("work_session_id", { mode: "number" }).notNull(),
	effectiveCheckInAt: timestamp("effective_check_in_at", { precision: 6, withTimezone: true, mode: 'string' }).default(sql`NULL`),
	effectiveCheckOutAt: timestamp("effective_check_out_at", { precision: 6, withTimezone: true, mode: 'string' }).default(sql`NULL`),
	status: varchar({ length: 32 }).default('not_started').notNull(),
	isLate: boolean("is_late").default(false).notNull(),
	lateMinutes: integer("late_minutes").default(0).notNull(),
	lateSeconds: integer("late_seconds").default(0).notNull(),
	lateReason: text("late_reason").default(sql`NULL`),
	checkoutOutsideRadius: boolean("checkout_outside_radius").default(false).notNull(),
	version: integer().default(1).notNull(),
	createdAt: timestamp("created_at", { precision: 6, withTimezone: true, mode: 'string' }).default(sql`CURRENT_TIMESTAMP(6)`).notNull(),
	updatedAt: timestamp("updated_at", { precision: 6, withTimezone: true, mode: 'string' }).default(sql`CURRENT_TIMESTAMP(6)`).notNull(),
}, (table) => [
	foreignKey({
		columns: [table.workSessionId],
		foreignColumns: [workSessionsInSigmaPresensi.id],
		name: "fk_attendance_work"
	}),
	unique("uq_attendance_work_session").on(table.workSessionId),
	check("attendance_records_status_check", sql`(status)::text = ANY ((ARRAY['not_started'::character varying, 'in_progress'::character varying, 'completed'::character varying, 'absent'::character varying])::text[])`),
	check("attendance_records_late_minutes_check", sql`late_minutes >= 0`),
	check("attendance_records_late_seconds_check", sql`late_seconds >= 0`),
	check("attendance_records_late_reason_required_check", sql`(NOT is_late) OR (length(btrim(COALESCE(late_reason, ''::text))) > 0)`),
]);

export const usersInSigmaPresensi = sigmaPresensi.table("users", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	id: bigint({ mode: "number" }).primaryKey().generatedByDefaultAsIdentity({ name: "sigma_presensi.users_id_seq", startWith: 1, increment: 1, minValue: 1, maxValue: 9223372036854775807, cache: 1 }),
	userName: varchar("user_name", { length: 150 }).notNull(),
	namaAkun: varchar("nama_akun", { length: 150 }).default(sql`NULL`),
	email: varchar({ length: 254 }).notNull(),
	noTelp: varchar("no_telp", { length: 32 }).default(sql`NULL`),
	passwordHash: varchar("password_hash", { length: 255 }).default(sql`NULL`),
	role: varchar({ length: 32 }).notNull(),
	status: varchar({ length: 32 }).default('invited').notNull(),
	createdAt: timestamp("created_at", { precision: 6, withTimezone: true, mode: 'string' }).default(sql`CURRENT_TIMESTAMP(6)`).notNull(),
	updatedAt: timestamp("updated_at", { precision: 6, withTimezone: true, mode: 'string' }).default(sql`CURRENT_TIMESTAMP(6)`).notNull(),
	deletedAt: timestamp("deleted_at", { precision: 6, withTimezone: true, mode: 'string' }),
}, (table) => [
	index("idx_users_deleted_at").using("btree", table.deletedAt.asc().nullsLast().op("timestamptz_ops")),
	uniqueIndex("uq_users_email_lower").using("btree", sql`lower((email)::text)`),
	uniqueIndex("uq_users_user_name_lower").using("btree", sql`lower((user_name)::text)`),
	unique("uq_users_email").on(table.email),
	check("users_role_check", sql`(role)::text = ANY ((ARRAY['peserta'::character varying, 'staff_presensi'::character varying])::text[])`),
	check("users_status_check", sql`(status)::text = ANY ((ARRAY['invited'::character varying, 'active'::character varying, 'inactive'::character varying])::text[])`),
	check("users_email_non_empty_check", sql`length(btrim((email)::text)) > 0`),
]);

export const consentRecordsInSigmaPresensi = sigmaPresensi.table("consent_records", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	id: bigint({ mode: "number" }).primaryKey().generatedByDefaultAsIdentity({ name: "sigma_presensi.consent_records_id_seq", startWith: 1, increment: 1, minValue: 1, maxValue: 9223372036854775807, cache: 1 }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	userId: bigint("user_id", { mode: "number" }).notNull(),
	noticeCode: varchar("notice_code", { length: 60 }).notNull(),
	noticeVersion: integer("notice_version").notNull(),
	noticeText: text("notice_text").notNull(),
	mechanism: varchar({ length: 100 }).notNull(),
	status: varchar({ length: 32 }).notNull(),
	recordedAt: timestamp("recorded_at", { precision: 6, withTimezone: true, mode: 'string' }).default(sql`CURRENT_TIMESTAMP(6)`).notNull(),
}, (table) => [
	foreignKey({
		columns: [table.userId],
		foreignColumns: [usersInSigmaPresensi.id],
		name: "fk_consent_user"
	}),
]);

export const placementsInSigmaPresensi = sigmaPresensi.table("placements", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	id: bigint({ mode: "bigint" }).primaryKey().generatedByDefaultAsIdentity({ name: "sigma_presensi.placements_id_seq", startWith: 1, increment: 1, minValue: 1, maxValue: 9223372036854775807, cache: 1 }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	participantUserId: bigint("participant_user_id", { mode: "number" }).notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	staffUserId: bigint("staff_user_id", { mode: "number" }).notNull(),
	status: placementStatusInSigmaPresensi().default('Aktif').notNull(),
	createdAt: timestamp("created_at", { precision: 6, withTimezone: true, mode: 'string' }).default(sql`CURRENT_TIMESTAMP(6)`).notNull(),
	updatedAt: timestamp("updated_at", { precision: 6, withTimezone: true, mode: 'string' }).default(sql`CURRENT_TIMESTAMP(6)`).notNull(),
	deletedAt: timestamp("deleted_at", { precision: 6, withTimezone: true, mode: 'string' }),
}, (table) => [
	index("idx_placements_participant_active").using("btree", table.participantUserId.asc().nullsLast().op("timestamptz_ops"), table.deletedAt.asc().nullsLast().op("int8_ops")),
	index("idx_placements_staff_active").using("btree", table.staffUserId.asc().nullsLast().op("enum_ops"), table.deletedAt.asc().nullsLast().op("enum_ops"), table.status.asc().nullsLast().op("timestamptz_ops")),
	uniqueIndex("uq_active_placement_participant_staff").using("btree", table.participantUserId.asc().nullsLast().op("int8_ops"), table.staffUserId.asc().nullsLast().op("int8_ops")).where(sql`((deleted_at IS NULL) AND (status = 'Aktif'::sigma_presensi.placement_status))`),
	foreignKey({
		columns: [table.participantUserId],
		foreignColumns: [usersInSigmaPresensi.id],
		name: "fk_placements_participant"
	}),
	foreignKey({
		columns: [table.staffUserId],
		foreignColumns: [usersInSigmaPresensi.id],
		name: "fk_placements_staff"
	}),
]);

export const locationInSigmaPresensi = sigmaPresensi.table("location", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	id: bigint({ mode: "number" }).primaryKey().generatedByDefaultAsIdentity({ name: "sigma_presensi.location_id_seq", startWith: 1, increment: 1, minValue: 1, maxValue: 9223372036854775807, cache: 1 }),
	alamat: varchar({ length: 150 }).notNull(),
	latitude: numeric({ precision: 10, scale: 7 }).notNull(),
	longitude: numeric({ precision: 10, scale: 7 }).notNull(),
	radiusMeters: numeric("radius_meters", { precision: 10, scale: 2 }).notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	createdBy: bigint("created_by", { mode: "number" }).notNull(),
	createdAt: timestamp("created_at", { precision: 6, withTimezone: true, mode: 'string' }).default(sql`CURRENT_TIMESTAMP(6)`).notNull(),
	deletedAt: timestamp("deleted_at", { precision: 6, withTimezone: true, mode: 'string' }),
	status: recordStatusInSigmaPresensi().default('Aktif').notNull(),
}, (table) => [
	index("idx_location_deleted_at").using("btree", table.deletedAt.asc().nullsLast().op("timestamptz_ops")),
	foreignKey({
		columns: [table.createdBy],
		foreignColumns: [usersInSigmaPresensi.id],
		name: "fk_location_creator"
	}),
]);

export const institutPendidikanInSigmaPresensiTable = sigmaPresensi.table("institut_pendidikan", {
	id: bigint({ mode: "number" }).primaryKey().generatedByDefaultAsIdentity({ name: "sigma_presensi.institut_pendidikan_id_seq", startWith: 1, increment: 1, minValue: 1, maxValue: 9223372036854775807, cache: 1 }),
	namaInstitut: varchar("nama_institut", { length: 200 }).notNull(),
	jenisInstitut: jenisInstitutPendidikanInSigmaPresensi("jenis_institut").notNull(),
	status: recordStatusInSigmaPresensi().default('Aktif').notNull(),
	createdBy: bigint("created_by", { mode: "number" }).notNull(),
	createdAt: timestamp("created_at", { precision: 6, withTimezone: true, mode: 'string' }).default(sql`CURRENT_TIMESTAMP(6)`).notNull(),
	updatedAt: timestamp("updated_at", { precision: 6, withTimezone: true, mode: 'string' }).default(sql`CURRENT_TIMESTAMP(6)`).notNull(),
	deletedAt: timestamp("deleted_at", { precision: 6, withTimezone: true, mode: 'string' }),
}, (table) => [
	index("idx_institut_pendidikan_deleted_at").using("btree", table.deletedAt.asc().nullsLast().op("timestamptz_ops")),
	index("idx_institut_pendidikan_owner").using("btree", table.createdBy.asc().nullsLast().op("int8_ops")),
	uniqueIndex("uq_institut_pendidikan_owner_active").using("btree", table.createdBy.asc().nullsLast().op("int8_ops"), table.jenisInstitut.asc().nullsLast().op("enum_ops"), table.namaInstitut.asc().nullsLast().op("varchar_ops")).where(sql`deleted_at IS NULL`),
	foreignKey({
		columns: [table.createdBy],
		foreignColumns: [usersInSigmaPresensi.id],
		name: "fk_institut_pendidikan_creator"
	}),
]);
export const idempotencyRecordsInSigmaPresensi = sigmaPresensi.table("idempotency_records", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	id: bigint({ mode: "number" }).primaryKey().generatedByDefaultAsIdentity({ name: "sigma_presensi.idempotency_records_id_seq", startWith: 1, increment: 1, minValue: 1, maxValue: 9223372036854775807, cache: 1 }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	challengeId: bigint("challenge_id", { mode: "number" }),
	authorityScope: varchar("authority_scope", { length: 128 }).notNull(),
	idempotencyKey: varchar("idempotency_key", { length: 128 }).notNull(),
	requestFingerprint: char("request_fingerprint", { length: 64 }).notNull(),
	operationStatus: varchar("operation_status", { length: 32 }).default('processing').notNull(),
	resultReference: text("result_reference").default(sql`NULL`),
	responseStatus: smallint("response_status"),
	expiresAt: timestamp("expires_at", { precision: 6, withTimezone: true, mode: 'string' }).notNull(),
	createdAt: timestamp("created_at", { precision: 6, withTimezone: true, mode: 'string' }).default(sql`CURRENT_TIMESTAMP(6)`).notNull(),
	updatedAt: timestamp("updated_at", { precision: 6, withTimezone: true, mode: 'string' }).default(sql`CURRENT_TIMESTAMP(6)`).notNull(),
}, (table) => [
	foreignKey({
		columns: [table.challengeId],
		foreignColumns: [verificationInSigmaPresensi.id],
		name: "fk_idempotency_challenge"
	}),
	unique("uq_idempotency_scope_key").on(table.authorityScope, table.idempotencyKey),
]);

export const attendanceInSigmaPresensi = sigmaPresensi.table("attendance", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	id: bigint({ mode: "number" }).primaryKey().generatedByDefaultAsIdentity({ name: "sigma_presensi.attandance_id_seq", startWith: 1, increment: 1, minValue: 1, maxValue: 9223372036854775807, cache: 1 }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	attendanceRecordId: bigint("attendance_record_id", { mode: "number" }).notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	verificationId: bigint("verification_id", { mode: "number" }).notNull(),
	type: varchar({ length: 32 }).notNull(),
	source: varchar({ length: 32 }).notNull(),
	occurredAtServer: timestamp("occurred_at_server", { precision: 6, withTimezone: true, mode: 'string' }).default(sql`CURRENT_TIMESTAMP(6)`).notNull(),
	createdAt: timestamp("created_at", { precision: 6, withTimezone: true, mode: 'string' }).default(sql`CURRENT_TIMESTAMP(6)`).notNull(),
}, (table) => [
	foreignKey({
		columns: [table.attendanceRecordId],
		foreignColumns: [attendanceRecordsInSigmaPresensi.id],
		name: "fk_event_record"
	}),
	foreignKey({
		columns: [table.verificationId],
		foreignColumns: [verificationInSigmaPresensi.id],
		name: "fk_event_verification"
	}),
	unique("uq_event_record_type").on(table.attendanceRecordId, table.type),
	unique("uq_event_verification").on(table.verificationId),
]);

export const absenseDecisionsInSigmaPresensi = sigmaPresensi.table("absense_decisions", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	id: bigint({ mode: "number" }).primaryKey().generatedByDefaultAsIdentity({ name: "sigma_presensi.absense_decisions_id_seq", startWith: 1, increment: 1, minValue: 1, maxValue: 9223372036854775807, cache: 1 }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	absenseRequestId: bigint("absense_request_id", { mode: "number" }).notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	decidedBy: bigint("decided_by", { mode: "number" }).notNull(),
	requestVersion: integer("request_version").notNull(),
	decision: varchar({ length: 32 }).notNull(),
	reason: text().notNull(),
	decidedAt: timestamp("decided_at", { precision: 6, withTimezone: true, mode: 'string' }).default(sql`CURRENT_TIMESTAMP(6)`).notNull(),
}, (table) => [
	foreignKey({
		columns: [table.absenseRequestId],
		foreignColumns: [absenseRequestInSigmaPresensi.id],
		name: "fk_leave_decision_request"
	}),
	foreignKey({
		columns: [table.decidedBy],
		foreignColumns: [usersInSigmaPresensi.id],
		name: "fk_leave_decision_staff"
	}),
	unique("uq_leave_decision_version").on(table.absenseRequestId, table.requestVersion),
]);

export const absenseRequestInSigmaPresensi = sigmaPresensi.table("absense_request", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	id: bigint({ mode: "number" }).primaryKey().generatedByDefaultAsIdentity({ name: "sigma_presensi.absense_request_id_seq", startWith: 1, increment: 1, minValue: 1, maxValue: 9223372036854775807, cache: 1 }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	requestedBy: bigint("requested_by", { mode: "number" }).notNull(),
	startDate: date("start_date").notNull(),
	endDate: date("end_date").notNull(),
	type: varchar({ length: 32 }).notNull(),
	reason: text().notNull(),
	status: varchar({ length: 32 }).default('pending').notNull(),
	version: integer().default(1).notNull(),
	createdAt: timestamp("created_at", { precision: 6, withTimezone: true, mode: 'string' }).default(sql`CURRENT_TIMESTAMP(6)`).notNull(),
	updatedAt: timestamp("updated_at", { precision: 6, withTimezone: true, mode: 'string' }).default(sql`CURRENT_TIMESTAMP(6)`).notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	participantUserId: bigint("participant_user_id", { mode: "number" }).notNull(),
}, (table) => [
	foreignKey({
		columns: [table.requestedBy],
		foreignColumns: [usersInSigmaPresensi.id],
		name: "fk_leave_requester"
	}),
	foreignKey({
		columns: [table.participantUserId],
		foreignColumns: [usersInSigmaPresensi.id],
		name: "fk_leave_participant"
	}),
	check("absense_request_status_check", sql`(status)::text = ANY ((ARRAY['pending'::character varying, 'approved'::character varying, 'rejected'::character varying, 'cancelled'::character varying])::text[])`),
]);

export const sessionsInSigmaPresensi = sigmaPresensi.table("sessions", {
	idHash: char("id_hash", { length: 64 }).primaryKey().notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	userId: bigint("user_id", { mode: "number" }).notNull(),
	expiresAt: timestamp("expires_at", { precision: 6, withTimezone: true, mode: 'string' }).notNull(),
	revokedAt: timestamp("revoked_at", { precision: 6, withTimezone: true, mode: 'string' }).default(sql`NULL`),
	createdAt: timestamp("created_at", { precision: 6, withTimezone: true, mode: 'string' }).default(sql`CURRENT_TIMESTAMP(6)`).notNull(),
}, (table) => [
	foreignKey({
		columns: [table.userId],
		foreignColumns: [usersInSigmaPresensi.id],
		name: "fk_session_user"
	}),
]);

export const auditEventsInSigmaPresensi = sigmaPresensi.table("audit_events", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	id: bigint({ mode: "number" }).primaryKey().generatedByDefaultAsIdentity({ name: "sigma_presensi.audit_events_id_seq", startWith: 1, increment: 1, minValue: 1, maxValue: 9223372036854775807, cache: 1 }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	actorUserId: bigint("actor_user_id", { mode: "number" }),
	authorityScope: varchar("authority_scope", { length: 128 }).notNull(),
	action: varchar({ length: 100 }).notNull(),
	entityType: varchar("entity_type", { length: 80 }).notNull(),
	entityId: varchar("entity_id", { length: 100 }).default(sql`NULL`),
	requestId: varchar("request_id", { length: 100 }).notNull(),
	safeChanges: json("safe_changes"),
	occurredAt: timestamp("occurred_at", { precision: 6, withTimezone: true, mode: 'string' }).default(sql`CURRENT_TIMESTAMP(6)`).notNull(),
}, (table) => [
	foreignKey({
		columns: [table.actorUserId],
		foreignColumns: [usersInSigmaPresensi.id],
		name: "fk_audit_actor"
	}),
]);

export const accountTokensInSigmaPresensi = sigmaPresensi.table("account_tokens", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	id: bigint({ mode: "number" }).primaryKey().generatedByDefaultAsIdentity({ name: "sigma_presensi.account_tokens_id_seq", startWith: 1, increment: 1, minValue: 1, maxValue: 9223372036854775807, cache: 1 }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	userId: bigint("user_id", { mode: "number" }).notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	issuedBy: bigint("issued_by", { mode: "number" }).notNull(),
	tokenHash: char("token_hash", { length: 64 }).notNull(),
	purpose: varchar({ length: 32 }).notNull(),
	expiresAt: timestamp("expires_at", { precision: 6, withTimezone: true, mode: 'string' }).notNull(),
	consumedAt: timestamp("consumed_at", { precision: 6, withTimezone: true, mode: 'string' }).default(sql`NULL`),
	revokedAt: timestamp("revoked_at", { precision: 6, withTimezone: true, mode: 'string' }).default(sql`NULL`),
	createdAt: timestamp("created_at", { precision: 6, withTimezone: true, mode: 'string' }).default(sql`CURRENT_TIMESTAMP(6)`).notNull(),
}, (table) => [
	foreignKey({
		columns: [table.userId],
		foreignColumns: [usersInSigmaPresensi.id],
		name: "fk_account_token_user"
	}),
	foreignKey({
		columns: [table.issuedBy],
		foreignColumns: [usersInSigmaPresensi.id],
		name: "fk_account_token_issuer"
	}),
	unique("uq_account_token_hash").on(table.tokenHash),
]);

export const verificationInSigmaPresensi = sigmaPresensi.table("verification", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	id: bigint({ mode: "number" }).primaryKey().generatedByDefaultAsIdentity({ name: "sigma_presensi.verification_id_seq", startWith: 1, increment: 1, minValue: 1, maxValue: 9223372036854775807, cache: 1 }),
	tokenHash: char("token_hash", { length: 64 }).notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	userId: bigint("user_id", { mode: "number" }).notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	workSessionId: bigint("work_session_id", { mode: "number" }).notNull(),
	action: varchar({ length: 32 }).notNull(),
	status: varchar({ length: 32 }).default('issued').notNull(),
	expiresAt: timestamp("expires_at", { precision: 6, withTimezone: true, mode: 'string' }).notNull(),
	consumedAt: timestamp("consumed_at", { precision: 6, withTimezone: true, mode: 'string' }).default(sql`NULL`),
	createdAt: timestamp("created_at", { precision: 6, withTimezone: true, mode: 'string' }).default(sql`CURRENT_TIMESTAMP(6)`).notNull(),
	latitude: numeric({ precision: 10, scale: 7 }),
	longitude: numeric({ precision: 10, scale: 7 }),
	accuracyMeters: numeric("accuracy_meters", { precision: 10, scale: 2 }),
	locationCapturedAt: timestamp("location_captured_at", { precision: 6, withTimezone: true, mode: 'string' }),
	distanceMeters: numeric("distance_meters", { precision: 10, scale: 2 }),
	locationValidatedAt: timestamp("location_validated_at", { precision: 6, withTimezone: true, mode: 'string' }),
	withinRadius: boolean("within_radius"),
	locationPolicy: varchar("location_policy", { length: 32 }).default('strict_radius').notNull(),
}, (table) => [
	foreignKey({
		columns: [table.userId],
		foreignColumns: [usersInSigmaPresensi.id],
		name: "fk_challenge_user"
	}),
	foreignKey({
		columns: [table.workSessionId],
		foreignColumns: [workSessionsInSigmaPresensi.id],
		name: "fk_challenge_work"
	}),
	unique("uq_challenge_token").on(table.tokenHash),
	check("verification_location_policy_check", sql`(location_policy)::text = ANY ((ARRAY['strict_radius'::character varying, 'outside_allowed'::character varying])::text[])`),
]);

export const attendanceDocumentInSigmaPresensi = sigmaPresensi.table("attendance_document", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	id: bigint({ mode: "number" }).primaryKey().generatedByDefaultAsIdentity({ name: "sigma_presensi.attandance_document_id_seq", startWith: 1, increment: 1, minValue: 1, maxValue: 9223372036854775807, cache: 1 }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	ownerUserId: bigint("owner_user_id", { mode: "number" }).notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	absenseRequestId: bigint("absense_request_id", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	correctionRequestId: bigint("correction_request_id", { mode: "number" }),
	mimeType: varchar("mime_type", { length: 100 }).notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	sizeBytes: bigint("size_bytes", { mode: "number" }).notNull(),
	privateStorageKey: varchar("private_storage_key", { length: 255 }).notNull(),
	retentionUntil: timestamp("retention_until", { precision: 6, withTimezone: true, mode: 'string' }).notNull(),
	createdAt: timestamp("created_at", { precision: 6, withTimezone: true, mode: 'string' }).default(sql`CURRENT_TIMESTAMP(6)`).notNull(),
}, (table) => [
	foreignKey({
		columns: [table.ownerUserId],
		foreignColumns: [usersInSigmaPresensi.id],
		name: "fk_attachment_owner"
	}),
	foreignKey({
		columns: [table.absenseRequestId],
		foreignColumns: [absenseRequestInSigmaPresensi.id],
		name: "fk_attachment_leave"
	}),
	foreignKey({
		columns: [table.correctionRequestId],
		foreignColumns: [correctionRequestInSigmaPresensi.id],
		name: "fk_attachment_correction"
	}),
	unique("uq_attachment_storage").on(table.privateStorageKey),
]);

export const attendancePhotosInSigmaPresensi = sigmaPresensi.table("attendance_photos", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	id: bigint({ mode: "number" }).primaryKey().generatedByDefaultAsIdentity({ name: "sigma_presensi.attendance_photos_id_seq", startWith: 1, increment: 1, minValue: 1, maxValue: 9223372036854775807, cache: 1 }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	userId: bigint("user_id", { mode: "number" }).notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	verificationId: bigint("verification_id", { mode: "number" }).notNull(),
	privateStorageKey: varchar("private_storage_key", { length: 255 }).notNull(),
	mimeType: varchar("mime_type", { length: 100 }).notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	sizeBytes: bigint("size_bytes", { mode: "number" }).notNull(),
	sha256: char({ length: 64 }).notNull(),
	capturedAtClient: timestamp("captured_at_client", { precision: 6, withTimezone: true, mode: 'string' }),
	receivedAtServer: timestamp("received_at_server", { precision: 6, withTimezone: true, mode: 'string' }).notNull(),
	status: varchar({ length: 32 }).default('temporary').notNull(),
	retentionUntil: timestamp("retention_until", { precision: 6, withTimezone: true, mode: 'string' }).notNull(),
	deletedAt: timestamp("deleted_at", { precision: 6, withTimezone: true, mode: 'string' }),
}, (table) => [
	foreignKey({
		columns: [table.userId],
		foreignColumns: [usersInSigmaPresensi.id],
		name: "fk_attendance_photo_user"
	}),
	foreignKey({
		columns: [table.verificationId],
		foreignColumns: [verificationInSigmaPresensi.id],
		name: "fk_attendance_photo_verification"
	}),
	unique("uq_attendance_photo_verification").on(table.verificationId),
	unique("uq_attendance_photo_storage").on(table.privateStorageKey),
	check("attendance_photos_status_check", sql`(status)::text = ANY ((ARRAY['temporary'::character varying, 'available'::character varying, 'deleted'::character varying])::text[])`),
]);

export const correctionRequestInSigmaPresensi = sigmaPresensi.table("correction_request", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	id: bigint({ mode: "number" }).primaryKey().generatedByDefaultAsIdentity({ name: "sigma_presensi.correction_request_id_seq", startWith: 1, increment: 1, minValue: 1, maxValue: 9223372036854775807, cache: 1 }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	workSessionId: bigint("work_session_id", { mode: "number" }).notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	requestedBy: bigint("requested_by", { mode: "number" }).notNull(),
	reason: text().notNull(),
	status: varchar({ length: 32 }).default('pending').notNull(),
	version: integer().default(1).notNull(),
	proposedCheckInAt: timestamp("proposed_check_in_at", { precision: 6, withTimezone: true, mode: 'string' }).default(sql`NULL`),
	proposedCheckOutAt: timestamp("proposed_check_out_at", { precision: 6, withTimezone: true, mode: 'string' }).default(sql`NULL`),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	decidedBy: bigint("decided_by", { mode: "number" }),
	decisionReason: text("decision_reason"),
	decidedAt: timestamp("decided_at", { precision: 6, withTimezone: true, mode: 'string' }).default(sql`NULL`),
	beforeValues: json("before_values"),
	afterValues: json("after_values"),
	recordVersionBefore: integer("record_version_before"),
	recordVersionAfter: integer("record_version_after"),
	createdAt: timestamp("created_at", { precision: 6, withTimezone: true, mode: 'string' }).default(sql`CURRENT_TIMESTAMP(6)`).notNull(),
	updatedAt: timestamp("updated_at", { precision: 6, withTimezone: true, mode: 'string' }).default(sql`CURRENT_TIMESTAMP(6)`).notNull(),
}, (table) => [
	foreignKey({
		columns: [table.workSessionId],
		foreignColumns: [workSessionsInSigmaPresensi.id],
		name: "fk_correction_work"
	}),
	foreignKey({
		columns: [table.requestedBy],
		foreignColumns: [usersInSigmaPresensi.id],
		name: "fk_correction_requester"
	}),
	foreignKey({
		columns: [table.decidedBy],
		foreignColumns: [usersInSigmaPresensi.id],
		name: "fk_correction_decider"
	}),
	check("correction_request_status_check", sql`(status)::text = ANY ((ARRAY['pending'::character varying, 'approved'::character varying, 'rejected'::character varying, 'cancelled'::character varying])::text[])`),
]);

export const pesertaInSigmaPresensi = sigmaPresensi.table("peserta", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	id: bigint({ mode: "number" }).primaryKey().generatedByDefaultAsIdentity({ name: "sigma_presensi.peserta_id_seq", startWith: 1, increment: 1, minValue: 1, maxValue: 9223372036854775807, cache: 1 }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	userId: bigint("user_id", { mode: "number" }).notNull(),
	institutPendidikanId: bigint("institut_pendidikan_id", { mode: "number" }),
	namaLengkap: varchar("nama_lengkap", { length: 150 }).notNull(),
	noTelp: varchar("no_telp", { length: 32 }).notNull(),
	jenisInstitutPendidikan: jenisInstitutPendidikanInSigmaPresensi("jenis_institut_pendidikan").notNull(),
	jenisPrakerin: jenisPrakerinInSigmaPresensi("jenis_prakerin").notNull(),
	mulaiPrakerin: date("mulai_prakerin").notNull(),
	selesaiPrakerin: date("selesai_prakerin").notNull(),
	createdAt: timestamp("created_at", { precision: 6, withTimezone: true, mode: 'string' }).default(sql`CURRENT_TIMESTAMP(6)`).notNull(),
	updatedAt: timestamp("updated_at", { precision: 6, withTimezone: true, mode: 'string' }).default(sql`CURRENT_TIMESTAMP(6)`).notNull(),
	deletedAt: timestamp("deleted_at", { precision: 6, withTimezone: true, mode: 'string' }),
	namaInstitutPendidikan: varchar("nama_institut_pendidikan", { length: 200 }).notNull(),
	jurusan: varchar({ length: 150 }).default(sql`NULL`),
	divisi: pesertaDivisiInSigmaPresensi("divisi").default(sql`NULL`),
}, (table) => [
	index("idx_peserta_deleted_at").using("btree", table.deletedAt.asc().nullsLast().op("timestamptz_ops")),
	index("idx_peserta_institut_pendidikan").using("btree", table.institutPendidikanId.asc().nullsLast().op("int8_ops")),
	foreignKey({
		columns: [table.institutPendidikanId],
		foreignColumns: [institutPendidikanInSigmaPresensiTable.id],
		name: "fk_peserta_institut_pendidikan"
	}),
	foreignKey({
		columns: [table.userId],
		foreignColumns: [usersInSigmaPresensi.id],
		name: "fk_peserta_user"
	}),
	unique("uq_peserta_user_id").on(table.userId),
	check("peserta_prakerin_dates_check", sql`selesai_prakerin >= mulai_prakerin`),
	check("peserta_institut_prakerin_check", sql`((jenis_institut_pendidikan = 'Sekolah'::sigma_presensi.jenis_institut_pendidikan) AND (jenis_prakerin = 'PKL'::sigma_presensi.jenis_prakerin)) OR ((jenis_institut_pendidikan = 'Perguruan Tinggi'::sigma_presensi.jenis_institut_pendidikan) AND (jenis_prakerin = 'Magang/Kerja Praktik'::sigma_presensi.jenis_prakerin))`),
]);

export const shiftsInSigmaPresensi = sigmaPresensi.table("shifts", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	id: bigint({ mode: "number" }).primaryKey().generatedByDefaultAsIdentity({ name: "sigma_presensi.shifts_id_seq", startWith: 1, increment: 1, minValue: 1, maxValue: 9223372036854775807, cache: 1 }),
	namaShift: varchar("nama_shift", { length: 250 }).notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	staffUserId: bigint("staff_user_id", { mode: "number" }).notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	locationId: bigint("location_id", { mode: "number" }).notNull(),
	startShift: time("start_shift").notNull(),
	endShift: time("end_shift").notNull(),
	checkInOpenTime: time("check_in_open_time").default('07:00:00').notNull(),
	hari: text().array().notNull().default(sql`ARRAY['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu']::text[]`),
	lateToleranceHours: integer("late_tolerance_hours").default(0).notNull(),
	lateToleranceMinute: integer("late_tolerance_minute").default(5).notNull(),
	lateToleranceMinutes: integer("late_tolerance_minutes").default(5).notNull(),
	allowCheckoutOutsideRadius: boolean("allow_checkout_outside_radius").default(true).notNull(),
	status: recordStatusInSigmaPresensi().default('Aktif').notNull(),
	createdAt: timestamp("created_at", { precision: 6, withTimezone: true, mode: 'string' }).default(sql`CURRENT_TIMESTAMP(6)`).notNull(),
	updatedAt: timestamp("updated_at", { precision: 6, withTimezone: true, mode: 'string' }).default(sql`CURRENT_TIMESTAMP(6)`).notNull(),
	deletedAt: timestamp("deleted_at", { precision: 6, withTimezone: true, mode: 'string' }),
}, (table) => [
	uniqueIndex("uq_shifts_single_active").using("btree", sql`(1)`).where(sql`((deleted_at IS NULL) AND (status = 'Aktif'::sigma_presensi.record_status))`),
	foreignKey({
		columns: [table.staffUserId],
		foreignColumns: [usersInSigmaPresensi.id],
		name: "fk_shifts_staff"
	}),
	foreignKey({
		columns: [table.locationId],
		foreignColumns: [locationInSigmaPresensi.id],
		name: "fk_shifts_location"
	}),
	check("shifts_time_check", sql`end_shift > start_shift`),
	check("shifts_check_in_open_time_check", sql`check_in_open_time <= start_shift`),
	check("shifts_hari_check", sql`((cardinality(hari) >= 1) AND (hari <@ ARRAY['Senin'::text, 'Selasa'::text, 'Rabu'::text, 'Kamis'::text, 'Jumat'::text, 'Sabtu'::text]))`),
	check("shifts_late_tolerance_check", sql`(late_tolerance_minutes >= 0) AND (late_tolerance_minutes <= 180)`),
	check("shifts_late_tolerance_hours_check", sql`(late_tolerance_hours >= 0) AND (late_tolerance_hours <= 3)`),
	check("shifts_late_tolerance_minute_check", sql`(late_tolerance_minute >= 0) AND (late_tolerance_minute <= 59)`),
	check("shifts_late_tolerance_sync_check", sql`late_tolerance_minutes = ((late_tolerance_hours * 60) + late_tolerance_minute)`),
]);

export const shiftParticipantsInSigmaPresensi = sigmaPresensi.table("shift_participants", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	shiftId: bigint("shift_id", { mode: "number" }).notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	participantUserId: bigint("participant_user_id", { mode: "number" }).notNull(),
	createdAt: timestamp("created_at", { precision: 6, withTimezone: true, mode: 'string' }).default(sql`CURRENT_TIMESTAMP(6)`).notNull(),
}, (table) => [
	index("idx_shift_participants_participant").using("btree", table.participantUserId.asc().nullsLast().op("int8_ops")),
	foreignKey({
		columns: [table.shiftId],
		foreignColumns: [shiftsInSigmaPresensi.id],
		name: "fk_shift_participants_shift"
	}),
	foreignKey({
		columns: [table.participantUserId],
		foreignColumns: [usersInSigmaPresensi.id],
		name: "fk_shift_participants_user"
	}),
	primaryKey({ columns: [table.shiftId, table.participantUserId], name: "shift_participants_pkey" }),
]);

export const participantEvaluationsInSigmaPresensi = sigmaPresensi.table("participant_evaluations", {
	id: bigint({ mode: "number" }).primaryKey().generatedByDefaultAsIdentity({ name: "sigma_presensi.participant_evaluations_id_seq", startWith: 1, increment: 1, minValue: 1, maxValue: 9223372036854775807, cache: 1 }),
	placementId: bigint("placement_id", { mode: "bigint" }).notNull(),
	participantUserId: bigint("participant_user_id", { mode: "number" }).notNull(),
	evaluatorUserId: bigint("evaluator_user_id", { mode: "number" }).notNull(),
	evaluationType: varchar("evaluation_type", { length: 24 }).notNull(),
	periodMonth: char("period_month", { length: 7 }).default(sql`NULL`),
	kehadiran: smallint().notNull(),
	disiplin: smallint().notNull(),
	skillTeknis: smallint("skill_teknis").notNull(),
	komunikasi: smallint().notNull(),
	inisiatif: smallint().notNull(),
	kerjasama: smallint().notNull(),
	problemSolving: smallint("problem_solving").notNull(),
	sikapKerja: smallint("sikap_kerja").notNull(),
	hasilKerja: smallint("hasil_kerja").notNull(),
	averageScore: numeric("average_score", { precision: 3, scale: 2 }).notNull(),
	posisiSesuai: varchar("posisi_sesuai", { length: 150 }).default(sql`NULL`),
	catatan: text().default(sql`NULL`),
	createdAt: timestamp("created_at", { precision: 6, withTimezone: true, mode: 'string' }).default(sql`CURRENT_TIMESTAMP(6)`).notNull(),
	updatedAt: timestamp("updated_at", { precision: 6, withTimezone: true, mode: 'string' }).default(sql`CURRENT_TIMESTAMP(6)`).notNull(),
	deletedAt: timestamp("deleted_at", { precision: 6, withTimezone: true, mode: 'string' }).default(sql`NULL`),
}, (table) => [
	uniqueIndex("uq_participant_eval_final_active").using("btree", table.placementId.asc().nullsLast().op("int8_ops")).where(sql`(((evaluation_type)::text = 'final'::text) AND (deleted_at IS NULL))`),
	uniqueIndex("uq_participant_eval_periodic_active").using("btree", table.placementId.asc().nullsLast().op("int8_ops"), table.periodMonth.asc().nullsLast().op("bpchar_ops")).where(sql`(((evaluation_type)::text = 'periodic'::text) AND (deleted_at IS NULL))`),
	index("idx_participant_eval_participant").using("btree", table.participantUserId.asc().nullsLast().op("int8_ops"), table.deletedAt.asc().nullsLast().op("timestamptz_ops")),
	index("idx_participant_eval_evaluator_type").using("btree", table.evaluatorUserId.asc().nullsLast().op("int8_ops"), table.evaluationType.asc().nullsLast().op("text_ops"), table.periodMonth.asc().nullsLast().op("bpchar_ops")).where(sql`(deleted_at IS NULL)`),
	foreignKey({
		columns: [table.placementId],
		foreignColumns: [placementsInSigmaPresensi.id],
		name: "fk_participant_eval_placement"
	}),
	foreignKey({
		columns: [table.participantUserId],
		foreignColumns: [usersInSigmaPresensi.id],
		name: "fk_participant_eval_participant"
	}),
	foreignKey({
		columns: [table.evaluatorUserId],
		foreignColumns: [usersInSigmaPresensi.id],
		name: "fk_participant_eval_evaluator"
	}),
	check("participant_eval_type_check", sql`(evaluation_type)::text = ANY ((ARRAY['periodic'::character varying, 'final'::character varying])::text[])`),
	check("participant_eval_period_check", sql`(((evaluation_type)::text = 'periodic'::text) AND (period_month IS NOT NULL) AND ((period_month)::text ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'::text)) OR (((evaluation_type)::text = 'final'::text) AND (period_month IS NULL))`),
	check("participant_eval_kehadiran_check", sql`(kehadiran >= 1) AND (kehadiran <= 5)`),
	check("participant_eval_disiplin_check", sql`(disiplin >= 1) AND (disiplin <= 5)`),
	check("participant_eval_skill_teknis_check", sql`(skill_teknis >= 1) AND (skill_teknis <= 5)`),
	check("participant_eval_komunikasi_check", sql`(komunikasi >= 1) AND (komunikasi <= 5)`),
	check("participant_eval_inisiatif_check", sql`(inisiatif >= 1) AND (inisiatif <= 5)`),
	check("participant_eval_kerjasama_check", sql`(kerjasama >= 1) AND (kerjasama <= 5)`),
	check("participant_eval_problem_solving_check", sql`(problem_solving >= 1) AND (problem_solving <= 5)`),
	check("participant_eval_sikap_kerja_check", sql`(sikap_kerja >= 1) AND (sikap_kerja <= 5)`),
	check("participant_eval_hasil_kerja_check", sql`(hasil_kerja >= 1) AND (hasil_kerja <= 5)`),
	check("participant_eval_average_check", sql`(average_score >= 1.00) AND (average_score <= 5.00)`),
]);
