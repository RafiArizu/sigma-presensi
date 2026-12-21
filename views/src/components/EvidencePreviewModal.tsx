import { useEffect, useState } from 'react';
import styles from '../styles/components-reusable/EvidencePreview.module.css';

export type EvidencePreviewTarget = {
  kicker: string;
  title: string;
  subtitle?: string;
  url: string;
  mimeType?: string | null;
};

function CameraThumbIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 7h3l2-2h6l2 2h3a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2Z" />
      <circle cx="12" cy="13" r="3.1" />
    </svg>
  );
}

function EvidenceSlotCard({
  label,
  photoId,
  hasTimestamp,
  recordedByStaff,
  buttonLabel,
  emptyLabel,
  staffActionLabel,
  onOpenPhoto,
}: {
  label: string;
  photoId?: string | null;
  hasTimestamp: boolean;
  recordedByStaff?: boolean;
  buttonLabel: string;
  emptyLabel: string;
  staffActionLabel: string;
  onOpenPhoto: () => void;
}) {
  return (
    <div className={`${styles.evidenceCard} ${!photoId && recordedByStaff ? styles.evidenceCardStaff : ''}`}>
      <span className={styles.evidenceCardLabel}>{label}</span>
      {photoId ? (
        <button type="button" className={styles.evidenceButton} onClick={onOpenPhoto}>
          <CameraThumbIcon />
          <span>{buttonLabel}</span>
        </button>
      ) : recordedByStaff ? (
        <div className={styles.staffManualNote}>
          <span className={styles.staffManualBadge}>Dicatat oleh Staff Presensi</span>
          <span className={styles.staffManualHint}>{staffActionLabel}</span>
        </div>
      ) : hasTimestamp ? (
        <span className={styles.emptyLabel}>Foto bukti tidak tersedia (masa retensi berakhir).</span>
      ) : (
        <span className={styles.emptyLabel}>{emptyLabel}</span>
      )}
    </div>
  );
}

export function AttendanceEvidenceCards({
  checkInPhotoId,
  checkOutPhotoId,
  checkInAt,
  checkOutAt,
  checkInByStaff,
  checkOutByStaff,
  participantName,
  dateLabel,
  compact = false,
  onSelect,
}: {
  checkInPhotoId?: string | null;
  checkOutPhotoId?: string | null;
  checkInAt?: string | null;
  checkOutAt?: string | null;
  checkInByStaff?: boolean;
  checkOutByStaff?: boolean;
  participantName: string;
  dateLabel?: string;
  compact?: boolean;
  onSelect: (target: EvidencePreviewTarget) => void;
}) {
  return (
    <div className={compact ? styles.evidenceCardGridCompact : styles.evidenceCardGrid}>
      <EvidenceSlotCard
        label="Bukti foto masuk"
        photoId={checkInPhotoId}
        hasTimestamp={Boolean(checkInAt)}
        recordedByStaff={Boolean(checkInByStaff)}
        buttonLabel="Lihat Foto Masuk"
        emptyLabel="Belum ada bukti masuk"
        staffActionLabel="Presensi masuk diisi manual oleh Staff Presensi tanpa foto."
        onOpenPhoto={() =>
          onSelect({
            kicker: 'BUKTI PRESENSI MASUK',
            title: participantName,
            subtitle: dateLabel ? `Foto presensi masuk · ${dateLabel}` : 'Foto presensi masuk hari ini',
            url: `/api/staff/attendance-photos/${checkInPhotoId}`,
            mimeType: 'image/jpeg',
          })
        }
      />
      <EvidenceSlotCard
        label="Bukti foto pulang"
        photoId={checkOutPhotoId}
        hasTimestamp={Boolean(checkOutAt)}
        recordedByStaff={Boolean(checkOutByStaff)}
        buttonLabel="Lihat Foto Pulang"
        emptyLabel="Belum ada bukti pulang"
        staffActionLabel="Presensi pulang diisi manual oleh Staff Presensi tanpa foto."
        onOpenPhoto={() =>
          onSelect({
            kicker: 'BUKTI PRESENSI PULANG',
            title: participantName,
            subtitle: dateLabel ? `Foto presensi pulang · ${dateLabel}` : 'Foto presensi pulang hari ini',
            url: `/api/staff/attendance-photos/${checkOutPhotoId}`,
            mimeType: 'image/jpeg',
          })
        }
      />
    </div>
  );
}

export default function EvidencePreviewModal({
  target,
  onClose,
}: {
  target: EvidencePreviewTarget | null;
  onClose: () => void;
}) {
  const [loadFailed, setLoadFailed] = useState(false);

  useEffect(() => {
    setLoadFailed(false);
  }, [target?.url]);

  useEffect(() => {
    if (!target) return undefined;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, target]);

  if (!target) return null;

  const isPdf = target.mimeType?.toLowerCase() === 'application/pdf';

  return (
    <div
      className={styles.backdrop}
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section className={styles.modal} role="dialog" aria-modal="true" aria-labelledby="evidence-preview-title">
        <header className={styles.header}>
          <div>
            <span className={styles.kicker}>{target.kicker}</span>
            <h3 id="evidence-preview-title" className={styles.title}>{target.title}</h3>
            {target.subtitle && <p className={styles.subtitle}>{target.subtitle}</p>}
          </div>
          <button type="button" className={styles.closeButton} onClick={onClose} aria-label="Tutup pratinjau">
            ×
          </button>
        </header>

        <div className={styles.body}>
          {loadFailed ? (
            <div className={styles.fallbackBox} role="alert">
              <strong>Berkas bukti tidak dapat ditampilkan</strong>
              <span>Berkas mungkin sudah dihapus sesuai masa retensi atau tidak tersedia di penyimpanan server.</span>
            </div>
          ) : isPdf ? (
            <iframe
              className={styles.previewFrame}
              src={target.url}
              title={target.title}
              onError={() => setLoadFailed(true)}
            />
          ) : (
            <img
              className={styles.previewImage}
              src={target.url}
              alt={`${target.kicker} - ${target.title}`}
              onError={() => setLoadFailed(true)}
            />
          )}
        </div>

        <footer className={styles.footer}>
          <a
            className={styles.openLink}
            href={target.url}
            target="_blank"
            rel="noopener noreferrer"
          >
            Buka di Tab Baru
          </a>
          <button type="button" className={styles.doneButton} onClick={onClose}>
            Tutup
          </button>
        </footer>
      </section>
    </div>
  );
}
