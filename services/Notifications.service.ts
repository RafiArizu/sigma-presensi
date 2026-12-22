import { and, desc, eq, gte, inArray, isNull, lte } from 'drizzle-orm';
import { db } from '../db/client.js';
import {
  absenseRequestInSigmaPresensi as absenceRequests,
  attendanceRecordsInSigmaPresensi as attendanceRecords,
  pesertaInSigmaPresensi as peserta,
  placementsInSigmaPresensi as placements,
  usersInSigmaPresensi as users,
  workSessionsInSigmaPresensi as workSessions,
} from '../db/schema/schema.js';
import { formatLateDurationSeconds, resolveLateSeconds } from './AttendancePolicy.service.js';
import { PesertaPortalModel } from '../models/PesertaPortalModel.js';
import { StaffDashboardModel } from '../models/StaffDashboardModel.js';
import { StaffScheduleModel } from '../models/StaffScheduleModel.js';
import { DEFAULT_ACCOUNT_PASSWORD, jakartaToday } from './accountCredentials.js';
import { shiftIsoDate } from './AttendancePolicy.service.js';
import { getParticipantEligibleMissedCheckout } from './MissedCheckout.service.js';
import { verifyPassword } from './password.js';

export type NotificationCategory = 'presensi' | 'izin' | 'jadwal' | 'peserta' | 'akun';
export type NotificationSeverity = 'info' | 'warning' | 'success' | 'danger';

export type NotificationItem = {
  id: string;
  category: NotificationCategory;
  severity: NotificationSeverity;
  title: string;
  message: string;
  occurred_at: string;
  action_label: string;
  action_href: string;
  requires_action: boolean;
};

export type NotificationsFeedPayload = {
  owner_id: string;
  generated_at: string;
  items: NotificationItem[];
};

function formatDateRange(startDate: string, endDate: string): string {
  const formatSingle = (iso: string) => {
    const parsed = new Date(`${iso}T00:00:00+07:00`);
    if (Number.isNaN(parsed.getTime())) return iso;
    return new Intl.DateTimeFormat('id-ID', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      timeZone: 'Asia/Jakarta',
    }).format(parsed);
  };
  return startDate === endDate
    ? formatSingle(startDate)
    : `${formatSingle(startDate)} – ${formatSingle(endDate)}`;
}

function summarizeText(value: string, maxLength = 110): string {
  const clean = value.replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLength) return clean;
  return `${clean.slice(0, maxLength - 3).trimEnd()}...`;
}

