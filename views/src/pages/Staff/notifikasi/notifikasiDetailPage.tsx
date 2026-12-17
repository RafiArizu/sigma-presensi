import NotificationDetail from '../../../components/NotificationDetail';
import UsersPageShell from '../../../components/usersPageShell';

export default function StaffNotifikasiDetailPage() {
  return (
    <UsersPageShell
      role="staff_presensi"
      eyebrow="STAFF PRESENSI / NOTIFIKASI"
      title="Detail Notifikasi"
      description="Informasi lengkap notifikasi pengajuan izin, presensi peserta, dan masa prakerin."
    >
      <NotificationDetail role="staff_presensi" endpoint="/api/staff/notifications" />
    </UsersPageShell>
  );
}
