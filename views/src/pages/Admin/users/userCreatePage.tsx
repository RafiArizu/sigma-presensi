import { useState, type FormEvent } from 'react';
import UsersPageShell from './usersPageShell';

export type CreatedUserRecord = {
  id: string;
  name: string;
  accountName?: string;
  email: string | null;
  phone?: string | null;
  role: string;
  status: string;
  deletedAt?: string | null;
  passwordChanged?: boolean;
};

type UserCreateFormProps = { onSuccess?: (user: CreatedUserRecord) => void; onCancel?: () => void };

export function UserCreateForm({ onSuccess, onCancel }: UserCreateFormProps) {
  const [error, setError] = useState('');
  const [isSaving, setSaving] = useState(false);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaving(true);
    setError('');
    const form = new FormData(event.currentTarget);
    const response = await fetch('/api/admin/users', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(Object.fromEntries(form)) });
    if (!response.ok) { const body = await response.json().catch(() => null) as { message?: string } | null; setError(body?.message ?? 'User gagal dibuat'); setSaving(false); return; }
    const { user } = await response.json() as { user: CreatedUserRecord };
    if (onSuccess) onSuccess(user);
    else { window.history.pushState({}, '', '/super-admin/users'); window.dispatchEvent(new PopStateEvent('popstate')); }
  };

  return (
    <>
      <div className="staff-participant-modal-heading">
        <div>
          <span className="admin-kicker">IDENTITAS AKUN</span>
          <h2 id="create-user-title">Tambah User Baru</h2>
        </div>
        <button type="button" onClick={onCancel ?? (() => window.history.back())} aria-label="Tutup">×</button>
      </div>
      <form className="user-form staff-participant-form staff-institution-form" onSubmit={submit}>
        <div>
          <aside className="staff-participant-note" role="note">
            <span className="staff-participant-note-mark" aria-hidden="true">i</span>
            <p>Note: Username dan password pengguna akan dibuat otomatis oleh sistem</p>
          </aside>
          {error && <p className="form-error" role="alert">{error}</p>}
          <label>
            <span className="staff-form-label-row">Nama Akun<span className="staff-required-mark" aria-hidden="true">*</span></span>
            <input required name="name" placeholder="Contoh: Rania Putri" />
          </label>
          <label>
            <span className="staff-form-label-row">No. Telepon</span>
            <input type="tel" name="phone" maxLength={32} placeholder="Contoh: 081234567890" />
          </label>
          <label>
            <span className="staff-form-label-row">Email<span className="staff-required-mark" aria-hidden="true">*</span></span>
            <input required type="email" name="email" placeholder="nama@sigma.local" />
          </label>
          <label>
            <span className="staff-form-label-row">Role<span className="staff-required-mark" aria-hidden="true">*</span></span>
            <select defaultValue="staff_presensi" name="role">
              <option value="staff_presensi">Staff Presensi</option>
              <option value="peserta">Peserta</option>
            </select>
          </label>
          <label>
            <span className="staff-form-label-row">Status<span className="staff-required-mark" aria-hidden="true">*</span></span>
            <select defaultValue="active" name="status">
              <option value="active">Aktif</option>
              <option value="inactive">Nonaktif</option>
            </select>
          </label>
        </div>
        <div className="staff-participant-form-actions">
          <button className="secondary-action" type="button" onClick={onCancel ?? (() => window.history.back())}>Batal</button>
          <button className="primary-action" disabled={isSaving} type="submit">{isSaving ? 'Menyimpan...' : 'Simpan user'}</button>
        </div>
      </form>
    </>
  );
}

export default function UserCreatePage() {
  return <UsersPageShell eyebrow="SUPER ADMIN / USERS / NEW" title="Buat akun dengan batas jelas." description="Tambahkan identitas baru dan tetapkan role sesuai kewenangan yang disetujui."><section className="user-form-card user-create-form-card"><UserCreateForm /></section></UsersPageShell>;
}