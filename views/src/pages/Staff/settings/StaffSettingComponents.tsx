import type { FormEvent } from 'react';
import BlueScrollArea from '../../../components/BlueScrollArea';
import type { StaffProfile } from '../../../api/staffSettings';
import styles from '../../../styles/ProfilePage.module.css';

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

export function StaffProfileCard({
  profile,
  loading,
  onOpenContactModal,
  onOpenPasswordModal,
}: {
  profile: StaffProfile | null;
  loading: boolean;
  onOpenContactModal: () => void;
  onOpenPasswordModal: () => void;
}) {
  const isInitialLoading = loading && !profile;

  return (
    <section className={styles.card} aria-labelledby="staff-profile-detail-heading" data-gsap-detail-card>
      <div className={styles.cardHeading}>
        <h2 id="staff-profile-detail-heading" className={styles.cardTitle}>
          Detail &amp; Kontak
        </h2>

        {profile && (
          <div className={styles.headerActions}>
            <button type="button" className={styles.primaryButton} onClick={onOpenContactModal}>
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M12 20h9" />
                <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
              </svg>
              Ubah Profil
            </button>
            <button type="button" className={styles.secondaryButton} onClick={onOpenPasswordModal}>
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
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
            <div className={styles.detailRow} data-gsap-detail-row>
              <span className={styles.detailIcon} aria-hidden="true">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="12" cy="8" r="4" />
                  <path d="M5 20a7 7 0 0 1 14 0" />
                </svg>
              </span>
              <div className={styles.detailBody}>
                <small>Nama akun</small>
                <strong>{profile.account_name}</strong>
              </div>
            </div>

            <div className={styles.detailRow} data-gsap-detail-row>
              <span className={styles.detailIcon} aria-hidden="true">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="12" cy="12" r="4" />
                  <path d="M16 12v1.5a2.5 2.5 0 0 0 5 0V12a9 9 0 1 0-4 7.5" />
                </svg>
              </span>
              <div className={styles.detailBody}>
                <small>Username</small>
                <strong>{profile.user_name}</strong>
              </div>
            </div>

            <div className={styles.detailRow} data-gsap-detail-row>
              <span className={styles.detailIcon} aria-hidden="true">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="3" y="5" width="18" height="14" rx="2" />
                  <polyline points="3 7 12 13 21 7" />
                </svg>
              </span>
              <div className={styles.detailBody}>
                <small>Email</small>
                <strong>{profile.email}</strong>
              </div>
            </div>

            <div className={styles.detailRow} data-gsap-detail-row>
              <span className={styles.detailIcon} aria-hidden="true">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8 9.9a16 16 0 0 0 6.1 6.1l1.3-1.3a2 2 0 0 1 2.1-.5c.9.3 1.8.6 2.8.7A2 2 0 0 1 22 16.9z" />
                </svg>
              </span>
              <div className={styles.detailBody}>
                <small>Nomor telepon aktif</small>
                <strong>{profile.no_telp || '-'}</strong>
              </div>
            </div>
          </div>

          <div className={`${styles.securityStrip} ${styles.securityStripSafe}`} data-gsap-security-strip>
            <span className={styles.securityDot} aria-hidden="true" />
            <span>Keamanan akun aktif. Perbarui kata sandi secara berkala melalui tombol Ganti Password.</span>
          </div>
        </>
      ) : (
        <p className={styles.emptyState}>Data profil belum tersedia.</p>
      )}
    </section>
  );
}

