import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import gsap from 'gsap';
import UsersPageShell from '../../../components/usersPageShell';
import LocationFeedback from '../../../components/LocationFeedback';
import {
  cancelPesertaLeaveRequest,
  createPesertaLeaveRequest,
  fetchPesertaLeaveRequests,
  updatePesertaLeaveRequest,
  type LeaveRequestItem,
  type LeaveStatus,
  type LeaveType,
  type PlacementPeriod,
} from '../../../api/pesertaLeave';
import styles from '../../../styles/pesertaPage/PengajuanIzinPage.module.css';
import { formatRange, readValidatedAttachment, todayJakartaIso } from './pengajuanIzinUtils';
import {
  PengajuanIzinCancelModal,
  PengajuanIzinDetailModal,
  PengajuanIzinEditModal,
  PengajuanIzinFormCard,
  PengajuanIzinLoadingSkeleton,
  PengajuanIzinMetricsRow,
  PengajuanIzinTableCard,
} from './PengajuanIzinComponents';

const LEAVE_ANIMATION_DURATION = 0.55;

export default function PesertaPengajuanIzinPage() {
  const [requests, setRequests] = useState<LeaveRequestItem[]>([]);
  const [period, setPeriod] = useState<PlacementPeriod | null>(null);
  const [hasAttendanceToday, setHasAttendanceToday] = useState(false);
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

  const [editType, setEditType] = useState<LeaveType>('Izin');
  const [editReason, setEditReason] = useState('');
  const [editAttachmentName, setEditAttachmentName] = useState('');
  const [editAttachmentSize, setEditAttachmentSize] = useState(0);
  const [editAttachmentDataUrl, setEditAttachmentDataUrl] = useState('');
  const [editRemoveAttachment, setEditRemoveAttachment] = useState(false);
  const [editError, setEditError] = useState('');
  const [updatingEdit, setUpdatingEdit] = useState(false);

  const pageRef = useRef<HTMLDivElement | null>(null);
  const detailModalRef = useRef<HTMLDivElement | null>(null);
  const editModalRef = useRef<HTMLDivElement | null>(null);
  const cancelModalRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const editFileInputRef = useRef<HTMLInputElement>(null);
  const hasPlayedEntranceRef = useRef(false);
  const previousFilterKeyRef = useRef('');

  const todayIso = useMemo(() => todayJakartaIso(), []);

  const loadRequests = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const payload = await fetchPesertaLeaveRequests();
      setPeriod(payload.placementPeriod);
      setHasAttendanceToday(payload.hasAttendanceToday);
      setRequests(payload.requests);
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

  function clearAttachment() {
    setAttachmentName('');
    setAttachmentSize(0);
    setAttachmentDataUrl('');
    if (fileInputRef.current) fileInputRef.current.value = '';
  }

  function handleResetForm() {
    setType('Izin');
    setReason('');
    clearAttachment();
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
    if (editFileInputRef.current) editFileInputRef.current.value = '';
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
      await updatePesertaLeaveRequest(editItem.id, {
        type: editType,
        reason: editReason.trim(),
        attachmentDataUrl: editAttachmentDataUrl || undefined,
        removeAttachment: editRemoveAttachment && !editAttachmentDataUrl ? true : undefined,
      });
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
    if (hasAttendanceToday) return;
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
      await createPesertaLeaveRequest({
        type,
        startDate: today,
        endDate: today,
        reason: reason.trim(),
        attachmentDataUrl: attachmentDataUrl || undefined,
      });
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
    setCancellingId(cancelTarget.id);
    try {
      await cancelPesertaLeaveRequest(cancelTarget.id);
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
    if (!root || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;

    const ctx = gsap.context(() => {
      const introEl = root.querySelector<HTMLElement>('[data-gsap-intro]');
      if (introEl) {
        gsap.fromTo(introEl, { opacity: 0, y: 10 }, { opacity: 1, y: 0, duration: LEAVE_ANIMATION_DURATION, ease: 'power3.out', clearProps: 'transform,opacity' });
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

      if (periodPillEl) tl.fromTo(periodPillEl, { opacity: 0, y: 10 }, { opacity: 1, y: 0, clearProps: 'transform,opacity' }, 0);
      if (metricEls.length > 0) tl.fromTo(metricEls, { opacity: 0, y: 14 }, { opacity: 1, y: 0, stagger: 0.06, clearProps: 'transform,opacity' }, 0.06);
      if (mainCards.length > 0) tl.fromTo(mainCards, { opacity: 0, y: 16 }, { opacity: 1, y: 0, stagger: 0.08, clearProps: 'transform,opacity' }, 0.14);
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

    if (!hasPlayedEntranceRef.current || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;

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
    const backdropEl = editItem ? editModalRef.current : detailItem ? detailModalRef.current : cancelTarget ? cancelModalRef.current : null;
    if (!backdropEl || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;

    const ctx = gsap.context(() => {
      const dialogEl = backdropEl.querySelector<HTMLElement>('[data-gsap-modal-card]');
      gsap.fromTo(backdropEl, { opacity: 0 }, { opacity: 1, duration: 0.22, ease: 'power2.out', clearProps: 'opacity' });
      if (dialogEl) {
        gsap.fromTo(dialogEl, { opacity: 0, y: 12, scale: 0.96 }, { opacity: 1, y: 0, scale: 1, duration: 0.32, ease: 'power3.out', clearProps: 'transform,opacity' });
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
          <PengajuanIzinLoadingSkeleton />
        ) : (
          <>
            <PengajuanIzinMetricsRow counts={counts} />
            {error && <p className={styles.feedbackError} role="alert">{error}</p>}
            <section className={styles.mainGrid}>
              <PengajuanIzinFormCard
                todayIso={todayIso}
                hasAttendanceToday={hasAttendanceToday}
                type={type}
                reason={reason}
                attachmentName={attachmentName}
                attachmentSize={attachmentSize}
                submitting={submitting}
                fileInputRef={fileInputRef}
                onTypeChange={setType}
                onReasonChange={setReason}
                onFileChange={(event) => void handleFileChange(event)}
                onClearAttachment={clearAttachment}
                onSubmit={handleSubmit}
                onReset={handleResetForm}
              />
              <PengajuanIzinTableCard
                query={query}
                filterStatus={filterStatus}
                loading={loading}
                visibleRequests={visibleRequests}
                totalRequestsCount={requests.length}
                cancellingId={cancellingId}
                onQueryChange={setQuery}
                onFilterStatusChange={setFilterStatus}
                onOpenDetail={setDetailItem}
                onOpenEdit={openEditModal}
                onOpenCancel={setCancelTarget}
              />
            </section>
          </>
        )}
      </div>

      {editItem && (
        <PengajuanIzinEditModal
          modalRef={editModalRef}
          editItem={editItem}
          editType={editType}
          editReason={editReason}
          editAttachmentName={editAttachmentName}
          editAttachmentSize={editAttachmentSize}
          editRemoveAttachment={editRemoveAttachment}
          editError={editError}
          updatingEdit={updatingEdit}
          editFileInputRef={editFileInputRef}
          onClose={() => setEditItem(null)}
          onTypeChange={setEditType}
          onReasonChange={setEditReason}
          onFileChange={(event) => void handleEditFileChange(event)}
          onClearAttachment={clearEditAttachment}
          onSubmit={handleEditSubmit}
        />
      )}

      {detailItem && (
        <PengajuanIzinDetailModal
          modalRef={detailModalRef}
          detailItem={detailItem}
          onClose={() => setDetailItem(null)}
          onEdit={(target) => {
            setDetailItem(null);
            openEditModal(target);
          }}
        />
      )}

      {cancelTarget && (
        <PengajuanIzinCancelModal
          modalRef={cancelModalRef}
          cancelTarget={cancelTarget}
          cancellingId={cancellingId}
          onClose={() => setCancelTarget(null)}
          onConfirm={() => void handleConfirmCancel()}
        />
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
