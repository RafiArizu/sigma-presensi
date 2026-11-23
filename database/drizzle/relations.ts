import { relations } from "drizzle-orm/relations";
import { locationInSigmaPresensi, workSessionsInSigmaPresensi, shiftsInSigmaPresensi, usersInSigmaPresensi, attendanceRecordsInSigmaPresensi, consentRecordsInSigmaPresensi, placementsInSigmaPresensi, verificationInSigmaPresensi, idempotencyRecordsInSigmaPresensi, attendanceInSigmaPresensi, absenseRequestInSigmaPresensi, absenseDecisionsInSigmaPresensi, sessionsInSigmaPresensi, auditEventsInSigmaPresensi, accountTokensInSigmaPresensi, attendanceDocumentInSigmaPresensi, correctionRequestInSigmaPresensi, attendancePhotosInSigmaPresensi, pesertaInSigmaPresensi, shiftParticipantsInSigmaPresensi } from "./schema";

export const workSessionsInSigmaPresensiRelations = relations(workSessionsInSigmaPresensi, ({one, many}) => ({
	locationInSigmaPresensi: one(locationInSigmaPresensi, {
		fields: [workSessionsInSigmaPresensi.locationId],
		references: [locationInSigmaPresensi.id]
	}),
	shiftsInSigmaPresensi: one(shiftsInSigmaPresensi, {
		fields: [workSessionsInSigmaPresensi.shiftId],
		references: [shiftsInSigmaPresensi.id]
	}),
	usersInSigmaPresensi: one(usersInSigmaPresensi, {
		fields: [workSessionsInSigmaPresensi.participantUserId],
		references: [usersInSigmaPresensi.id]
	}),
	attendanceRecordsInSigmaPresensis: many(attendanceRecordsInSigmaPresensi),
	verificationInSigmaPresensis: many(verificationInSigmaPresensi),
	correctionRequestInSigmaPresensis: many(correctionRequestInSigmaPresensi),
}));

export const locationInSigmaPresensiRelations = relations(locationInSigmaPresensi, ({one, many}) => ({
	workSessionsInSigmaPresensis: many(workSessionsInSigmaPresensi),
	usersInSigmaPresensi: one(usersInSigmaPresensi, {
		fields: [locationInSigmaPresensi.createdBy],
		references: [usersInSigmaPresensi.id]
	}),
	shiftsInSigmaPresensis: many(shiftsInSigmaPresensi),
}));

export const shiftsInSigmaPresensiRelations = relations(shiftsInSigmaPresensi, ({one, many}) => ({
	workSessionsInSigmaPresensis: many(workSessionsInSigmaPresensi),
	usersInSigmaPresensi: one(usersInSigmaPresensi, {
		fields: [shiftsInSigmaPresensi.staffUserId],
		references: [usersInSigmaPresensi.id]
	}),
	locationInSigmaPresensi: one(locationInSigmaPresensi, {
		fields: [shiftsInSigmaPresensi.locationId],
		references: [locationInSigmaPresensi.id]
	}),
	shiftParticipantsInSigmaPresensis: many(shiftParticipantsInSigmaPresensi),
}));

