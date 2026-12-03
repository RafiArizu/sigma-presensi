import { useEffect, useState, type FormEvent } from 'react';
import UsersPageShell from '../users/usersPageShell';
import styles from '../../../styles/institutPendidikanPage.module.css';
import type {
  InstitutionAdminRecord,
  InstitutionStatus,
  InstitutionType,
} from './institutPendidikanAdminCreatePage';

type InstitutionEditFormProps = {
  institutionId: string;
  initialInstitution?: InstitutionAdminRecord;
  onSuccess?: (institution: InstitutionAdminRecord) => void;
  onCancel?: () => void;
};

function navigateToList() {
  window.history.pushState({}, '', '/super-admin/institut-pendidikan');
  window.dispatchEvent(new PopStateEvent('popstate'));
}

export function InstitutPendidikanAdminEditForm({
  institutionId,
  initialInstitution,
  onSuccess,
  onCancel,
}: InstitutionEditFormProps) {
  const [institution, setInstitution] = useState<InstitutionAdminRecord | null>(initialInstitution ?? null);
  const [name, setName] = useState(initialInstitution?.name ?? '');
  const [type, setType] = useState<InstitutionType>(initialInstitution?.type ?? 'Sekolah');
  const [status, setStatus] = useState<InstitutionStatus>(initialInstitution?.status ?? 'Aktif');
  const [isLoading, setLoading] = useState(!initialInstitution);
  const [error, setError] = useState('');
  const [isSaving, setSaving] = useState(false);

  const closeAction = onCancel ?? navigateToList;

  useEffect(() => {
    if (initialInstitution) {
      setInstitution(initialInstitution);
      setName(initialInstitution.name);
      setType(initialInstitution.type);
      setStatus(initialInstitution.status);
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError('');
    fetch(`/api/admin/institutions/${encodeURIComponent(institutionId)}`, {
      credentials: 'include',
      cache: 'no-store',
    })
      .then(async (response) => {
        const payload = await response.json().catch(() => ({})) as {
          institution?: InstitutionAdminRecord;
          message?: string;
        };
        if (!response.ok || !payload.institution) {
          throw new Error(payload.message || 'Institut tidak ditemukan');
        }
        return payload.institution;
      })
      .then((record) => {
        if (cancelled) return;
        setInstitution(record);
        setName(record.name);
        setType(record.type);
        setStatus(record.status);
      })
      .catch((reason: Error) => {
        if (!cancelled) setError(reason.message);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [initialInstitution, institutionId]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError('');
    try {
      const response = await fetch(`/api/admin/institutions/${encodeURIComponent(institutionId)}`, {
        method: 'PUT',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, type, status }),
      });
      const payload = await response.json().catch(() => ({})) as {
        institution?: InstitutionAdminRecord;
        message?: string;
      };
      if (!response.ok || !payload.institution) {
        throw new Error(payload.message || 'Data institut gagal diperbarui');
      }
      if (onSuccess) {
        onSuccess(payload.institution);
      } else {
        window.sessionStorage.setItem('sigma-institution-feedback', 'Data institut berhasil diperbarui');
        navigateToList();
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Data institut gagal diperbarui');
      setSaving(false);
    }
  }

  if (isLoading || !institution) {
    return (
      <>
        <div className="staff-participant-modal-heading">
          <div>
            <span className="admin-kicker">EDIT INSTITUT</span>
            <h2 id="institution-modal-title">Edit institut pendidikan</h2>
          </div>
          <button type="button" onClick={closeAction} aria-label="Tutup">
            ×
          </button>
        </div>
        <div className="user-form staff-participant-form staff-institution-form">
          <div>
            {error ? <p className="form-error" role="alert">{error}</p> : <p>Memuat data institut...</p>}
          </div>
          <div className="staff-participant-form-actions">
            <button className="secondary-action" type="button" onClick={closeAction}>
              Batal
            </button>
          </div>
        </div>
      </>
    );
  }

  return (
    <>
      <div className="staff-participant-modal-heading">
        <div>
          <span className="admin-kicker">EDIT INSTITUT</span>
          <h2 id="institution-modal-title">Edit institut pendidikan</h2>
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
            {isSaving ? 'Menyimpan...' : 'Simpan Perubahan'}
          </button>
        </div>
      </form>
    </>
  );
}

export default function InstitutPendidikanAdminEditPage() {
  const segments = window.location.pathname.split('/').filter(Boolean);
  const institutionId = segments[segments.length - 2] || '';

  return (
    <UsersPageShell
      role="super_admin"
      eyebrow="SUPER ADMIN / DATA INSTITUT / EDIT"
      title="Edit Institut Pendidikan"
      description="Perbarui nama, jenis, atau status institut pendidikan terdaftar."
    >
      <div className={styles.page}>
        <section className="user-form-card user-create-form-card">
          <InstitutPendidikanAdminEditForm institutionId={institutionId} />
        </section>
      </div>
    </UsersPageShell>
  );
}
