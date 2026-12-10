import { useCallback, useEffect, useState, type FormEvent } from 'react';
import UsersPageShell from '../../../components/usersPageShell';
import styles from '../../../styles/ProfilePage.module.css';

type StaffProfile = {
  id: string;
  user_name: string;
  account_name: string;
  email: string;
  no_telp: string | null;
  role: 'staff_presensi';
  status: 'active' | 'inactive' | 'invited';
};

function EyeIcon({ visible }: { visible: boolean }) {
  if (visible) {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M17.94 17.94A10.94 10.94 0 0 1 12 20c-6.2 0-9.6-5.2-10.5-8 .4-1.3 1.4-3 3-4.6" />
        <path d="M9.9 4.24A10.6 10.6 0 0 1 12 4c6.2 0 9.6 5.2 10.5 8a11.3 11.3 0 0 1-2.46 4" />
        <path d="M14.12 14.12a3 3 0 0 1-4.24-4.24" />
        <line x1="2" y1="2" x2="22" y2="22" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M1.5 12S5 5 12 5s10.5 7 10.5 7-3.5 7-10.5 7S1.5 12 1.5 12z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

export default function StaffSettingPage() {
  const [profile, setProfile] = useState<StaffProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');

  const [accountName, setAccountName] = useState('');
  const [phone, setPhone] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);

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
      const response = await fetch('/api/staff/profile', { credentials: 'include', cache: 'no-store' });
      const json = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(typeof json.message === 'string' ? json.message : 'Profil staff presensi gagal dimuat.');
      }
      const nextProfile = (json as { profile: StaffProfile }).profile;
      setProfile(nextProfile);
      setAccountName(nextProfile.account_name);
      setPhone(nextProfile.no_telp ?? '');
    } catch (reasonErr) {
      setError(reasonErr instanceof Error ? reasonErr.message : 'Profil staff presensi gagal dimuat.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadProfile();
  }, [loadProfile]);

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setFeedback('');

    const trimmedName = accountName.trim();
    if (trimmedName.length < 2) {
      setError('Nama akun minimal 2 karakter.');
      return;
    }

    setSavingProfile(true);
    try {
      const response = await fetch('/api/staff/profile', {
        method: 'PATCH',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ accountName: trimmedName, phone: phone.trim() }),
      });
      const json = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(typeof json.message === 'string' ? json.message : 'Profil gagal diperbarui.');
      }
      setFeedback('Profil akun Staff Presensi berhasil diperbarui.');
      await loadProfile();
    } catch (reasonErr) {
      setError(reasonErr instanceof Error ? reasonErr.message : 'Profil gagal diperbarui.');
    } finally {
      setSavingProfile(false);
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
      const response = await fetch('/api/staff/profile/password', {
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
      setFeedback('Password akun Anda berhasil diperbarui. Sesi di perangkat lain telah dicabut.');
    } catch (reasonErr) {
      setError(reasonErr instanceof Error ? reasonErr.message : 'Password gagal diperbarui.');
    } finally {
      setSavingPassword(false);
    }
  }

  return (
    <UsersPageShell
      role="staff_presensi"
      eyebrow="STAFF PRESENSI / SETTINGS"
      title="Pengaturan Akun"
      description="Kelola profil dan ganti password akun Staff Presensi."
    >
      <div className={styles.page}>
        <section className={styles.intro}>
          <div className={styles.introCopy}>
            <h1 className={styles.introTitle}>Pengaturan akun</h1>
          </div>
          {profile && (
            <span className={`${styles.statusPill} ${profile.status === 'active' ? styles.statusActive : styles.statusMuted}`}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <circle cx="12" cy="12" r="9" />
                <path d="m8.8 12.2 2.2 2.2 4.3-4.6" />
              </svg>
              Staff Presensi · {profile.status === 'active' ? 'Aktif' : 'Nonaktif'}
            </span>
          )}
        </section>

        {feedback && <p className={styles.feedbackSuccess} role="status">{feedback}</p>}
        {error && <p className={styles.feedbackError} role="alert">{error}</p>}

        <section className={styles.contentGrid}>
          <article className={styles.card}>
            <div className={styles.cardHeading}>
              <span className={styles.cardBadgeIcon} aria-hidden="true">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="3" y="4" width="18" height="16" rx="2" />
                  <circle cx="9" cy="10.5" r="2" />
                  <path d="M6.5 16a3.5 3.5 0 0 1 5 0" />
                  <line x1="14" y1="10" x2="18.5" y2="10" />
                  <line x1="14" y1="14" x2="17.5" y2="14" />
                </svg>
              </span>
              <h2 className={styles.cardTitle}>Detail &amp; kontak</h2>
            </div>

            {profile ? (
              <>
                <div className={styles.detailList}>
                  <div className={styles.detailRow}>
                    <span className={styles.detailIcon} aria-hidden="true">
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                        <circle cx="12" cy="12" r="4" />
                        <path d="M16 12v1.5a2.5 2.5 0 0 0 5 0V12a9 9 0 1 0-4 7.5" />
                      </svg>
                    </span>
                    <div className={styles.detailBody}>
                      <small>Username</small>
                      <strong>{profile.user_name}</strong>
                    </div>
                  </div>

                  <div className={styles.detailRow}>
                    <span className={styles.detailIcon} aria-hidden="true">
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                        <rect x="3" y="5" width="18" height="14" rx="2" />
                        <polyline points="3 7 12 13 21 7" />
                      </svg>
                    </span>
                    <div className={styles.detailBody}>
                      <small>Email</small>
                      <strong>{profile.email}</strong>
                    </div>
                  </div>
                </div>

                <form className={styles.form} onSubmit={saveProfile}>
                  <label className={styles.field}>
                    <span className={styles.fieldLabel}>
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <circle cx="12" cy="8" r="4" />
                        <path d="M5 20a7 7 0 0 1 14 0" />
                      </svg>
                      Nama akun
                    </span>
                    <input
                      type="text"
                      className={styles.input}
                      required
                      minLength={2}
                      maxLength={150}
                      value={accountName}
                      onChange={(event) => setAccountName(event.target.value)}
                      placeholder="Nama tampilan akun Staff Presensi"
                    />
                  </label>

                  <label className={styles.field}>
                    <span className={styles.fieldLabel}>
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8 9.9a16 16 0 0 0 6.1 6.1l1.3-1.3a2 2 0 0 1 2.1-.5c.9.3 1.8.6 2.8.7A2 2 0 0 1 22 16.9z" />
                      </svg>
                      Nomor telepon aktif (opsional)
                    </span>
                    <input
                      type="tel"
                      className={styles.input}
                      value={phone}
                      onChange={(event) => setPhone(event.target.value)}
                      placeholder="081234567890 atau +6281234567890"
                    />
                  </label>

                  <div className={styles.formActions}>
                    <button type="submit" className={styles.primaryButton} disabled={savingProfile}>
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <polyline points="20 6 9 17 4 12" />
                      </svg>
                      {savingProfile ? 'Menyimpan...' : 'Simpan profil'}
                    </button>
                  </div>
                </form>
              </>
            ) : (
              <p className={styles.emptyState}>
                {loading ? 'Memuat data profil...' : 'Data profil belum tersedia.'}
              </p>
            )}
          </article>

          <article className={styles.card}>
            <div className={styles.cardHeading}>
              <span className={styles.cardBadgeIcon} aria-hidden="true">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="4" y="11" width="16" height="9" rx="2" />
                  <path d="M8 11V7a4 4 0 0 1 8 0v4" />
                </svg>
              </span>
              <h2 className={styles.cardTitle}>Ganti password</h2>
            </div>

            <form className={styles.form} onSubmit={savePassword}>
              <label className={styles.field}>
                <span className={styles.fieldLabel}>
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <circle cx="8.5" cy="14.5" r="3.5" />
                    <path d="M11 12 20 3l2 2-2 2-1.5-1.5-2 2 1.5 1.5" />
                  </svg>
                  Password saat ini
                </span>
                <div className={styles.passwordField}>
                  <input
                    type={showCurrent ? 'text' : 'password'}
                    className={`${styles.input} ${styles.passwordInput}`}
                    autoComplete="current-password"
                    required
                    value={currentPassword}
                    onChange={(event) => setCurrentPassword(event.target.value)}
                    placeholder="Masukkan password saat ini"
                  />
                  <button
                    type="button"
                    className={styles.eyeButton}
                    onClick={() => setShowCurrent((current) => !current)}
                    aria-label={showCurrent ? 'Sembunyikan password saat ini' : 'Lihat password saat ini'}
                    title={showCurrent ? 'Sembunyikan password' : 'Lihat password'}
                    aria-pressed={showCurrent}
                  >
                    <EyeIcon visible={showCurrent} />
                  </button>
                </div>
              </label>

              <label className={styles.field}>
                <span className={styles.fieldLabel}>
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <rect x="4" y="11" width="16" height="9" rx="2" />
                    <path d="M8 11V7a4 4 0 0 1 8 0v4" />
                  </svg>
                  Password baru
                </span>
                <div className={styles.passwordField}>
                  <input
                    type={showNew ? 'text' : 'password'}
                    className={`${styles.input} ${styles.passwordInput}`}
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
                    className={styles.eyeButton}
                    onClick={() => setShowNew((current) => !current)}
                    aria-label={showNew ? 'Sembunyikan password baru' : 'Lihat password baru'}
                    title={showNew ? 'Sembunyikan password' : 'Lihat password'}
                    aria-pressed={showNew}
                  >
                    <EyeIcon visible={showNew} />
                  </button>
                </div>
              </label>

              <label className={styles.field}>
                <span className={styles.fieldLabel}>
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M12 3 4 7v5c0 5 3.4 8.5 8 9 4.6-.5 8-4 8-9V7l-8-4Z" />
                    <path d="m9 12 2 2 4-4" />
                  </svg>
                  Konfirmasi password baru
                </span>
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

              <div className={styles.formActions}>
                <button type="submit" className={styles.primaryButton} disabled={savingPassword}>
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <polyline points="20 6 9 17 4 12" />
                  </svg>
                  {savingPassword ? 'Menyimpan...' : 'Simpan password'}
                </button>
              </div>
            </form>
          </article>
        </section>
      </div>
    </UsersPageShell>
  );
}
