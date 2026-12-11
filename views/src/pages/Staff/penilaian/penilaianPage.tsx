import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import BlueScrollArea from '../../../components/BlueScrollArea';
import LocationFeedback from '../../../components/LocationFeedback';
import SearchInput from '../../../components/SearchInput';
import SearchSelectDropdown, { type SearchSelectOption } from '../../../components/SearchSelectDropdown';
import SelectDropdown, { type SelectDropdownOption } from '../../../components/SelectDropdown';
import UsersPageShell from '../../../components/usersPageShell';
import deleteIcon from '../../../assets/icons/icon-delete.svg';
import editOrUpdateIcon from '../../../assets/icons/icon-edit-or-update.svg';
import searchIcon from '../../../assets/icons/icons-search.svg';
import '../../../styles/AdminDashboard.css';
import locationStyles from '../../../styles/lokasiPage.module.css';
import styles from './penilaianPage.module.css';

type EvaluationSortOrder = 'average_desc' | 'name_asc' | 'updated_desc';

type EvaluationScoreKey =
  | 'kehadiran'
  | 'disiplin'
  | 'skill_teknis'
  | 'komunikasi'
  | 'inisiatif'
  | 'kerjasama'
  | 'problem_solving'
  | 'sikap_kerja'
  | 'hasil_kerja';

type EvaluationScores = Record<EvaluationScoreKey, number>;

type ParticipantOption = {
  placement_id: string;
  participant_user_id: string;
  participant_name: string;
  institution_name: string;
  program_type: string;
  jurusan: string | null;
  divisi: string | null;
  start_date: string;
  end_date: string;
  placement_status: 'Aktif' | 'Selesai';
};

type EvaluationItem = EvaluationScores & {
  id: string;
  placement_id: string;
  participant_user_id: string;
  participant_name: string;
  user_name: string;
  institution_name: string;
  institution_type: string;
  program_type: string;
  jurusan: string | null;
  divisi: string | null;
  start_date: string;
  end_date: string;
  placement_status: 'Aktif' | 'Selesai';
  evaluator_user_id: string;
  evaluator_name: string;
  average_score: number;
  posisi_sesuai: string | null;
  catatan: string | null;
  created_at: string;
  updated_at: string;
};

type AttendanceSuggestion = {
  total_sessions: number;
  present_days: number;
  on_time_days: number;
  late_days: number;
  leave_days: number;
  absent_days: number;
  attendance_rate: number | null;
  on_time_rate: number | null;
  suggested_kehadiran: number;
  suggested_disiplin: number;
  range_start: string;
  range_end: string;
};

type FormState = EvaluationScores & {
  placementId: string;
  posisiSesuai: string;
  catatan: string;
};

type ScoreCriterionMeta = {
  key: EvaluationScoreKey;
  shortLabel: string;
  label: string;
  hint: string;
  group: 'discipline' | 'performance';
};

const SCORE_CRITERIA: ReadonlyArray<ScoreCriterionMeta> = [
  { key: 'kehadiran', shortLabel: 'H', label: 'Kehadiran', hint: 'Konsistensi hadir sesuai jadwal', group: 'discipline' },
  { key: 'disiplin', shortLabel: 'D', label: 'Disiplin', hint: 'Ketepatan waktu & kepatuhan aturan', group: 'discipline' },
  { key: 'skill_teknis', shortLabel: 'T', label: 'Skill Teknis', hint: 'Penguasaan tugas, metode & tools kerja', group: 'performance' },
  { key: 'komunikasi', shortLabel: 'K', label: 'Komunikasi', hint: 'Kejelasan laporan & koordinasi tim', group: 'performance' },
  { key: 'inisiatif', shortLabel: 'I', label: 'Inisiatif', hint: 'Proaktif membantu & kemauan belajar', group: 'performance' },
  { key: 'kerjasama', shortLabel: 'KS', label: 'Kerjasama', hint: 'Kontribusi dalam tim & lintas divisi', group: 'performance' },
  { key: 'problem_solving', shortLabel: 'PS', label: 'Problem Solving', hint: 'Kemampuan analisis & mencari solusi', group: 'performance' },
  { key: 'sikap_kerja', shortLabel: 'SK', label: 'Sikap Kerja', hint: 'Etika profesional, sopan santun & fokus', group: 'performance' },
  { key: 'hasil_kerja', shortLabel: 'HK', label: 'Hasil Kerja', hint: 'Kualitas, kerapian & ketuntasan output', group: 'performance' },
];

