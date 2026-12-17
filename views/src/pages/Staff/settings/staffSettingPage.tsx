import { useCallback, useEffect, useState, type FormEvent } from 'react';
import UsersPageShell from '../../../components/usersPageShell';
import BlueScrollArea from '../../../components/BlueScrollArea';
import LocationFeedback from '../../../components/LocationFeedback';
import { cacheUser, getCachedUser } from '../../../api/authSession';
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
  const [feedbackPopup, setFeedbackPopup] = useState<{
    message: string;
    subtitle?: string;
    resource: 'password' | 'user' | 'profile';
  } | null>(null);

  const [accountName, setAccountName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [contactModalOpen, setContactModalOpen] = useState(false);
  const [passwordModalOpen, setPasswordModalOpen] = useState(false);
  const [modalError, setModalError] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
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
      setEmail(nextProfile.email);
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

  useEffect(() => {
    if (!contactModalOpen && !passwordModalOpen) return undefined;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || savingProfile || savingPassword) return;
      setContactModalOpen(false);
      setPasswordModalOpen(false);
    };
    document.addEventListener('keydown', onKeyDown);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = '';
    };
  }, [contactModalOpen, passwordModalOpen, savingProfile, savingPassword]);

  function openContactModal() {
    if (!profile) return;
    setAccountName(profile.account_name);
    setEmail(profile.email);
    setPhone(profile.no_telp ?? '');
    setModalError('');
    setPasswordModalOpen(false);
    setContactModalOpen(true);
  }

  function openPasswordModal() {
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
    setShowCurrent(false);
    setShowNew(false);
    setShowConfirm(false);
    setModalError('');
    setContactModalOpen(false);
    setPasswordModalOpen(true);
  }

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setModalError('');

    const trimmedAccountName = accountName.trim();
    if (trimmedAccountName.length < 2) {
      setModalError('Nama akun minimal 2 karakter.');
      return;
    }

    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setModalError('Email wajib diisi.');
      return;
    }

    setSavingProfile(true);
    try {
      const response = await fetch('/api/staff/profile', {
        method: 'PATCH',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ accountName: trimmedAccountName, email: trimmedEmail, phone: phone.trim() }),
      });
      const json = await response.json().catch(() => ({})) as { profile?: StaffProfile; message?: string };
      if (!response.ok) {
        throw new Error(typeof json.message === 'string' ? json.message : 'Profil staff gagal diperbarui.');
      }
      const cached = getCachedUser<{
        id: string;
        name: string;
        email: string | null;
        role: 'peserta' | 'staff_presensi';
        password_changed?: boolean;
      }>();
      if (cached && json.profile) {
        cacheUser({
          ...cached,
          name: json.profile.account_name,
          email: json.profile.email,
        });
        window.dispatchEvent(new CustomEvent('sigma:current-user-updated'));
      }
      setContactModalOpen(false);
      setFeedbackPopup({
        message: 'Profil berhasil diperbarui',
        subtitle: 'Perubahan nama akun, email, dan nomor telepon aktif telah disimpan pada sistem SIGMA.',
        resource: 'profile',
      });
      await loadProfile();
    } catch (reasonErr) {
      setModalError(reasonErr instanceof Error ? reasonErr.message : 'Profil staff gagal diperbarui.');
    } finally {
      setSavingProfile(false);
    }
  }

  async function savePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setModalError('');

    if (newPassword.length < 8) {
      setModalError('Password baru minimal 8 karakter.');
      return;
    }
    if (!/\d/.test(newPassword) || !/[^A-Za-z0-9\s]/.test(newPassword)) {
      setModalError('Password baru harus mengandung kombinasi angka dan simbol (mis. !, @, #, *).');
      return;
    }
    if (newPassword !== confirmPassword) {
      setModalError('Konfirmasi password belum sesuai dengan password baru.');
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
      setPasswordModalOpen(false);
      setFeedbackPopup({
        message: 'Password berhasil diperbarui',
        subtitle: 'Password baru akun Anda telah disimpan. Sesi perangkat lain juga telah diamankan.',
        resource: 'password',
      });
    } catch (reasonErr) {
      setModalError(reasonErr instanceof Error ? reasonErr.message : 'Password gagal diperbarui.');
    } finally {
      setSavingPassword(false);
    }
  }

  const hasNewPasswordInput = newPassword.length > 0;
  const isNewPasswordMinLength = newPassword.length >= 8;
  const hasNewPasswordNumber = /\d/.test(newPassword);
  const hasNewPasswordSpecial = /[^A-Za-z0-9\s]/.test(newPassword);
  const isNewPasswordStrong = isNewPasswordMinLength && hasNewPasswordNumber && hasNewPasswordSpecial;
  const newPasswordIndicatorText = !hasNewPasswordInput
    ? 'Minimal 8 karakter dengan kombinasi angka dan simbol (mis. ! @ # *)'
    : !isNewPasswordMinLength
      ? 'Minimal 8 karakter, sertakan angka dan simbol'
      : !hasNewPasswordNumber && !hasNewPasswordSpecial
        ? 'Tambahkan kombinasi angka dan simbol (mis. ! @ # *)'
        : !hasNewPasswordNumber
          ? 'Tambahkan minimal 1 angka (0–9)'
          : !hasNewPasswordSpecial
            ? 'Tambahkan minimal 1 simbol (mis. ! @ # *)'
            : 'Password memenuhi kriteria keamanan';
  const hasConfirmInput = confirmPassword.length > 0;
  const hasPasswordMismatch = hasConfirmInput && newPassword !== confirmPassword;
  const hasPasswordMatch = hasConfirmInput && newPassword === confirmPassword;

  return (
    <UsersPageShell
      role="staff_presensi"
      eyebrow="STAFF PRESENSI / PROFIL"
      title="Profil Staff Presensi"
      description="Informasi akun, kontak, dan penggantian password Staff Presensi."
    >
      <div className={styles.page}>
        <section className={styles.intro}>
          <div className={styles.introCopy}>
            <h1 className={styles.introTitle}>Profil &amp; akun</h1>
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

        {error && <p className={styles.feedbackError} role="alert">{error}</p>}

        <section className={styles.contentGrid}>
          <article className={styles.card}>
            <div className={styles.cardHeading}>
              <div className={styles.cardHeadingMain}>
                <span className={styles.cardBadgeIcon} aria-hidden="true">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                    <rect x="3" y="4" width="18" height="16" rx="2" />
                    <circle cx="9" cy="10.5" r="2" />
                    <path d="M6.5 16a3.5 3.5 0 0 1 5 0" />
                    <line x1="14" y1="10" x2="18.5" y2="10" />
                    <line x1="14" y1="14" x2="17.5" y2="14" />
                  </svg>
                </span>
                <div className={styles.cardTitleGroup}>
                  <h2 className={styles.cardTitle}>Detail &amp; kontak</h2>
                  <p className={styles.cardSubtitle}>Informasi akun dan kontak aktif yang terhubung ke sistem.</p>
                </div>
              </div>

              {profile && (
                <div className={styles.headerActions}>
                  <button type="button" className={styles.primaryButton} onClick={openContactModal}>
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M12 20h9" />
                      <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
                    </svg>
                    Ubah profile
                  </button>
                  <button type="button" className={styles.secondaryButton} onClick={openPasswordModal}>
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <rect x="4" y="11" width="16" height="9" rx="2" />
                      <path d="M8 11V7a4 4 0 0 1 8 0v4" />
                    </svg>
                    Ganti password
                  </button>
                </div>
              )}
            </div>

            {profile ? (
              <>
                <div className={styles.detailList}>
                  <div className={styles.detailRow}>
                    <span className={styles.detailIcon} aria-hidden="true">
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                        <circle cx="12" cy="8" r="4" />
                        <path d="M5 20a7 7 0 0 1 14 0" />
                      </svg>
                    </span>
                    <div className={styles.detailBody}>
                      <small>Nama akun</small>
                      <strong>{profile.account_name}</strong>
                    </div>
                  </div>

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

                  <div className={styles.detailRow}>
                    <span className={styles.detailIcon} aria-hidden="true">
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8 9.9a16 16 0 0 0 6.1 6.1l1.3-1.3a2 2 0 0 1 2.1-.5c.9.3 1.8.6 2.8.7A2 2 0 0 1 22 16.9z" />
                      </svg>
                    </span>
                    <div className={styles.detailBody}>
                      <small>Nomor telepon aktif</small>
                      <strong>{profile.no_telp || '-'}</strong>
                    </div>
                  </div>
                </div>

                <div className={`${styles.securityStrip} ${styles.securityStripSafe}`}>
                  <div className={styles.securityStripMain}>
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M12 3 4 7v5c0 5 3.4 8.5 8 9 4.6-.5 8-4 8-9V7l-8-4Z" />
                      <path d="m9 12 2 2 4-4" />
                    </svg>
                    <span>Keamanan akun aktif. Perbarui kata sandi secara berkala melalui tombol Ganti password.</span>
                  </div>
                  <span className={styles.securityStripBadge}>Password aman</span>
                </div>
              </>
            ) : (
              <p className={styles.emptyState}>
                {loading ? 'Memuat data profil...' : 'Data profil belum tersedia.'}
              </p>
            )}
          </article>
        </section>
      </div>

      {contactModalOpen && profile && (
        <div
          className="user-create-modal-backdrop"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !savingProfile) {
              setContactModalOpen(false);
            }
          }}
        >
          <BlueScrollArea className="staff-participant-modal-scroll">
            <section
              className="user-create-modal"
              role="dialog"
              aria-modal="true"
              aria-labelledby="staff-contact-modal-title"
            >
              <div className="staff-participant-modal-heading">
                <div>
                  <span className="admin-kicker">UBAH PROFILE</span>
                  <h2 id="staff-contact-modal-title">Ubah profile staff</h2>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    if (!savingProfile) setContactModalOpen(false);
                  }}
                  aria-label="Tutup"
                >
                  ×
                </button>
              </div>

              <form className="user-form staff-participant-form staff-institution-form" onSubmit={saveProfile}>
                <div>
                  <aside className="staff-participant-note" role="note">
                    <span className="staff-participant-note-mark" aria-hidden="true">i</span>
                    <p>Pastikan nama akun, email, dan nomor telepon aktif sesuai data yang digunakan.</p>
                  </aside>

                  <label>
                    <span className="staff-form-label-row">
                      Nama akun<span className="staff-required-mark" aria-hidden="true">*</span>
                    </span>
                    <input
                      type="text"
                      required
                      minLength={2}
                      maxLength={150}
                      value={accountName}
                      onChange={(event) => setAccountName(event.target.value)}
                      placeholder="Masukkan nama akun"
                    />
                  </label>

                  <label>
                    <span className="staff-form-label-row">
                      Email<span className="staff-required-mark" aria-hidden="true">*</span>
                    </span>
                    <input
                      type="email"
                      required
                      maxLength={254}
                      value={email}
                      onChange={(event) => setEmail(event.target.value)}
                      placeholder="nama@contoh.com"
                    />
                  </label>

                  <label>
                    <span className="staff-form-label-row">
                      Nomor telepon aktif (opsional)
                    </span>
                    <input
                      type="tel"
                      value={phone}
                      onChange={(event) => setPhone(event.target.value)}
                      placeholder="081234567890 atau +6281234567890"
                    />
                  </label>

                  {modalError && (
                    <p className="dashboard-stats-note" role="alert" style={{ margin: 0 }}>
                      {modalError}
                    </p>
                  )}
                </div>

                <div className="staff-participant-form-actions">
                  <button
                    className="secondary-action"
                    type="button"
                    disabled={savingProfile}
                    onClick={() => setContactModalOpen(false)}
                  >
                    Batal
                  </button>
                  <button className="primary-action" type="submit" disabled={savingProfile}>
                    {savingProfile ? 'Menyimpan...' : 'Simpan Perubahan'}
                  </button>
                </div>
              </form>
            </section>
          </BlueScrollArea>
        </div>
      )}

      {passwordModalOpen && profile && (
        <div
          className="user-create-modal-backdrop"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !savingPassword) {
              setPasswordModalOpen(false);
            }
          }}
        >
          <BlueScrollArea className="staff-participant-modal-scroll">
            <section
              className="user-create-modal"
              role="dialog"
              aria-modal="true"
              aria-labelledby="staff-password-modal-title"
            >
              <div className="staff-participant-modal-heading">
                <div>
                  <span className="admin-kicker">KEAMANAN AKUN</span>
                  <h2 id="staff-password-modal-title">Ganti password akun</h2>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    if (!savingPassword) setPasswordModalOpen(false);
                  }}
                  aria-label="Tutup"
                >
                  ×
                </button>
              </div>

              <form className="user-form staff-participant-form staff-institution-form" onSubmit={savePassword}>
                <div>
                  <aside className="staff-participant-note" role="note">
                    <span className="staff-participant-note-mark" aria-hidden="true">i</span>
                    <p>Masukkan password saat ini, lalu buat password baru minimal 8 karakter dengan kombinasi angka dan simbol.</p>
                  </aside>

                  <label>
                    <span className="staff-form-label-row">
                      Password saat ini<span className="staff-required-mark" aria-hidden="true">*</span>
                    </span>
                    <div className={styles.passwordField}>
                      <input
                        type={showCurrent ? 'text' : 'password'}
                        className={styles.passwordInput}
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

                  <label>
                    <span className="staff-form-label-row">
                      Password baru<span className="staff-required-mark" aria-hidden="true">*</span>
                    </span>
                    <div className={styles.passwordField}>
                      <input
                        type={showNew ? 'text' : 'password'}
                        className={`${styles.passwordInput} ${
                          hasNewPasswordInput
                            ? (isNewPasswordStrong ? styles.inputMatch : styles.inputMismatch)
                            : ''
                        }`}
                        autoComplete="new-password"
                        required
                        minLength={8}
                        maxLength={128}
                        value={newPassword}
                        onChange={(event) => {
                          setNewPassword(event.target.value);
                          setModalError('');
                        }}
                        placeholder="Minimal 8 karakter, angka & simbol"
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
                    <small
                      className={`${styles.fieldStatusText} ${
                        !hasNewPasswordInput
                          ? styles.fieldStatusMuted
                          : (isNewPasswordStrong ? styles.fieldStatusSuccess : styles.fieldStatusError)
                      }`}
                      role={hasNewPasswordInput ? 'status' : undefined}
                      aria-live={hasNewPasswordInput ? 'polite' : undefined}
                    >
                      {newPasswordIndicatorText}
                    </small>
                  </label>

                  <label>
                    <span className="staff-form-label-row">
                      Konfirmasi password baru<span className="staff-required-mark" aria-hidden="true">*</span>
                    </span>
                    <div className={styles.passwordField}>
                      <input
                        type={showConfirm ? 'text' : 'password'}
                        className={`${styles.passwordInput} ${
                          hasPasswordMismatch
                            ? styles.inputMismatch
                            : (hasPasswordMatch ? styles.inputMatch : '')
                        }`}
                        autoComplete="new-password"
                        required
                        minLength={8}
                        maxLength={128}
                        aria-invalid={hasPasswordMismatch}
                        value={confirmPassword}
                        onChange={(event) => {
                          setConfirmPassword(event.target.value);
                          setModalError('');
                        }}
                        placeholder="Ulangi password baru"
                      />
                      <button
                        type="button"
                        className={styles.eyeButton}
                        onClick={() => setShowConfirm((current) => !current)}
                        aria-label={showConfirm ? 'Sembunyikan konfirmasi password baru' : 'Lihat konfirmasi password baru'}
                        title={showConfirm ? 'Sembunyikan password' : 'Lihat password'}
                        aria-pressed={showConfirm}
                      >
                        <EyeIcon visible={showConfirm} />
                      </button>
                    </div>
                    {hasConfirmInput && (
                      <small
                        className={`${styles.fieldStatusText} ${
                          hasPasswordMismatch ? styles.fieldStatusError : styles.fieldStatusSuccess
                        }`}
                        role="status"
                        aria-live="polite"
                      >
                        {hasPasswordMismatch
                          ? 'Konfirmasi password belum sesuai dengan password baru'
                          : 'Konfirmasi password sudah sesuai'}
                      </small>
                    )}
                  </label>

                  {modalError && !hasPasswordMismatch && (
                    <p className="dashboard-stats-note" role="alert" style={{ margin: 0 }}>
                      {modalError}
                    </p>
                  )}
                </div>

                <div className="staff-participant-form-actions">
                  <button className="primary-action" type="submit" disabled={savingPassword}>
                    {savingPassword ? 'Menyimpan...' : 'Simpan password'}
                  </button>
                </div>
              </form>
            </section>
          </BlueScrollArea>
        </div>
      )}

      {feedbackPopup && (
        <LocationFeedback
          message={feedbackPopup.message}
          subtitle={feedbackPopup.subtitle}
          variant="success"
          resource={feedbackPopup.resource}
          onClose={() => setFeedbackPopup(null)}
        />
      )}
    </UsersPageShell>
  );
}