export const usersInSigmaPresensiRelations = relations(usersInSigmaPresensi, ({many}) => ({
	workSessionsInSigmaPresensis: many(workSessionsInSigmaPresensi),
	consentRecordsInSigmaPresensis: many(consentRecordsInSigmaPresensi),
	placementsInSigmaPresensis_participantUserId: many(placementsInSigmaPresensi, {
		relationName: "placementsInSigmaPresensi_participantUserId_usersInSigmaPresensi_id"
	}),
	placementsInSigmaPresensis_staffUserId: many(placementsInSigmaPresensi, {
		relationName: "placementsInSigmaPresensi_staffUserId_usersInSigmaPresensi_id"
	}),
	locationInSigmaPresensis: many(locationInSigmaPresensi),
	absenseDecisionsInSigmaPresensis: many(absenseDecisionsInSigmaPresensi),
	absenseRequestInSigmaPresensis_requestedBy: many(absenseRequestInSigmaPresensi, {
		relationName: "absenseRequestInSigmaPresensi_requestedBy_usersInSigmaPresensi_id"
	}),
	absenseRequestInSigmaPresensis_participantUserId: many(absenseRequestInSigmaPresensi, {
		relationName: "absenseRequestInSigmaPresensi_participantUserId_usersInSigmaPresensi_id"
	}),
	sessionsInSigmaPresensis: many(sessionsInSigmaPresensi),
	auditEventsInSigmaPresensis: many(auditEventsInSigmaPresensi),
	accountTokensInSigmaPresensis_userId: many(accountTokensInSigmaPresensi, {
		relationName: "accountTokensInSigmaPresensi_userId_usersInSigmaPresensi_id"
	}),
	accountTokensInSigmaPresensis_issuedBy: many(accountTokensInSigmaPresensi, {
		relationName: "accountTokensInSigmaPresensi_issuedBy_usersInSigmaPresensi_id"
	}),
	verificationInSigmaPresensis: many(verificationInSigmaPresensi),
	attendanceDocumentInSigmaPresensis: many(attendanceDocumentInSigmaPresensi),
	attendancePhotosInSigmaPresensis: many(attendancePhotosInSigmaPresensi),
	correctionRequestInSigmaPresensis_requestedBy: many(correctionRequestInSigmaPresensi, {
		relationName: "correctionRequestInSigmaPresensi_requestedBy_usersInSigmaPresensi_id"
	}),
	correctionRequestInSigmaPresensis_decidedBy: many(correctionRequestInSigmaPresensi, {
		relationName: "correctionRequestInSigmaPresensi_decidedBy_usersInSigmaPresensi_id"
	}),
	pesertaInSigmaPresensis: many(pesertaInSigmaPresensi),
	shiftsInSigmaPresensis: many(shiftsInSigmaPresensi),
	shiftParticipantsInSigmaPresensis: many(shiftParticipantsInSigmaPresensi),
}));

export const attendanceRecordsInSigmaPresensiRelations = relations(attendanceRecordsInSigmaPresensi, ({one, many}) => ({
	workSessionsInSigmaPresensi: one(workSessionsInSigmaPresensi, {
		fields: [attendanceRecordsInSigmaPresensi.workSessionId],
		references: [workSessionsInSigmaPresensi.id]
	}),
	attendanceInSigmaPresensis: many(attendanceInSigmaPresensi),
}));

export const consentRecordsInSigmaPresensiRelations = relations(consentRecordsInSigmaPresensi, ({one}) => ({
	usersInSigmaPresensi: one(usersInSigmaPresensi, {
		fields: [consentRecordsInSigmaPresensi.userId],
		references: [usersInSigmaPresensi.id]
	}),
}));

export const placementsInSigmaPresensiRelations = relations(placementsInSigmaPresensi, ({one}) => ({
	usersInSigmaPresensi_participantUserId: one(usersInSigmaPresensi, {
		fields: [placementsInSigmaPresensi.participantUserId],
		references: [usersInSigmaPresensi.id],
		relationName: "placementsInSigmaPresensi_participantUserId_usersInSigmaPresensi_id"
	}),
	usersInSigmaPresensi_staffUserId: one(usersInSigmaPresensi, {
		fields: [placementsInSigmaPresensi.staffUserId],
		references: [usersInSigmaPresensi.id],
		relationName: "placementsInSigmaPresensi_staffUserId_usersInSigmaPresensi_id"
	}),
}));

export const idempotencyRecordsInSigmaPresensiRelations = relations(idempotencyRecordsInSigmaPresensi, ({one}) => ({
	verificationInSigmaPresensi: one(verificationInSigmaPresensi, {
		fields: [idempotencyRecordsInSigmaPresensi.challengeId],
		references: [verificationInSigmaPresensi.id]
	}),
}));