export function StaffContactModal({
  accountName,
  email,
  phone,
  modalError,
  savingProfile,
  onAccountNameChange,
  onEmailChange,
  onPhoneChange,
  onClose,
  onSubmit,
}: {
  accountName: string;
  email: string;
  phone: string;
  modalError: string;
  savingProfile: boolean;
  onAccountNameChange: (value: string) => void;
  onEmailChange: (value: string) => void;
  onPhoneChange: (value: string) => void;
  onClose: () => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}) {
  return (
    <div
      className="user-create-modal-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !savingProfile) onClose();
      }}
    >
      <BlueScrollArea className="staff-participant-modal-scroll">
        <section className="user-create-modal" role="dialog" aria-modal="true" aria-labelledby="staff-contact-modal-title">
          <div className="staff-participant-modal-heading">
            <div>
              <span className="admin-kicker">UBAH PROFILE</span>
              <h2 id="staff-contact-modal-title">Ubah profile staff</h2>
            </div>
            <button type="button" onClick={() => { if (!savingProfile) onClose(); }} aria-label="Tutup">×</button>
          </div>

          <form className="user-form staff-participant-form staff-institution-form" onSubmit={onSubmit}>
            <div>
              <aside className="staff-participant-note" role="note">
                <span className="staff-participant-note-mark" aria-hidden="true">i</span>
                <p>Pastikan nama akun, email, dan nomor telepon aktif sesuai data yang digunakan.</p>
              </aside>

              <label>
                <span className="staff-form-label-row">Nama akun<span className="staff-required-mark" aria-hidden="true">*</span></span>
                <input type="text" required minLength={2} maxLength={150} value={accountName} onChange={(event) => onAccountNameChange(event.target.value)} placeholder="Masukkan nama akun" />
              </label>

              <label>
                <span className="staff-form-label-row">Email<span className="staff-required-mark" aria-hidden="true">*</span></span>
                <input type="email" required maxLength={254} value={email} onChange={(event) => onEmailChange(event.target.value)} placeholder="nama@contoh.com" />
              </label>

              <label>
                <span className="staff-form-label-row">Nomor telepon aktif (opsional)</span>
                <input type="tel" value={phone} onChange={(event) => onPhoneChange(event.target.value)} placeholder="081234567890 atau +6281234567890" />
              </label>

              {modalError && <p className="dashboard-stats-note" role="alert" style={{ margin: 0 }}>{modalError}</p>}
            </div>

            <div className="staff-participant-form-actions">
              <button className="secondary-action" type="button" disabled={savingProfile} onClick={onClose}>Batal</button>
              <button className="primary-action" type="submit" disabled={savingProfile}>{savingProfile ? 'Menyimpan...' : 'Simpan Perubahan'}</button>
            </div>
          </form>
        </section>
      </BlueScrollArea>
    </div>
  );
}

