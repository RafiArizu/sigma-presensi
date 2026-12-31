import { useRef, type ChangeEvent, type FormEvent, type RefObject } from 'react';
import BlueScrollArea, { useTableMaxRowsStyle } from '../../../components/BlueScrollArea';
import SelectDropdown, { type SelectDropdownOption } from '../../../components/SelectDropdown';
import deleteIcon from '../../../assets/icons/icon-delete.svg';
import editOrUpdateIcon from '../../../assets/icons/icon-edit-or-update.svg';
import searchIcon from '../../../assets/icons/icons-search.svg';
import type { LeaveRequestItem, LeaveStatus, LeaveType } from '../../../api/pesertaLeave';
import styles from '../../../styles/pesertaPage/PengajuanIzinPage.module.css';
import {
  formatDate,
  formatDateTime,
  formatDocumentType,
  formatFileSize,
  formatRange,
  statusClass,
  statusLabel,
  statusPillClass,
} from './pengajuanIzinUtils';

export function PengajuanIzinLoadingSkeleton() {
  return (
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
  );
}

export function PengajuanIzinMetricsRow({
  counts,
}: {
  counts: { total: number; pending: number; approved: number; rejected: number };
}) {
  return (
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
  );
}

const LEAVE_TYPE_OPTIONS: readonly SelectDropdownOption<LeaveType>[] = [
  { value: 'Izin', label: 'Izin' },
  { value: 'Sakit', label: 'Sakit' },
];

const LEAVE_FILTER_STATUS_OPTIONS: readonly SelectDropdownOption<'Semua' | LeaveStatus>[] = [
  { value: 'Semua', label: 'Semua status' },
  { value: 'pending', label: 'Menunggu' },
  { value: 'approved', label: 'Disetujui' },
  { value: 'rejected', label: 'Ditolak' },
  { value: 'cancelled', label: 'Dibatalkan' },
];

export function PengajuanIzinFormCard({
  todayIso,
  hasAttendanceToday,
  type,
  reason,
  attachmentName,
  attachmentSize,
  submitting,
  fileInputRef,
  onTypeChange,
  onReasonChange,
  onFileChange,
  onClearAttachment,
  onSubmit,
  onReset,
}: {
  todayIso: string;
  hasAttendanceToday: boolean;
  type: LeaveType;
  reason: string;
  attachmentName: string;
  attachmentSize: number;
  submitting: boolean;
  fileInputRef: RefObject<HTMLInputElement | null>;
  onTypeChange: (value: LeaveType) => void;
  onReasonChange: (value: string) => void;
  onFileChange: (event: ChangeEvent<HTMLInputElement>) => void;
  onClearAttachment: () => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onReset: () => void;
}) {
  const formDisabled = hasAttendanceToday || submitting;

  return (
    <article className={styles.card} data-gsap-main-card>
      <div className={styles.cardHeading}>
        <div className={styles.cardHeadingCopy}>
          <h2 className={styles.cardTitle}>Ajukan Izin atau Sakit</h2>
          <span className={styles.formDateHint}>Berlaku untuk hari ini · {formatDate(todayIso)}</span>
        </div>
      </div>

      {hasAttendanceToday && (
        <div className={styles.attendedBadge} role="status" aria-live="polite">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <circle cx="12" cy="12" r="9.5" />
            <path d="m8.5 12.3 2.3 2.3 4.8-4.8" />
          </svg>
          <span>Sudah presensi hari ini, Izin dinonaktifkan</span>
        </div>
      )}

      <form className={`${styles.form} ${hasAttendanceToday ? styles.formLocked : ''}`} onSubmit={onSubmit}>
        <div className={styles.field}>
          <span className={styles.fieldLabel}>Jenis Pengajuan</span>
          <SelectDropdown
            ariaLabel="Jenis Pengajuan"
            value={type}
            options={LEAVE_TYPE_OPTIONS}
            size="md"
            disabled={formDisabled}
            className={hasAttendanceToday ? styles.lockedSelect : styles.formSelectDropdown}
            onChange={onTypeChange}
          />
        </div>

        <div className={styles.field}>
          <label className={styles.fieldLabel} htmlFor="leave-proof-upload">
            Lampiran Bukti (Opsional)
          </label>
          <div className={`${styles.uploadField} ${hasAttendanceToday ? styles.uploadFieldDisabled : ''}`}>
            <input
              id="leave-proof-upload"
              ref={fileInputRef}
              className={styles.uploadInput}
              type="file"
              accept="image/png,image/jpeg,application/pdf,.png,.jpg,.jpeg,.pdf"
              disabled={formDisabled}
              onChange={onFileChange}
            />
            <button
              type="button"
              className={styles.uploadTrigger}
              disabled={formDisabled}
              onClick={() => fileInputRef.current?.click()}
            >
              Pilih Berkas
            </button>
            <button
              type="button"
              className={styles.uploadNameButton}
              disabled={formDisabled}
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
                disabled={formDisabled}
                onClick={onClearAttachment}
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
            disabled={formDisabled}
            value={reason}
            onChange={(event) => onReasonChange(event.target.value)}
            placeholder="Tuliskan alasan izin atau kondisi sakit secara jelas..."
          />
          <span className={styles.charHint}>{reason.length}/500 karakter</span>
        </label>

        <div className={styles.formActions}>
          <button type="submit" className={styles.primaryButton} disabled={formDisabled}>
            {submitting ? 'Mengirim...' : 'Kirim Pengajuan'}
          </button>
          <button
            type="button"
            className={styles.resetButton}
            onClick={onReset}
            disabled={formDisabled}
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
  );
}