export const verificationInSigmaPresensiRelations = relations(verificationInSigmaPresensi, ({one, many}) => ({
	idempotencyRecordsInSigmaPresensis: many(idempotencyRecordsInSigmaPresensi),
	attendanceInSigmaPresensis: many(attendanceInSigmaPresensi),
	usersInSigmaPresensi: one(usersInSigmaPresensi, {
		fields: [verificationInSigmaPresensi.userId],
		references: [usersInSigmaPresensi.id]
	}),
	workSessionsInSigmaPresensi: one(workSessionsInSigmaPresensi, {
		fields: [verificationInSigmaPresensi.workSessionId],
		references: [workSessionsInSigmaPresensi.id]
	}),
	attendancePhotosInSigmaPresensis: many(attendancePhotosInSigmaPresensi),
}));

export const attendanceInSigmaPresensiRelations = relations(attendanceInSigmaPresensi, ({one}) => ({
	attendanceRecordsInSigmaPresensi: one(attendanceRecordsInSigmaPresensi, {
		fields: [attendanceInSigmaPresensi.attendanceRecordId],
		references: [attendanceRecordsInSigmaPresensi.id]
	}),
	verificationInSigmaPresensi: one(verificationInSigmaPresensi, {
		fields: [attendanceInSigmaPresensi.verificationId],
		references: [verificationInSigmaPresensi.id]
	}),
}));

export const absenseDecisionsInSigmaPresensiRelations = relations(absenseDecisionsInSigmaPresensi, ({one}) => ({
	absenseRequestInSigmaPresensi: one(absenseRequestInSigmaPresensi, {
		fields: [absenseDecisionsInSigmaPresensi.absenseRequestId],
		references: [absenseRequestInSigmaPresensi.id]
	}),
	usersInSigmaPresensi: one(usersInSigmaPresensi, {
		fields: [absenseDecisionsInSigmaPresensi.decidedBy],
		references: [usersInSigmaPresensi.id]
	}),
}));

export const absenseRequestInSigmaPresensiRelations = relations(absenseRequestInSigmaPresensi, ({one, many}) => ({
	absenseDecisionsInSigmaPresensis: many(absenseDecisionsInSigmaPresensi),
	usersInSigmaPresensi_requestedBy: one(usersInSigmaPresensi, {
		fields: [absenseRequestInSigmaPresensi.requestedBy],
		references: [usersInSigmaPresensi.id],
		relationName: "absenseRequestInSigmaPresensi_requestedBy_usersInSigmaPresensi_id"
	}),
	usersInSigmaPresensi_participantUserId: one(usersInSigmaPresensi, {
		fields: [absenseRequestInSigmaPresensi.participantUserId],
		references: [usersInSigmaPresensi.id],
		relationName: "absenseRequestInSigmaPresensi_participantUserId_usersInSigmaPresensi_id"
	}),
	attendanceDocumentInSigmaPresensis: many(attendanceDocumentInSigmaPresensi),
}));

export const sessionsInSigmaPresensiRelations = relations(sessionsInSigmaPresensi, ({one}) => ({
	usersInSigmaPresensi: one(usersInSigmaPresensi, {
		fields: [sessionsInSigmaPresensi.userId],
		references: [usersInSigmaPresensi.id]
	}),
}));

export const auditEventsInSigmaPresensiRelations = relations(auditEventsInSigmaPresensi, ({one}) => ({
	usersInSigmaPresensi: one(usersInSigmaPresensi, {
		fields: [auditEventsInSigmaPresensi.actorUserId],
		references: [usersInSigmaPresensi.id]
	}),
}));

