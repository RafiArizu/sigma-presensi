export type LeaveStatus = 'pending' | 'approved' | 'rejected' | 'cancelled';
export type LeaveType = 'Izin' | 'Sakit';

export type LeaveRequestItem = {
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

export type PlacementPeriod = {
  startDate: string;
  endDate: string;
};

export type LeaveRequestsPayload = {
  placementPeriod: PlacementPeriod | null;
  hasAttendanceToday: boolean;
  requests: LeaveRequestItem[];
};

export async function fetchPesertaLeaveRequests(): Promise<LeaveRequestsPayload> {
  const response = await fetch('/api/peserta/leave-requests', {
    credentials: 'include',
    cache: 'no-store',
  });
  const json = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(typeof json.message === 'string' ? json.message : 'Daftar pengajuan izin gagal dimuat.');
  }
  return {
    placementPeriod: (json.placementPeriod as PlacementPeriod | undefined) ?? null,
    hasAttendanceToday: Boolean(json.hasAttendanceToday),
    requests: Array.isArray(json.requests) ? (json.requests as LeaveRequestItem[]) : [],
  };
}

export async function createPesertaLeaveRequest(input: {
  type: LeaveType;
  startDate: string;
  endDate: string;
  reason: string;
  attachmentDataUrl?: string;
}): Promise<void> {
  const response = await fetch('/api/peserta/leave-requests', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  const json = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(typeof json.message === 'string' ? json.message : 'Pengajuan izin gagal dikirim.');
  }
}

export async function updatePesertaLeaveRequest(
  id: string,
  input: {
    type: LeaveType;
    reason: string;
    attachmentDataUrl?: string;
    removeAttachment?: boolean;
  },
): Promise<void> {
  const response = await fetch(`/api/peserta/leave-requests/${id}`, {
    method: 'PUT',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  const json = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(typeof json.message === 'string' ? json.message : 'Pengajuan izin gagal diperbarui.');
  }
}

export async function cancelPesertaLeaveRequest(id: string): Promise<void> {
  const response = await fetch(`/api/peserta/leave-requests/${id}/cancel`, {
    method: 'POST',
    credentials: 'include',
  });
  const json = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(typeof json.message === 'string' ? json.message : 'Pengajuan gagal dibatalkan.');
  }
}