/** Builds live operational notifications for a Staff Presensi account from PostgreSQL state. */
export async function listStaffNotifications(staffUserId: number): Promise<NotificationsFeedPayload> {
  const now = new Date();
  const nowIso = now.toISOString();
  const today = jakartaToday(now);
  const yesterday = shiftIsoDate(today, -1);
  const nextSevenDays = shiftIsoDate(today, 7);

  const [
    dashboardStats,
    activeShift,
    pendingLeaves,
    openCheckoutRows,
    lateTodayRows,
    endingParticipants,
  ] = await Promise.all([
    StaffDashboardModel.getStats(String(staffUserId)),
    StaffScheduleModel.findActiveShift(),
    db
      .select({
        id: absenceRequests.id,
        type: absenceRequests.type,
        startDate: absenceRequests.startDate,
        endDate: absenceRequests.endDate,
        reason: absenceRequests.reason,
        version: absenceRequests.version,
        createdAt: absenceRequests.createdAt,
        namaLengkap: peserta.namaLengkap,
        userName: users.userName,
      })
      .from(absenceRequests)
      .innerJoin(users, eq(users.id, absenceRequests.participantUserId))
      .leftJoin(peserta, eq(peserta.userId, users.id))
      .where(and(
        eq(absenceRequests.status, 'pending'),
        isNull(users.deletedAt),
      ))
      .orderBy(desc(absenceRequests.createdAt), desc(absenceRequests.id))
      .limit(20),
    db
      .select({
        recordId: attendanceRecords.id,
        workDate: workSessions.workDate,
        checkInAt: attendanceRecords.effectiveCheckInAt,
        participantName: peserta.namaLengkap,
        userName: users.userName,
      })
      .from(workSessions)
      .innerJoin(attendanceRecords, eq(attendanceRecords.workSessionId, workSessions.id))
      .innerJoin(users, eq(users.id, workSessions.participantUserId))
      .leftJoin(peserta, eq(peserta.userId, users.id))
      .innerJoin(placements, and(
        eq(placements.participantUserId, workSessions.participantUserId),
        eq(placements.status, 'Aktif'),
        isNull(placements.deletedAt),
      ))
      .where(and(
        eq(placements.staffUserId, staffUserId),
        inArray(workSessions.workDate, [today, yesterday]),
        eq(attendanceRecords.status, 'in_progress'),
        isNull(attendanceRecords.effectiveCheckOutAt),
        isNull(users.deletedAt),
      ))
      .orderBy(desc(workSessions.workDate), desc(attendanceRecords.effectiveCheckInAt))
      .limit(15),
    db
      .select({
        recordId: attendanceRecords.id,
        lateMinutes: attendanceRecords.lateMinutes,
        lateSeconds: attendanceRecords.lateSeconds,
        lateReason: attendanceRecords.lateReason,
        checkInAt: attendanceRecords.effectiveCheckInAt,
        participantName: peserta.namaLengkap,
        userName: users.userName,
      })
      .from(workSessions)
      .innerJoin(attendanceRecords, eq(attendanceRecords.workSessionId, workSessions.id))
      .innerJoin(users, eq(users.id, workSessions.participantUserId))
      .leftJoin(peserta, eq(peserta.userId, users.id))
      .innerJoin(placements, and(
        eq(placements.participantUserId, workSessions.participantUserId),
        eq(placements.status, 'Aktif'),
        isNull(placements.deletedAt),
      ))
      .where(and(
        eq(placements.staffUserId, staffUserId),
        eq(workSessions.workDate, today),
        eq(attendanceRecords.isLate, true),
        isNull(users.deletedAt),
      ))
      .orderBy(desc(attendanceRecords.effectiveCheckInAt))
      .limit(10),
    db
      .select({
        placementId: placements.id,
        namaLengkap: peserta.namaLengkap,
        selesaiPrakerin: peserta.selesaiPrakerin,
        institutionName: peserta.namaInstitutPendidikan,
      })
      .from(placements)
      .innerJoin(peserta, eq(peserta.userId, placements.participantUserId))
      .innerJoin(users, eq(users.id, placements.participantUserId))
      .where(and(
        eq(placements.staffUserId, staffUserId),
        eq(placements.status, 'Aktif'),
        isNull(placements.deletedAt),
        isNull(peserta.deletedAt),
        isNull(users.deletedAt),
        gte(peserta.selesaiPrakerin, today),
        lte(peserta.selesaiPrakerin, nextSevenDays),
      ))
      .orderBy(peserta.selesaiPrakerin)
      .limit(10),
  ]);

  const items: NotificationItem[] = [];

  for (const row of pendingLeaves) {
    const participantName = row.namaLengkap || row.userName;
    items.push({
      id: `staff:leave-pending:${row.id}:v${row.version}`,
      category: 'izin',
      severity: 'warning',
      title: `Pengajuan ${row.type} dari ${participantName}`,
      message: `${formatDateRange(row.startDate, row.endDate)} · ${summarizeText(row.reason)}`,
      occurred_at: row.createdAt,
      action_label: 'Periksa pengajuan',
      action_href: '/staff/izin-kehadiran',
      requires_action: true,
    });
  }

  if (activeShift?.is_open_today && dashboardStats.absentParticipants.length > 0) {
    const previewNames = dashboardStats.absentParticipants.slice(0, 3).map((item) => item.name);
    const extraCount = dashboardStats.absentParticipants.length - previewNames.length;
    const summaryNames = extraCount > 0
      ? `${previewNames.join(', ')}, dan ${extraCount} peserta lainnya`
      : previewNames.join(', ');
    items.push({
      id: `staff:not-present:${today}:n${dashboardStats.absentParticipants.length}`,
      category: 'presensi',
      severity: 'warning',
      title: `${dashboardStats.absentParticipants.length} peserta belum presensi masuk hari ini`,
      message: `Peserta aktif belum presensi pada shift ${activeShift.nama_shift}: ${summaryNames}.`,
      occurred_at: nowIso,
      action_label: 'Pantau presensi',
      action_href: '/staff/pantau-presensi',
      requires_action: true,
    });
  }

  for (const row of openCheckoutRows) {
    const participantName = row.participantName || row.userName;
    const isYesterday = row.workDate === yesterday;
    items.push({
      id: `staff:open-checkout:${row.recordId}:${row.workDate}`,
      category: 'presensi',
      severity: isYesterday ? 'danger' : 'info',
      title: isYesterday
        ? `${participantName} belum presensi pulang (H+1)`
        : `${participantName} belum presensi pulang hari ini`,
      message: isYesterday
        ? `Presensi tercatat pada ${formatDateRange(row.workDate, row.workDate)} dan menunggu presensi pulang susulan H+1.`
        : `Peserta sudah presensi pada hari ini dan belum mencatat presensi pulang.`,
      occurred_at: row.checkInAt ?? nowIso,
      action_label: 'Pantau presensi',
      action_href: '/staff/pantau-presensi',
      requires_action: true,
    });
  }

  for (const row of lateTodayRows) {
    const participantName = row.participantName || row.userName;
    const duration = formatLateDurationSeconds(resolveLateSeconds(row.lateSeconds, row.lateMinutes));
    items.push({
      id: `staff:late:${row.recordId}`,
      category: 'presensi',
      severity: 'danger',
      title: `${participantName} hadir terlambat (${duration})`,
      message: row.lateReason
        ? `Alasan: ${summarizeText(row.lateReason)}`
        : `Presensi masuk tercatat terlambat ${duration} pada hari ini.`,
      occurred_at: row.checkInAt ?? nowIso,
      action_label: 'Lihat detail presensi',
      action_href: '/staff/pantau-presensi',
      requires_action: false,
    });
  }

  for (const row of endingParticipants) {
    items.push({
      id: `staff:ending:${row.placementId}:${row.selesaiPrakerin}`,
      category: 'peserta',
      severity: 'info',
      title: `Masa prakerin ${row.namaLengkap} segera berakhir`,
      message: `${row.institutionName} · selesai pada ${formatDateRange(row.selesaiPrakerin, row.selesaiPrakerin)}.`,
      occurred_at: `${today}T08:00:00+07:00`,
      action_label: 'Kelola peserta',
      action_href: '/staff/peserta',
      requires_action: false,
    });
  }

  items.sort((a, b) => new Date(b.occurred_at).getTime() - new Date(a.occurred_at).getTime());

  return {
    owner_id: String(staffUserId),
    generated_at: nowIso,
    items,
  };
}

