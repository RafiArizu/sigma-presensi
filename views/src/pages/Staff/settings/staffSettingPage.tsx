import { useCallback, useEffect, useState, type FormEvent } from 'react';
import UsersPageShell from '../../../components/usersPageShell';
import LocationFeedback from '../../../components/LocationFeedback';
import { cacheUser, getCachedUser } from '../../../api/authSession';
import {
  changeStaffPassword,
  fetchStaffProfile,
  updateStaffProfile,
  type StaffProfile,
} from '../../../api/staffSettings';
import styles from '../../../styles/ProfilePage.module.css';
import { StaffContactModal, StaffPasswordModal, StaffProfileCard } from './StaffSettingComponents';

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
      const nextProfile = await fetchStaffProfile();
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
      const updatedProfile = await updateStaffProfile({
        accountName: trimmedAccountName,
        email: trimmedEmail,
        phone: phone.trim(),
      });
      const cached = getCachedUser<{
        id: string;
        name: string;
        email: string | null;
        role: 'peserta' | 'staff_presensi';
        password_changed?: boolean;
      }>();
      if (cached && updatedProfile) {
        cacheUser({ ...cached, name: updatedProfile.account_name, email: updatedProfile.email });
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
      await changeStaffPassword({ currentPassword, newPassword, confirmPassword });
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

        <StaffProfileCard
          profile={profile}
          loading={loading}
          onOpenContactModal={openContactModal}
          onOpenPasswordModal={openPasswordModal}
        />
      </div>

      {contactModalOpen && profile && (
        <StaffContactModal
          accountName={accountName}
          email={email}
          phone={phone}
          modalError={modalError}
          savingProfile={savingProfile}
          onAccountNameChange={setAccountName}
          onEmailChange={setEmail}
          onPhoneChange={setPhone}
          onClose={() => setContactModalOpen(false)}
          onSubmit={saveProfile}
        />
      )}

      {passwordModalOpen && profile && (
        <StaffPasswordModal
          currentPassword={currentPassword}
          newPassword={newPassword}
          confirmPassword={confirmPassword}
          showCurrent={showCurrent}
          showNew={showNew}
          showConfirm={showConfirm}
          hasNewPasswordInput={hasNewPasswordInput}
          isNewPasswordStrong={isNewPasswordStrong}
          newPasswordIndicatorText={newPasswordIndicatorText}
          hasConfirmInput={hasConfirmInput}
          hasPasswordMismatch={hasPasswordMismatch}
          hasPasswordMatch={hasPasswordMatch}
          modalError={modalError}
          savingPassword={savingPassword}
          onCurrentPasswordChange={setCurrentPassword}
          onNewPasswordChange={(value) => {
            setNewPassword(value);
            setModalError('');
          }}
          onConfirmPasswordChange={(value) => {
            setConfirmPassword(value);
            setModalError('');
          }}
          onToggleShowCurrent={() => setShowCurrent((current) => !current)}
          onToggleShowNew={() => setShowNew((current) => !current)}
          onToggleShowConfirm={() => setShowConfirm((current) => !current)}
          onClose={() => setPasswordModalOpen(false)}
          onSubmit={savePassword}
        />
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
