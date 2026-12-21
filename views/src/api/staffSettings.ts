export type StaffProfile = {
  id: string;
  user_name: string;
  account_name: string;
  email: string;
  no_telp: string | null;
  role: 'staff_presensi';
  status: 'active' | 'inactive' | 'invited';
};

export async function fetchStaffProfile(): Promise<StaffProfile> {
  const response = await fetch('/api/staff/profile', {
    credentials: 'include',
    cache: 'no-store',
  });
  const json = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(typeof json.message === 'string' ? json.message : 'Profil staff presensi gagal dimuat.');
  }
  return (json as { profile: StaffProfile }).profile;
}

export async function updateStaffProfile(input: {
  accountName: string;
  email: string;
  phone: string;
}): Promise<StaffProfile | undefined> {
  const response = await fetch('/api/staff/profile', {
    method: 'PATCH',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  const json = await response.json().catch(() => ({})) as { profile?: StaffProfile; message?: string };
  if (!response.ok) {
    throw new Error(typeof json.message === 'string' ? json.message : 'Profil staff gagal diperbarui.');
  }
  return json.profile;
}

export async function changeStaffPassword(input: {
  currentPassword: string;
  newPassword: string;
  confirmPassword: string;
}): Promise<void> {
  const response = await fetch('/api/staff/profile/password', {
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
