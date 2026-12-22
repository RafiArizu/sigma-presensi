import type { FormEvent } from 'react';
import BlueScrollArea from '../../../components/BlueScrollArea';
import SearchSelectDropdown, { type SearchSelectOption } from '../../../components/SearchSelectDropdown';
import SelectDropdown from '../../../components/SelectDropdown';
import type {
  AttendanceSuggestion,
  EvaluationItem,
  ParticipantOption,
} from '../../../api/staffPenilaian';
import locationStyles from '../../../styles/staffPage/lokasiPage.module.css';
import styles from '../../../styles/staffPage/PenilaianPage.module.css';
import {
  DISCIPLINE_CRITERIA,
  PERFORMANCE_CRITERIA,
  POSISI_SESUAI_OPTIONS,
  formatPenilaianDate,
  scoreLabelText,
  type PenilaianFormState,
  type ScoreCriterionMeta,
} from './penilaianUtils';

function ratingBadgeClass(score: number): string {
  if (score >= 4) return styles.ratingHigh;
  if (score === 3) return styles.ratingMid;
  return styles.ratingLow;
}

export function PenilaianDetailContent({
  selected,
  onClose,
  onEdit,
}: {
  selected: EvaluationItem;
  onClose: () => void;
  onEdit: (item: EvaluationItem) => void;
}) {
  const renderReadOnlyRubricRow = (criterion: ScoreCriterionMeta, val: number) => (
    <div key={criterion.key} className={styles.rubricRow}>
      <div className={styles.criterionInfo}>
        <div className={styles.criterionTitleLine}>
          <strong>{criterion.label}</strong>
        </div>
        <p className={styles.criterionHint}>{criterion.hint}</p>
      </div>
      <span className={styles.detailScoreNum}>{val} / 5</span>
      <span className={`${styles.ratingBadge} ${ratingBadgeClass(val)}`}>
        {scoreLabelText(val)}
      </span>
    </div>
  );

  return (
    <div className={styles.formBody}>
      <div className={styles.detailMetaGrid}>
        <div><small>Sekolah / Kampus</small><strong>{selected.institution_name}</strong></div>
        <div><small>Jurusan</small><strong>{selected.jurusan || 'Belum diisi'}</strong></div>
        <div><small>Divisi</small><strong>{selected.divisi || 'Belum diisi'}</strong></div>
        <div><small>Program</small><strong>{selected.program_type}</strong></div>
      </div>

      <div className={styles.rubricPanel}>
        <div className={styles.rubricHeader}>
          <div className={styles.rubricTitleBlock}>
            <h3>Rincian 9 Kriteria Nilai</h3>
            <p className={styles.rubricLegend}>1 Sangat Kurang · 2 Kurang · 3 Cukup · 4 Baik · 5 Sangat Baik</p>
          </div>
          <span className={`${styles.liveAvgPill} ${Number(selected.average_score) >= 4 ? styles.liveAvgPillHigh : ''}`}>
            Rata-rata: {Number(selected.average_score).toFixed(2)} / 5.00
            {Number(selected.average_score) >= 4 ? ' · Potensi Rekrutmen' : ''}
          </span>
        </div>

        <div className={styles.rubricSectionLabel}><span>A. Kehadiran &amp; Kedisiplinan (2 Kriteria)</span></div>
        {DISCIPLINE_CRITERIA.map((criterion) => renderReadOnlyRubricRow(criterion, selected[criterion.key]))}

        <div className={styles.rubricSectionLabel}><span>B. Kompetensi, Kolaborasi &amp; Output (7 Kriteria)</span></div>
        {PERFORMANCE_CRITERIA.map((criterion) => renderReadOnlyRubricRow(criterion, selected[criterion.key]))}
      </div>

      <div className={styles.detailNotesBox}>
        <small>Posisi yang Sesuai (Rekomendasi Rekrutmen)</small>
        <p>{selected.posisi_sesuai || 'Belum ditentukan'}</p>
      </div>

      <div className={styles.detailNotesBox}>
        <small>Catatan Pembimbing Lapangan</small>
        <p>{selected.catatan || 'Tidak ada catatan tambahan.'}</p>
      </div>

      <div className={styles.detailMetaGrid}>
        <div><small>Periode Prakerin</small><strong>{formatPenilaianDate(selected.start_date)} – {formatPenilaianDate(selected.end_date)}</strong></div>
        <div><small>Penilai</small><strong>{selected.evaluator_name}</strong></div>
        <div><small>Diperbarui Pada</small><strong>{formatPenilaianDate(selected.updated_at)}</strong></div>
        <div><small>Status Penempatan</small><strong>{selected.placement_status}</strong></div>
      </div>

      <div className={styles.modalFooter}>
        <div className={styles.footerScoreSummary}>
          <span>Skor akhir:</span>
          <strong>{Number(selected.average_score).toFixed(2)} / 5.00</strong>
        </div>
        <div className={styles.modalActions}>
          <button type="button" className={styles.secondaryBtn} onClick={onClose}>Tutup</button>
          <button type="button" className={styles.primaryBtn} onClick={() => onEdit(selected)}>Edit Penilaian</button>
        </div>
      </div>
    </div>
  );
}

