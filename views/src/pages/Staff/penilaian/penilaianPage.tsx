import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import BlueScrollArea from '../../../components/BlueScrollArea';
import LocationFeedback from '../../../components/LocationFeedback';
import SearchInput from '../../../components/SearchInput';
import { type SearchSelectOption } from '../../../components/SearchSelectDropdown';
import SelectDropdown, { type SelectDropdownOption } from '../../../components/SelectDropdown';
import UsersPageShell from '../../../components/usersPageShell';
import {
  deleteStaffEvaluation,
  fetchEvaluationSuggestion,
  fetchStaffEvaluationsOverview,
  saveStaffEvaluation,
  type AttendanceSuggestion,
  type EvaluationItem,
  type EvaluationSortOrder,
  type ParticipantOption,
} from '../../../api/staffPenilaian';
import deleteIcon from '../../../assets/icons/icon-delete.svg';
import editOrUpdateIcon from '../../../assets/icons/icon-edit-or-update.svg';
import searchIcon from '../../../assets/icons/icons-search.svg';
import '../../../styles/AppShell.css';
import locationStyles from '../../../styles/staffPage/lokasiPage.module.css';
import styles from '../../../styles/staffPage/PenilaianPage.module.css';
import {
  PT_VAIOTECH_DIVISIONS,
  SCORE_CRITERIA,
  SORT_OPTIONS,
  computeClientAverage,
  createBlankForm,
  formatPenilaianDate,
  isKnownDivision,
  type PenilaianFormState,
} from './penilaianUtils';
import {
  PenilaianDeleteModal,
  PenilaianDetailContent,
  PenilaianFormContent,
  PenilaianModalShell,
} from './PenilaianComponents';

function ClipboardCheckIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M9 4h6a2 2 0 0 1 2 2v1H7V6a2 2 0 0 1 2-2Z" />
      <path d="M7 5H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2" />
      <path d="m9 14 2 2 4-4" />
    </svg>
  );
}

function StarMetricIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="m12 3.5 2.7 5.5 6.1.9-4.4 4.3 1 6.1L12 17.4 6.6 20.3l1-6.1-4.4-4.3 6.1-.9L12 3.5Z" />
    </svg>
  );
}

function BriefcaseCheckIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3" y="7" width="18" height="13" rx="2" />
      <path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
      <path d="m9.5 13.5 1.8 1.8 3.2-3.6" />
    </svg>
  );
}

