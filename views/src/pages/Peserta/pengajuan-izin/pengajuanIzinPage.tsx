import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import gsap from 'gsap';
import UsersPageShell from '../../../components/usersPageShell';
import BlueScrollArea, { useTableMaxRowsStyle } from '../../../components/BlueScrollArea';
import LocationFeedback from '../../../components/LocationFeedback';
import deleteIcon from '../../../assets/icons/icon-delete.svg';
import editOrUpdateIcon from '../../../assets/icons/icon-edit-or-update.svg';
import searchIcon from '../../../assets/icons/icons-search.svg';
import styles from '../../../styles/PengajuanIzinPage.module.css';

type LeaveStatus = 'pending' | 'approved' | 'rejected' | 'cancelled';
type LeaveType = 'Izin' | 'Sakit';

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
const ALLOWED_UPLOAD_TYPES = new Set(['image/png', 'image/jpeg', 'application/pdf']);
const LEAVE_ANIMATION_DURATION = 0.55;

type LeaveRequestItem = {
  id: string;
  type: LeaveType | 'Cuti';
  start_date: string;
  end_date: string;
  reason: string;
  status: LeaveStatus;
  version: number;
  decision_reason: string | null;
  decided_at: string | null;
  decided_by_name: string | null;
  document_id?: string | null;
  document_mime_type?: string | null;
  created_at: string;
};

type PlacementPeriod = {
  startDate: string;
  endDate: string;
};

function todayJakartaIso(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date());
}

function formatDate(isoDate: string): string {
  const date = new Date(`${isoDate}T00:00:00+07:00`);
  if (Number.isNaN(date.getTime())) return isoDate;
  return new Intl.DateTimeFormat('id-ID', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Jakarta' }).format(date);
}

function formatRange(startDate: string, endDate: string): string {
  if (startDate === endDate) return formatDate(startDate);
  return `${formatDate(startDate)} – ${formatDate(endDate)}`;
}

function formatDateTime(value: string | null | undefined): string {
  if (!value) return '-';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return `${new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Jakarta',
  }).format(date)} WIB`;
}

function formatDocumentType(mimeType: string | null | undefined): string {
  if (mimeType === 'application/pdf') return 'Dokumen PDF';
  if (mimeType === 'image/png') return 'Gambar PNG';
  if (mimeType === 'image/jpeg') return 'Gambar JPEG';
  return 'Berkas Lampiran';
}

function statusPillClass(status: LeaveStatus): string {
  if (status === 'approved') return styles.detailPillApproved;
  if (status === 'rejected') return styles.detailPillRejected;
  if (status === 'cancelled') return styles.detailPillCancelled;
  return styles.detailPillPending;
}

function statusLabel(status: LeaveStatus): string {
  if (status === 'approved') return 'Disetujui';
  if (status === 'rejected') return 'Ditolak';
  if (status === 'cancelled') return 'Dibatalkan';
  return 'Menunggu';
}

function statusClass(status: LeaveStatus): string {
  if (status === 'approved') return styles.statusApproved;
  if (status === 'rejected') return styles.statusRejected;
  if (status === 'cancelled') return styles.statusCancelled;
  return styles.statusPending;
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Gagal membaca berkas yang dipilih.'));
      }
    };
    reader.onerror = () => reject(new Error('Gagal membaca berkas yang dipilih.'));
    reader.readAsDataURL(file);
  });
}

