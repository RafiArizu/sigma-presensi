import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import gsap from 'gsap';
import BlueScrollArea from '../../../components/BlueScrollArea';
import DeleteConfirmModal from '../../../components/DeleteConfirmModal';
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
  SORT_OPTIONS,
  buildPosisiSesuaiOptions,
  computeClientAverage,
  createBlankForm,
  formatPenilaianDate,
  isKnownDivision,
  type PenilaianFormState,
} from './penilaianUtils';
import {
  PenilaianDetailContent,
  PenilaianFormContent,
  PenilaianModalShell,
} from './PenilaianComponents';

function ClipboardCheckIcon() {
  return (
    <svg className="dashboard-icon" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M9 4h6a2 2 0 0 1 2 2v1H7V6a2 2 0 0 1 2-2Z" />
      <path d="M7 5H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2" />
      <path d="m9 14 2 2 4-4" />
    </svg>
  );
}

function StarMetricIcon() {
  return (
    <svg className="dashboard-icon" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="m12 3.5 2.7 5.5 6.1.9-4.4 4.3 1 6.1L12 17.4 6.6 20.3l1-6.1-4.4-4.3 6.1-.9L12 3.5Z" />
    </svg>
  );
}

function BriefcaseCheckIcon() {
  return (
    <svg className="dashboard-icon" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3" y="7" width="18" height="13" rx="2" />
      <path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
      <path d="m9.5 13.5 1.8 1.8 3.2-3.6" />
    </svg>
  );
}

const PENILAIAN_ANIMATION_DURATION = 0.52;