export function PengajuanIzinTableCard({
  query,
  filterStatus,
  loading,
  visibleRequests,
  totalRequestsCount,
  cancellingId,
  onQueryChange,
  onFilterStatusChange,
  onOpenDetail,
  onOpenEdit,
  onOpenCancel,
}: {
  query: string;
  filterStatus: 'Semua' | LeaveStatus;
  loading: boolean;
  visibleRequests: LeaveRequestItem[];
  totalRequestsCount: number;
  cancellingId: string | null;
  onQueryChange: (value: string) => void;
  onFilterStatusChange: (value: 'Semua' | LeaveStatus) => void;
  onOpenDetail: (item: LeaveRequestItem) => void;
  onOpenEdit: (item: LeaveRequestItem) => void;
  onOpenCancel: (item: LeaveRequestItem) => void;
}) {
  const requestsTableRef = useRef<HTMLTableElement>(null);
  const requestsScrollStyle = useTableMaxRowsStyle(
    requestsTableRef,
    visibleRequests.length,
    '--leave-table-max-height',
    5,
    loading,
  );

  return (
    <article className={styles.card} data-gsap-main-card>
      <div className={styles.cardHeading}>
        <h2 className={styles.cardTitle}>Daftar Pengajuan</h2>
        <div className={styles.filters}>
          <input
            aria-label="Cari pengajuan berdasarkan alasan atau jenis"
            className={styles.filterInput}
            value={query}
            onChange={(event) => onQueryChange(event.target.value)}
            placeholder="Cari alasan atau jenis..."
          />
          <div className={styles.filterSelectWrap}>
            <SelectDropdown
              ariaLabel="Filter status pengajuan"
              value={filterStatus}
              options={LEAVE_FILTER_STATUS_OPTIONS}
              size="md"
              onChange={onFilterStatusChange}
            />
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
                          onClick={() => onOpenDetail(item)}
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
                              onClick={() => onOpenEdit(item)}
                              aria-label={`Edit pengajuan ${item.type} ${formatRange(item.start_date, item.end_date)}`}
                              title="Edit"
                            >
                              <img src={editOrUpdateIcon} alt="" width="17" height="17" aria-hidden="true" className={styles.actionIconSvg} />
                            </button>
                            <button
                              type="button"
                              className={`${styles.actionIconButton} ${styles.actionDeleteIcon}`}
                              onClick={() => onOpenCancel(item)}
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
                    {totalRequestsCount ? 'Tidak ada pengajuan yang cocok dengan filter.' : 'Belum ada pengajuan izin atau sakit.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </BlueScrollArea>
      </div>
    </article>
  );
}

export function PengajuanIzinEditModal({
  modalRef,
  editItem,
  editType,
  editReason,
  editAttachmentName,
  editAttachmentSize,
  editRemoveAttachment,
  editError,
  updatingEdit,
  editFileInputRef,
  onClose,
  onTypeChange,
  onReasonChange,
  onFileChange,
  onClearAttachment,
  onSubmit,
}: {
  modalRef: RefObject<HTMLDivElement | null>;
  editItem: LeaveRequestItem;
  editType: LeaveType;
  editReason: string;
  editAttachmentName: string;
  editAttachmentSize: number;
  editRemoveAttachment: boolean;
  editError: string;
  updatingEdit: boolean;
  editFileInputRef: RefObject<HTMLInputElement | null>;
  onClose: () => void;
  onTypeChange: (value: LeaveType) => void;
  onReasonChange: (value: string) => void;
  onFileChange: (event: ChangeEvent<HTMLInputElement>) => void;
  onClearAttachment: (markRemoved: boolean) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}) {
  return (
    <div
      ref={modalRef}
      className={styles.modalBackdrop}
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !updatingEdit) onClose();
      }}
    >
      <section className={styles.modalCard} role="dialog" aria-modal="true" aria-labelledby="leave-edit-title" data-gsap-modal-card>
        <div className={styles.modalHeader}>
          <h3 id="leave-edit-title">Edit Pengajuan Izin</h3>
          <button
            type="button"
            className={styles.modalCloseButton}
            onClick={onClose}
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

        <form className={styles.form} onSubmit={onSubmit}>
          <div className={styles.field}>
            <span className={styles.fieldLabel}>Jenis Pengajuan</span>
            <SelectDropdown
              ariaLabel="Jenis Pengajuan"
              value={editType}
              options={LEAVE_TYPE_OPTIONS}
              size="md"
              disabled={updatingEdit}
              className={styles.formSelectDropdown}
              onChange={onTypeChange}
            />
          </div>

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
                onChange={onFileChange}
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
                  onClick={() => onClearAttachment(Boolean(editItem.document_id))}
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
              onChange={(event) => onReasonChange(event.target.value)}
              disabled={updatingEdit}
              placeholder="Tuliskan alasan izin atau kondisi sakit secara jelas..."
            />
            <span className={styles.charHint}>{editReason.length}/500 karakter</span>
          </label>

          <div className={styles.modalActions}>
            <button type="button" className={styles.secondaryButton} onClick={onClose} disabled={updatingEdit}>
              Batal
            </button>
            <button type="submit" className={styles.primaryButton} disabled={updatingEdit}>
              {updatingEdit ? 'Menyimpan...' : 'Simpan Perubahan'}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}

