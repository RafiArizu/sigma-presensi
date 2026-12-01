import { useCallback, useEffect, useState, type FormEvent } from 'react';
import UsersPageShell from '../../Admin/users/usersPageShell';
import styles from '../../../styles/ProfilePage.module.css';

type ProfilePayload = {
  profile: {
    user_id: string;
    user_name: string;
    email: string;
    role: string;
    account_status: string;
    nama_lengkap: string;
    no_telp: string;
    jenis_institut_pendidikan: string;
    nama_institut_pendidikan: string;
    jenis_prakerin: string;
    mulai_prakerin: string;
    selesai_prakerin: string;
    placement_status: 'Aktif' | 'Selesai';
    staff_name: string | null;
  };
  activeShift: {
    nama_shift: string;
    start_shift: string;
    end_shift: string;
    alamat: string;
  } | null;
};

function formatDate(isoDate: string): string {
  const date = new Date(`${isoDate}T00:00:00+07:00`);
  if (Number.isNaN(date.getTime())) return isoDate;
  return new Intl.DateTimeFormat('id-ID', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Jakarta' }).format(date);
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'P';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

export default function PesertaProfilePage() {
  const [data, setData] = useState<ProfilePayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');

  const [phone, setPhone] = useState('');
  const [savingPhone, setSavingPhone] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);

  const loadProfile = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const response = await fetch('/api/peserta/profile', { credentials: 'include', cache: 'no-store' });
      const json = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(typeof json.message === 'string' ? json.message : 'Profil peserta gagal dimuat.');
      }
      const payload = json as ProfilePayload;
      setData(payload);
      setPhone(payload.profile.no_telp);
    } catch (reasonErr) {
      setError(reasonErr instanceof Error ? reasonErr.message : 'Profil peserta gagal dimuat.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadProfile();
  }, [loadProfile]);

  async function savePhone(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setFeedback('');
    setSavingPhone(true);
    try {
      const response = await fetch('/api/peserta/profile', {
        method: 'PATCH',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone }),
      });
      const json = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(typeof json.message === 'string' ? json.message : 'Nomor telepon gagal diperbarui.');
      }
      setFeedback('Nomor telepon berhasil diperbarui.');
      await loadProfile();
    } catch (reasonErr) {
      setError(reasonErr instanceof Error ? reasonErr.message : 'Nomor telepon gagal diperbarui.');
    } finally {
      setSavingPhone(false);
    }
  }

  async function savePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setFeedback('');

    if (newPassword.length < 8) {
      setError('Password baru minimal 8 karakter.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Konfirmasi password tidak cocok dengan password baru.');
      return;
    }

    setSavingPassword(true);
    try {
      const response = await fetch('/api/peserta/profile/password', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ currentPassword, newPassword, confirmPassword }),
      });
      const json = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(typeof json.message === 'string' ? json.message : 'Password gagal diperbarui.');
      }
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setFeedback('Password akun Anda berhasil diperbarui.');
    } catch (reasonErr) {
      setError(reasonErr instanceof Error ? reasonErr.message : 'Password gagal diperbarui.');
    } finally {
      setSavingPassword(false);
    }
  }

  const profile = data?.profile;

  return (
    <UsersPageShell role="peserta" eyebrow="PESERTA" title="Profil Peserta" description="Informasi akun, penempatan, dan penggantian password peserta.">
      <div className={styles.page}>
        <section className={styles.heroCard}>
          <div className={styles.identityGroup}>
            <div className={styles.avatar} aria-hidden="true">
              {profile ? getInitials(profile.nama_lengkap) : 'P'}
            </div>
            <div>
              <p className={styles.kicker}>PROFIL PESERTA</p>
              <h1 className={styles.nameTitle}>
                {profile ? profile.nama_lengkap : loading ? 'Memuat profil...' : 'Profil Peserta'}
              </h1>
              <p className={styles.subCopy}>
                {profile ? `${profile.email} · ${profile.user_name}` : 'Data identitas dan penempatan PKL / Magang'}
              </p>
            </div>
          </div>
          {profile && (
            <div className={styles.badgeGroup}>
              <span className={styles.roleBadge}>{profile.jenis_prakerin}</span>
              <span className={profile.placement_status === 'Aktif' ? styles.statusActive : styles.statusMuted}>
                Penempatan {profile.placement_status}
              </span>
            </div>
          )}
        </section>

        {feedback && <p className={styles.feedbackSuccess} role="status">{feedback}</p>}
        {error && <p className={styles.feedbackError} role="alert">{error}</p>}

        <section className={styles.contentGrid}>
          <article className={styles.card}>
            <div>
              <p className={styles.kicker}>DATA AKUN &amp; PENEMPATAN</p>
              <h2 className={styles.cardTitle}>Identitas Terdaftar</h2>
            </div>

            <p className={styles.readOnlyNote}>
              Nama, username, email identitas, institut pendidikan, dan periode prakerin dikelola oleh Staff Presensi dan tidak dapat diubah mandiri.
            </p>

            {profile && (
              <>
                <div className={styles.infoGrid}>
                  <div className={styles.infoItem}>
                    <small>Nama Lengkap</small>
                    <strong>{profile.nama_lengkap}</strong>
                  </div>
                  <div className={styles.infoItem}>
                    <small>Username</small>
                    <strong>{profile.user_name}</strong>
                  </div>
                  <div className={`${styles.infoItem} ${styles.infoItemFull}`}>
                    <small>Email Identitas</small>
                    <strong>{profile.email}</strong>
                  </div>
                  <div className={styles.infoItem}>
                    <small>Jenis Institut</small>
                    <strong>{profile.jenis_institut_pendidikan}</strong>
                  </div>
                  <div className={styles.infoItem}>
                    <small>Nama Institut</small>
                    <strong>{profile.nama_institut_pendidikan}</strong>
                  </div>
                  <div className={styles.infoItem}>
                    <small>Periode Penempatan</small>
                    <strong>{formatDate(profile.mulai_prakerin)} – {formatDate(profile.selesai_prakerin)}</strong>
                  </div>
                  <div className={styles.infoItem}>
                    <small>Pembimbing Lapangan</small>
                    <strong>{profile.staff_name ?? '-'}</strong>
                  </div>
                  {data?.activeShift && (
                    <div className={`${styles.infoItem} ${styles.infoItemFull}`}>
                      <small>Shift &amp; Lokasi Aktif</small>
                      <strong>
                        {data.activeShift.nama_shift} ({data.activeShift.start_shift.slice(0, 5)} – {data.activeShift.end_shift.slice(0, 5)} WIB) · {data.activeShift.alamat}
                      </strong>
                    </div>
                  )}
                </div>

                <form className={styles.form} onSubmit={savePhone}>
                  <label className={styles.field}>
                    <span className={styles.fieldLabel}>Nomor Telepon Aktif</span>
                    <input
                      type="tel"
                      className={styles.input}
                      required
                      value={phone}
                      onChange={(event) => setPhone(event.target.value)}
                      placeholder="081234567890 atau +6281234567890"
                    />
                  </label>
                  <button type="submit" className={styles.primaryButton} disabled={savingPhone}>
                    {savingPhone ? 'Menyimpan...' : 'Perbarui Nomor Telepon'}
                  </button>
                </form>
              </>
            )}
          </article>

          <article className={styles.card}>
            <div>
              <p className={styles.kicker}>KEAMANAN AKUN</p>
              <h2 className={styles.cardTitle}>Ganti Password</h2>
            </div>

            <p className={styles.readOnlyNote}>
              Gunakan minimal 8 karakter unik dan jangan membagikan password Anda kepada orang lain.
            </p>

            <form className={styles.form} onSubmit={savePassword}>
              <label className={styles.field}>
                <span className={styles.fieldLabel}>Password Saat Ini</span>
                <div className={styles.passwordWrap}>
                  <input
                    type={showCurrent ? 'text' : 'password'}
                    className={styles.input}
                    autoComplete="current-password"
                    required
                    value={currentPassword}
                    onChange={(event) => setCurrentPassword(event.target.value)}
                    placeholder="Masukkan password saat ini"
                  />
                  <button
                    type="button"
                    className={styles.toggleButton}
                    onClick={() => setShowCurrent((current) => !current)}
                  >
                    {showCurrent ? 'Sembunyikan' : 'Lihat'}
                  </button>
                </div>
              </label>

              <label className={styles.field}>
                <span className={styles.fieldLabel}>Password Baru</span>
                <div className={styles.passwordWrap}>
                  <input
                    type={showNew ? 'text' : 'password'}
                    className={styles.input}
                    autoComplete="new-password"
                    required
                    minLength={8}
                    maxLength={128}
                    value={newPassword}
                    onChange={(event) => setNewPassword(event.target.value)}
                    placeholder="Minimal 8 karakter"
                  />
                  <button
                    type="button"
                    className={styles.toggleButton}
                    onClick={() => setShowNew((current) => !current)}
                  >
                    {showNew ? 'Sembunyikan' : 'Lihat'}
                  </button>
                </div>
              </label>

              <label className={styles.field}>
                <span className={styles.fieldLabel}>Konfirmasi Password Baru</span>
                <input
                  type={showNew ? 'text' : 'password'}
                  className={styles.input}
                  autoComplete="new-password"
                  required
                  minLength={8}
                  maxLength={128}
                  value={confirmPassword}
                  onChange={(event) => setConfirmPassword(event.target.value)}
                  placeholder="Ulangi password baru"
                />
              </label>

              <button type="submit" className={styles.primaryButton} disabled={savingPassword}>
                {savingPassword ? 'Menyimpan...' : 'Simpan Password Baru'}
              </button>
            </form>
          </article>
        </section>
      </div>
    </UsersPageShell>
  );
}