export default function StaffEvaluationPage() {
  const [evaluations, setEvaluations] = useState<EvaluationItem[]>([]);
  const [participants, setParticipants] = useState<ParticipantOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [search, setSearch] = useState('');
  const [divisiFilter, setDivisiFilter] = useState('all');
  const [sortOrder, setSortOrder] = useState<EvaluationSortOrder>('average_desc');

  const [modalMode, setModalMode] = useState<'create' | 'edit' | 'detail' | null>(null);
  const [selected, setSelected] = useState<EvaluationItem | null>(null);
  const [form, setForm] = useState<PenilaianFormState>(createBlankForm);
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  const [suggestion, setSuggestion] = useState<AttendanceSuggestion | null>(null);
  const [loadingSuggest, setLoadingSuggest] = useState(false);

  const [pendingDelete, setPendingDelete] = useState<EvaluationItem | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    message: string;
    subtitle?: string;
    variant: 'success' | 'danger';
  } | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const overview = await fetchStaffEvaluationsOverview();
      setEvaluations(overview.evaluations);
      setParticipants(overview.participants);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Data penilaian gagal dimuat');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useEffect(() => {
    if (!pendingDelete && !modalMode) return undefined;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (pendingDelete && !deletingId) {
        setPendingDelete(null);
        return;
      }
      if (modalMode && !saving) setModalMode(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [pendingDelete, deletingId, modalMode, saving]);

  useEffect(() => {
    if (modalMode !== 'create' && modalMode !== 'edit') return undefined;
    if (!form.placementId) {
      setSuggestion(null);
      return undefined;
    }

    let cancelled = false;
    setLoadingSuggest(true);
    fetchEvaluationSuggestion(form.placementId)
      .then((nextSuggestion) => {
        if (!cancelled) setSuggestion(nextSuggestion);
      })
      .catch(() => {
        if (!cancelled) setSuggestion(null);
      })
      .finally(() => {
        if (!cancelled) setLoadingSuggest(false);
      });

    return () => {
      cancelled = true;
    };
  }, [modalMode, form.placementId]);

  const divisiOptions = useMemo<SelectDropdownOption[]>(() => {
    const unique = new Set<string>(PT_VAIOTECH_DIVISIONS);
    for (const item of evaluations) if (item.divisi) unique.add(item.divisi);
    for (const item of participants) if (item.divisi) unique.add(item.divisi);
    return [{ value: 'all', label: 'Semua divisi' }, ...Array.from(unique).map((divisi) => ({ value: divisi, label: divisi }))];
  }, [evaluations, participants]);

  const participantSelectOptions = useMemo<SearchSelectOption[]>(
    () =>
      participants.map((item) => ({
        value: item.placement_id,
        label: item.participant_name,
        description: `${item.institution_name}${item.divisi ? ` · ${item.divisi}` : ''} · ${item.program_type}`,
        keywords: `${item.jurusan ?? ''} ${item.divisi ?? ''} ${item.institution_name}`,
      })),
    [participants],
  );

  const visibleEvaluations = useMemo(() => {
    const query = search.trim().toLowerCase();
    const filtered = evaluations.filter((item) => {
      if (divisiFilter !== 'all' && (item.divisi ?? '').toLowerCase() !== divisiFilter.toLowerCase()) return false;
      if (query) {
        const haystack = [item.participant_name, item.institution_name, item.jurusan ?? '', item.divisi ?? '', item.posisi_sesuai ?? ''].join(' ').toLowerCase();
        if (!haystack.includes(query)) return false;
      }
      return true;
    });

    return [...filtered].sort((a, b) => {
      if (sortOrder === 'name_asc') {
        const byName = a.participant_name.localeCompare(b.participant_name, 'id', { sensitivity: 'base' });
        return byName !== 0 ? byName : Number(b.average_score) - Number(a.average_score);
      }
      if (sortOrder === 'updated_desc') return Date.parse(b.updated_at) - Date.parse(a.updated_at);
      const byScore = Number(b.average_score) - Number(a.average_score);
      return byScore !== 0 ? byScore : a.participant_name.localeCompare(b.participant_name, 'id', { sensitivity: 'base' });
    });
  }, [divisiFilter, evaluations, search, sortOrder]);

  const summaryMetrics = useMemo(() => {
    const total = evaluations.length;
    if (total === 0) return { total: 0, averageText: '0.00', recruitmentPotential: 0 };
    const avgSum = evaluations.reduce((sum, item) => sum + Number(item.average_score || 0), 0);
    return {
      total,
      averageText: (avgSum / total).toFixed(2),
      recruitmentPotential: evaluations.filter((item) => Number(item.average_score) >= 4).length,
    };
  }, [evaluations]);

  const hasActiveFilter = Boolean(search.trim() || divisiFilter !== 'all');

  function resetAllFilters() {
    setSearch('');
    setDivisiFilter('all');
  }

  const selectedParticipantProfile = useMemo(() => {
    if (!form.placementId) return null;
    const fromParticipants = participants.find((item) => item.placement_id === form.placementId);
    if (fromParticipants) return fromParticipants;
    if (selected && selected.placement_id === form.placementId) {
      return {
        placement_id: selected.placement_id,
        participant_user_id: selected.participant_user_id,
        participant_name: selected.participant_name,
        institution_name: selected.institution_name,
        program_type: selected.program_type,
        jurusan: selected.jurusan,
        divisi: selected.divisi,
        start_date: selected.start_date,
        end_date: selected.end_date,
        placement_status: selected.placement_status,
      };
    }
    return null;
  }, [form.placementId, participants, selected]);

  const liveAverage = useMemo(() => computeClientAverage(form), [form]);
  const isSuggestionApplied = Boolean(
    suggestion &&
    form.kehadiran === suggestion.suggested_kehadiran &&
    form.disiplin === suggestion.suggested_disiplin,
  );

  function openCreateModal() {
    setSelected(null);
    setForm(createBlankForm());
    setSuggestion(null);
    setFormError('');
    setModalMode('create');
  }

  function openEditModal(item: EvaluationItem) {
    setSelected(item);
    setForm({
      placementId: item.placement_id,
      kehadiran: item.kehadiran,
      disiplin: item.disiplin,
      skill_teknis: item.skill_teknis,
      komunikasi: item.komunikasi,
      inisiatif: item.inisiatif,
      kerjasama: item.kerjasama,
      problem_solving: item.problem_solving,
      sikap_kerja: item.sikap_kerja,
      hasil_kerja: item.hasil_kerja,
      posisiSesuai: isKnownDivision(item.posisi_sesuai) ? (item.posisi_sesuai ?? '') : '',
      catatan: item.catatan ?? '',
    });
    setSuggestion(null);
    setFormError('');
    setModalMode('edit');
  }

  function applySuggestion() {
    if (!suggestion) return;
    setForm((current) => ({
      ...current,
      kehadiran: suggestion.suggested_kehadiran,
      disiplin: suggestion.suggested_disiplin,
    }));
  }

  async function submitForm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError('');
    if (modalMode === 'create' && !form.placementId) {
      setFormError('Pilih peserta yang akan dinilai terlebih dahulu.');
      return;
    }

    setSaving(true);
    try {
      const isEdit = modalMode === 'edit' && selected;
      const baseScoresAndNotes = {
        evaluationType: 'final' as const,
        kehadiran: form.kehadiran,
        disiplin: form.disiplin,
        skill_teknis: form.skill_teknis,
        komunikasi: form.komunikasi,
        inisiatif: form.inisiatif,
        kerjasama: form.kerjasama,
        problem_solving: form.problem_solving,
        sikap_kerja: form.sikap_kerja,
        hasil_kerja: form.hasil_kerja,
        posisiSesuai: form.posisiSesuai.trim() || null,
        catatan: form.catatan.trim() || null,
      };
      const saved = await saveStaffEvaluation(
        isEdit ? baseScoresAndNotes : { placementId: form.placementId, ...baseScoresAndNotes },
        isEdit ? selected.id : undefined,
      );
      if (saved) {
        if (divisiFilter !== 'all' && (saved.divisi ?? '').toLowerCase() !== divisiFilter.toLowerCase()) setDivisiFilter('all');
        const q = search.trim().toLowerCase();
        if (q && ![saved.participant_name, saved.institution_name, saved.jurusan ?? '', saved.divisi ?? '', saved.posisi_sesuai ?? ''].join(' ').toLowerCase().includes(q)) {
          setSearch('');
        }
      }
      await loadData();
      setModalMode(null);
      setFeedback({ message: isEdit ? 'Penilaian Berhasil Diperbarui' : 'Penilaian Peserta Berhasil Disimpan', variant: 'success' });
    } catch (reason) {
      setFormError(reason instanceof Error ? reason.message : 'Gagal menyimpan penilaian');
    } finally {
      setSaving(false);
    }
  }

  async function confirmDelete() {
    if (!pendingDelete) return;
    setDeletingId(pendingDelete.id);
    setError('');
    try {
      await deleteStaffEvaluation(pendingDelete.id);
      await loadData();
      setPendingDelete(null);
      setFeedback({
        message: 'Penilaian Berhasil Dihapus',
        subtitle: 'Data penilaian peserta telah dihapus dari daftar aktif SIGMA.',
        variant: 'danger',
      });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Penilaian gagal dihapus');
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <UsersPageShell
      role="staff_presensi"
      eyebrow="STAFF PRESENSI / PENILAIAN PESERTA"
      title="Penilaian & Evaluasi Peserta"
      description="Evaluasi akhir dan pemetaan potensi rekrutmen peserta PKL & Magang (Khusus Staff Presensi)."
    >
      <div className={styles.page}>
        <section className={styles.heroCard}>
          <div>
            <span className={styles.kicker}>EVALUASI &amp; REKRUTMEN INTERNAL</span>
            <h1>Penilaian Peserta PKL &amp; Magang</h1>
            <p>Kelola 9 kriteria evaluasi skala 1–5 beserta rekomendasi posisi dan catatan pembimbing.</p>
          </div>
          <button type="button" className={locationStyles.primaryButton} onClick={openCreateModal}>
            <span aria-hidden="true">+</span>Tambah Penilaian
          </button>
        </section>

        <section className={styles.metrics} aria-label="Ringkasan penilaian peserta">
          <article className={`${styles.metricCard} ${styles.metricBlue}`}>
            <span className={styles.metricIcon}><ClipboardCheckIcon /></span>
            <div><span className={styles.metricLabel}>Total penilaian</span><strong className={styles.metricValue}>{summaryMetrics.total}</strong></div>
          </article>
          <article className={`${styles.metricCard} ${styles.metricGold}`}>
            <span className={styles.metricIcon}><StarMetricIcon /></span>
            <div><span className={styles.metricLabel}>Rata-rata skor (1–5)</span><strong className={styles.metricValue}>{summaryMetrics.averageText}</strong></div>
          </article>
          <article className={`${styles.metricCard} ${styles.metricTeal}`}>
            <span className={styles.metricIcon}><BriefcaseCheckIcon /></span>
            <div><span className={styles.metricLabel}>Potensi rekrutmen (≥ 4.00)</span><strong className={styles.metricValue}>{summaryMetrics.recruitmentPotential}</strong></div>
          </article>
        </section>

        <section className={styles.filtersCard} aria-label="Filter penilaian peserta">
          <SearchInput label="Cari Peserta / Sekolah / Posisi" value={search} onChange={setSearch} placeholder="Ketik nama, sekolah, jurusan, atau posisi..." size="md" />
          <SelectDropdown label="Divisi" value={divisiFilter} options={divisiOptions} onChange={setDivisiFilter} size="md" />
          <SelectDropdown label="Urutkan" value={sortOrder} options={SORT_OPTIONS} onChange={setSortOrder} size="md" />
        </section>

        {error && <p className={styles.errorBox} role="alert">{error}</p>}

        <section className={styles.tableCard}>
          <div className={styles.tableToolbar}>
            <div>
              <span className={styles.kicker}>DAFTAR PENILAIAN</span>
              <h2>Rekap evaluasi peserta</h2>
            </div>
            <div className={styles.toolbarMeta}>
              <span className={styles.scaleHint}>Skala: 1 = Sangat Kurang · 5 = Sangat Baik</span>
              <span>{visibleEvaluations.length} dari {evaluations.length} data ditampilkan</span>
              {hasActiveFilter && (
                <button type="button" className={styles.resetFilterBtn} onClick={resetAllFilters}>Reset Filter</button>
              )}
            </div>
          </div>

          <BlueScrollArea className={styles.tableWrap}>
            <div className={styles.tableHScroll}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>Peserta</th>
                    <th>Sekolah &amp; Jurusan</th>
                    <th>Divisi</th>
                    <th>Periode</th>
                    {SCORE_CRITERIA.map((criterion) => (
                      <th key={criterion.key} className={styles.thCenter} title={criterion.label}>{criterion.shortLabel}</th>
                    ))}
                    <th className={styles.thCenter}>Rata-rata</th>
                    <th>Posisi Sesuai</th>
                    <th>Catatan</th>
                    <th className={styles.thCenter}>Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  {loading ? (
                    <tr><td className={styles.emptyCell} colSpan={17}>Memuat data penilaian peserta...</td></tr>
                  ) : visibleEvaluations.length === 0 ? (
                    <tr>
                      <td className={styles.emptyCell} colSpan={17}>
                        {evaluations.length ? (
                          <div className={styles.emptyFilteredBox}>
                            <span>Tidak ada penilaian yang sesuai dengan filter ({evaluations.length} data tersimpan).</span>
                            <button type="button" className={styles.resetFilterBtn} onClick={resetAllFilters}>Tampilkan Semua Data</button>
                          </div>
                        ) : (
                          'Belum ada data penilaian peserta. Klik "+ Tambah Penilaian" untuk mulai menilai.'
                        )}
                      </td>
                    </tr>
                  ) : (
                    visibleEvaluations.map((item) => {
                      const avg = Number(item.average_score);
                      const avgClass = avg >= 4 ? styles.avgHigh : avg >= 3 ? styles.avgMid : styles.avgLow;
                      return (
                        <tr key={item.id}>
                          <td className={styles.primaryCell}><strong>{item.participant_name}</strong><small>{item.program_type}</small></td>
                          <td className={styles.primaryCell}><strong>{item.institution_name}</strong><small>{item.jurusan || 'Jurusan belum diisi'}</small></td>
                          <td>{item.divisi || '-'}</td>
                          <td>{formatPenilaianDate(item.start_date)} – {formatPenilaianDate(item.end_date)}</td>
                          {SCORE_CRITERIA.map((criterion) => (
                            <td key={criterion.key} className={styles.tdCenter}>
                              <span className={styles.scoreChip} title={`${criterion.label}: ${item[criterion.key]}/5`}>{item[criterion.key]}</span>
                            </td>
                          ))}
                          <td className={styles.tdCenter}>
                            <span className={`${styles.avgBadge} ${avgClass}`}>{avg.toFixed(2)}</span>
                            {avg >= 4 && <span className={styles.recruitFlag}>Potensi</span>}
                          </td>
                          <td>{item.posisi_sesuai || '-'}</td>
                          <td><div className={styles.notePreview} title={item.catatan ?? '-'}>{item.catatan || '-'}</div></td>
                          <td>
                            <div className="staff-participant-actions">
                              <button type="button" className="staff-action-icon-btn staff-action-detail-icon" onClick={() => { setSelected(item); setModalMode('detail'); }} aria-label={`Detail penilaian ${item.participant_name}`} title="Detail">
                                <img src={searchIcon} alt="" aria-hidden="true" className="staff-action-icon-svg" />
                              </button>
                              <button type="button" className="staff-action-icon-btn staff-action-edit-icon" onClick={() => openEditModal(item)} aria-label={`Edit penilaian ${item.participant_name}`} title="Edit">
                                <img src={editOrUpdateIcon} alt="" aria-hidden="true" className="staff-action-icon-svg" />
                              </button>
                              <button type="button" className="staff-action-icon-btn staff-action-delete-icon" onClick={() => setPendingDelete(item)} aria-label={`Hapus penilaian ${item.participant_name}`} title="Hapus">
                                <img src={deleteIcon} alt="" aria-hidden="true" className="staff-action-icon-svg" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </BlueScrollArea>
        </section>
      </div>

      {modalMode && (
        <PenilaianModalShell modalMode={modalMode} selected={selected} saving={saving} onClose={() => setModalMode(null)}>
          {modalMode === 'detail' && selected ? (
            <PenilaianDetailContent selected={selected} onClose={() => setModalMode(null)} onEdit={openEditModal} />
          ) : (
            <PenilaianFormContent
              modalMode={modalMode === 'edit' ? 'edit' : 'create'}
              form={form}
              participantSelectOptions={participantSelectOptions}
              selectedParticipantProfile={selectedParticipantProfile}
              suggestion={suggestion}
              loadingSuggest={loadingSuggest}
              isSuggestionApplied={isSuggestionApplied}
              liveAverage={liveAverage}
              formError={formError}
              saving={saving}
              onFormChange={setForm}
              onApplySuggestion={applySuggestion}
              onClose={() => setModalMode(null)}
              onSubmit={submitForm}
            />
          )}
        </PenilaianModalShell>
      )}

      {feedback && (
        <LocationFeedback message={feedback.message} subtitle={feedback.subtitle} variant={feedback.variant} resource="evaluation" onClose={() => setFeedback(null)} />
      )}

      {pendingDelete && (
        <PenilaianDeleteModal target={pendingDelete} deletingId={deletingId} onClose={() => setPendingDelete(null)} onConfirm={() => void confirmDelete()} />
      )}
    </UsersPageShell>
  );
}