export function PenilaianFormContent({
  modalMode,
  form,
  participantSelectOptions,
  selectedParticipantProfile,
  suggestion,
  loadingSuggest,
  isSuggestionApplied,
  liveAverage,
  formError,
  saving,
  onFormChange,
  onApplySuggestion,
  onClose,
  onSubmit,
}: {
  modalMode: 'create' | 'edit';
  form: PenilaianFormState;
  participantSelectOptions: SearchSelectOption[];
  selectedParticipantProfile: ParticipantOption | null;
  suggestion: AttendanceSuggestion | null;
  loadingSuggest: boolean;
  isSuggestionApplied: boolean;
  liveAverage: number;
  formError: string;
  saving: boolean;
  onFormChange: (updater: (current: PenilaianFormState) => PenilaianFormState) => void;
  onApplySuggestion: () => void;
  onClose: () => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}) {
  const renderEditableRubricRow = (criterion: ScoreCriterionMeta, suggestedScore?: number | null) => {
    const currentScore = form[criterion.key];
    return (
      <div key={criterion.key} className={styles.rubricRow}>
        <div className={styles.criterionInfo}>
          <div className={styles.criterionTitleLine}>
            <strong>{criterion.label}</strong>
            {suggestedScore != null && (
              <span className={styles.suggestTag}>Saran sistem: {suggestedScore}/5</span>
            )}
          </div>
          <p className={styles.criterionHint}>{criterion.hint}</p>
        </div>

        <div className={styles.segmentedTrack} role="group" aria-label={`Nilai ${criterion.label}`}>
          {[1, 2, 3, 4, 5].map((value) => (
            <button
              key={value}
              type="button"
              className={`${styles.segmentBtn} ${currentScore === value ? styles.segmentBtnActive : ''}`}
              aria-pressed={currentScore === value}
              aria-label={`${criterion.label}: ${value} dari 5 (${scoreLabelText(value)})`}
              onClick={() => onFormChange((current) => ({ ...current, [criterion.key]: value }))}
            >
              {value}
            </button>
          ))}
        </div>

        <span className={`${styles.ratingBadge} ${ratingBadgeClass(currentScore)}`}>
          {scoreLabelText(currentScore)}
        </span>
      </div>
    );
  };

  return (
    <form className={styles.formBody} onSubmit={onSubmit}>
      <div className={styles.topFieldsSingle}>
        <SearchSelectDropdown
          label="Pilih Peserta"
          required
          size="lg"
          value={form.placementId}
          options={participantSelectOptions}
          disabled={modalMode === 'edit'}
          placeholder="Pilih peserta PKL / Magang"
          searchPlaceholder="Cari nama, sekolah, jurusan, divisi..."
          emptyText="Belum ada data peserta dalam penempatan"
          onChange={(nextPlacementId) => onFormChange((current) => ({ ...current, placementId: nextPlacementId }))}
        />
      </div>

      {selectedParticipantProfile && (
        <div className={styles.participantContextBar}>
          <div className={styles.participantContextMeta}>
            <span className={styles.contextItem}>
              <span className={styles.contextLabel}>Institusi:</span>
              <span className={styles.contextValue}>{selectedParticipantProfile.institution_name}</span>
            </span>
            <span className={styles.contextDot} aria-hidden="true">·</span>
            <span className={styles.contextItem}>
              <span className={styles.contextLabel}>Jurusan:</span>
              <span className={selectedParticipantProfile.jurusan ? styles.contextValue : styles.contextMuted}>
                {selectedParticipantProfile.jurusan || 'Belum diisi'}
              </span>
            </span>
            <span className={styles.contextDot} aria-hidden="true">·</span>
            <span className={styles.contextItem}>
              <span className={styles.contextLabel}>Divisi:</span>
              <span className={selectedParticipantProfile.divisi ? styles.contextValue : styles.contextMuted}>
                {selectedParticipantProfile.divisi || 'Belum diisi'}
              </span>
            </span>
            <span className={styles.contextDot} aria-hidden="true">·</span>
            <span className={styles.contextItem}>
              <span className={styles.contextLabel}>Periode:</span>
              <span className={styles.contextValue}>
                {formatPenilaianDate(selectedParticipantProfile.start_date)} – {formatPenilaianDate(selectedParticipantProfile.end_date)}
              </span>
            </span>
          </div>
          <span className={styles.programTag}>{selectedParticipantProfile.program_type}</span>
        </div>
      )}

      <div className={styles.rubricPanel}>
        <div className={styles.rubricHeader}>
          <div className={styles.rubricTitleBlock}>
            <h3>Rubrik Penilaian (9 Kriteria)</h3>
            <p className={styles.rubricLegend}>1 Sangat Kurang · 2 Kurang · 3 Cukup · 4 Baik · 5 Sangat Baik</p>
          </div>
          <span className={`${styles.liveAvgPill} ${liveAverage >= 4 ? styles.liveAvgPillHigh : ''}`}>
            Rata-rata: {liveAverage.toFixed(2)} / 5.00
            {liveAverage >= 4 ? ' · Potensi Rekrutmen' : ''}
          </span>
        </div>

        <div className={styles.rubricSectionLabel}>
          <span>A. Kehadiran &amp; Kedisiplinan</span>
          <span>2 Kriteria</span>
        </div>

        {form.placementId && (
          <div className={styles.suggestInlineBar}>
            <div className={styles.suggestInlineText}>
              {loadingSuggest ? (
                <span>Menghitung rekomendasi Kehadiran &amp; Disiplin dari data presensi...</span>
              ) : suggestion ? (
                <>
                  <strong>Rekomendasi Presensi:</strong>{' '}
                  Kehadiran <b>{suggestion.suggested_kehadiran}/5</b> (
                  {suggestion.attendance_rate !== null ? `${suggestion.attendance_rate}%` : 'belum ada sesi'}), Disiplin{' '}
                  <b>{suggestion.suggested_disiplin}/5</b> (
                  {suggestion.on_time_rate !== null ? `${suggestion.on_time_rate}% tepat waktu` : 'belum ada hadir'}) ·{' '}
                  {suggestion.present_days} hadir, {suggestion.late_days} telat, {suggestion.leave_days} izin, {suggestion.absent_days} alpha.
                </>
              ) : (
                <span>Belum ada rekaman sesi presensi pada periode ini (nilai awal netral 3/5).</span>
              )}
            </div>
            <button
              type="button"
              className={`${styles.suggestApplyBtn} ${isSuggestionApplied ? styles.suggestApplyBtnApplied : ''}`}
              disabled={loadingSuggest || !suggestion || isSuggestionApplied}
              onClick={onApplySuggestion}
            >
              {isSuggestionApplied ? 'Saran Diterapkan' : 'Terapkan Saran'}
            </button>
          </div>
        )}

        {DISCIPLINE_CRITERIA.map((criterion) => {
          const suggestedScore = suggestion
            ? criterion.key === 'kehadiran'
              ? suggestion.suggested_kehadiran
              : suggestion.suggested_disiplin
            : null;
          return renderEditableRubricRow(criterion, suggestedScore);
        })}

        <div className={styles.rubricSectionLabel}>
          <span>B. Kompetensi Teknis, Kolaborasi &amp; Output</span>
          <span>7 Kriteria</span>
        </div>

        {PERFORMANCE_CRITERIA.map((criterion) => renderEditableRubricRow(criterion))}
      </div>

      <div className={styles.bottomNotesGrid}>
        <SelectDropdown
          label="Posisi yang Sesuai (Opsional)"
          size="lg"
          value={form.posisiSesuai}
          options={POSISI_SESUAI_OPTIONS}
          onChange={(nextValue) => onFormChange((current) => ({ ...current, posisiSesuai: nextValue }))}
        />
        <div className={styles.fieldGroup}>
          <div className={styles.fieldLabelRow}>
            <label htmlFor="eval-notes-input" className={styles.fieldLabel}>
              Catatan Pembimbing Lapangan (Opsional)
            </label>
            <span className={styles.charCounter}>{form.catatan.length}/2000</span>
          </div>
          <textarea
            id="eval-notes-input"
            className={styles.textareaInput}
            maxLength={2000}
            placeholder="Tuliskan evaluasi kualitas kerja, kekuatan utama, area pengembangan, dan pertimbangan rekrutmen..."
            value={form.catatan}
            onChange={(event) => onFormChange((current) => ({ ...current, catatan: event.target.value }))}
          />
        </div>
      </div>

      {formError && <p className={styles.errorBox} role="alert">{formError}</p>}

      <div className={styles.modalFooter}>
        <div className={styles.footerScoreSummary}>
          <span>Rata-rata akhir:</span>
          <strong>{liveAverage.toFixed(2)} / 5.00</strong>
          {liveAverage >= 4 && <span className={`${styles.ratingBadge} ${styles.ratingHigh}`}>Potensi Rekrutmen</span>}
        </div>
        <div className={styles.modalActions}>
          <button type="button" className={styles.secondaryBtn} disabled={saving} onClick={onClose}>Batal</button>
          <button type="submit" className={styles.primaryBtn} disabled={saving}>
            {saving ? 'Menyimpan...' : modalMode === 'edit' ? 'Simpan Perubahan' : 'Simpan Penilaian'}
          </button>
        </div>
      </div>
    </form>
  );
}

