import { useEffect } from 'react';
import styles from '../styles/components-reusable/PasswordReminderModal.module.css';

type PasswordReminderModalProps = {
  open: boolean;
  onDismiss: () => void;
  onChangePassword: () => void;
};

/** Floating security reminder modal displayed to Peserta who have not changed their default password. */
export default function PasswordReminderModal({
  open,
  onDismiss,
  onChangePassword,
}: PasswordReminderModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onDismiss();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onDismiss]);

  if (!open) return null;

  return (
    <div
      className={styles.backdrop}
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          onDismiss();
        }
      }}
    >
      <section
        className={styles.modal}
        role="dialog"
        aria-modal="true"
        aria-labelledby="password-reminder-title"
        aria-describedby="password-reminder-description"
      >
        <div className={styles.iconWrap} aria-hidden="true">
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M12 3 2.8 20h18.4L12 3Z" />
            <path d="M12 9v4m0 4h.01" />
          </svg>
        </div>

        <div className={styles.content}>
          <span className={styles.kicker}>PERINGATAN KEAMANAN AKUN</span>
          <h2 id="password-reminder-title">Ganti password akun</h2>
          <p id="password-reminder-description">
            Anda belum mengganti password! silahkan ganti password untuk keamanan akun anda.
          </p>
        </div>

        <div className={styles.actions}>
          <button type="button" className={styles.secondaryButton} onClick={onDismiss}>
            Nanti saja
          </button>
          <button type="button" className={styles.primaryButton} onClick={onChangePassword}>
            Ganti password
          </button>
        </div>
      </section>
    </div>
  );
}