const DISCIPLINE_CRITERIA = SCORE_CRITERIA.filter((item) => item.group === 'discipline');
const PERFORMANCE_CRITERIA = SCORE_CRITERIA.filter((item) => item.group === 'performance');

const SORT_OPTIONS: readonly SelectDropdownOption<EvaluationSortOrder>[] = [
  { value: 'average_desc', label: 'Skor Tertinggi' },
  { value: 'name_asc', label: 'Nama (A-Z)' },
  { value: 'updated_desc', label: 'Terbaru Diubah' },
];

const PT_VAIOTECH_DIVISIONS = [
  'NOC (Network Operational Center)',
  'Digital Marketing',
  'Teknisi',
  'Sales',
  'Admin',
  'Customer Service',
  'RND (Research and Development)',
] as const;

const POSISI_SESUAI_OPTIONS: readonly SelectDropdownOption[] = [
  { value: '', label: 'Belum ditentukan' },
  ...PT_VAIOTECH_DIVISIONS.map((divisi) => ({ value: divisi, label: divisi })),
];

function isKnownDivision(value: string | null | undefined): boolean {
  return Boolean(value && (PT_VAIOTECH_DIVISIONS as readonly string[]).includes(value));
}

function createBlankForm(): FormState {
  return {
    placementId: '',
    kehadiran: 3,
    disiplin: 3,
    skill_teknis: 3,
    komunikasi: 3,
    inisiatif: 3,
    kerjasama: 3,
    problem_solving: 3,
    sikap_kerja: 3,
    hasil_kerja: 3,
    posisiSesuai: '',
    catatan: '',
  };
}

