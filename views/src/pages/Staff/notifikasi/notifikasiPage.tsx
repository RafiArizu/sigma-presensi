import NotificationBoard from '../../../components/NotificationBoard';
import UsersPageShell from '../../../components/usersPageShell';

export default function StaffNotifikasiPage() {
  return (
    <UsersPageShell
      role="staff_presensi"
      eyebrow="STAFF PRESENSI / NOTIFIKASI"
      title="Notifikasi Staff Presensi"
      description="Pantau pengajuan izin menunggu, presensi peserta hari ini, dan masa prakerin."
    >
      <NotificationBoard role="staff_presensi" endpoint="/api/staff/notifications" />
    </UsersPageShell>
  );
}