export function PenilaianDeleteModal({
  target,
  deletingId,
  onClose,
  onConfirm,
}: {
  target: EvaluationItem;
  deletingId: string | null;
  onClose: () => void;
  onConfirm: () => void;
}) {
  return (
    <div
      className={locationStyles.deleteModalBackdrop}
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !deletingId) onClose();
      }}
    >
      <section
        className={locationStyles.deleteModal}
        role="dialog"
        aria-modal="true"
        aria-labelledby="delete-evaluation-title"
        aria-describedby="delete-evaluation-desc"
      >
        <div className={locationStyles.deleteModalIcon} aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M12 3 2.8 20h18.4L12 3Z" />
            <path d="M12 9v4m0 4h.01" />
          </svg>
        </div>
        <div className={locationStyles.deleteModalContent}>
          <span className={locationStyles.kicker}>KONFIRMASI TINDAKAN</span>
          <h2 id="delete-evaluation-title">Hapus penilaian peserta?</h2>
          <p id="delete-evaluation-desc">
            Data evaluasi akhir untuk <strong>{target.participant_name}</strong> akan dihapus.
          </p>
        </div>
        <div className={locationStyles.deleteModalActions}>
          <button className={locationStyles.deleteCancel} type="button" disabled={Boolean(deletingId)} onClick={onClose}>Batal</button>
          <button className={locationStyles.deleteConfirm} type="button" disabled={Boolean(deletingId)} onClick={onConfirm}>
            {deletingId ? 'Menghapus...' : 'Hapus penilaian'}
          </button>
        </div>
      </section>
    </div>
  );
}

