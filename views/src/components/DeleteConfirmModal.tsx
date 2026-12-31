import { useEffect, useId, useRef, type ReactNode } from 'react';
import { useModalGsap } from '../utils/useModalGsap';
import styles from '../styles/components-reusable/DeleteConfirmModal.module.css';

export type DeleteConfirmModalProps = {
  open: boolean;
  kicker?: string;
  title: string;
  description: ReactNode;
  confirmLabel: string;
  confirmingLabel?: string;
  cancelLabel?: string;
  busy?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
};

export default function DeleteConfirmModal({
  open,
  kicker = 'KONFIRMASI TINDAKAN',
  title,
  description,
  confirmLabel,
  confirmingLabel = 'Menghapus...',
  cancelLabel = 'Batal',
  busy = false,
  onCancel,
  onConfirm,
}: DeleteConfirmModalProps) {
  const titleId = useId();
  const descId = useId();
  const backdropRef = useRef<HTMLDivElement | null>(null);
  const dialogRef = useRef<HTMLElement | null>(null);

  useModalGsap({
    active: open,
    backdropRef,
    dialogRef,
    dialogDuration: 0.3,
    backdropDuration: 0.2,
    animateItems: false,
  });

  useEffect(() => {
    if (!open) return undefined;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !busy) {
        onCancel();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [busy, onCancel, open]);

  if (!open) return null;

  return (
    <div
      ref={backdropRef}
      className={styles.backdrop}
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !busy) onCancel();
      }}
    >
      <section
        ref={dialogRef}
        className={styles.modal}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descId}
      >
        <div className={styles.icon} aria-hidden="true">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M12 3 2.8 20h18.4L12 3Z" />
            <path d="M12 9v4m0 4h.01" />
          </svg>
        </div>

        <div className={styles.content}>
          <span className={styles.kicker}>{kicker}</span>
          <h2 id={titleId}>{title}</h2>
          <p id={descId}>{description}</p>
        </div>

        <div className={styles.actions}>
          <button
            className={styles.cancel}
            type="button"
            disabled={busy}
            onClick={onCancel}
          >
            {cancelLabel}
          </button>
          <button
            className={styles.confirm}
            type="button"
            disabled={busy}
            onClick={onConfirm}
          >
            {busy ? confirmingLabel : confirmLabel}
          </button>
        </div>
      </section>
    </div>
  );
}
