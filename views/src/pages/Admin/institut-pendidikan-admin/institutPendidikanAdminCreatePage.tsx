import { useState, type FormEvent } from 'react';
import UsersPageShell from '../users/usersPageShell';
import styles from '../../../styles/institutPendidikanPage.module.css';

export type InstitutionType = 'Sekolah' | 'Perguruan Tinggi';
export type InstitutionStatus = 'Aktif' | 'Non Aktif';

export type InstitutionAdminRecord = {
  id: string;
  name: string;
  type: InstitutionType;
  owner?: string;
  status: InstitutionStatus;
  createdAt?: string;
  deletedAt?: string | null;
};

type InstitutionCreateFormProps = {
  onSuccess?: (institution: InstitutionAdminRecord) => void;
  onCancel?: () => void;
};

function navigateToList() {
  window.history.pushState({}, '', '/super-admin/institut-pendidikan');
  window.dispatchEvent(new PopStateEvent('popstate'));
}

export function InstitutPendidikanAdminCreateForm({ onSuccess, onCancel }: InstitutionCreateFormProps) {
  const [name, setName] = useState('');
  const [type, setType] = useState<InstitutionType>('Sekolah');
  const [status, setStatus] = useState<InstitutionStatus>('Aktif');
  const [error, setError] = useState('');
  const [isSaving, setSaving] = useState(false);

  const closeAction = onCancel ?? navigateToList;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError('');
    try {
      const response = await fetch('/api/admin/institutions', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, type, status }),
      });
      const payload = await response.json().catch(() => ({})) as {
        institution?: InstitutionAdminRecord;
        message?: string;
      };
      if (!response.ok || !payload.institution) {
        throw new Error(payload.message || 'Data institut gagal disimpan');
      }
      if (onSuccess) {
        onSuccess(payload.institution);
      } else {
        window.sessionStorage.setItem('sigma-institution-feedback', 'Institut berhasil ditambahkan');
        navigateToList();
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Data institut gagal disimpan');
      setSaving(false);
    }
  }

  return (
    <>
      <div className="staff-participant-modal-heading">
        <div>
          <span className="admin-kicker">INSTITUT PENDIDIKAN BARU</span>
          <h2 id="institution-modal-title">Tambah institut pendidikan</h2>
        </div>
        <button type="button" disabled={isSaving} onClick={closeAction} aria-label="Tutup">
          ×
        </button>
      </div>

      <form className="user-form staff-participant-form staff-institution-form" onSubmit={handleSubmit}>
        <div>
          <aside className="staff-participant-note" role="note">
            <span className="staff-participant-note-mark" aria-hidden="true">i</span>
            <p>Pastikan nama institut ditulis sesuai data resmi.</p>
          </aside>
          {error && <p className="form-error" role="alert">{error}</p>}
          <label>
            <span className="staff-form-label-row">
              Nama institut<span className="staff-required-mark" aria-hidden="true">*</span>
            </span>
            <input
              required
              minLength={2}
              maxLength={200}
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Nama sekolah/perguruan tinggi"
            />
          </label>
          <label>
            <span className="staff-form-label-row">
              Jenis institut pendidikan<span className="staff-required-mark" aria-hidden="true">*</span>
            </span>
            <select value={type} onChange={(event) => setType(event.target.value as InstitutionType)}>
              <option value="Sekolah">Sekolah</option>
              <option value="Perguruan Tinggi">Perguruan Tinggi</option>
            </select>
          </label>
          <label>
            <span className="staff-form-label-row">
              Status<span className="staff-required-mark" aria-hidden="true">*</span>
            </span>
            <select value={status} onChange={(event) => setStatus(event.target.value as InstitutionStatus)}>
              <option value="Aktif">Aktif</option>
              <option value="Non Aktif">Non Aktif</option>
            </select>
          </label>
        </div>
        <div className="staff-participant-form-actions">
          <button className="secondary-action" type="button" disabled={isSaving} onClick={closeAction}>
            Batal
          </button>
          <button className="primary-action" type="submit" disabled={isSaving}>
            {isSaving ? 'Menyimpan...' : 'Simpan Institut'}
          </button>
        </div>
      </form>
    </>
  );
}

export default function InstitutPendidikanAdminCreatePage() {
  return (
    <UsersPageShell
      role="super_admin"
      eyebrow="SUPER ADMIN / DATA INSTITUT / BARU"
      title="Tambah Institut Pendidikan"
      description="Tambahkan data sekolah atau perguruan tinggi baru untuk penempatan peserta."
    >
      <div className={styles.page}>
        <section className="user-form-card user-create-form-card">
          <InstitutPendidikanAdminCreateForm />
        </section>
      </div>
    </UsersPageShell>
  );
}
