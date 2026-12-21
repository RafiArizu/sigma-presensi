import { useEffect, useRef } from 'react';
import styles from '../styles/components-reusable/LocationFeedback.module.css';

type LocationFeedbackResource =
  | 'location'
  | 'shift'
  | 'participant'
  | 'user'
  | 'institution'
  | 'governance'
  | 'leave'
  | 'password'
  | 'evaluation'
  | 'profile';

type LocationFeedbackProps = {
  message: string;
  subtitle?: string;
  variant?: 'success' | 'danger';
  resource?: LocationFeedbackResource;
  onClose: () => void;
};

function getResourceLabel(resource: LocationFeedbackResource): string {
  if (resource === 'shift') return 'SHIFT';
  if (resource === 'participant') return 'PESERTA';
  if (resource === 'user') return 'PENGGUNA';
  if (resource === 'institution') return 'INSTITUT';
  if (resource === 'governance') return 'DATA';
  if (resource === 'leave') return 'PENGAJUAN IZIN';
  if (resource === 'password') return 'PASSWORD';
  if (resource === 'evaluation') return 'PENILAIAN';
  if (resource === 'profile') return 'PROFIL';
  return 'LOKASI';
}

function getDefaultSubtitle(resource: LocationFeedbackResource, label: string, variant: 'success' | 'danger'): string {
  if (variant === 'danger' && resource === 'participant') return 'Akun peserta berhasil di hapus';
  if (variant === 'danger' && resource === 'leave') return 'Keputusan penolakan pengajuan izin telah tersimpan pada sistem SIGMA.';
  if (variant === 'danger') return `Data ${label.toLowerCase()} sudah dihapus dari daftar aktif SIGMA.`;
  if (resource === 'participant') return 'Data peserta dan akun sudah tersimpan pada sistem SIGMA.';
  if (resource === 'user') return 'Data akun pengguna sudah tersimpan pada sistem SIGMA.';
  if (resource === 'leave') return 'Pembaruan keputusan pengajuan izin sudah tersimpan pada sistem SIGMA.';
  if (resource === 'password') return 'Password baru akun Anda sudah disimpan pada sistem SIGMA.';
  if (resource === 'evaluation') return 'Data penilaian peserta telah tersimpan pada sistem SIGMA.';
  if (resource === 'profile') return 'Data profil dan kontak akun Anda telah tersimpan pada sistem SIGMA.';
  return `Perubahan ${label.toLowerCase()} sudah tersimpan pada sistem SIGMA.`;
}

export default function LocationFeedback({
  message,
  subtitle,
  variant = 'success',
  resource = 'location',
  onClose,
}: LocationFeedbackProps) {
  const label = getResourceLabel(resource);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onCloseRef.current();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  const bodyText = subtitle ?? getDefaultSubtitle(resource, label, variant);

  return (
    <div
      className={styles.backdrop}
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section className={styles.modal} role="status" aria-live="polite" aria-labelledby="feedback-title">
        <div className={`${styles.icon} ${variant === 'danger' ? styles.dangerIcon : ''}`} aria-hidden="true">
          {variant === 'danger' && resource === 'leave' ? (
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          ) : (
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="m5 12 4.2 4.2L19 6.5" />
            </svg>
          )}
        </div>
        <div className={styles.content}>
          <span className={styles.kicker}>{variant === 'danger' ? `TINDAKAN ${label}` : `PEMBARUAN ${label}`}</span>
          <h2 id="feedback-title">{message}</h2>
          <p>{bodyText}</p>
        </div>
        <button className={styles.close} type="button" aria-label="Tutup notifikasi" onClick={onClose}>
          x
        </button>
      </section>
    </div>
  );
}