export const accountTokensInSigmaPresensiRelations = relations(accountTokensInSigmaPresensi, ({one}) => ({
	usersInSigmaPresensi_userId: one(usersInSigmaPresensi, {
		fields: [accountTokensInSigmaPresensi.userId],
		references: [usersInSigmaPresensi.id],
		relationName: "accountTokensInSigmaPresensi_userId_usersInSigmaPresensi_id"
	}),
	usersInSigmaPresensi_issuedBy: one(usersInSigmaPresensi, {
		fields: [accountTokensInSigmaPresensi.issuedBy],
		references: [usersInSigmaPresensi.id],
		relationName: "accountTokensInSigmaPresensi_issuedBy_usersInSigmaPresensi_id"
	}),
}));

export const attendanceDocumentInSigmaPresensiRelations = relations(attendanceDocumentInSigmaPresensi, ({one}) => ({
	usersInSigmaPresensi: one(usersInSigmaPresensi, {
		fields: [attendanceDocumentInSigmaPresensi.ownerUserId],
		references: [usersInSigmaPresensi.id]
	}),
	absenseRequestInSigmaPresensi: one(absenseRequestInSigmaPresensi, {
		fields: [attendanceDocumentInSigmaPresensi.absenseRequestId],
		references: [absenseRequestInSigmaPresensi.id]
	}),
	correctionRequestInSigmaPresensi: one(correctionRequestInSigmaPresensi, {
		fields: [attendanceDocumentInSigmaPresensi.correctionRequestId],
		references: [correctionRequestInSigmaPresensi.id]
	}),
}));

export const correctionRequestInSigmaPresensiRelations = relations(correctionRequestInSigmaPresensi, ({one, many}) => ({
	attendanceDocumentInSigmaPresensis: many(attendanceDocumentInSigmaPresensi),
	workSessionsInSigmaPresensi: one(workSessionsInSigmaPresensi, {
		fields: [correctionRequestInSigmaPresensi.workSessionId],
		references: [workSessionsInSigmaPresensi.id]
	}),
	usersInSigmaPresensi_requestedBy: one(usersInSigmaPresensi, {
		fields: [correctionRequestInSigmaPresensi.requestedBy],
		references: [usersInSigmaPresensi.id],
		relationName: "correctionRequestInSigmaPresensi_requestedBy_usersInSigmaPresensi_id"
	}),
	usersInSigmaPresensi_decidedBy: one(usersInSigmaPresensi, {
		fields: [correctionRequestInSigmaPresensi.decidedBy],
		references: [usersInSigmaPresensi.id],
		relationName: "correctionRequestInSigmaPresensi_decidedBy_usersInSigmaPresensi_id"
	}),
}));

export const attendancePhotosInSigmaPresensiRelations = relations(attendancePhotosInSigmaPresensi, ({one}) => ({
	usersInSigmaPresensi: one(usersInSigmaPresensi, {
		fields: [attendancePhotosInSigmaPresensi.userId],
		references: [usersInSigmaPresensi.id]
	}),
	verificationInSigmaPresensi: one(verificationInSigmaPresensi, {
		fields: [attendancePhotosInSigmaPresensi.verificationId],
		references: [verificationInSigmaPresensi.id]
	}),
}));

export const pesertaInSigmaPresensiRelations = relations(pesertaInSigmaPresensi, ({one}) => ({
	usersInSigmaPresensi: one(usersInSigmaPresensi, {
		fields: [pesertaInSigmaPresensi.userId],
		references: [usersInSigmaPresensi.id]
	}),
}));

export const shiftParticipantsInSigmaPresensiRelations = relations(shiftParticipantsInSigmaPresensi, ({one}) => ({
	shiftsInSigmaPresensi: one(shiftsInSigmaPresensi, {
		fields: [shiftParticipantsInSigmaPresensi.shiftId],
		references: [shiftsInSigmaPresensi.id]
	}),
	usersInSigmaPresensi: one(usersInSigmaPresensi, {
		fields: [shiftParticipantsInSigmaPresensi.participantUserId],
		references: [usersInSigmaPresensi.id]
	}),
}));