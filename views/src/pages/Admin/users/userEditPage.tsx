import { useEffect, useState, type FormEvent } from 'react';
import UsersPageShell from './usersPageShell';

type UserRecord = { id: string; name: string; accountName?: string; email: string | null; phone?: string | null; role: string; status: string; passwordChanged?: boolean };
type UserEditFormProps = { userId: string; onSuccess?: () => void; onCancel?: () => void };

export function UserEditForm({ userId, onSuccess, onCancel }: UserEditFormProps) {
  const [user, setUser] = useState<UserRecord | null>(null);
  const [error, setError] = useState('');
  const [isSaving, setSaving] = useState(false);

  useEffect(() => { fetch(`/api/admin/users/${encodeURIComponent(userId)}`, { credentials: 'include' }).then(async (response) => { if (!response.ok) throw new Error('User tidak ditemukan'); return response.json() as Promise<{ user: UserRecord }>; }).then(({ user: record }) => setUser(record)).catch((reason: Error) => setError(reason.message)); }, [userId]);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); setSaving(true); setError('');
    const form = new FormData(event.currentTarget);
    const response = await fetch(`/api/admin/users/${encodeURIComponent(userId)}`, { method: 'PUT', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(Object.fromEntries(form)) });
    if (!response.ok) { const body = await response.json().catch(() => null) as { message?: string } | null; setError(body?.message ?? 'User gagal diperbarui'); setSaving(false); return; }
    if (onSuccess) onSuccess(); else { window.history.pushState({}, '', '/super-admin/users'); window.dispatchEvent(new PopStateEvent('popstate')); }
  };

  const closeAction = onCancel ?? (() => window.history.back());

  if (!user) {
    return (
      <>
        <div className="staff-participant-modal-heading">
          <div>
            <span className="admin-kicker">EDIT PENGGUNA</span>
            <h2 id="edit-user-title">Perbarui data pengguna</h2>
          </div>
          <button type="button" onClick={closeAction} aria-label="Tutup">×</button>
        </div>
        <div className="user-form staff-participant-form staff-institution-form">
          <div>
            {error ? <p className="form-error" role="alert">{error}</p> : <p>Memuat data user...</p>}
          </div>
          <div className="staff-participant-form-actions">
            <button className="secondary-action" type="button" onClick={closeAction}>Batal</button>
          </div>
        </div>
      </>
    );
  }

  return (
    <>
      <div className="staff-participant-modal-heading">
        <div>
          <span className="admin-kicker">EDIT PENGGUNA</span>
          <h2 id="edit-user-title">Perbarui data pengguna</h2>
        </div>
        <button type="button" onClick={closeAction} aria-label="Tutup">×</button>
      </div>
      <form className="user-form staff-participant-form staff-institution-form" onSubmit={submit}>
        <div>
          <aside className="staff-participant-note" role="note">
            <span className="staff-participant-note-mark" aria-hidden="true">!</span>
            <p>{user.passwordChanged ? 'note : password default sudah di ubah oleh pengguna' : <>password default : <strong>prakerin@vt.net</strong> pengguna belum merubah password</>}</p>
          </aside>
          {error && <p className="form-error" role="alert">{error}</p>}
          <label>
            <span className="staff-form-label-row">USERNAME SAAT INI<span className="staff-required-mark" aria-hidden="true">*</span><small className="staff-field-helper">(Format Username : nama_YY-MM-DD waktu akun dibuat)</small></span>
            <input required defaultValue={user.name} name="userName" />
          </label>
          <label>
            <span className="staff-form-label-row">Nama Akun<span className="staff-required-mark" aria-hidden="true">*</span></span>
            <input required defaultValue={user.accountName ?? user.name} name="name" />
          </label>
          <label>
            <span className="staff-form-label-row">No. Telepon</span>
            <input defaultValue={user.phone || ''} type="tel" maxLength={32} name="phone" placeholder="Contoh: 081234567890" />
          </label>
          <label>
            <span className="staff-form-label-row">Email<span className="staff-required-mark" aria-hidden="true">*</span></span>
            <input required defaultValue={user.email || ''} type="email" name="email" />
          </label>
          <label>
            <span className="staff-form-label-row">Password baru <small className="staff-field-helper">(Opsional)</small></span>
            <input minLength={8} type="password" name="password" placeholder="Kosongkan jika tidak berubah" />
          </label>
          <label>
            <span className="staff-form-label-row">Role<span className="staff-required-mark" aria-hidden="true">*</span></span>
            <select defaultValue={user.role} name="role">
              <option value="staff_presensi">Staff Presensi</option>
              <option value="peserta">Peserta</option>
            </select>
          </label>
          <label>
            <span className="staff-form-label-row">Status<span className="staff-required-mark" aria-hidden="true">*</span></span>
            <select defaultValue={user.status === 'invited' ? 'inactive' : user.status} name="status">
              <option value="active">Aktif</option>
              <option value="inactive">Nonaktif</option>
            </select>
          </label>
        </div>
        <div className="staff-participant-form-actions">
          <button className="secondary-action" type="button" onClick={closeAction}>Batal</button>
          <button className="primary-action" disabled={isSaving} type="submit">{isSaving ? 'Menyimpan...' : 'Simpan perubahan'}</button>
        </div>
      </form>
    </>
  );
}

export default function UserEditPage() {
  const userId = window.location.pathname.split('/').filter(Boolean)[window.location.pathname.split('/').filter(Boolean).length - 2] || '';
  return <UsersPageShell eyebrow="SUPER ADMIN / USERS / EDIT" title="Perbarui akses dengan kontrol yang jelas." description="Perubahan role dan status memengaruhi akses berikutnya setelah sesi diperbarui."><section className="user-form-card user-create-form-card"><UserEditForm userId={userId} /></section></UsersPageShell>;
}