export default function StaffEvaluationPage() {
  const [evaluations, setEvaluations] = useState<EvaluationItem[]>([]);
  const [participants, setParticipants] = useState<ParticipantOption[]>([]);
  const [divisions, setDivisions] = useState<string[]>([]);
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

  const [pageRootNode, setPageRootNode] = useState<HTMLDivElement | null>(null);
  const setPageRootRef = useCallback((node: HTMLDivElement | null) => {
    setPageRootNode(node);
  }, []);
  const hasPlayedEntranceRef = useRef(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const overview = await fetchStaffEvaluationsOverview();
      setEvaluations(overview.evaluations);
      setParticipants(overview.participants);
      setDivisions(overview.divisions);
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
    const unique = new Set<string>(divisions);
    for (const item of evaluations) if (item.posisi_sesuai) unique.add(item.posisi_sesuai);
    return [{ value: 'all', label: 'Semua divisi' }, ...Array.from(unique).map((divisi) => ({ value: divisi, label: divisi }))];
  }, [divisions, evaluations]);

  const posisiSesuaiOptions = useMemo<SelectDropdownOption[]>(
    () => buildPosisiSesuaiOptions(divisions),
    [divisions],
  );

  const participantSelectOptions = useMemo<SearchSelectOption[]>(
    () =>
      participants.map((item) => ({
        value: item.placement_id,
        label: item.participant_name,
        description: `${item.institution_name} · ${item.program_type}`,
        keywords: `${item.jurusan ?? ''} ${item.institution_name}`,
      })),
    [participants],
  );

  const visibleEvaluations = useMemo(() => {
    const query = search.trim().toLowerCase();
    const filtered = evaluations.filter((item) => {
      if (divisiFilter !== 'all' && (item.posisi_sesuai ?? '').toLowerCase() !== divisiFilter.toLowerCase()) return false;
      if (query) {
        const haystack = [item.participant_name, item.institution_name, item.jurusan ?? '', item.posisi_sesuai ?? ''].join(' ').toLowerCase();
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
      posisiSesuai: isKnownDivision(item.posisi_sesuai, divisions) ? (item.posisi_sesuai ?? '') : '',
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
        if (divisiFilter !== 'all' && (saved.posisi_sesuai ?? '').toLowerCase() !== divisiFilter.toLowerCase()) setDivisiFilter('all');
        const q = search.trim().toLowerCase();
        if (q && ![saved.participant_name, saved.institution_name, saved.jurusan ?? '', saved.posisi_sesuai ?? ''].join(' ').toLowerCase().includes(q)) {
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

  // Stage 1: Load animasi halaman immediately after UsersPageShell mounts the page DOM
  useLayoutEffect(() => {
    if (!pageRootNode || hasPlayedEntranceRef.current) return undefined;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      hasPlayedEntranceRef.current = true;
      return undefined;
    }

    const ctx = gsap.context(() => {
      const heroEl = pageRootNode.querySelector<HTMLElement>('[data-gsap-hero]');
      const metricEls = pageRootNode.querySelectorAll<HTMLElement>('[data-gsap-metric]');
      const tableCardEl = pageRootNode.querySelector<HTMLElement>('[data-gsap-table-card]');
      const filtersEl = pageRootNode.querySelector<HTMLElement>('[data-gsap-eval-filters]');

      const tl = gsap.timeline({
        defaults: { duration: PENILAIAN_ANIMATION_DURATION, ease: 'power3.out', overwrite: 'auto' },
        onComplete: () => {
          hasPlayedEntranceRef.current = true;
        },
      });

      if (heroEl) tl.fromTo(heroEl, { opacity: 0, y: 10 }, { opacity: 1, y: 0, clearProps: 'transform,opacity' }, 0);
      if (metricEls.length > 0) tl.fromTo(metricEls, { opacity: 0, y: 14 }, { opacity: 1, y: 0, stagger: 0.06, clearProps: 'transform,opacity' }, 0.06);
      if (tableCardEl) tl.fromTo(tableCardEl, { opacity: 0, y: 16 }, { opacity: 1, y: 0, clearProps: 'transform,opacity' }, 0.14);
      if (filtersEl) tl.fromTo(filtersEl, { opacity: 0, y: 8 }, { opacity: 1, y: 0, clearProps: 'transform,opacity' }, 0.2);
    }, pageRootNode);

    return () => ctx.revert();
  }, [pageRootNode]);

  // Stage 2: Animate Daftar Penilaian table & rows after API data finishes loading
  useLayoutEffect(() => {
    if (!pageRootNode || loading) return undefined;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;

    const tableWrapEl = pageRootNode.querySelector<HTMLElement>('[data-gsap-eval-table]');
    const scrollWrapEl = tableWrapEl?.closest<HTMLElement>('.sigma-blue-scroll') ?? null;
    const prevScrollOverflow = scrollWrapEl ? scrollWrapEl.style.overflow : '';
    const prevTableOverflow = tableWrapEl ? tableWrapEl.style.overflow : '';

    if (scrollWrapEl) scrollWrapEl.style.overflow = 'hidden';
    if (tableWrapEl) tableWrapEl.style.overflow = 'hidden';

    const restoreOverflow = () => {
      if (scrollWrapEl) scrollWrapEl.style.overflow = prevScrollOverflow;
      if (tableWrapEl) tableWrapEl.style.overflow = prevTableOverflow;
    };

    const ctx = gsap.context(() => {
      const rows = Array.from(pageRootNode.querySelectorAll<HTMLElement>('[data-gsap-eval-row]')).slice(0, 8);
      const tl = gsap.timeline({
        defaults: { ease: 'power3.out', overwrite: 'auto' },
        onComplete: restoreOverflow,
      });

      if (tableWrapEl) {
        tl.fromTo(
          tableWrapEl,
          { opacity: 0, y: 10 },
          { opacity: 1, y: 0, duration: 0.4, clearProps: 'transform,opacity' },
          0,
        );
      }

      if (rows.length > 0) {
        tl.fromTo(
          rows,
          { opacity: 0, y: 6 },
          { opacity: 1, y: 0, duration: 0.36, stagger: 0.035, clearProps: 'transform,opacity' },
          0.08,
        );
      }
    }, pageRootNode);

    return () => {
      restoreOverflow();
      ctx.revert();
    };
  }, [pageRootNode, loading]);

  return (
    <UsersPageShell
      role="staff_presensi"
      eyebrow="STAFF PRESENSI / PENILAIAN PESERTA"
      title="Penilaian & Evaluasi Peserta"
      description="Evaluasi akhir dan pemetaan potensi rekrutmen peserta PKL & Magang (Khusus Staff Presensi)."
    >
      <div ref={setPageRootRef} className="staff-participants-page">
        <section className="staff-participants-hero-row" data-gsap-hero>
          <h1>Penilaian Peserta</h1>
          <button
            type="button"
            className={`${locationStyles.primaryButton} staff-participants-primary-btn`}
            onClick={openCreateModal}
          >
            <span aria-hidden="true">+</span>Tambah Penilaian
          </button>
        </section>

        <section className="staff-participants-metrics" aria-label="Ringkasan penilaian peserta">
          <article data-gsap-metric>
            <span className="staff-participants-icon"><ClipboardCheckIcon /></span>
            <div>
              <span>Total penilaian</span>
              <strong>{summaryMetrics.total}</strong>
            </div>
          </article>
          <article data-gsap-metric>
            <span className="staff-participants-icon staff-participants-icon-active"><StarMetricIcon /></span>
            <div>
              <span>Rata-rata skor (1–5)</span>
              <strong>{summaryMetrics.averageText}</strong>
            </div>
          </article>
          <article data-gsap-metric>
            <span className="staff-participants-icon staff-participants-icon-muted"><BriefcaseCheckIcon /></span>
            <div>
              <span>Potensi rekrutmen</span>
              <strong>{summaryMetrics.recruitmentPotential}</strong>
            </div>
          </article>
        </section>

        {error && <p className={styles.errorBox} role="alert">{error}</p>}

        <section className={`staff-participants-card ${styles.tableCard}`} data-gsap-table-card>
          <div className="staff-participants-toolbar">
            <h2>Daftar Penilaian</h2>
            <div className={styles.toolbarMeta}>
              <span className={styles.scaleHint}>Skala 1–5</span>
              <span className="staff-dashboard-count">
                <ClipboardCheckIcon /> {visibleEvaluations.length}
              </span>
              {hasActiveFilter && (
                <button type="button" className={styles.resetFilterBtn} onClick={resetAllFilters}>Reset Filter</button>
              )}
            </div>
          </div>

          <div className={`staff-monitor-toolbar ${styles.filterToolbar}`} role="search" aria-label="Filter penilaian peserta" data-gsap-eval-filters>
            <SearchInput
              ariaLabel="Cari peserta, sekolah, jurusan, atau posisi"
              className="staff-monitor-search-input"
              value={search}
              onChange={setSearch}
              placeholder="Cari nama, sekolah, jurusan, atau posisi..."
              size="sm"
            />
            <div className={styles.filterSelectRow}>
              <SelectDropdown
                ariaLabel="Filter divisi"
                className={`staff-monitor-status-filter ${styles.filterSelect}`}
                value={divisiFilter}
                options={divisiOptions}
                onChange={setDivisiFilter}
                size="sm"
              />
              <SelectDropdown
                ariaLabel="Urutkan penilaian"
                className={`staff-monitor-status-filter ${styles.filterSelect}`}
                value={sortOrder}
                options={SORT_OPTIONS}
                onChange={setSortOrder}
                size="sm"
              />
            </div>
          </div>

          <BlueScrollArea className="staff-participants-table-wrap staff-participants-list-wrap staff-shift-table-wrap">
            <div className="staff-participants-hscroll" data-gsap-eval-table>
              <table className={`staff-participants-table ${styles.evaluationTable}`}>
                <thead>
                  <tr>
                    <th>Peserta</th>
                    <th>Institusi &amp; Jurusan</th>
                    <th>Periode</th>
                    <th className={styles.thCenter}>Rata-rata</th>
                    <th>Posisi Sesuai</th>
                    <th className={styles.thCenter}>Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  {loading ? (
                    <tr><td className="staff-participants-empty" colSpan={6}>Memuat data penilaian peserta...</td></tr>
                  ) : visibleEvaluations.length === 0 ? (
                    <tr>
                      <td className="staff-participants-empty" colSpan={6}>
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
                        <tr key={item.id} data-gsap-eval-row>
                          <td>
                            <strong title={item.participant_name}>{item.participant_name}</strong>
                            <small>{item.program_type}</small>
                          </td>
                          <td>
                            <strong title={item.institution_name}>{item.institution_name}</strong>
                            <small title={item.jurusan || undefined}>{item.jurusan || 'Jurusan belum diisi'}</small>
                          </td>
                          <td className={styles.cellPeriod}>
                            {formatPenilaianDate(item.start_date)} – {formatPenilaianDate(item.end_date)}
                          </td>
                          <td className={styles.tdCenter}>
                            <span className={`${styles.avgBadge} ${avgClass}`}>{avg.toFixed(2)}</span>
                            {avg >= 4 && <span className={styles.recruitFlag}>Potensi</span>}
                          </td>
                          <td className={styles.cellText} title={item.posisi_sesuai || undefined}>{item.posisi_sesuai || '-'}</td>
                          <td className={styles.tdCenter}>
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
              posisiSesuaiOptions={posisiSesuaiOptions}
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

      <DeleteConfirmModal
        open={Boolean(pendingDelete)}
        title="Hapus penilaian peserta?"
        description={
          pendingDelete ? (
            <>Data evaluasi akhir untuk <strong>{pendingDelete.participant_name}</strong> akan dihapus.</>
          ) : null
        }
        confirmLabel="Hapus penilaian"
        busy={Boolean(deletingId)}
        onCancel={() => setPendingDelete(null)}
        onConfirm={() => void confirmDelete()}
      />
    </UsersPageShell>
  );
}
