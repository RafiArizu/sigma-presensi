import NotificationBoard from '../../../components/NotificationBoard';
import UsersPageShell from '../../../components/usersPageShell';

export default function PesertaNotifikasiPage() {
  return (
    <UsersPageShell
      role="peserta"
      eyebrow="PESERTA / NOTIFIKASI"
      title="Notifikasi Peserta"
      description="Pantau pembaruan presensi, jadwal shift aktif, dan keputusan pengajuan izin Anda."
    >
      <NotificationBoard role="peserta" endpoint="/api/peserta/notifications" />
    </UsersPageShell>
  );
}
