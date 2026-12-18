import NotificationDetail from '../../../components/NotificationDetail';
import UsersPageShell from '../../../components/usersPageShell';

export default function PesertaNotifikasiDetailPage() {
  return (
    <UsersPageShell
      role="peserta"
      eyebrow="PESERTA / NOTIFIKASI"
      title="Detail Notifikasi"
      description="Informasi lengkap notifikasi presensi, jadwal shift, dan pengajuan izin Anda."
    >
      <NotificationDetail role="peserta" endpoint="/api/peserta/notifications" />
    </UsersPageShell>
  );
}
