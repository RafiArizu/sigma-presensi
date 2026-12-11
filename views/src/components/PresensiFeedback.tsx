import { useEffect, useRef } from 'react';
import styles from '../styles/components-styles/PresensiFeedback.module.css';

const FLASH_STORAGE_KEY = 'sigma_presensi_feedback_flash';

export type PresensiFeedbackNotice = {
  title?: string;
  kicker?: string;
  message: string;
  detail?: string;
};

type PresensiFeedbackProps = PresensiFeedbackNotice & {
  autoCloseMs?: number;
  onClose: () => void;
};

export function savePresensiFeedbackFlash(notice: PresensiFeedbackNotice): void {
  try {
    window.sessionStorage.setItem(FLASH_STORAGE_KEY, JSON.stringify(notice));
  } catch {
    // Ignore storage quota or private-browsing errors cleanly.
  }
}

export function consumePresensiFeedbackFlash(): PresensiFeedbackNotice | null {
  try {
    const raw = window.sessionStorage.getItem(FLASH_STORAGE_KEY);
    if (!raw) return null;
    window.sessionStorage.removeItem(FLASH_STORAGE_KEY);
    const parsed = JSON.parse(raw) as Partial<PresensiFeedbackNotice> | null;
    if (!parsed || typeof parsed.message !== 'string' || !parsed.message.trim()) {
      return null;
    }
    return {
      title: typeof parsed.title === 'string' && parsed.title.trim() ? parsed.title : 'Presensi Berhasil',
      kicker: typeof parsed.kicker === 'string' && parsed.kicker.trim() ? parsed.kicker : 'PRESENSI SELESAI',
      message: parsed.message,
      detail: typeof parsed.detail === 'string' && parsed.detail.trim() ? parsed.detail : undefined,
    };
  } catch {
    return null;
  }
}

export default function PresensiFeedback({
  title = 'Presensi Berhasil',
  kicker = 'PRESENSI SELESAI',
  message,
  detail,
  autoCloseMs = 4200,
  onClose,
}: PresensiFeedbackProps) {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    const timer = window.setTimeout(() => onCloseRef.current(), autoCloseMs);
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onCloseRef.current();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [autoCloseMs]);

  return (
    <div
      className={styles.backdrop}
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        className={styles.modal}
        role="status"
        aria-live="polite"
        aria-labelledby="presensi-feedback-title"
      >
        <div className={styles.icon} aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round">
            <path d="m5 12.2 4.3 4.3L19 6.8" />
          </svg>
        </div>

        <div className={styles.content}>
          <span className={styles.kicker}>{kicker}</span>
          <h2 id="presensi-feedback-title" className={styles.title}>{title}</h2>
          <p className={styles.message}>{message}</p>
          {detail && <p className={styles.detail}>{detail}</p>}
        </div>

        <button
          className={styles.closeButton}
          type="button"
          aria-label="Tutup notifikasi presensi"
          onClick={onClose}
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
            <path d="M18 6 6 18M6 6l12 12" />
          </svg>
        </button>
      </section>
    </div>
  );
}