export function StaffPasswordModal({
  currentPassword,
  newPassword,
  confirmPassword,
  showCurrent,
  showNew,
  showConfirm,
  hasNewPasswordInput,
  isNewPasswordStrong,
  newPasswordIndicatorText,
  hasConfirmInput,
  hasPasswordMismatch,
  hasPasswordMatch,
  modalError,
  savingPassword,
  onCurrentPasswordChange,
  onNewPasswordChange,
  onConfirmPasswordChange,
  onToggleShowCurrent,
  onToggleShowNew,
  onToggleShowConfirm,
  onClose,
  onSubmit,
}: {
  currentPassword: string;
  newPassword: string;
  confirmPassword: string;
  showCurrent: boolean;
  showNew: boolean;
  showConfirm: boolean;
  hasNewPasswordInput: boolean;
  isNewPasswordStrong: boolean;
  newPasswordIndicatorText: string;
  hasConfirmInput: boolean;
  hasPasswordMismatch: boolean;
  hasPasswordMatch: boolean;
  modalError: string;
  savingPassword: boolean;
  onCurrentPasswordChange: (value: string) => void;
  onNewPasswordChange: (value: string) => void;
  onConfirmPasswordChange: (value: string) => void;
  onToggleShowCurrent: () => void;
  onToggleShowNew: () => void;
  onToggleShowConfirm: () => void;
  onClose: () => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}) {
  return (
    <div
      className="user-create-modal-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !savingPassword) onClose();
      }}
    >
      <BlueScrollArea className="staff-participant-modal-scroll">
        <section className="user-create-modal" role="dialog" aria-modal="true" aria-labelledby="staff-password-modal-title">
          <div className="staff-participant-modal-heading">
            <div>
              <span className="admin-kicker">KEAMANAN AKUN</span>
              <h2 id="staff-password-modal-title">Ganti password akun</h2>
            </div>
            <button type="button" onClick={() => { if (!savingPassword) onClose(); }} aria-label="Tutup">×</button>
          </div>

          <form className="user-form staff-participant-form staff-institution-form" onSubmit={onSubmit}>
            <div>
              <aside className="staff-participant-note" role="note">
                <span className="staff-participant-note-mark" aria-hidden="true">i</span>
                <p>Masukkan password saat ini, lalu buat password baru minimal 8 karakter dengan kombinasi angka dan simbol.</p>
              </aside>

              <label>
                <span className="staff-form-label-row">Password saat ini<span className="staff-required-mark" aria-hidden="true">*</span></span>
                <div className={styles.passwordField}>
                  <input type={showCurrent ? 'text' : 'password'} className={styles.passwordInput} autoComplete="current-password" required value={currentPassword} onChange={(event) => onCurrentPasswordChange(event.target.value)} placeholder="Masukkan password saat ini" />
                  <button type="button" className={styles.eyeButton} onClick={onToggleShowCurrent} aria-label={showCurrent ? 'Sembunyikan password saat ini' : 'Lihat password saat ini'} title={showCurrent ? 'Sembunyikan password' : 'Lihat password'} aria-pressed={showCurrent}>
                    <EyeIcon visible={showCurrent} />
                  </button>
                </div>
              </label>

              <label>
                <span className="staff-form-label-row">Password baru<span className="staff-required-mark" aria-hidden="true">*</span></span>
                <div className={styles.passwordField}>
                  <input type={showNew ? 'text' : 'password'} className={`${styles.passwordInput} ${hasNewPasswordInput ? (isNewPasswordStrong ? styles.inputMatch : styles.inputMismatch) : ''}`} autoComplete="new-password" required minLength={8} maxLength={128} value={newPassword} onChange={(event) => onNewPasswordChange(event.target.value)} placeholder="Minimal 8 karakter, angka & simbol" />
                  <button type="button" className={styles.eyeButton} onClick={onToggleShowNew} aria-label={showNew ? 'Sembunyikan password baru' : 'Lihat password baru'} title={showNew ? 'Sembunyikan password' : 'Lihat password'} aria-pressed={showNew}>
                    <EyeIcon visible={showNew} />
                  </button>
                </div>
                <small className={`${styles.fieldStatusText} ${!hasNewPasswordInput ? styles.fieldStatusMuted : (isNewPasswordStrong ? styles.fieldStatusSuccess : styles.fieldStatusError)}`} role={hasNewPasswordInput ? 'status' : undefined} aria-live={hasNewPasswordInput ? 'polite' : undefined}>
                  {newPasswordIndicatorText}
                </small>
              </label>

              <label>
                <span className="staff-form-label-row">Konfirmasi password baru<span className="staff-required-mark" aria-hidden="true">*</span></span>
                <div className={styles.passwordField}>
                  <input type={showConfirm ? 'text' : 'password'} className={`${styles.passwordInput} ${hasPasswordMismatch ? styles.inputMismatch : (hasPasswordMatch ? styles.inputMatch : '')}`} autoComplete="new-password" required minLength={8} maxLength={128} aria-invalid={hasPasswordMismatch} value={confirmPassword} onChange={(event) => onConfirmPasswordChange(event.target.value)} placeholder="Ulangi password baru" />
                  <button type="button" className={styles.eyeButton} onClick={onToggleShowConfirm} aria-label={showConfirm ? 'Sembunyikan konfirmasi password baru' : 'Lihat konfirmasi password baru'} title={showConfirm ? 'Sembunyikan password' : 'Lihat password'} aria-pressed={showConfirm}>
                    <EyeIcon visible={showConfirm} />
                  </button>
                </div>
                {hasConfirmInput && (
                  <small className={`${styles.fieldStatusText} ${hasPasswordMismatch ? styles.fieldStatusError : styles.fieldStatusSuccess}`} role="status" aria-live="polite">
                    {hasPasswordMismatch ? 'Konfirmasi password belum sesuai dengan password baru' : 'Konfirmasi password sudah sesuai'}
                  </small>
                )}
              </label>

              {modalError && !hasPasswordMismatch && <p className="dashboard-stats-note" role="alert" style={{ margin: 0 }}>{modalError}</p>}
            </div>

            <div className="staff-participant-form-actions">
              <button className="primary-action" type="submit" disabled={savingPassword}>{savingPassword ? 'Menyimpan...' : 'Simpan password'}</button>
            </div>
          </form>
        </section>
      </BlueScrollArea>
    </div>
  );
}
