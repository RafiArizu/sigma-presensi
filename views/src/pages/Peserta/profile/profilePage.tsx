import { useCallback, useEffect, useState, type FormEvent } from 'react';
import UsersPageShell from '../../../components/usersPageShell';
import BlueScrollArea from '../../../components/BlueScrollArea';
import LocationFeedback from '../../../components/LocationFeedback';
import { cacheUser, clearPasswordReminderDismissed, getCachedUser } from '../../../api/authSession';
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
    password_changed?: boolean;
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
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'Asia/Jakarta',
  }).format(date);
}

function EyeIcon({ visible }: { visible: boolean }) {
  if (visible) {
    return (
      <svg
        width="18"
        height="18"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M17.94 17.94A10.94 10.94 0 0 1 12 20c-6.2 0-9.6-5.2-10.5-8 .4-1.3 1.4-3 3-4.6" />
        <path d="M9.9 4.24A10.6 10.6 0 0 1 12 4c6.2 0 9.6 5.2 10.5 8a11.3 11.3 0 0 1-2.46 4" />
        <path d="M14.12 14.12a3 3 0 0 1-4.24-4.24" />
        <line x1="2" y1="2" x2="22" y2="22" />
      </svg>
    );
  }
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M1.5 12S5 5 12 5s10.5 7 10.5 7-3.5 7-10.5 7S1.5 12 1.5 12z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

export default function PesertaProfilePage() {
  const [data, setData] = useState<ProfilePayload | null>(null);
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
      const response = await fetch('/api/peserta/profile', { credentials: 'include', cache: 'no-store' });
      const json = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(typeof json.message === 'string' ? json.message : 'Profil peserta gagal dimuat.');
      }
      const payload = json as ProfilePayload;
      setData(payload);
      setAccountName(payload.profile.nama_lengkap);
      setEmail(payload.profile.email);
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

  useEffect(() => {
    if (!loading && data?.profile && window.location.hash === '#ganti-password') {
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
  }, [loading, data]);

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
    if (!data?.profile) return;
    setAccountName(data.profile.nama_lengkap);
    setEmail(data.profile.email);
    setPhone(data.profile.no_telp);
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

    setSavingProfile(true);
    try {
      const response = await fetch('/api/peserta/profile', {
        method: 'PATCH',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ accountName: trimmedAccountName, email, phone }),
      });
      const json = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(typeof json.message === 'string' ? json.message : 'Profil peserta gagal diperbarui.');
      }
      const cached = getCachedUser<{
        id: string;
        name: string;
        email: string | null;
        role: 'peserta' | 'staff_presensi';
        password_changed?: boolean;
      }>();
      if (cached) {
        cacheUser({
          ...cached,
          name: typeof json.nama_lengkap === 'string' ? json.nama_lengkap : cached.name,
          email: typeof json.email === 'string' ? json.email : cached.email,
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
      setModalError(reasonErr instanceof Error ? reasonErr.message : 'Profil peserta gagal diperbarui.');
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
      const payloadBody = isUsingDefaultPassword
        ? { newPassword, confirmPassword }
        : { currentPassword, newPassword, confirmPassword };
      const response = await fetch('/api/peserta/profile/password', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payloadBody),
      });
      const json = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(typeof json.message === 'string' ? json.message : 'Password gagal diperbarui.');
      }
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPasswordModalOpen(false);
      setData((current) => (current
        ? { ...current, profile: { ...current.profile, password_changed: true } }
        : current));
      if (window.location.hash === '#ganti-password') {
        window.history.replaceState(null, '', window.location.pathname + window.location.search);
      }
      setFeedbackPopup({
        message: 'Password berhasil diperbarui',
        subtitle: 'Password baru akun Anda telah disimpan. Sesi perangkat lain juga telah diamankan.',
        resource: 'password',
      });
      const cached = getCachedUser();
      if (cached) {
        cacheUser({ ...cached, password_changed: true });
      }
      clearPasswordReminderDismissed();
      window.dispatchEvent(new CustomEvent('sigma:participant-password-changed'));
      window.dispatchEvent(new CustomEvent('sigma:notifications-refresh'));
    } catch (reasonErr) {
      setModalError(reasonErr instanceof Error ? reasonErr.message : 'Password gagal diperbarui.');
    } finally {
      setSavingPassword(false);
    }
  }

  const profile = data?.profile;
  const isInitialLoading = loading && !profile;
  const isUsingDefaultPassword = profile?.password_changed === false;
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
  const shiftSummary = data?.activeShift
    ? `${data.activeShift.nama_shift} · ${data.activeShift.start_shift.slice(0, 5)}–${data.activeShift.end_shift.slice(0, 5)}`
    : '-';

  return (
    <UsersPageShell
      role="peserta"
      eyebrow="PESERTA"
      title="Profil Peserta"
      description="Informasi akun, penempatan, dan penggantian password peserta."
    >
      <div className={styles.page}>
        <section className={styles.intro}>
          <div className={styles.introCopy}>
            <h1 className={styles.introTitle}>Profil Saya</h1>
          </div>
          {profile && (
            <span
              className={`${styles.statusPill} ${
                profile.placement_status === 'Aktif' ? styles.statusActive : styles.statusMuted
              }`}
            >
              <svg
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <circle cx="12" cy="12" r="9" />
                <path d="m8.8 12.2 2.2 2.2 4.3-4.6" />
              </svg>
              {profile.jenis_prakerin} · {profile.placement_status}
            </span>
          )}
        </section>

        <section className={styles.metrics} aria-label="Ringkasan penempatan">
          {isInitialLoading ? (
            [0, 1, 2].map((index) => (
              <div key={index} className={styles.metric} aria-hidden="true">
                <span className={`${styles.skeleton} ${styles.skeletonIcon}`} />
                <div className={styles.metricBody}>
                  <span className={`${styles.skeleton} ${styles.skeletonLabel}`} />
                  <span className={`${styles.skeleton} ${styles.skeletonValue}`} />
                </div>
              </div>
            ))
          ) : (
            <>
              <article className={styles.metric}>
                <span className={`${styles.metricIcon} ${styles.toneTeal}`} aria-hidden="true">
                  <svg
                    width="20"
                    height="20"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.9"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M3 9 12 4l9 5-9 5-9-5Z" />
                    <path d="M6 11v5c0 1.7 2.7 3 6 3s6-1.3 6-3v-5" />
                  </svg>
                </span>
                <div className={styles.metricBody}>
                  <span className={styles.metricLabel}>{profile?.jenis_institut_pendidikan ?? 'Institut'}</span>
                  <strong className={styles.metricValue}>{profile?.nama_institut_pendidikan ?? '-'}</strong>
                </div>
              </article>

              <article className={styles.metric}>
                <span className={`${styles.metricIcon} ${styles.toneGold}`} aria-hidden="true">
                  <svg
                    width="20"
                    height="20"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.9"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <rect x="3" y="5" width="18" height="16" rx="2" />
                    <line x1="16" y1="3" x2="16" y2="7" />
                    <line x1="8" y1="3" x2="8" y2="7" />
                    <line x1="3" y1="10" x2="21" y2="10" />
                  </svg>
                </span>
                <div className={styles.metricBody}>
                  <span className={styles.metricLabel}>Periode penempatan</span>
                  <strong className={styles.metricValue}>
                    {profile ? `${formatDate(profile.mulai_prakerin)} – ${formatDate(profile.selesai_prakerin)}` : '-'}
                  </strong>
                </div>
              </article>

              <article className={styles.metric}>
                <span className={`${styles.metricIcon} ${styles.toneNavy}`} aria-hidden="true">
                  <svg
                    width="20"
                    height="20"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.9"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <circle cx="12" cy="12" r="9" />
                    <polyline points="12 7 12 12 15 14" />
                  </svg>
                </span>
                <div className={styles.metricBody}>
                  <span className={styles.metricLabel}>Shift aktif</span>
                  <strong className={styles.metricValue}>{shiftSummary}</strong>
                </div>
              </article>
            </>
          )}
        </section>

        {error && (
          <p className={styles.feedbackError} role="alert">
            {error}
          </p>
        )}

        <section className={styles.card} aria-labelledby="profile-detail-heading">
          <div className={styles.cardHeading}>
            <h2 id="profile-detail-heading" className={styles.cardTitle}>
              Detail &amp; Kontak
            </h2>

            {profile && (
              <div className={styles.headerActions}>
                <button type="button" className={styles.primaryButton} onClick={openContactModal}>
                  <svg
                    width="15"
                    height="15"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M12 20h9" />
                    <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
                  </svg>
                  Ubah Profil
                </button>
                <button type="button" className={styles.secondaryButton} onClick={openPasswordModal}>
                  <svg
                    width="15"
                    height="15"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <rect x="4" y="11" width="16" height="9" rx="2" />
                    <path d="M8 11V7a4 4 0 0 1 8 0v4" />
                  </svg>
                  Ganti Password
                </button>
              </div>
            )}
          </div>

          {isInitialLoading ? (
            <div className={styles.skeletonStack} aria-busy="true" aria-label="Memuat detail profil">
              <div className={styles.detailList}>
                {[0, 1, 2, 3].map((index) => (
                  <div key={index} className={styles.detailRow} aria-hidden="true">
                    <span className={`${styles.skeleton} ${styles.skeletonDetailIcon}`} />
                    <div className={styles.detailBody}>
                      <span className={`${styles.skeleton} ${styles.skeletonLabel}`} />
                      <span className={`${styles.skeleton} ${styles.skeletonValue}`} />
                    </div>
                  </div>
                ))}
              </div>
              <div className={`${styles.skeleton} ${styles.skeletonStrip}`} aria-hidden="true" />
            </div>
          ) : profile ? (
            <>
              <div className={styles.detailList}>
                <div className={styles.detailRow}>
                  <span className={styles.detailIcon} aria-hidden="true">
                    <svg
                      width="18"
                      height="18"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.9"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <circle cx="12" cy="8" r="4" />
                      <path d="M5 20a7 7 0 0 1 14 0" />
                    </svg>
                  </span>
                  <div className={styles.detailBody}>
                    <small>Nama akun</small>
                    <strong>{profile.nama_lengkap}</strong>
                  </div>
                </div>

                <div className={styles.detailRow}>
                  <span className={styles.detailIcon} aria-hidden="true">
                    <svg
                      width="18"
                      height="18"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.9"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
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
                    <svg
                      width="18"
                      height="18"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.9"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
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
                    <svg
                      width="18"
                      height="18"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.9"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8 9.9a16 16 0 0 0 6.1 6.1l1.3-1.3a2 2 0 0 1 2.1-.5c.9.3 1.8.6 2.8.7A2 2 0 0 1 22 16.9z" />
                    </svg>
                  </span>
                  <div className={styles.detailBody}>
                    <small>Nomor telepon aktif</small>
                    <strong>{profile.no_telp}</strong>
                  </div>
                </div>
              </div>

              <div
                className={`${styles.securityStrip} ${
                  isUsingDefaultPassword ? styles.securityStripWarning : styles.securityStripSafe
                }`}
              >
                <span className={styles.securityDot} aria-hidden="true" />
                <span>
                  {isUsingDefaultPassword
                    ? 'Password masih menggunakan bawaan sistem. Segera perbarui melalui tombol Ganti Password.'
                    : 'Password pribadi sudah diperbarui dari bawaan sistem.'}
                </span>
              </div>
            </>
          ) : (
            <p className={styles.emptyState}>Data profil belum tersedia.</p>
          )}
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
              aria-labelledby="participant-contact-modal-title"
            >
              <div className="staff-participant-modal-heading">
                <div>
                  <span className="admin-kicker">UBAH PROFIL</span>
                  <h2 id="participant-contact-modal-title">Ubah profil peserta</h2>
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
                      Nomor telepon aktif<span className="staff-required-mark" aria-hidden="true">*</span>
                    </span>
                    <input
                      type="tel"
                      required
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
              aria-labelledby="participant-password-modal-title"
            >
              <div className="staff-participant-modal-heading">
                <div>
                  <span className="admin-kicker">KEAMANAN AKUN</span>
                  <h2 id="participant-password-modal-title">Ganti password akun</h2>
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
                    <p>
                      {isUsingDefaultPassword
                        ? 'Anda masih menggunakan password default. Buat password baru minimal 8 karakter dengan kombinasi angka dan simbol.'
                        : 'Masukkan password saat ini, lalu buat password baru minimal 8 karakter dengan kombinasi angka dan simbol.'}
                    </p>
                  </aside>

                  {!isUsingDefaultPassword && (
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
                  )}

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