function formatDate(value: string): string {
  const date = new Date(value.includes('T') ? value : `${value}T00:00:00`);
  if (Number.isNaN(date.getTime())) return '-';
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

function computeClientAverage(scores: EvaluationScores): number {
  const sum = SCORE_CRITERIA.reduce((acc, item) => acc + Number(scores[item.key] || 0), 0);
  return Number((sum / SCORE_CRITERIA.length).toFixed(2));
}

function scoreLabelText(score: number): string {
  if (score >= 5) return 'Sangat Baik';
  if (score === 4) return 'Baik';
  if (score === 3) return 'Cukup';
  if (score === 2) return 'Kurang';
  return 'Sangat Kurang';
}

function ratingBadgeClass(score: number): string {
  if (score >= 4) return styles.ratingHigh;
  if (score === 3) return styles.ratingMid;
  return styles.ratingLow;
}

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

async function readJson<T>(response: Response): Promise<T> {
  const text = await response.text();
  let data: Record<string, unknown> = {};
  if (text.trim()) {
    try {
      data = JSON.parse(text) as Record<string, unknown>;
    } catch {
      // non-JSON response
    }
  }
  if (!response.ok) {
    throw new Error(typeof data.message === 'string' ? data.message : `Server error (${response.status})`);
  }
  return data as T;
}

export default function StaffEvaluationPage() {
  const [evaluations, setEvaluations] = useState<EvaluationItem[]>([]);
  const [participants, setParticipants] = useState<ParticipantOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Filter states
  const [search, setSearch] = useState('');
  const [divisiFilter, setDivisiFilter] = useState('all');
  const [sortOrder, setSortOrder] = useState<EvaluationSortOrder>('average_desc');

  // Modal states
  const [modalMode, setModalMode] = useState<'create' | 'edit' | 'detail' | null>(null);
  const [selected, setSelected] = useState<EvaluationItem | null>(null);
  const [form, setForm] = useState<FormState>(createBlankForm);
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  // Auto-suggest state
  const [suggestion, setSuggestion] = useState<AttendanceSuggestion | null>(null);
  const [loadingSuggest, setLoadingSuggest] = useState(false);

  // Delete & feedback states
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
      const [evalRes, participantsRes] = await Promise.all([
        fetch('/api/staff/evaluations', { credentials: 'include', cache: 'no-store' }),
        fetch('/api/staff/participants', { credentials: 'include', cache: 'no-store' }),
      ]);
      const evalData = await readJson<{ evaluations?: EvaluationItem[] }>(evalRes);
      const participantsData = await readJson<{ participants?: ParticipantOption[] }>(participantsRes);
      setEvaluations(evalData.evaluations ?? []);
      setParticipants(participantsData.participants ?? []);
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
    if (!pendingDelete && !modalMode) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (pendingDelete && !deletingId) {
        setPendingDelete(null);
        return;
      }
      if (modalMode && !saving) {
        setModalMode(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [pendingDelete, deletingId, modalMode, saving]);

  useEffect(() => {
    if (modalMode !== 'create' && modalMode !== 'edit') return;
    if (!form.placementId) {
      setSuggestion(null);
      return;
    }

    let cancelled = false;
    setLoadingSuggest(true);
    const params = new URLSearchParams({
      placementId: form.placementId,
      type: 'final',
    });

    fetch(`/api/staff/evaluations/suggest?${params.toString()}`, {
      credentials: 'include',
      cache: 'no-store',
    })
      .then((res) => readJson<{ suggestion?: AttendanceSuggestion }>(res))
      .then((data) => {
        if (!cancelled) setSuggestion(data.suggestion ?? null);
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
    for (const item of evaluations) {
      if (item.divisi) unique.add(item.divisi);
    }
    for (const item of participants) {
      if (item.divisi) unique.add(item.divisi);
    }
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
        const haystack = [
          item.participant_name,
          item.institution_name,
          item.jurusan ?? '',
          item.divisi ?? '',
          item.posisi_sesuai ?? '',
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(query)) return false;
      }
      return true;
    });

    return [...filtered].sort((a, b) => {
      if (sortOrder === 'name_asc') {
        const byName = a.participant_name.localeCompare(b.participant_name, 'id', { sensitivity: 'base' });
        if (byName !== 0) return byName;
        return Number(b.average_score) - Number(a.average_score);
      }
      if (sortOrder === 'updated_desc') {
        return Date.parse(b.updated_at) - Date.parse(a.updated_at);
      }
      const byScore = Number(b.average_score) - Number(a.average_score);
      if (byScore !== 0) return byScore;
      return a.participant_name.localeCompare(b.participant_name, 'id', { sensitivity: 'base' });
    });
  }, [divisiFilter, evaluations, search, sortOrder]);

  const summaryMetrics = useMemo(() => {
    const total = evaluations.length;
    if (total === 0) {
      return { total: 0, averageText: '0.00', recruitmentPotential: 0 };
    }
    const avgSum = evaluations.reduce((sum, item) => sum + Number(item.average_score || 0), 0);
    const recruitmentPotential = evaluations.filter((item) => Number(item.average_score) >= 4).length;
    return {
      total,
      averageText: (avgSum / total).toFixed(2),
      recruitmentPotential,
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
      const endpoint = isEdit ? `/api/staff/evaluations/${selected.id}` : '/api/staff/evaluations';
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
      const bodyPayload = isEdit
        ? baseScoresAndNotes
        : { placementId: form.placementId, ...baseScoresAndNotes };

      const res = await fetch(endpoint, {
        method: isEdit ? 'PUT' : 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(bodyPayload),
      });
      const savedPayload = await readJson<{ evaluation?: EvaluationItem }>(res);
      const saved = savedPayload.evaluation;
      if (saved) {
        if (divisiFilter !== 'all' && (saved.divisi ?? '').toLowerCase() !== divisiFilter.toLowerCase()) setDivisiFilter('all');
        const q = search.trim().toLowerCase();
        if (
          q &&
          ![saved.participant_name, saved.institution_name, saved.jurusan ?? '', saved.divisi ?? '', saved.posisi_sesuai ?? '']
            .join(' ')
            .toLowerCase()
            .includes(q)
        ) {
          setSearch('');
        }
      }
      await loadData();
      setModalMode(null);
      setFeedback({
        message: isEdit ? 'Penilaian Berhasil Diperbarui' : 'Penilaian Peserta Berhasil Disimpan',
        variant: 'success',
      });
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
      const res = await fetch(`/api/staff/evaluations/${pendingDelete.id}`, {
        method: 'DELETE',
        credentials: 'include',
      });
      if (!res.ok) {
        await readJson(res);
      }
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

  function renderEditableRubricRow(criterion: ScoreCriterionMeta, suggestedScore?: number | null) {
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
              onClick={() => setForm((current) => ({ ...current, [criterion.key]: value }))}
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
  }

  function renderReadOnlyRubricRow(criterion: ScoreCriterionMeta, val: number) {
    return (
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
            <div>
              <span className={styles.metricLabel}>Total penilaian</span>
              <strong className={styles.metricValue}>{summaryMetrics.total}</strong>
            </div>
          </article>
          <article className={`${styles.metricCard} ${styles.metricGold}`}>
            <span className={styles.metricIcon}><StarMetricIcon /></span>
            <div>
              <span className={styles.metricLabel}>Rata-rata skor (1–5)</span>
              <strong className={styles.metricValue}>{summaryMetrics.averageText}</strong>
            </div>
          </article>
          <article className={`${styles.metricCard} ${styles.metricTeal}`}>
            <span className={styles.metricIcon}><BriefcaseCheckIcon /></span>
            <div>
              <span className={styles.metricLabel}>Potensi rekrutmen (≥ 4.00)</span>
              <strong className={styles.metricValue}>{summaryMetrics.recruitmentPotential}</strong>
            </div>
          </article>
        </section>

        <section className={styles.filtersCard} aria-label="Filter penilaian peserta">
          <SearchInput
            label="Cari Peserta / Sekolah / Posisi"
            value={search}
            onChange={setSearch}
            placeholder="Ketik nama, sekolah, jurusan, atau posisi..."
            size="md"
          />
          <SelectDropdown
            label="Divisi"
            value={divisiFilter}
            options={divisiOptions}
            onChange={setDivisiFilter}
            size="md"
          />
          <SelectDropdown
            label="Urutkan"
            value={sortOrder}
            options={SORT_OPTIONS}
            onChange={setSortOrder}
            size="md"
          />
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
                <button type="button" className={styles.resetFilterBtn} onClick={resetAllFilters}>
                  Reset Filter
                </button>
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
                      <th key={criterion.key} className={styles.thCenter} title={criterion.label}>
                        {criterion.shortLabel}
                      </th>
                    ))}
                    <th className={styles.thCenter}>Rata-rata</th>
                    <th>Posisi Sesuai</th>
                    <th>Catatan</th>
                    <th className={styles.thCenter}>Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  {loading ? (
                    <tr>
                      <td className={styles.emptyCell} colSpan={17}>Memuat data penilaian peserta...</td>
                    </tr>
                  ) : visibleEvaluations.length === 0 ? (
                    <tr>
                      <td className={styles.emptyCell} colSpan={17}>
                        {evaluations.length ? (
                          <div className={styles.emptyFilteredBox}>
                            <span>Tidak ada penilaian yang sesuai dengan filter ({evaluations.length} data tersimpan).</span>
                            <button type="button" className={styles.resetFilterBtn} onClick={resetAllFilters}>
                              Tampilkan Semua Data
                            </button>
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
                          <td className={styles.primaryCell}>
                            <strong>{item.participant_name}</strong>
                            <small>{item.program_type}</small>
                          </td>
                          <td className={styles.primaryCell}>
                            <strong>{item.institution_name}</strong>
                            <small>{item.jurusan || 'Jurusan belum diisi'}</small>
                          </td>
                          <td>{item.divisi || '-'}</td>
                          <td>{formatDate(item.start_date)} – {formatDate(item.end_date)}</td>
                          {SCORE_CRITERIA.map((criterion) => (
                            <td key={criterion.key} className={styles.tdCenter}>
                              <span className={styles.scoreChip} title={`${criterion.label}: ${item[criterion.key]}/5`}>
                                {item[criterion.key]}
                              </span>
                            </td>
                          ))}
                          <td className={styles.tdCenter}>
                            <span className={`${styles.avgBadge} ${avgClass}`}>{avg.toFixed(2)}</span>
                            {avg >= 4 && <span className={styles.recruitFlag}>Potensi</span>}
                          </td>
                          <td>{item.posisi_sesuai || '-'}</td>
                          <td>
                            <div className={styles.notePreview} title={item.catatan ?? '-'}>
                              {item.catatan || '-'}
                            </div>
                          </td>
                          <td>
                            <div className="staff-participant-actions">
                              <button
                                type="button"
                                className="staff-action-icon-btn staff-action-detail-icon"
                                onClick={() => {
                                  setSelected(item);
                                  setModalMode('detail');
                                }}
                                aria-label={`Detail penilaian ${item.participant_name}`}
                                title="Detail"
                              >
                                <img src={searchIcon} alt="" aria-hidden="true" className="staff-action-icon-svg" />
                              </button>
                              <button
                                type="button"
                                className="staff-action-icon-btn staff-action-edit-icon"
                                onClick={() => openEditModal(item)}
                                aria-label={`Edit penilaian ${item.participant_name}`}
                                title="Edit"
                              >
                                <img src={editOrUpdateIcon} alt="" aria-hidden="true" className="staff-action-icon-svg" />
                              </button>
                              <button
                                type="button"
                                className="staff-action-icon-btn staff-action-delete-icon"
                                onClick={() => setPendingDelete(item)}
                                aria-label={`Hapus penilaian ${item.participant_name}`}
                                title="Hapus"
                              >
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
        <div
          className="user-create-modal-backdrop"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !saving) setModalMode(null);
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
                <button
                  type="button"
                  className={styles.closeButton}
                  onClick={() => !saving && setModalMode(null)}
                  aria-label="Tutup modal penilaian"
                >
                  ×
                </button>
              </div>

              {modalMode === 'detail' && selected ? (
                <div className={styles.formBody}>
                  <div className={styles.detailMetaGrid}>
                    <div>
                      <small>Sekolah / Kampus</small>
                      <strong>{selected.institution_name}</strong>
                    </div>
                    <div>
                      <small>Jurusan</small>
                      <strong>{selected.jurusan || 'Belum diisi'}</strong>
                    </div>
                    <div>
                      <small>Divisi</small>
                      <strong>{selected.divisi || 'Belum diisi'}</strong>
                    </div>
                    <div>
                      <small>Program</small>
                      <strong>{selected.program_type}</strong>
                    </div>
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

                    <div className={styles.rubricSectionLabel}>
                      <span>A. Kehadiran &amp; Kedisiplinan (2 Kriteria)</span>
                    </div>
                    {DISCIPLINE_CRITERIA.map((criterion) => renderReadOnlyRubricRow(criterion, selected[criterion.key]))}

                    <div className={styles.rubricSectionLabel}>
                      <span>B. Kompetensi, Kolaborasi &amp; Output (7 Kriteria)</span>
                    </div>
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
                    <div>
                      <small>Periode Prakerin</small>
                      <strong>{formatDate(selected.start_date)} – {formatDate(selected.end_date)}</strong>
                    </div>
                    <div>
                      <small>Penilai</small>
                      <strong>{selected.evaluator_name}</strong>
                    </div>
                    <div>
                      <small>Diperbarui Pada</small>
                      <strong>{formatDate(selected.updated_at)}</strong>
                    </div>
                    <div>
                      <small>Status Penempatan</small>
                      <strong>{selected.placement_status}</strong>
                    </div>
                  </div>

                  <div className={styles.modalFooter}>
                    <div className={styles.footerScoreSummary}>
                      <span>Skor akhir:</span>
                      <strong>{Number(selected.average_score).toFixed(2)} / 5.00</strong>
                    </div>
                    <div className={styles.modalActions}>
                      <button type="button" className={styles.secondaryBtn} onClick={() => setModalMode(null)}>
                        Tutup
                      </button>
                      <button type="button" className={styles.primaryBtn} onClick={() => openEditModal(selected)}>
                        Edit Penilaian
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <form className={styles.formBody} onSubmit={submitForm}>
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
                      onChange={(nextPlacementId) => {
                        setForm((current) => ({ ...current, placementId: nextPlacementId }));
                      }}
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
                            {formatDate(selectedParticipantProfile.start_date)} – {formatDate(selectedParticipantProfile.end_date)}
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
                          onClick={applySuggestion}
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
                      onChange={(nextValue) => setForm((current) => ({ ...current, posisiSesuai: nextValue }))}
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
                        onChange={(event) => setForm((current) => ({ ...current, catatan: event.target.value }))}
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
                      <button
                        type="button"
                        className={styles.secondaryBtn}
                        disabled={saving}
                        onClick={() => setModalMode(null)}
                      >
                        Batal
                      </button>
                      <button type="submit" className={styles.primaryBtn} disabled={saving}>
                        {saving ? 'Menyimpan...' : modalMode === 'edit' ? 'Simpan Perubahan' : 'Simpan Penilaian'}
                      </button>
                    </div>
                  </div>
                </form>
              )}
            </section>
          </BlueScrollArea>
        </div>
      )}

      {feedback && (
        <LocationFeedback
          message={feedback.message}
          subtitle={feedback.subtitle}
          variant={feedback.variant}
          resource="evaluation"
          onClose={() => setFeedback(null)}
        />
      )}

      {pendingDelete && (
        <div
          className={locationStyles.deleteModalBackdrop}
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !deletingId) setPendingDelete(null);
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
                Data evaluasi akhir untuk <strong>{pendingDelete.participant_name}</strong> akan dihapus.
              </p>
            </div>
            <div className={locationStyles.deleteModalActions}>
              <button
                className={locationStyles.deleteCancel}
                type="button"
                disabled={Boolean(deletingId)}
                onClick={() => setPendingDelete(null)}
              >
                Batal
              </button>
              <button
                className={locationStyles.deleteConfirm}
                type="button"
                disabled={Boolean(deletingId)}
                onClick={() => void confirmDelete()}
              >
                {deletingId ? 'Menghapus...' : 'Hapus penilaian'}
              </button>
            </div>
          </section>
        </div>
      )}
    </UsersPageShell>
  );
}