function formatFileSize(bytes: number): string {
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export default function PesertaPengajuanIzinPage() {
  const [requests, setRequests] = useState<LeaveRequestItem[]>([]);
  const [period, setPeriod] = useState<PlacementPeriod | null>(null);
  const [loading, setLoading] = useState(true);
  const [initialized, setInitialized] = useState(false);
  const [error, setError] = useState('');
  const [feedbackPopup, setFeedbackPopup] = useState<{
    message: string;
    subtitle?: string;
    variant?: 'success' | 'danger';
  } | null>(null);

  const [type, setType] = useState<LeaveType>('Izin');
  const [reason, setReason] = useState('');
  const [attachmentName, setAttachmentName] = useState('');
  const [attachmentSize, setAttachmentSize] = useState(0);
  const [attachmentDataUrl, setAttachmentDataUrl] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [filterStatus, setFilterStatus] = useState<'Semua' | LeaveStatus>('Semua');
  const [query, setQuery] = useState('');
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [cancelTarget, setCancelTarget] = useState<LeaveRequestItem | null>(null);
  const [detailItem, setDetailItem] = useState<LeaveRequestItem | null>(null);
  const [editItem, setEditItem] = useState<LeaveRequestItem | null>(null);
  const pageRef = useRef<HTMLDivElement | null>(null);
  const detailModalRef = useRef<HTMLDivElement | null>(null);
  const editModalRef = useRef<HTMLDivElement | null>(null);
  const cancelModalRef = useRef<HTMLDivElement | null>(null);
  const hasPlayedEntranceRef = useRef(false);
  const previousFilterKeyRef = useRef('');
  const [editType, setEditType] = useState<LeaveType>('Izin');
  const [editReason, setEditReason] = useState('');
  const [editAttachmentName, setEditAttachmentName] = useState('');
  const [editAttachmentSize, setEditAttachmentSize] = useState(0);
  const [editAttachmentDataUrl, setEditAttachmentDataUrl] = useState('');
  const [editRemoveAttachment, setEditRemoveAttachment] = useState(false);
  const [editError, setEditError] = useState('');
  const [updatingEdit, setUpdatingEdit] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const editFileInputRef = useRef<HTMLInputElement>(null);
  const requestsTableRef = useRef<HTMLTableElement>(null);

  const todayIso = useMemo(() => todayJakartaIso(), []);

  const loadRequests = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const response = await fetch('/api/peserta/leave-requests', { credentials: 'include', cache: 'no-store' });
      const json = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(typeof json.message === 'string' ? json.message : 'Daftar pengajuan izin gagal dimuat.');
      }
      const nextPeriod = (json.placementPeriod as PlacementPeriod | undefined) ?? null;
      setPeriod(nextPeriod);
      setRequests(Array.isArray(json.requests) ? (json.requests as LeaveRequestItem[]) : []);
    } catch (reasonErr) {
      setError(reasonErr instanceof Error ? reasonErr.message : 'Daftar pengajuan izin gagal dimuat.');
    } finally {
      setLoading(false);
      setInitialized(true);
    }
  }, []);

  useEffect(() => {
    void loadRequests();
  }, [loadRequests]);

  useEffect(() => {
    if (!detailItem && !editItem && !cancelTarget) return undefined;
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key !== 'Escape') return;
      if (cancelTarget && !cancellingId) {
        setCancelTarget(null);
        return;
      }
      if (detailItem) setDetailItem(null);
      if (editItem && !updatingEdit) setEditItem(null);
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [detailItem, editItem, updatingEdit, cancelTarget, cancellingId]);

  const counts = useMemo(() => ({
    total: requests.length,
    pending: requests.filter((item) => item.status === 'pending').length,
    approved: requests.filter((item) => item.status === 'approved').length,
    rejected: requests.filter((item) => item.status === 'rejected').length,
  }), [requests]);

  const visibleRequests = useMemo(() => (
    requests.filter((item) => {
      const matchesStatus = filterStatus === 'Semua' || item.status === filterStatus;
      const matchesQuery = `${item.type} ${item.reason} ${item.decision_reason ?? ''} ${item.start_date} ${item.end_date}`
        .toLowerCase()
        .includes(query.toLowerCase());
      return matchesStatus && matchesQuery;
    })
  ), [filterStatus, query, requests]);

  const requestsScrollStyle = useTableMaxRowsStyle(
    requestsTableRef,
    visibleRequests.length,
    '--leave-table-max-height',
    5,
    loading,
  );

  function clearAttachment() {
    setAttachmentName('');
    setAttachmentSize(0);
    setAttachmentDataUrl('');
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  }

  function handleResetForm() {
    setType('Izin');
    setReason('');
    clearAttachment();
  }

  async function readValidatedAttachment(file: File): Promise<{ name: string; size: number; dataUrl: string }> {
    if (!ALLOWED_UPLOAD_TYPES.has(file.type)) {
      throw new Error('Format berkas bukti harus PNG, JPEG, atau PDF.');
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      throw new Error('Ukuran berkas bukti maksimal 5 MB.');
    }
    const dataUrl = await readFileAsDataUrl(file);
    return { name: file.name, size: file.size, dataUrl };
  }

  async function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;

    try {
      const next = await readValidatedAttachment(file);
      setAttachmentName(next.name);
      setAttachmentSize(next.size);
      setAttachmentDataUrl(next.dataUrl);
    } catch (readErr) {
      clearAttachment();
      setFeedbackPopup({
        message: 'Berkas bukti tidak valid',
        subtitle: readErr instanceof Error ? readErr.message : 'Gagal membaca berkas bukti.',
        variant: 'danger',
      });
    }
  }

  function clearEditAttachment(markRemoved = false) {
    setEditAttachmentName('');
    setEditAttachmentSize(0);
    setEditAttachmentDataUrl('');
    setEditRemoveAttachment(markRemoved);
    if (editFileInputRef.current) {
      editFileInputRef.current.value = '';
    }
  }

  function openEditModal(item: LeaveRequestItem) {
    setEditItem(item);
    setEditType(item.type === 'Sakit' ? 'Sakit' : 'Izin');
    setEditReason(item.reason);
    clearEditAttachment(false);
    setEditError('');
  }

  async function handleEditFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    setEditError('');

    try {
      const next = await readValidatedAttachment(file);
      setEditAttachmentName(next.name);
      setEditAttachmentSize(next.size);
      setEditAttachmentDataUrl(next.dataUrl);
      setEditRemoveAttachment(false);
    } catch (readErr) {
      clearEditAttachment(false);
      setEditError(readErr instanceof Error ? readErr.message : 'Gagal membaca berkas bukti.');
    }
  }

  async function handleEditSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editItem) return;
    setEditError('');
    setError('');

    if (editReason.trim().length < 5) {
      setEditError('Alasan pengajuan minimal 5 karakter.');
      return;
    }

    setUpdatingEdit(true);
    try {
      const response = await fetch(`/api/peserta/leave-requests/${editItem.id}`, {
        method: 'PUT',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: editType,
          reason: editReason.trim(),
          attachmentDataUrl: editAttachmentDataUrl || undefined,
          removeAttachment: editRemoveAttachment && !editAttachmentDataUrl ? true : undefined,
        }),
      });
      const json = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(typeof json.message === 'string' ? json.message : 'Pengajuan izin gagal diperbarui.');
      }
      setEditItem(null);
      setFeedbackPopup({
        message: 'Pengajuan izin berhasil diperbarui',
        subtitle: 'Perubahan data pengajuan izin Anda sudah disimpan pada sistem SIGMA.',
        variant: 'success',
      });
      await loadRequests();
    } catch (updateErr) {
      setEditError(updateErr instanceof Error ? updateErr.message : 'Pengajuan izin gagal diperbarui.');
    } finally {
      setUpdatingEdit(false);
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (reason.trim().length < 5) {
      setFeedbackPopup({
        message: 'Pengajuan izin belum lengkap',
        subtitle: 'Alasan pengajuan minimal 5 karakter.',
        variant: 'danger',
      });
      return;
    }

    const today = todayJakartaIso();
    setSubmitting(true);
    try {
      const response = await fetch('/api/peserta/leave-requests', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type,
          startDate: today,
          endDate: today,
          reason: reason.trim(),
          attachmentDataUrl: attachmentDataUrl || undefined,
        }),
      });
      const json = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(typeof json.message === 'string' ? json.message : 'Pengajuan izin gagal dikirim.');
      }
      setReason('');
      clearAttachment();
      setFeedbackPopup({
        message: 'Pengajuan izin berhasil dikirim',
        subtitle: 'Pengajuan Anda sudah tercatat dan menunggu peninjauan Staff Presensi.',
        variant: 'success',
      });
      await loadRequests();
    } catch (reasonErr) {
      setFeedbackPopup({
        message: 'Pengajuan izin tidak dapat dikirim',
        subtitle: reasonErr instanceof Error ? reasonErr.message : 'Pengajuan izin gagal dikirim.',
        variant: 'danger',
      });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleConfirmCancel() {
    if (!cancelTarget) return;
    const item = cancelTarget;
    setCancellingId(item.id);
    try {
      const response = await fetch(`/api/peserta/leave-requests/${item.id}/cancel`, {
        method: 'POST',
        credentials: 'include',
      });
      const json = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(typeof json.message === 'string' ? json.message : 'Pengajuan gagal dibatalkan.');
      }
      setCancelTarget(null);
      setFeedbackPopup({
        message: 'Pengajuan izin dibatalkan',
        subtitle: 'Pengajuan izin berstatus Menunggu telah berhasil dibatalkan.',
        variant: 'success',
      });
      await loadRequests();
    } catch (reasonErr) {
      setCancelTarget(null);
      setFeedbackPopup({
        message: 'Pengajuan izin gagal dibatalkan',
        subtitle: reasonErr instanceof Error ? reasonErr.message : 'Pengajuan gagal dibatalkan.',
        variant: 'danger',
      });
    } finally {
      setCancellingId(null);
    }
  }

  const hasInitialContent = !(loading && !initialized);
  const filterContentKey = `${filterStatus}:${query.trim()}`;

  // GSAP Option 1 — Quiet Hierarchical Cascade on initial page mount
  useLayoutEffect(() => {
    const root = pageRef.current;
    if (!root) return undefined;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;

    const ctx = gsap.context(() => {
      const introEl = root.querySelector<HTMLElement>('[data-gsap-intro]');
      if (introEl) {
        gsap.fromTo(
          introEl,
          { opacity: 0, y: 10 },
          { opacity: 1, y: 0, duration: LEAVE_ANIMATION_DURATION, ease: 'power3.out', clearProps: 'transform,opacity' },
        );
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
      const periodPillEl = root.querySelector<HTMLElement>('[data-gsap-period-pill]');
      const metricEls = root.querySelectorAll<HTMLElement>('[data-gsap-metric]');
      const mainCards = root.querySelectorAll<HTMLElement>('[data-gsap-main-card]');

      const tl = gsap.timeline({
        defaults: { duration: LEAVE_ANIMATION_DURATION, ease: 'power3.out' },
        onComplete: () => {
          hasPlayedEntranceRef.current = true;
        },
      });

      if (periodPillEl) {
        tl.fromTo(
          periodPillEl,
          { opacity: 0, y: 10 },
          { opacity: 1, y: 0, duration: LEAVE_ANIMATION_DURATION, clearProps: 'transform,opacity' },
          0,
        );
      }

      if (metricEls.length > 0) {
        tl.fromTo(
          metricEls,
          { opacity: 0, y: 14 },
          { opacity: 1, y: 0, duration: LEAVE_ANIMATION_DURATION, stagger: 0.06, clearProps: 'transform,opacity' },
          0.06,
        );
      }

      if (mainCards.length > 0) {
        tl.fromTo(
          mainCards,
          { opacity: 0, y: 16 },
          { opacity: 1, y: 0, duration: LEAVE_ANIMATION_DURATION, stagger: 0.08, clearProps: 'transform,opacity' },
          0.14,
        );
      }
    }, root);

    return () => ctx.revert();
  }, [hasInitialContent]);

  // Smooth GSAP transition when filtering Daftar Pengajuan
  useLayoutEffect(() => {
    const root = pageRef.current;
    if (!root || !hasInitialContent) return undefined;

    if (!previousFilterKeyRef.current || previousFilterKeyRef.current === filterContentKey) {
      previousFilterKeyRef.current = filterContentKey;
      return undefined;
    }
    previousFilterKeyRef.current = filterContentKey;

    if (!hasPlayedEntranceRef.current) return undefined;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;

    const ctx = gsap.context(() => {
      const tableBodyEl = root.querySelector<HTMLElement>('[data-gsap-table-body]');
      if (tableBodyEl) {
        gsap.fromTo(
          tableBodyEl,
          { opacity: 0.35, y: 12 },
          { opacity: 1, y: 0, duration: LEAVE_ANIMATION_DURATION, ease: 'power3.out', overwrite: 'auto', clearProps: 'transform,opacity' },
        );
      }
    }, root);

    return () => ctx.revert();
  }, [filterContentKey, hasInitialContent]);

  // Subtle GSAP entrance for detail, edit, and cancel modals
  useLayoutEffect(() => {
    const backdropEl = editItem
      ? editModalRef.current
      : detailItem
        ? detailModalRef.current
        : cancelTarget
          ? cancelModalRef.current
          : null;
    if (!backdropEl) return undefined;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;

    const ctx = gsap.context(() => {
      const dialogEl = backdropEl.querySelector<HTMLElement>('[data-gsap-modal-card]');
      gsap.fromTo(
        backdropEl,
        { opacity: 0 },
        { opacity: 1, duration: 0.22, ease: 'power2.out', clearProps: 'opacity' },
      );
      if (dialogEl) {
        gsap.fromTo(
          dialogEl,
          { opacity: 0, y: 12, scale: 0.96 },
          { opacity: 1, y: 0, scale: 1, duration: 0.32, ease: 'power3.out', clearProps: 'transform,opacity' },
        );
      }
    }, backdropEl);

    return () => ctx.revert();
  }, [editItem, detailItem, cancelTarget]);

  return (
    <UsersPageShell role="peserta" eyebrow="PESERTA" title="Pengajuan Izin" description="Ajukan izin atau sakit dan pantau status keputusannya.">
      <div ref={pageRef} className={styles.page}>
        <section className={styles.intro} data-gsap-intro>
          <div className={styles.introCopy}>
            <h1 className={styles.introTitle}>Pengajuan Izin Saya</h1>
          </div>
          {period && (
            <span className={styles.periodPill} data-gsap-period-pill>
              Periode {formatRange(period.startDate, period.endDate)}
            </span>
          )}
        </section>

        {loading && !initialized ? (
          <div className={styles.loadingShell} role="status" aria-live="polite" aria-busy="true">
            <div className={styles.loadingBanner}>
              <span className={styles.loadingSpinner} aria-hidden="true" />
              <div className={styles.loadingCopy}>
                <strong>Memuat data pengajuan izin...</strong>
                <span>Menyiapkan formulir dan riwayat pengajuan izin Anda.</span>
              </div>
            </div>

            <div className={styles.metrics} aria-hidden="true">
              {[0, 1, 2, 3].map((item) => (
                <div className={`${styles.metric} ${styles.skeletonMetric}`} key={item}>
                  <span className={`${styles.skeletonBox} ${styles.skeletonIcon}`} />
                  <div className={styles.skeletonMetricBody}>
                    <span className={`${styles.skeletonBox} ${styles.skeletonLineSm}`} />
                    <span className={`${styles.skeletonBox} ${styles.skeletonLineLg}`} />
                  </div>
                </div>
              ))}
            </div>

            <div className={styles.mainGrid} aria-hidden="true">
              <div className={styles.card}>
                <span className={`${styles.skeletonBox} ${styles.skeletonTitle}`} />
                <span className={`${styles.skeletonBox} ${styles.skeletonFormBlock}`} />
              </div>
              <div className={styles.card}>
                <span className={`${styles.skeletonBox} ${styles.skeletonTitle}`} />
                <span className={`${styles.skeletonBox} ${styles.skeletonTableBlock}`} />
              </div>
            </div>
          </div>
        ) : (
          <>
            <section className={styles.metrics} aria-label="Ringkasan pengajuan izin">
              <article className={styles.metric} data-gsap-metric>
                <span className={`${styles.metricIcon} ${styles.toneTotal}`} aria-hidden="true">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                    <polyline points="14 2 14 8 20 8" />
                    <line x1="8" y1="13" x2="16" y2="13" />
                    <line x1="8" y1="17" x2="13" y2="17" />
                  </svg>
                </span>
                <div className={styles.metricBody}>
                  <span className={styles.metricLabel}>Total pengajuan</span>
                  <strong className={styles.metricValue}>{counts.total}</strong>
                </div>
              </article>

              <article className={styles.metric} data-gsap-metric>
                <span className={`${styles.metricIcon} ${styles.tonePending}`} aria-hidden="true">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                    <circle cx="12" cy="12" r="9" />
                    <polyline points="12 7 12 12 15 14" />
                  </svg>
                </span>
                <div className={styles.metricBody}>
                  <span className={styles.metricLabel}>Menunggu</span>
                  <strong className={styles.metricValue}>{counts.pending}</strong>
                </div>
              </article>

              <article className={styles.metric} data-gsap-metric>
                <span className={`${styles.metricIcon} ${styles.toneApproved}`} aria-hidden="true">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                    <circle cx="12" cy="12" r="9" />
                    <path d="m8.8 12.2 2.2 2.2 4.3-4.6" />
                  </svg>
                </span>
                <div className={styles.metricBody}>
                  <span className={styles.metricLabel}>Disetujui</span>
                  <strong className={styles.metricValue}>{counts.approved}</strong>
                </div>
              </article>

              <article className={styles.metric} data-gsap-metric>
                <span className={`${styles.metricIcon} ${styles.toneRejected}`} aria-hidden="true">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                    <circle cx="12" cy="12" r="9" />
                    <line x1="9.5" y1="9.5" x2="14.5" y2="14.5" />
                    <line x1="14.5" y1="9.5" x2="9.5" y2="14.5" />
                  </svg>
                </span>
                <div className={styles.metricBody}>
                  <span className={styles.metricLabel}>Ditolak</span>
                  <strong className={styles.metricValue}>{counts.rejected}</strong>
                </div>
              </article>
            </section>

            {error && <p className={styles.feedbackError} role="alert">{error}</p>}

            <section className={styles.mainGrid}>
              <article className={styles.card} data-gsap-main-card>
                <div className={styles.cardHeading}>
                  <div className={styles.cardHeadingCopy}>
                    <h2 className={styles.cardTitle}>Ajukan Izin atau Sakit</h2>
                    <span className={styles.formDateHint}>Berlaku untuk hari ini · {formatDate(todayIso)}</span>
                  </div>
                </div>

                <form className={styles.form} onSubmit={handleSubmit}>
                  <label className={styles.field}>
                    <span className={styles.fieldLabel}>Jenis Pengajuan</span>
                    <div className={styles.selectWrap}>
                      <select
                        className={styles.select}
                        value={type}
                        onChange={(event) => setType(event.target.value as LeaveType)}
                      >
                        <option value="Izin">Izin</option>
                        <option value="Sakit">Sakit</option>
                      </select>
                      <svg width="16" height="16" className={styles.selectChevron} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <path d="m6 9 6 6 6-6" />
                      </svg>
                    </div>
                  </label>

                  <div className={styles.field}>
                    <label className={styles.fieldLabel} htmlFor="leave-proof-upload">
                      Lampiran Bukti (Opsional)
                    </label>
                    <div className={styles.uploadField}>
                      <input
                        id="leave-proof-upload"
                        ref={fileInputRef}
                        className={styles.uploadInput}
                        type="file"
                        accept="image/png,image/jpeg,application/pdf,.png,.jpg,.jpeg,.pdf"
                        onChange={(event) => void handleFileChange(event)}
                      />
                      <button
                        type="button"
                        className={styles.uploadTrigger}
                        onClick={() => fileInputRef.current?.click()}
                      >
                        Pilih Berkas
                      </button>
                      <button
                        type="button"
                        className={styles.uploadNameButton}
                        onClick={() => fileInputRef.current?.click()}
                        title={attachmentName || 'PNG, JPG, atau PDF (maks. 5 MB)'}
                      >
                        <span className={attachmentName ? styles.uploadFileSelected : styles.uploadPlaceholder}>
                          {attachmentName
                            ? `${attachmentName} (${formatFileSize(attachmentSize)})`
                            : 'PNG, JPG, atau PDF (maks. 5 MB)'}
                        </span>
                      </button>
                      {attachmentName && (
                        <button
                          type="button"
                          className={styles.uploadClear}
                          onClick={clearAttachment}
                          aria-label="Hapus berkas lampiran"
                          title="Hapus berkas"
                        >
                          ×
                        </button>
                      )}
                    </div>
                  </div>

                  <label className={styles.field}>
                    <span className={styles.fieldLabel}>Keterangan Izin</span>
                    <textarea
                      className={styles.textarea}
                      required
                      minLength={5}
                      maxLength={500}
                      value={reason}
                      onChange={(event) => setReason(event.target.value)}
                      placeholder="Tuliskan alasan izin atau kondisi sakit secara jelas..."
                    />
                    <span className={styles.charHint}>{reason.length}/500 karakter</span>
                  </label>

                  <div className={styles.formActions}>
                    <button type="submit" className={styles.primaryButton} disabled={submitting}>
                      {submitting ? 'Mengirim...' : 'Kirim Pengajuan'}
                    </button>
                    <button
                      type="button"
                      className={styles.resetButton}
                      onClick={handleResetForm}
                      disabled={submitting}
                      aria-label="Reset formulir pengajuan"
                      title="Reset formulir"
                    >
                      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <path d="M21 12a9 9 0 1 1-2.64-6.36" />
                        <polyline points="21 3 21 9 15 9" />
                      </svg>
                    </button>
                  </div>
                </form>
              </article>

              <article className={styles.card} data-gsap-main-card>
                <div className={styles.cardHeading}>
                  <h2 className={styles.cardTitle}>Daftar Pengajuan</h2>
                  <div className={styles.filters}>
                    <input
                      aria-label="Cari pengajuan berdasarkan alasan atau jenis"
                      className={styles.filterInput}
                      value={query}
                      onChange={(event) => setQuery(event.target.value)}
                      placeholder="Cari alasan atau jenis..."
                    />
                    <div className={styles.filterSelectWrap}>
                      <select
                        aria-label="Filter status pengajuan"
                        className={styles.filterSelect}
                        value={filterStatus}
                        onChange={(event) => setFilterStatus(event.target.value as 'Semua' | LeaveStatus)}
                      >
                        <option value="Semua">Semua status</option>
                        <option value="pending">Menunggu</option>
                        <option value="approved">Disetujui</option>
                        <option value="rejected">Ditolak</option>
                        <option value="cancelled">Dibatalkan</option>
                      </select>
                      <svg width="14" height="14" className={styles.filterSelectChevron} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <path d="m6 9 6 6 6-6" />
                      </svg>
                    </div>
                  </div>
                </div>

                <div className={styles.tableBodyWrap} data-gsap-table-body>
                <BlueScrollArea className={styles.tableWrap} style={requestsScrollStyle}>
                  <table ref={requestsTableRef} className={styles.table}>
                    <thead>
                      <tr>
                        <th>Jenis &amp; Tanggal</th>
                        <th>Alasan</th>
                        <th>Status</th>
                        <th>Aksi</th>
                      </tr>
                    </thead>
                    <tbody>
                      {loading ? (
                        <tr>
                          <td colSpan={4} className={styles.emptyCell}>Memuat riwayat pengajuan...</td>
                        </tr>
                      ) : visibleRequests.length ? (
                        visibleRequests.map((item) => (
                          <tr key={item.id}>
                            <td>
                              <strong>{item.type}</strong>
                              <small>{formatRange(item.start_date, item.end_date)}</small>
                            </td>
                            <td className={styles.reasonCell}>
                              <span className={styles.reasonText}>{item.reason}</span>
                              {item.decision_reason && <small>Keputusan: {item.decision_reason}</small>}
                            </td>
                            <td>
                              <span className={`${styles.statusText} ${statusClass(item.status)}`}>
                                {statusLabel(item.status)}
                              </span>
                            </td>
                            <td className={styles.actionCell}>
                              <div className={styles.rowActions}>
                                <button
                                  type="button"
                                  className={`${styles.actionIconButton} ${styles.actionDetailIcon}`}
                                  onClick={() => setDetailItem(item)}
                                  aria-label={`Lihat detail pengajuan ${item.type} ${formatRange(item.start_date, item.end_date)}`}
                                  title="Detail"
                                >
                                  <img src={searchIcon} alt="" width="17" height="17" aria-hidden="true" className={styles.actionIconSvg} />
                                </button>
                                {item.status === 'pending' && (
                                  <>
                                    <button
                                      type="button"
                                      className={`${styles.actionIconButton} ${styles.actionEditIcon}`}
                                      onClick={() => openEditModal(item)}
                                      aria-label={`Edit pengajuan ${item.type} ${formatRange(item.start_date, item.end_date)}`}
                                      title="Edit"
                                    >
                                      <img src={editOrUpdateIcon} alt="" width="17" height="17" aria-hidden="true" className={styles.actionIconSvg} />
                                    </button>
                                    <button
                                      type="button"
                                      className={`${styles.actionIconButton} ${styles.actionDeleteIcon}`}
                                      onClick={() => setCancelTarget(item)}
                                      disabled={cancellingId === item.id}
                                      aria-label={`Batalkan pengajuan ${item.type} ${formatRange(item.start_date, item.end_date)}`}
                                      title="Batalkan"
                                    >
                                      <img src={deleteIcon} alt="" width="17" height="17" aria-hidden="true" className={styles.actionIconSvg} />
                                    </button>
                                  </>
                                )}
                              </div>
                            </td>
                          </tr>
                        ))
                      ) : (
                        <tr>
                          <td colSpan={4} className={styles.emptyCell}>
                            {requests.length ? 'Tidak ada pengajuan yang cocok dengan filter.' : 'Belum ada pengajuan izin atau sakit.'}
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </BlueScrollArea>
                </div>
              </article>
            </section>
          </>
        )}
      </div>

      {editItem && (
        <div
          ref={editModalRef}
          className={styles.modalBackdrop}
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !updatingEdit) setEditItem(null);
          }}
        >
          <section className={styles.modalCard} role="dialog" aria-modal="true" aria-labelledby="leave-edit-title" data-gsap-modal-card>
            <div className={styles.modalHeader}>
              <h3 id="leave-edit-title">Edit Pengajuan Izin</h3>
              <button
                type="button"
                className={styles.modalCloseButton}
                onClick={() => setEditItem(null)}
                disabled={updatingEdit}
                aria-label="Tutup form edit pengajuan"
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                  <line x1="18" y1="6" x2="6" y2="18" />
                  <line x1="6" y1="6" x2="18" y2="18" />
                </svg>
              </button>
            </div>

            {editError && <p className={styles.feedbackError} role="alert">{editError}</p>}

            <form className={styles.form} onSubmit={handleEditSubmit}>
              <label className={styles.field}>
                <span className={styles.fieldLabel}>Jenis Pengajuan</span>
                <div className={styles.selectWrap}>
                  <select
                    className={styles.select}
                    value={editType}
                    onChange={(event) => setEditType(event.target.value as LeaveType)}
                    disabled={updatingEdit}
                  >
                    <option value="Izin">Izin</option>
                    <option value="Sakit">Sakit</option>
                  </select>
                  <svg width="16" height="16" className={styles.selectChevron} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="m6 9 6 6 6-6" />
                  </svg>
                </div>
              </label>

              <div className={styles.field}>
                <label className={styles.fieldLabel} htmlFor="edit-leave-proof-upload">
                  Lampiran Bukti (Opsional)
                </label>
                <div className={styles.uploadField}>
                  <input
                    id="edit-leave-proof-upload"
                    ref={editFileInputRef}
                    className={styles.uploadInput}
                    type="file"
                    accept="image/png,image/jpeg,application/pdf,.png,.jpg,.jpeg,.pdf"
                    onChange={(event) => void handleEditFileChange(event)}
                    disabled={updatingEdit}
                  />
                  <button
                    type="button"
                    className={styles.uploadTrigger}
                    onClick={() => editFileInputRef.current?.click()}
                    disabled={updatingEdit}
                  >
                    Pilih Berkas
                  </button>
                  <button
                    type="button"
                    className={styles.uploadNameButton}
                    onClick={() => editFileInputRef.current?.click()}
                    disabled={updatingEdit}
                    title={editAttachmentName || 'PNG, JPG, atau PDF (maks. 5 MB)'}
                  >
                    <span className={editAttachmentName || (editItem.document_id && !editRemoveAttachment) ? styles.uploadFileSelected : styles.uploadPlaceholder}>
                      {editAttachmentName
                        ? `${editAttachmentName} (${formatFileSize(editAttachmentSize)})`
                        : editItem.document_id && !editRemoveAttachment
                          ? 'Bukti terunggah (pilih berkas baru untuk mengganti)'
                          : 'PNG, JPG, atau PDF (maks. 5 MB)'}
                    </span>
                  </button>
                  {(editAttachmentName || (editItem.document_id && !editRemoveAttachment)) && (
                    <button
                      type="button"
                      className={styles.uploadClear}
                      onClick={() => clearEditAttachment(Boolean(editItem.document_id))}
                      disabled={updatingEdit}
                      aria-label="Hapus berkas lampiran"
                      title="Hapus berkas"
                    >
                      ×
                    </button>
                  )}
                </div>
              </div>

              <label className={styles.field}>
                <span className={styles.fieldLabel}>Keterangan Izin</span>
                <textarea
                  className={styles.textarea}
                  required
                  minLength={5}
                  maxLength={500}
                  value={editReason}
                  onChange={(event) => setEditReason(event.target.value)}
                  disabled={updatingEdit}
                  placeholder="Tuliskan alasan izin atau kondisi sakit secara jelas..."
                />
                <span className={styles.charHint}>{editReason.length}/500 karakter</span>
              </label>

              <div className={styles.modalActions}>
                <button
                  type="button"
                  className={styles.secondaryButton}
                  onClick={() => setEditItem(null)}
                  disabled={updatingEdit}
                >
                  Batal
                </button>
                <button type="submit" className={styles.primaryButton} disabled={updatingEdit}>
                  {updatingEdit ? 'Menyimpan...' : 'Simpan Perubahan'}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      {detailItem && (
        <div
          ref={detailModalRef}
          className={styles.modalBackdrop}
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setDetailItem(null);
          }}
        >
          <section
            className={`${styles.modalCard} ${styles.detailModalCard}`}
            role="dialog"
            aria-modal="true"
            aria-labelledby="leave-detail-title"
            data-gsap-modal-card
          >
            <div className={styles.modalHeader}>
              <div className={styles.detailHeaderLead}>
                <h3 id="leave-detail-title">Detail Pengajuan {detailItem.type}</h3>
                <span className={`${styles.detailStatusPill} ${statusPillClass(detailItem.status)}`}>
                  {statusLabel(detailItem.status)}
                </span>
              </div>
              <button
                type="button"
                className={styles.modalCloseButton}
                onClick={() => setDetailItem(null)}
                aria-label="Tutup detail pengajuan"
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                  <line x1="18" y1="6" x2="6" y2="18" />
                  <line x1="6" y1="6" x2="18" y2="18" />
                </svg>
              </button>
            </div>

            <div className={styles.detailGrid}>
              <div className={styles.detailBox}>
                <small>Tanggal Berlaku</small>
                <strong>{formatRange(detailItem.start_date, detailItem.end_date)}</strong>
              </div>
              <div className={styles.detailBox}>
                <small>Waktu Pengajuan</small>
                <strong>{formatDateTime(detailItem.created_at)}</strong>
              </div>

              <div className={`${styles.detailBox} ${styles.detailBoxFull}`}>
                <small>Keterangan</small>
                <p className={styles.detailReasonText}>{detailItem.reason}</p>
              </div>

              {detailItem.document_id && (
                <div className={`${styles.detailBox} ${styles.detailBoxFull} ${styles.detailAttachmentRow}`}>
                  <div>
                    <small>Lampiran Bukti</small>
                    <strong>{formatDocumentType(detailItem.document_mime_type)}</strong>
                  </div>
                  <a
                    className={styles.attachmentButton}
                    href={`/api/peserta/leave-requests/${detailItem.id}/document`}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <span>Lihat Lampiran</span>
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
                      <polyline points="15 3 21 3 21 9" />
                      <line x1="10" y1="14" x2="21" y2="3" />
                    </svg>
                  </a>
                </div>
              )}

              {(detailItem.decision_reason || detailItem.decided_at) && (
                <div
                  className={[
                    styles.detailBox,
                    styles.detailBoxFull,
                    styles.detailDecisionBox,
                    detailItem.status === 'rejected'
                      ? styles.detailDecisionRejected
                      : detailItem.status === 'approved'
                        ? styles.detailDecisionApproved
                        : '',
                  ].filter(Boolean).join(' ')}
                >
                  <div className={styles.detailDecisionHeader}>
                    <small>Keputusan ({detailItem.decided_by_name ?? 'Staff Presensi'})</small>
                    {detailItem.decided_at && <span className={styles.detailDecisionDate}>{formatDateTime(detailItem.decided_at)}</span>}
                  </div>
                  <p className={styles.detailReasonText}>
                    {detailItem.decision_reason ?? statusLabel(detailItem.status)}
                  </p>
                </div>
              )}
            </div>

            <div className={styles.modalActions}>
              {detailItem.status === 'pending' && (
                <button
                  type="button"
                  className={styles.secondaryButton}
                  onClick={() => {
                    const target = detailItem;
                    setDetailItem(null);
                    openEditModal(target);
                  }}
                >
                  Edit Pengajuan
                </button>
              )}
              <button
                type="button"
                className={`${styles.primaryButton} ${styles.detailDoneButton}`}
                onClick={() => setDetailItem(null)}
              >
                Tutup
              </button>
            </div>
          </section>
        </div>
      )}

      {cancelTarget && (
        <div
          ref={cancelModalRef}
          className={styles.modalBackdrop}
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !cancellingId) setCancelTarget(null);
          }}
        >
          <section className={styles.modalCard} role="dialog" aria-modal="true" aria-labelledby="leave-cancel-title" data-gsap-modal-card>
            <div className={styles.modalHeader}>
              <h3 id="leave-cancel-title">Batalkan pengajuan ini?</h3>
              <button
                type="button"
                className={styles.modalCloseButton}
                onClick={() => setCancelTarget(null)}
                disabled={Boolean(cancellingId)}
                aria-label="Tutup konfirmasi pembatalan"
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                  <line x1="18" y1="6" x2="6" y2="18" />
                  <line x1="6" y1="6" x2="18" y2="18" />
                </svg>
              </button>
            </div>
            <p className={styles.confirmCopy}>
              Pengajuan <strong>{cancelTarget.type}</strong> untuk tanggal{' '}
              <strong>{formatRange(cancelTarget.start_date, cancelTarget.end_date)}</strong> akan dibatalkan dan tidak dapat dipulihkan.
            </p>
            <div className={styles.modalActions}>
              <button
                type="button"
                className={styles.secondaryButton}
                onClick={() => setCancelTarget(null)}
                disabled={Boolean(cancellingId)}
              >
                Kembali
              </button>
              <button
                type="button"
                className={styles.dangerButton}
                onClick={() => void handleConfirmCancel()}
                disabled={Boolean(cancellingId)}
              >
                {cancellingId ? 'Membatalkan...' : 'Ya, Batalkan'}
              </button>
            </div>
          </section>
        </div>
      )}

      {feedbackPopup && (
        <LocationFeedback
          message={feedbackPopup.message}
          subtitle={feedbackPopup.subtitle}
          variant={feedbackPopup.variant}
          resource="leave"
          onClose={() => setFeedbackPopup(null)}
        />
      )}
    </UsersPageShell>
  );
}