/** Builds live notifications for a Peserta account from PostgreSQL attendance, schedule, and leave state. */
export async function listParticipantNotifications(participantUserId: number): Promise<NotificationsFeedPayload> {
  const now = new Date();
  const nowIso = now.toISOString();
  const today = jakartaToday(now);

  const [todayState, missedCheckout, leaveRequests, userRows] = await Promise.all([
    PesertaPortalModel.getTodayState(participantUserId),
    getParticipantEligibleMissedCheckout(participantUserId),
    PesertaPortalModel.listLeaveRequests(participantUserId),
    db
      .select({ passwordHash: users.passwordHash })
      .from(users)
      .where(and(
        eq(users.id, participantUserId),
        eq(users.role, 'peserta'),
        isNull(users.deletedAt),
      ))
      .limit(1),
  ]);

  const items: NotificationItem[] = [];
  const passwordHash = userRows[0]?.passwordHash ?? null;
  const usingDefaultPassword = passwordHash
    ? await verifyPassword(passwordHash, DEFAULT_ACCOUNT_PASSWORD)
    : false;

  if (usingDefaultPassword) {
    items.push({
      id: 'peserta:default-password-reminder',
      category: 'akun',
      severity: 'danger',
      title: 'Segera ganti password akun!',
      message: 'Anda belum mengganti password! silahkan ganti password untuk keamanan akun anda.',
      occurred_at: nowIso,
      action_label: 'Ganti password',
      action_href: '/peserta/profile#ganti-password',
      requires_action: true,
    });
  }

  if (missedCheckout) {
    items.push({
      id: `peserta:missed-checkout:${missedCheckout.work_date}`,
      category: 'presensi',
      severity: 'danger',
      title: `Presensi pulang susulan H+1 (${formatDateRange(missedCheckout.work_date, missedCheckout.work_date)})`,
      message: 'Anda belum melakukan presensi pulang kemarin. Segera ambil foto melalui halaman kamera presensi.',
      occurred_at: missedCheckout.check_in_at,
      action_label: 'Presensi pulang susulan',
      action_href: '/peserta/kamera-presensi?mode=missed-checkout',
      requires_action: true,
    });
  }

  if (todayState.status === 'Belum Presensi' && todayState.is_open_today && todayState.active_shift) {
    items.push({
      id: `peserta:today-checkin:${today}`,
      category: 'presensi',
      severity: 'warning',
      title: 'Anda belum presensi masuk hari ini',
      message: `Shift ${todayState.active_shift.nama_shift} (${todayState.active_shift.start_shift.slice(0, 5)}–${todayState.active_shift.end_shift.slice(0, 5)} WIB). Segera lakukan presensi di lokasi terdaftar.`,
      occurred_at: `${today}T${todayState.active_shift.start_shift.slice(0, 8)}+07:00`,
      action_label: 'Ambil presensi',
      action_href: '/peserta/kamera-presensi',
      requires_action: true,
    });
  } else if (todayState.status === 'Belum Presensi Pulang' && todayState.active_shift) {
    items.push({
      id: `peserta:today-checkout:${today}`,
      category: 'presensi',
      severity: 'warning',
      title: 'Anda belum presensi pulang hari ini',
      message: `Presensi masuk sudah tercatat. Selesaikan presensi pulang sesuai jam berakhir shift (${todayState.active_shift.end_shift.slice(0, 5)} WIB).`,
      occurred_at: todayState.check_in_at ?? nowIso,
      action_label: 'Ke halaman presensi',
      action_href: '/peserta/presensi',
      requires_action: true,
    });
  } else if (todayState.status === 'Hadir' || todayState.status === 'Hadir (Telat)') {
    const lateNote = todayState.status === 'Hadir (Telat)'
      ? ` (Telat ${formatLateDurationSeconds(resolveLateSeconds(todayState.late_seconds, todayState.late_minutes))})`
      : '';
    items.push({
      id: `peserta:today-done:${today}:${todayState.status}`,
      category: 'presensi',
      severity: 'success',
      title: `Presensi hari ini selesai${lateNote}`,
      message: 'Presensi masuk dan pulang Anda hari ini sudah tercatat di sistem.',
      occurred_at: todayState.check_out_at ?? todayState.check_in_at ?? nowIso,
      action_label: 'Lihat riwayat',
      action_href: '/peserta/presensi',
      requires_action: false,
    });
  }

  for (const leave of leaveRequests.slice(0, 15)) {
    const range = formatDateRange(leave.start_date, leave.end_date);
    if (leave.status === 'approved') {
      items.push({
        id: `peserta:leave:${leave.id}:approved:v${leave.version}`,
        category: 'izin',
        severity: 'success',
        title: `Pengajuan ${leave.type} (${range}) disetujui`,
        message: leave.decision_reason
          ? `${leave.decision_reason}${leave.decided_by_name ? ` — ${leave.decided_by_name}` : ''}`
          : `Disetujui oleh ${leave.decided_by_name ?? 'Staff Presensi'}.`,
        occurred_at: leave.decided_at ?? leave.created_at,
        action_label: 'Lihat pengajuan',
        action_href: '/peserta/pengajuan-izin',
        requires_action: false,
      });
    } else if (leave.status === 'rejected') {
      items.push({
        id: `peserta:leave:${leave.id}:rejected:v${leave.version}`,
        category: 'izin',
        severity: 'danger',
        title: `Pengajuan ${leave.type} (${range}) ditolak`,
        message: leave.decision_reason
          ? `Alasan: ${leave.decision_reason}`
          : 'Pengajuan tidak disetujui oleh Staff Presensi.',
        occurred_at: leave.decided_at ?? leave.created_at,
        action_label: 'Lihat detail',
        action_href: '/peserta/pengajuan-izin',
        requires_action: true,
      });
    } else if (leave.status === 'pending') {
      items.push({
        id: `peserta:leave:${leave.id}:pending:v${leave.version}`,
        category: 'izin',
        severity: 'info',
        title: `Pengajuan ${leave.type} (${range}) menunggu keputusan`,
        message: summarizeText(leave.reason),
        occurred_at: leave.created_at,
        action_label: 'Lihat pengajuan',
        action_href: '/peserta/pengajuan-izin',
        requires_action: false,
      });
    }
  }

  if (todayState.active_shift) {
    items.push({
      id: `peserta:shift:${todayState.active_shift.shift_id}:${todayState.active_shift.start_shift}:${todayState.active_shift.end_shift}`,
      category: 'jadwal',
      severity: 'info',
      title: `Shift aktif: ${todayState.active_shift.nama_shift} (${todayState.active_shift.start_shift.slice(0, 5)}–${todayState.active_shift.end_shift.slice(0, 5)} WIB)`,
      message: `Lokasi presensi aktif: ${todayState.active_shift.alamat}.`,
      occurred_at: `${today}T00:00:00+07:00`,
      action_label: 'Lihat jadwal',
      action_href: '/peserta/jadwal',
      requires_action: false,
    });
  }

  items.sort((a, b) => new Date(b.occurred_at).getTime() - new Date(a.occurred_at).getTime());

  return {
    owner_id: String(participantUserId),
    generated_at: nowIso,
    items,
  };
}
