import UsersPageShell from '../../../components/usersPageShell';
import StaffParticipantsPage from '../peserta/pesertaPenempatanPage';

export default function InstitutPendidikanPage() {
  return (
    <UsersPageShell
      role="staff_presensi"
      eyebrow="STAFF PRESENSI / DATA INSTITUT"
      title="Data Institut Pendidikan"
      description="Kelola data sekolah dan perguruan tinggi dengan nama yang konsisten."
    >
      <StaffParticipantsPage embedded initialTab="institusi" />
    </UsersPageShell>
  );
}
