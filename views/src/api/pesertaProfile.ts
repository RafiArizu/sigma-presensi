export type ProfilePayload = {
  profile: {
    user_id: string;
    user_name: string;
    email: string;
    role: string;
    account_status: string;
    nama_lengkap: string;
    no_telp: string;
    jenis_institut_pendidikan: string;
    nama_institut_pendidikan: string;
    jenis_prakerin: string;
    mulai_prakerin: string;
    selesai_prakerin: string;
    placement_status: 'Aktif' | 'Selesai';
    staff_name: string | null;
    password_changed?: boolean;
  };
  activeShift: {
    nama_shift: string;
    start_shift: string;
    end_shift: string;
    alamat: string;
  } | null;
};

export async function fetchPesertaProfile(): Promise<ProfilePayload> {
  const response = await fetch('/api/peserta/profile', {
    credentials: 'include',
    cache: 'no-store',
  });
  const json = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(typeof json.message === 'string' ? json.message : 'Profil peserta gagal dimuat.');
  }
  return json as ProfilePayload;
}

export async function updatePesertaProfile(input: {
  accountName: string;
  email: string;
  phone: string;
}): Promise<{ nama_lengkap?: string; email?: string }> {
  const response = await fetch('/api/peserta/profile', {
    method: 'PATCH',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  const json = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(typeof json.message === 'string' ? json.message : 'Profil peserta gagal diperbarui.');
  }
  return json as { nama_lengkap?: string; email?: string };
}

export async function changePesertaPassword(input: {
  currentPassword?: string;
  newPassword: string;
  confirmPassword: string;
}): Promise<void> {
  const response = await fetch('/api/peserta/profile/password', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  const json = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(typeof json.message === 'string' ? json.message : 'Password gagal diperbarui.');
  }
}
