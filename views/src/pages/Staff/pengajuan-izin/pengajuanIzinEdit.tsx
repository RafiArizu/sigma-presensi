import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import gsap from 'gsap';
import BlueScrollArea from '../../../components/BlueScrollArea';
import EvidencePreviewModal, { type EvidencePreviewTarget } from '../../../components/EvidencePreviewModal';
import '../../../styles/AppShell.css';
import styles from '../../../styles/staffPage/PengajuanIzinEdit.module.css';

type RequestStatus = 'Menunggu' | 'Disetujui' | 'Ditolak';

export type LeaveRequest = {
  id: string;
  participant_name: string;
  leave_type: string;
  request_date: string;
  reason: string;
  decision_reason?: string | null;
  status: RequestStatus;
  has_document?: boolean;
  document_mime_type?: string | null;
};

type Props = {
  request: LeaveRequest;
  onClose: () => void;
  onSaved: (request: LeaveRequest) => void;
};

function CheckCircleIcon() {
  return (
    <svg className={styles.actionIcon} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <polyline points="20 6 9 17 4 12" />
    </svg>
  );
}

function CrossCircleIcon() {
  return (
    <svg className={styles.actionIcon} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="9" />
      <line x1="15" y1="9" x2="9" y2="15" />
      <line x1="9" y1="9" x2="15" y2="15" />
    </svg>
  );
}

