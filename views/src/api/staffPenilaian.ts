export type EvaluationSortOrder = 'average_desc' | 'name_asc' | 'updated_desc';

export type EvaluationScoreKey =
  | 'kehadiran'
  | 'disiplin'
  | 'skill_teknis'
  | 'komunikasi'
  | 'inisiatif'
  | 'kerjasama'
  | 'problem_solving'
  | 'sikap_kerja'
  | 'hasil_kerja';

export type EvaluationScores = Record<EvaluationScoreKey, number>;

export type ParticipantOption = {
  placement_id: string;
  participant_user_id: string;
  participant_name: string;
  institution_name: string;
  program_type: string;
  jurusan: string | null;
  start_date: string;
  end_date: string;
  placement_status: 'Aktif' | 'Selesai';
};

export type EvaluationItem = EvaluationScores & {
  id: string;
  placement_id: string;
  participant_user_id: string;
  participant_name: string;
  user_name: string;
  institution_name: string;
  institution_type: string;
  program_type: string;
  jurusan: string | null;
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

export type AttendanceSuggestion = {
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

export type SaveEvaluationPayload = EvaluationScores & {
  evaluationType: 'final';
  posisiSesuai: string | null;
  catatan: string | null;
  placementId?: string;
};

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

export async function fetchStaffEvaluationsOverview(): Promise<{
  evaluations: EvaluationItem[];
  participants: ParticipantOption[];
  divisions: string[];
}> {
  const [evalRes, participantsRes] = await Promise.all([
    fetch('/api/staff/evaluations', { credentials: 'include', cache: 'no-store' }),
    fetch('/api/staff/participants', { credentials: 'include', cache: 'no-store' }),
  ]);
  const evalData = await readJson<{ evaluations?: EvaluationItem[]; divisions?: string[] }>(evalRes);
  const participantsData = await readJson<{ participants?: ParticipantOption[] }>(participantsRes);
  return {
    evaluations: evalData.evaluations ?? [],
    participants: participantsData.participants ?? [],
    divisions: evalData.divisions ?? [],
  };
}

export async function fetchEvaluationSuggestion(placementId: string): Promise<AttendanceSuggestion | null> {
  const params = new URLSearchParams({ placementId, type: 'final' });
  const res = await fetch(`/api/staff/evaluations/suggest?${params.toString()}`, {
    credentials: 'include',
    cache: 'no-store',
  });
  const data = await readJson<{ suggestion?: AttendanceSuggestion }>(res);
  return data.suggestion ?? null;
}

export async function saveStaffEvaluation(
  payload: SaveEvaluationPayload,
  editId?: string,
): Promise<EvaluationItem | undefined> {
  const endpoint = editId ? `/api/staff/evaluations/${editId}` : '/api/staff/evaluations';
  const res = await fetch(endpoint, {
    method: editId ? 'PUT' : 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const savedPayload = await readJson<{ evaluation?: EvaluationItem }>(res);
  return savedPayload.evaluation;
}

export async function deleteStaffEvaluation(id: string): Promise<void> {
  const res = await fetch(`/api/staff/evaluations/${id}`, {
    method: 'DELETE',
    credentials: 'include',
  });
  if (!res.ok) {
    await readJson(res);
  }
}
