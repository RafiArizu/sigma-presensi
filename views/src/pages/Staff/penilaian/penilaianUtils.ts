import type { SelectDropdownOption } from '../../../components/SelectDropdown';
import type { EvaluationScoreKey, EvaluationScores, EvaluationSortOrder } from '../../../api/staffPenilaian';

export type PenilaianFormState = EvaluationScores & {
  placementId: string;
  posisiSesuai: string;
  catatan: string;
};

export type ScoreCriterionMeta = {
  key: EvaluationScoreKey;
  shortLabel: string;
  label: string;
  hint: string;
  group: 'discipline' | 'performance';
};

export const SCORE_CRITERIA: ReadonlyArray<ScoreCriterionMeta> = [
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

export const DISCIPLINE_CRITERIA = SCORE_CRITERIA.filter((item) => item.group === 'discipline');
export const PERFORMANCE_CRITERIA = SCORE_CRITERIA.filter((item) => item.group === 'performance');

export const SORT_OPTIONS: readonly SelectDropdownOption<EvaluationSortOrder>[] = [
  { value: 'average_desc', label: 'Skor Tertinggi' },
  { value: 'name_asc', label: 'Nama (A-Z)' },
  { value: 'updated_desc', label: 'Terbaru Diubah' },
];

export const PT_VAIOTECH_DIVISIONS = [
  'NOC (Network Operational Center)',
  'Digital Marketing',
  'Teknisi',
  'Sales',
  'Admin',
  'Customer Service',
  'RND (Research and Development)',
] as const;

export const POSISI_SESUAI_OPTIONS: readonly SelectDropdownOption[] = [
  { value: '', label: 'Belum ditentukan' },
  ...PT_VAIOTECH_DIVISIONS.map((divisi) => ({ value: divisi, label: divisi })),
];

export function isKnownDivision(value: string | null | undefined): boolean {
  return Boolean(value && (PT_VAIOTECH_DIVISIONS as readonly string[]).includes(value));
}

export function createBlankForm(): PenilaianFormState {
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

export function formatPenilaianDate(value: string): string {
  const date = new Date(value.includes('T') ? value : `${value}T00:00:00`);
  if (Number.isNaN(date.getTime())) return '-';
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

export function computeClientAverage(scores: EvaluationScores): number {
  const sum = SCORE_CRITERIA.reduce((acc, item) => acc + Number(scores[item.key] || 0), 0);
  return Number((sum / SCORE_CRITERIA.length).toFixed(2));
}

export function scoreLabelText(score: number): string {
  if (score >= 5) return 'Sangat Baik';
  if (score === 4) return 'Baik';
  if (score === 3) return 'Cukup';
  if (score === 2) return 'Kurang';
  return 'Sangat Kurang';
}