export default function PengajuanIzinEdit({ request, onClose, onSaved }: Props) {
  const [status, setStatus] = useState<RequestStatus>(request.status);
  const [rejectionReason, setRejectionReason] = useState(
    request.status === 'Ditolak' ? (request.decision_reason ?? '') : '',
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [previewDoc, setPreviewDoc] = useState<EvidencePreviewTarget | null>(null);
  const rejectionInputRef = useRef<HTMLTextAreaElement>(null);
  const backdropRef = useRef<HTMLDivElement | null>(null);
  const dialogRef = useRef<HTMLElement | null>(null);

  useLayoutEffect(() => {
    const backdrop = backdropRef.current;
    const dialog = dialogRef.current;
    if (!backdrop || !dialog || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;

    const scrollWrap = dialog.closest<HTMLElement>('.staff-participant-modal-scroll');
    const prevDialogOverflow = dialog.style.overflow;
    const prevScrollOverflow = scrollWrap ? scrollWrap.style.overflow : '';

    dialog.style.overflow = 'hidden';
    if (scrollWrap) scrollWrap.style.overflow = 'hidden';

    const restoreOverflow = () => {
      dialog.style.overflow = prevDialogOverflow;
      if (scrollWrap) scrollWrap.style.overflow = prevScrollOverflow;
    };

    const ctx = gsap.context(() => {
      gsap.set([backdrop, dialog], { animation: 'none' });
      const tl = gsap.timeline({ defaults: { ease: 'power3.out' }, onComplete: restoreOverflow });
      tl.fromTo(backdrop, { opacity: 0 }, { opacity: 1, duration: 0.22, ease: 'power2.out', clearProps: 'opacity' }, 0);
      tl.fromTo(
        dialog,
        { opacity: 0, y: 14, scale: 0.96 },
        { opacity: 1, y: 0, scale: 1, duration: 0.34, clearProps: 'transform,opacity' },
        0.04,
      );
      const items = dialog.querySelectorAll<HTMLElement>('[data-gsap-modal-item]');
      if (items.length > 0) {
        tl.fromTo(
          items,
          { opacity: 0, y: 6 },
          { opacity: 1, y: 0, duration: 0.24, stagger: 0.035, ease: 'power2.out', clearProps: 'transform,opacity' },
          0.12,
        );
      }
    }, backdrop);

    return () => {
      restoreOverflow();
      ctx.revert();
    };
  }, []);

  useEffect(() => {
    setStatus(request.status);
    setRejectionReason(request.status === 'Ditolak' ? (request.decision_reason ?? '') : '');
    setError('');
  }, [request]);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape' && !saving && !previewDoc) onClose();
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose, previewDoc, saving]);

  function handleStatusChange(nextStatus: RequestStatus) {
    setStatus(nextStatus);
    setError('');
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    const trimmedRejection = rejectionReason.trim();

    if (status === 'Ditolak' && trimmedRejection.length === 0) {
      setError('Alasan penolakan wajib diisi saat menolak pengajuan izin.');
      rejectionInputRef.current?.focus();
      return;
    }

    setSaving(true);
    setError('');
    try {
      const response = await fetch(`/api/staff/leave-requests/${request.id}`, {
        method: 'PUT',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          status,
          rejectionReason: status === 'Ditolak' ? trimmedRejection : undefined,
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(typeof data.message === 'string' ? data.message : 'Pengajuan izin gagal diperbarui');
      }
      const nextRequest = (data.request as LeaveRequest | undefined) ?? {
        ...request,
        status,
        decision_reason: status === 'Ditolak' ? trimmedRejection : status === 'Disetujui' ? 'Disetujui oleh Staff Presensi' : null,
      };
      onSaved(nextRequest);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Pengajuan izin gagal diperbarui');
    } finally {
      setSaving(false);
    }
  }

  const submitButtonClass = status === 'Disetujui'
    ? styles.approveButton
    : status === 'Ditolak'
      ? styles.rejectButton
      : styles.primaryButton;

  return (
    <div
      ref={backdropRef}
      className="user-create-modal-backdrop"
      style={{ animation: 'none' }}
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !saving) onClose();
      }}
    >
      <BlueScrollArea className="staff-participant-modal-scroll">
        <section ref={dialogRef} className="user-create-modal" style={{ animation: 'none' }} role="dialog" aria-modal="true" aria-labelledby="leave-edit-title">
          <div className="staff-participant-modal-heading" data-gsap-modal-item>
            <div>
              <span className="admin-kicker">TINDAKAN PENGAJUAN</span>
              <h2 id="leave-edit-title">Perbarui pengajuan izin</h2>
            </div>
            <button
              type="button"
              className={styles.closeButton}
              onClick={onClose}
              aria-label="Tutup"
              disabled={saving}
            >
              ×
            </button>
          </div>

          <div className={styles.metaGrid} data-gsap-modal-item>
            <span className={styles.metaCard}>
              <small>Peserta</small>
              <strong>{request.participant_name}</strong>
            </span>
            <span className={styles.metaCard}>
              <small>Tanggal</small>
              <strong>{request.request_date}</strong>
            </span>
            <span className={styles.metaCard}>
              <small>Jenis izin</small>
              <strong>{request.leave_type}</strong>
            </span>
          </div>

          {error && (
            <p className={`dashboard-stats-note ${styles.errorNote}`} role="alert">
              {error}
            </p>
          )}

          <form className={styles.form} onSubmit={submit} noValidate data-gsap-modal-item>
            <div className={styles.field}>
              <span className={styles.labelRow}>Alasan izin peserta</span>
              <div className={styles.reasonReadonlyCard} aria-label="Alasan izin dari peserta">
                <p>{request.reason}</p>
              </div>
            </div>

            <div className={styles.field}>
              <span className={styles.labelRow}>Bukti lampiran</span>
              {request.has_document ? (
                <div className={styles.attachmentRow}>
                  <button
                    type="button"
                    className={styles.attachmentButton}
                    onClick={() =>
                      setPreviewDoc({
                        kicker: 'BUKTI LAMPIRAN IZIN',
                        title: `${request.participant_name} · ${request.leave_type}`,
                        subtitle: request.request_date,
                        url: `/api/staff/leave-requests/${request.id}/document`,
                        mimeType: request.document_mime_type ?? null,
                      })
                    }
                  >
                    Lihat Lampiran ({request.document_mime_type === 'application/pdf' ? 'PDF' : 'Gambar'})
                  </button>
                </div>
              ) : (
                <p className={styles.attachmentEmpty}>Peserta tidak melampirkan berkas bukti.</p>
              )}
            </div>

            <label className={styles.field}>
              <span className={styles.labelRow}>
                Status pengajuan
                <span className={styles.requiredMark} aria-hidden="true">*</span>
              </span>
              <select
                className={styles.control}
                value={status}
                onChange={(event) => handleStatusChange(event.target.value as RequestStatus)}
                disabled={saving}
              >
                <option value="Menunggu">Menunggu</option>
                <option value="Disetujui">Disetujui</option>
                <option value="Ditolak">Ditolak</option>
              </select>
            </label>

            {status === 'Ditolak' && (
              <label className={styles.field}>
                <span className={styles.labelRow}>
                  Alasan penolakan
                  <span className={styles.requiredMark} aria-hidden="true">*</span>
                </span>
                <textarea
                  ref={rejectionInputRef}
                  className={styles.textarea}
                  required
                  rows={4}
                  maxLength={500}
                  value={rejectionReason}
                  onChange={(event) => {
                    setRejectionReason(event.target.value);
                    if (error) setError('');
                  }}
                  placeholder="Tuliskan alasan penolakan untuk peserta..."
                  disabled={saving}
                />
              </label>
            )}

            <div className={styles.actions}>
              <button
                type="button"
                className={styles.secondaryButton}
                onClick={onClose}
                disabled={saving}
              >
                Batal
              </button>
              <button type="submit" className={submitButtonClass} disabled={saving}>
                {status === 'Disetujui' && <CheckCircleIcon />}
                {status === 'Ditolak' && <CrossCircleIcon />}
                <span>
                  {saving
                    ? 'Menyimpan...'
                    : status === 'Disetujui'
                      ? 'Setujui pengajuan izin'
                      : status === 'Ditolak'
                        ? 'Tolak pengajuan izin'
                        : 'Simpan Perubahan'}
                </span>
              </button>
            </div>
          </form>
        </section>
      </BlueScrollArea>
      <EvidencePreviewModal target={previewDoc} onClose={() => setPreviewDoc(null)} />
    </div>
  );
}
