import { useCallback, useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import gsap from 'gsap';
import UsersPageShell from '../../../components/usersPageShell';
import LocationFeedback from '../../../components/LocationFeedback';
import { cacheUser, clearPasswordReminderDismissed, getCachedUser } from '../../../api/authSession';
import {
  changePesertaPassword,
  fetchPesertaProfile,
  updatePesertaProfile,
  type ProfilePayload,
} from '../../../api/pesertaProfile';
import styles from '../../../styles/ProfilePage.module.css';
import {
  ProfileContactModal,
  ProfileDetailCard,
  ProfileMetricsRow,
  ProfilePasswordModal,
} from './ProfileComponents';

const PROFILE_ANIMATION_DURATION = 0.55;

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

  const pageRef = useRef<HTMLDivElement>(null);
  const hasPlayedEntranceRef = useRef(false);

  const loadProfile = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const payload = await fetchPesertaProfile();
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
      const json = await updatePesertaProfile({ accountName: trimmedAccountName, email, phone });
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

  const profile = data?.profile;
  const isInitialLoading = loading && !profile;
  const hasInitialContent = !isInitialLoading;
  const isUsingDefaultPassword = profile?.password_changed === false;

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
      await changePesertaPassword(payloadBody);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPasswordModalOpen(false);
      setData((current) => (current ? { ...current, profile: { ...current.profile, password_changed: true } } : current));
      if (window.location.hash === '#ganti-password') {
        window.history.replaceState(null, '', window.location.pathname + window.location.search);
      }
      setFeedbackPopup({
        message: 'Password berhasil diperbarui',
        subtitle: 'Password baru akun Anda telah disimpan. Sesi perangkat lain juga telah diamankan.',
        resource: 'password',
      });
      const cached = getCachedUser();
      if (cached) cacheUser({ ...cached, password_changed: true });
      clearPasswordReminderDismissed();
      window.dispatchEvent(new CustomEvent('sigma:participant-password-changed'));
      window.dispatchEvent(new CustomEvent('sigma:notifications-refresh'));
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
  const shiftSummary = data?.activeShift
    ? `${data.activeShift.nama_shift} · ${data.activeShift.start_shift.slice(0, 5)}–${data.activeShift.end_shift.slice(0, 5)}`
    : '-';

  // GSAP Option 1 — Quiet Hierarchical Cascade on initial page mount
  useLayoutEffect(() => {
    const root = pageRef.current;
    if (!root || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;

    const ctx = gsap.context(() => {
      const introEl = root.querySelector<HTMLElement>('[data-gsap-intro]');
      if (introEl) {
        gsap.fromTo(introEl, { opacity: 0, y: 10 }, { opacity: 1, y: 0, duration: PROFILE_ANIMATION_DURATION, ease: 'power3.out', clearProps: 'transform,opacity' });
      }
    }, root);

    return () => ctx.revert();
  }, []);

  useLayoutEffect(() => {
    const root = pageRef.current;
    if (!root || !hasInitialContent || hasPlayedEntranceRef.current) return undefined;

    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      hasPlayedEntranceRef.current = true;
      return undefined;
    }

    const ctx = gsap.context(() => {
      const statusPillEl = root.querySelector<HTMLElement>('[data-gsap-status-pill]');
      const metricEls = root.querySelectorAll<HTMLElement>('[data-gsap-metric]');
      const detailCardEl = root.querySelector<HTMLElement>('[data-gsap-detail-card]');
      const detailRows = root.querySelectorAll<HTMLElement>('[data-gsap-detail-row]');
      const securityStripEl = root.querySelector<HTMLElement>('[data-gsap-security-strip]');

      const tl = gsap.timeline({
        defaults: { duration: PROFILE_ANIMATION_DURATION, ease: 'power3.out' },
        onComplete: () => {
          hasPlayedEntranceRef.current = true;
        },
      });

      if (statusPillEl) tl.fromTo(statusPillEl, { opacity: 0, y: 10 }, { opacity: 1, y: 0, clearProps: 'transform,opacity' }, 0);
      if (metricEls.length > 0) tl.fromTo(metricEls, { opacity: 0, y: 14 }, { opacity: 1, y: 0, stagger: 0.06, clearProps: 'transform,opacity' }, 0.06);
      if (detailCardEl) tl.fromTo(detailCardEl, { opacity: 0, y: 16 }, { opacity: 1, y: 0, clearProps: 'transform,opacity' }, 0.14);
      if (detailRows.length > 0) tl.fromTo(detailRows, { opacity: 0, y: 10 }, { opacity: 1, y: 0, stagger: 0.045, clearProps: 'transform,opacity' }, 0.2);
      if (securityStripEl) tl.fromTo(securityStripEl, { opacity: 0, y: 10 }, { opacity: 1, y: 0, clearProps: 'transform,opacity' }, 0.26);
    }, root);

    return () => ctx.revert();
  }, [hasInitialContent]);

  return (
    <UsersPageShell
      role="peserta"
      eyebrow="PESERTA"
      title="Profil Peserta"
      description="Informasi akun, penempatan, dan penggantian password peserta."
    >
      <div ref={pageRef} className={styles.page}>
        <section className={styles.intro}>
          <div className={styles.introCopy} data-gsap-intro>
            <h1 className={styles.introTitle}>Profil Saya</h1>
          </div>
          {profile && (
            <span
              className={`${styles.statusPill} ${
                profile.placement_status === 'Aktif' ? styles.statusActive : styles.statusMuted
              }`}
              data-gsap-status-pill
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <circle cx="12" cy="12" r="9" />
                <path d="m8.8 12.2 2.2 2.2 4.3-4.6" />
              </svg>
              {profile.jenis_prakerin} · {profile.placement_status}
            </span>
          )}
        </section>

        <ProfileMetricsRow isInitialLoading={isInitialLoading} profile={profile} shiftSummary={shiftSummary} />

        {error && <p className={styles.feedbackError} role="alert">{error}</p>}

        <ProfileDetailCard
          isInitialLoading={isInitialLoading}
          profile={profile}
          isUsingDefaultPassword={isUsingDefaultPassword}
          onOpenContactModal={openContactModal}
          onOpenPasswordModal={openPasswordModal}
        />
      </div>

      {contactModalOpen && profile && (
        <ProfileContactModal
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
        <ProfilePasswordModal
          isUsingDefaultPassword={isUsingDefaultPassword}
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