export function PenilaianModalShell({
  modalMode,
  selected,
  saving,
  onClose,
  children,
}: {
  modalMode: 'create' | 'edit' | 'detail';
  selected: EvaluationItem | null;
  saving: boolean;
  onClose: () => void;
  children: React.ReactNode;
}) {
  return (
    <div
      className="user-create-modal-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !saving) onClose();
      }}
    >
      <BlueScrollArea className={styles.modalScroll}>
        <section className={styles.modalCard} role="dialog" aria-modal="true" aria-labelledby="evaluation-modal-title">
          <div className={styles.modalHeader}>
            <div>
              <span className={styles.kicker}>
                {modalMode === 'detail'
                  ? 'DETAIL PENILAIAN PESERTA'
                  : modalMode === 'edit'
                    ? 'PERBARUI PENILAIAN'
                    : 'PENILAIAN PESERTA BARU'}
              </span>
              <h2 id="evaluation-modal-title">
                {modalMode === 'detail'
                  ? selected?.participant_name
                  : modalMode === 'edit'
                    ? `Edit Penilaian — ${selected?.participant_name}`
                    : 'Input Penilaian Peserta PKL / Magang'}
              </h2>
              {modalMode !== 'detail' && (
                <p className={styles.modalSubtitle}>
                  Evaluasi Akhir menilai keseluruhan performa peserta selama periode penempatan.
                </p>
              )}
            </div>
            <button type="button" className={styles.closeButton} onClick={() => !saving && onClose()} aria-label="Tutup modal penilaian">
              ×
            </button>
          </div>
          {children}
        </section>
      </BlueScrollArea>
    </div>
  );
}