export function PengajuanIzinDetailModal({
  modalRef,
  detailItem,
  onClose,
  onEdit,
}: {
  modalRef: RefObject<HTMLDivElement | null>;
  detailItem: LeaveRequestItem;
  onClose: () => void;
  onEdit: (item: LeaveRequestItem) => void;
}) {
  return (
    <div
      ref={modalRef}
      className={styles.modalBackdrop}
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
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
            onClick={onClose}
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
            <button type="button" className={styles.secondaryButton} onClick={() => onEdit(detailItem)}>
              Edit Pengajuan
            </button>
          )}
          <button type="button" className={`${styles.primaryButton} ${styles.detailDoneButton}`} onClick={onClose}>
            Tutup
          </button>
        </div>
      </section>
    </div>
  );
}

export function PengajuanIzinCancelModal({
  modalRef,
  cancelTarget,
  cancellingId,
  onClose,
  onConfirm,
}: {
  modalRef: RefObject<HTMLDivElement | null>;
  cancelTarget: LeaveRequestItem;
  cancellingId: string | null;
  onClose: () => void;
  onConfirm: () => void;
}) {
  return (
    <div
      ref={modalRef}
      className={styles.modalBackdrop}
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !cancellingId) onClose();
      }}
    >
      <section className={styles.modalCard} role="dialog" aria-modal="true" aria-labelledby="leave-cancel-title" data-gsap-modal-card>
        <div className={styles.modalHeader}>
          <h3 id="leave-cancel-title">Batalkan pengajuan ini?</h3>
          <button
            type="button"
            className={styles.modalCloseButton}
            onClick={onClose}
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
          <button type="button" className={styles.secondaryButton} onClick={onClose} disabled={Boolean(cancellingId)}>
            Kembali
          </button>
          <button type="button" className={styles.dangerButton} onClick={onConfirm} disabled={Boolean(cancellingId)}>
            {cancellingId ? 'Membatalkan...' : 'Ya, Batalkan'}
          </button>
        </div>
      </section>
    </div>
  );
}
