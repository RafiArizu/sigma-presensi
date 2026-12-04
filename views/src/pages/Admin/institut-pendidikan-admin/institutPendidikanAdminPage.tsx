import { useCallback, useEffect, useMemo, useState } from 'react';
import UsersPageShell from '../users/usersPageShell';
import BlueScrollArea from '../../../components/BlueScrollArea';
import LocationFeedback from '../../../components/LocationFeedback';
import styles from '../../../styles/institutPendidikanPage.module.css';
import {
  InstitutPendidikanAdminCreateForm,
  type InstitutionAdminRecord,
  type InstitutionStatus,
  type InstitutionType,
} from './institutPendidikanAdminCreatePage';
import { InstitutPendidikanAdminEditForm } from './institutPendidikanAdminEditPage';

function BuildingIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3 20.5H21M5 20.5V8.5L12 4L19 8.5V20.5M8 20.5V14.5H16V20.5M8 9.5H8.01M12 9.5H12.01M16 9.5H16.01" />
    </svg>
  );
}

function RestoreIcon() {
  return (
    <svg className="admin-user-action-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
      <path d="M3 3v5h5" />
    </svg>
  );
}

function TrashIcon() {
  return (
    <svg className="admin-user-action-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 7h16" />
      <path d="M10 11v6M14 11v6" />
      <path d="M6 7l1 13h10l1-13" />
      <path d="M9 7V4h6v3" />
    </svg>
  );
}

function statusLabel(institution: InstitutionAdminRecord): string {
  if (institution.deletedAt) return 'Dihapus';
  return institution.status;
}

function statusTone(institution: InstitutionAdminRecord): string {
  if (institution.deletedAt) return 'deleted';
  return institution.status === 'Aktif' ? 'active' : 'completed';
}

export default function InstitutPendidikanAdminPage() {
  const [query, setQuery] = useState('');
  const [type, setType] = useState<'Semua' | InstitutionType>('Semua');
  const [status, setStatus] = useState<'Semua' | InstitutionStatus | 'deleted'>('Semua');
  const [institutions, setInstitutions] = useState<InstitutionAdminRecord[]>([]);
  const [editingInstitution, setEditingInstitution] = useState<InstitutionAdminRecord | null>(null);
  const [detailInstitution, setDetailInstitution] = useState<InstitutionAdminRecord | null>(null);
  const [pendingDelete, setPendingDelete] = useState<InstitutionAdminRecord | null>(null);
  const [pendingPermanentDelete, setPendingPermanentDelete] = useState<InstitutionAdminRecord | null>(null);
  const [restoredInstitution, setRestoredInstitution] = useState<InstitutionAdminRecord | null>(null);
  const [restoringId, setRestoringId] = useState<string | null>(null);
  const [isCreateOpen, setCreateOpen] = useState(() => new URLSearchParams(window.location.search).get('create') === '1');
  const [isLoading, setLoading] = useState(true);
  const [isDeleting, setDeleting] = useState(false);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState<{ message: string; variant: 'success' | 'danger' } | null>(null);

  const loadInstitutions = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch('/api/admin/institutions', { credentials: 'include', cache: 'no-store' });
      const payload = await response.json().catch(() => ({})) as {
        institutions?: InstitutionAdminRecord[];
        message?: string;
      };
      if (!response.ok) throw new Error(payload.message || 'Data institut pendidikan gagal dimuat');
      setInstitutions(Array.isArray(payload.institutions) ? payload.institutions : []);
      setError('');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Data institut pendidikan gagal dimuat');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('create') === '1') {
      window.history.replaceState({}, '', '/super-admin/institut-pendidikan');
    }
    void loadInstitutions();
    const message = window.sessionStorage.getItem('sigma-institution-feedback');
    if (message) {
      setFeedback({ message, variant: 'success' });
      window.sessionStorage.removeItem('sigma-institution-feedback');
    }
  }, [loadInstitutions]);

  useEffect(() => {
    if (!isCreateOpen && !editingInstitution && !detailInstitution && !pendingDelete && !pendingPermanentDelete && !restoredInstitution) {
      return undefined;
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || isDeleting) return;
      setCreateOpen(false);
      setEditingInstitution(null);
      setDetailInstitution(null);
      setPendingDelete(null);
      setPendingPermanentDelete(null);
      setRestoredInstitution(null);
    };
    document.addEventListener('keydown', handleKeyDown);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = '';
    };
  }, [isCreateOpen, editingInstitution, detailInstitution, pendingDelete, pendingPermanentDelete, restoredInstitution, isDeleting]);

  const activeInstitutions = useMemo(
    () => institutions.filter((item) => !item.deletedAt),
    [institutions],
  );

  const filteredInstitutions = useMemo(() => institutions.filter((institution) => {
    const matchesQuery = institution.name.toLowerCase().includes(query.toLowerCase());
    const matchesType = type === 'Semua' || institution.type === type;
    const isDeleted = Boolean(institution.deletedAt);
    const matchesStatus = status === 'Semua'
      || (status === 'deleted' ? isDeleted : !isDeleted && institution.status === status);
    return matchesQuery && matchesType && matchesStatus;
  }), [institutions, query, type, status]);

  const schoolCount = useMemo(
    () => activeInstitutions.filter((item) => item.type === 'Sekolah').length,
    [activeInstitutions],
  );
  const collegeCount = useMemo(
    () => activeInstitutions.filter((item) => item.type === 'Perguruan Tinggi').length,
    [activeInstitutions],
  );

  async function confirmDeleteInstitution() {
    if (!pendingDelete) return;
    setDeleting(true);
    setError('');
    try {
      const response = await fetch(`/api/admin/institutions/${encodeURIComponent(pendingDelete.id)}`, {
        method: 'DELETE',
        credentials: 'include',
      });
      if (!response.ok) {
        const payload = await response.json().catch(() => ({})) as { message?: string };
        throw new Error(payload.message || 'Institut gagal dihapus');
      }
      const deletedAt = new Date().toISOString();
      setInstitutions((current) => current.map((item) => (
        item.id === pendingDelete.id ? { ...item, deletedAt } : item
      )));
      setPendingDelete(null);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Institut gagal dihapus');
      setPendingDelete(null);
    } finally {
      setDeleting(false);
    }
  }

  async function restoreInstitution(institution: InstitutionAdminRecord) {
    setRestoringId(institution.id);
    setError('');
    try {
      const response = await fetch(`/api/admin/institutions/${encodeURIComponent(institution.id)}/restore`, {
        method: 'POST',
        credentials: 'include',
      });
      const payload = await response.json().catch(() => ({})) as {
        institution?: InstitutionAdminRecord;
        message?: string;
      };
      if (!response.ok || !payload.institution) {
        throw new Error(payload.message || 'Data institut gagal dipulihkan');
      }
      setInstitutions((current) => current.map((item) => (
        item.id === institution.id ? payload.institution! : item
      )));
      setRestoredInstitution(payload.institution);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Data institut gagal dipulihkan');
    } finally {
      setRestoringId(null);
    }
  }

  async function confirmPermanentDeleteInstitution() {
    if (!pendingPermanentDelete) return;
    setDeleting(true);
    setError('');
    try {
      const response = await fetch(`/api/admin/institutions/${encodeURIComponent(pendingPermanentDelete.id)}/permanent`, {
        method: 'DELETE',
        credentials: 'include',
      });
      if (!response.ok) {
        const payload = await response.json().catch(() => ({})) as { message?: string };
        throw new Error(payload.message || 'Institut gagal dihapus permanen');
      }
      setInstitutions((current) => current.filter((item) => item.id !== pendingPermanentDelete.id));
      setPendingPermanentDelete(null);
      setFeedback({ message: 'Data institut berhasil dihapus permanen', variant: 'danger' });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Institut gagal dihapus permanen');
      setPendingPermanentDelete(null);
    } finally {
      setDeleting(false);
    }
  }

  return (
    <UsersPageShell
      role="super_admin"
      eyebrow="SUPER ADMIN / DATA INSTITUT"
      title="Data Institut Pendidikan"
      description="Kelola data sekolah dan perguruan tinggi dengan nama yang konsisten."
    >
      <div className={styles.page}>
        <section className={styles.heroCard}>
          <div>
            <span className={styles.kicker}>DATA MASTER PENDIDIKAN</span>
            <h1>Data Institut Pendidikan</h1>
            <p>Satu sumber data untuk nama sekolah dan perguruan tinggi peserta.</p>
          </div>
          <button
            className={styles.primaryButton}
            type="button"
            onClick={() => {
              setError('');
              setCreateOpen(true);
            }}
          >
            <span aria-hidden="true">+</span>Tambah Institut
          </button>
        </section>

        {error && <p className="form-error" role="alert">{error}</p>}

        <section className={styles.metrics} aria-label="Ringkasan institut">
          <article className={styles.metricCard}>
            <span className={styles.metricIcon}><BuildingIcon /></span>
            <div>
              <span>Total institut</span>
              <strong>{activeInstitutions.length}</strong>
            </div>
          </article>
          <article className={`${styles.metricCard} ${styles.metricSchool}`}>
            <span className={styles.metricIcon}><BuildingIcon /></span>
            <div>
              <span>Sekolah</span>
              <strong>{schoolCount}</strong>
            </div>
          </article>
          <article className={`${styles.metricCard} ${styles.metricCollege}`}>
            <span className={styles.metricIcon}><BuildingIcon /></span>
            <div>
              <span>Perguruan tinggi</span>
              <strong>{collegeCount}</strong>
            </div>
          </article>
        </section>

        <section className="staff-recap-filters staff-participant-filters staff-institution-filters" aria-label="Sortir data institut pendidikan">
          <label>
            <span>Cari Nama Institut</span>
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Nama sekolah/perguruan tinggi"
            />
          </label>
          <label>
            <span>Jenis Institut</span>
            <select value={type} onChange={(event) => setType(event.target.value as 'Semua' | InstitutionType)}>
              <option value="Semua">Semua jenis</option>
              <option value="Sekolah">Sekolah</option>
              <option value="Perguruan Tinggi">Perguruan Tinggi</option>
            </select>
          </label>
          <label>
            <span>Status Data</span>
            <select value={status} onChange={(event) => setStatus(event.target.value as 'Semua' | InstitutionStatus | 'deleted')}>
              <option value="Semua">Semua status</option>
              <option value="Aktif">Aktif</option>
              <option value="Non Aktif">Non Aktif</option>
              <option value="deleted">Dihapus</option>
            </select>
          </label>
        </section>

        <section className="staff-participants-card">
          <div className="staff-participants-toolbar">
            <div>
              <span className="admin-kicker">DAFTAR INSTITUT</span>
              <h2>Institut pendidikan terkelola</h2>
            </div>
          </div>

          <BlueScrollArea className="staff-participants-table-wrap">
            <table className="staff-participants-table admin-institutions-table">
              <thead>
                <tr>
                  <th>Nama institut</th>
                  <th>Jenis institut</th>
                  <th>Status</th>
                  <th>Aksi</th>
                </tr>
              </thead>
              <tbody>
                {isLoading ? (
                  <tr>
                    <td className="staff-participants-empty" colSpan={4}>Memuat data institut pendidikan...</td>
                  </tr>
                ) : filteredInstitutions.length ? (
                  filteredInstitutions.map((institution) => {
                    const isDeleted = Boolean(institution.deletedAt);
                    return (
                      <tr key={institution.id}>
                        <td><strong>{institution.name}</strong></td>
                        <td>{institution.type}</td>
                        <td>
                          <span className={`staff-placement-status staff-placement-status-${statusTone(institution)}`}>
                            {statusLabel(institution)}
                          </span>
                        </td>
                        <td>
                          <div className="staff-participant-actions admin-user-actions">
                            <button type="button" disabled={isDeleted} onClick={() => setDetailInstitution(institution)}>
                              Detail
                            </button>
                            <button
                              type="button"
                              disabled={isDeleted}
                              onClick={() => {
                                setError('');
                                setEditingInstitution(institution);
                              }}
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              className="admin-user-delete-action"
                              disabled={isDeleted}
                              onClick={() => setPendingDelete(institution)}
                            >
                              Hapus
                            </button>
                            <button
                              type="button"
                              className="admin-user-icon-action admin-user-restore-action"
                              disabled={!isDeleted || restoringId === institution.id}
                              onClick={() => void restoreInstitution(institution)}
                              aria-label={`Pulihkan institut ${institution.name}`}
                              title={isDeleted ? 'Pulihkan institut' : 'Institut belum dihapus'}
                            >
                              <RestoreIcon />
                            </button>
                            <button
                              type="button"
                              className="admin-user-icon-action admin-user-trash-action"
                              onClick={() => setPendingPermanentDelete(institution)}
                              aria-label={`Hapus permanen ${institution.name}`}
                              title="Hapus permanen"
                            >
                              <TrashIcon />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                ) : (
                  <tr>
                    <td className="staff-participants-empty" colSpan={4}>
                      {institutions.length ? 'Tidak ada institut sesuai filter.' : 'Belum ada data institut pendidikan.'}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </BlueScrollArea>
        </section>
      </div>

      {isCreateOpen && (
        <div
          className="user-create-modal-backdrop"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setCreateOpen(false);
          }}
        >
          <BlueScrollArea className="staff-participant-modal-scroll">
            <section className="user-create-modal" role="dialog" aria-modal="true" aria-labelledby="institution-modal-title">
              <InstitutPendidikanAdminCreateForm
                onCancel={() => setCreateOpen(false)}
                onSuccess={(created) => {
                  setCreateOpen(false);
                  setInstitutions((current) => [created, ...current]);
                  setFeedback({ message: 'Institut berhasil ditambahkan', variant: 'success' });
                }}
              />
            </section>
          </BlueScrollArea>
        </div>
      )}

      {editingInstitution && (
        <div
          className="user-create-modal-backdrop"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setEditingInstitution(null);
          }}
        >
          <BlueScrollArea className="staff-participant-modal-scroll">
            <section className="user-create-modal" role="dialog" aria-modal="true" aria-labelledby="institution-modal-title">
              <InstitutPendidikanAdminEditForm
                institutionId={editingInstitution.id}
                initialInstitution={editingInstitution}
                onCancel={() => setEditingInstitution(null)}
                onSuccess={(updated) => {
                  setEditingInstitution(null);
                  setInstitutions((current) => current.map((item) => (item.id === updated.id ? updated : item)));
                  setFeedback({ message: 'Data institut berhasil diperbarui', variant: 'success' });
                }}
              />
            </section>
          </BlueScrollArea>
        </div>
      )}

      {detailInstitution && (
        <div
          className="user-create-modal-backdrop"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setDetailInstitution(null);
          }}
        >
          <BlueScrollArea className="staff-participant-modal-scroll">
            <section className="user-create-modal" role="dialog" aria-modal="true" aria-labelledby="institution-detail-title">
              <div className="staff-participant-modal-heading">
                <div>
                  <span className="admin-kicker">DETAIL INSTITUT</span>
                  <h2 id="institution-detail-title">{detailInstitution.name}</h2>
                </div>
                <button type="button" onClick={() => setDetailInstitution(null)} aria-label="Tutup">
                  ×
                </button>
              </div>
              <div className="staff-participant-form">
                <label>
                  <span className="staff-form-label-row">Jenis institut pendidikan</span>
                  <input value={detailInstitution.type} readOnly />
                </label>
                <label>
                  <span className="staff-form-label-row">Status</span>
                  <input value={detailInstitution.status} readOnly />
                </label>
                {detailInstitution.owner && (
                  <label>
                    <span className="staff-form-label-row">Dibuat oleh</span>
                    <input value={detailInstitution.owner} readOnly />
                  </label>
                )}
                <div className="staff-participant-form-actions">
                  <button className="secondary-action" type="button" onClick={() => setDetailInstitution(null)}>
                    Tutup
                  </button>
                </div>
              </div>
            </section>
          </BlueScrollArea>
        </div>
      )}

      {pendingDelete && (
        <div
          className="user-delete-modal-backdrop"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !isDeleting) setPendingDelete(null);
          }}
        >
          <section
            className="user-delete-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-institution-title"
            aria-describedby="delete-institution-description"
          >
            <div className="user-delete-modal-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" />
              </svg>
            </div>
            <p className="admin-kicker">Soft delete institut</p>
            <h2 id="delete-institution-title">Nonaktifkan institut ini?</h2>
            <p id="delete-institution-description">
              Institut <strong>{pendingDelete.name}</strong> akan berstatus <strong>Dihapus</strong> dan dapat dipulihkan kembali.
            </p>
            <div className="user-delete-modal-actions">
              <button type="button" className="user-delete-cancel" disabled={isDeleting} onClick={() => setPendingDelete(null)}>
                Batal
              </button>
              <button type="button" className="user-delete-confirm" disabled={isDeleting} onClick={() => void confirmDeleteInstitution()}>
                {isDeleting ? 'Menghapus...' : 'Hapus institut'}
              </button>
            </div>
          </section>
        </div>
      )}

      {pendingPermanentDelete && (
        <div
          className="user-delete-modal-backdrop"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !isDeleting) setPendingPermanentDelete(null);
          }}
        >
          <section
            className="user-delete-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="permanent-delete-institution-title"
            aria-describedby="permanent-delete-institution-description"
          >
            <div className="user-delete-modal-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" />
              </svg>
            </div>
            <p className="admin-kicker">Hapus permanen</p>
            <h2 id="permanent-delete-institution-title">Hapus permanen institut ini?</h2>
            <p id="permanent-delete-institution-description">
              Institut <strong>{pendingPermanentDelete.name}</strong> akan dihapus permanen dari database dan tidak dapat dipulihkan.
            </p>
            <div className="user-delete-modal-actions">
              <button type="button" className="user-delete-cancel" disabled={isDeleting} onClick={() => setPendingPermanentDelete(null)}>
                Batal
              </button>
              <button
                type="button"
                className="user-delete-confirm"
                disabled={isDeleting}
                onClick={() => void confirmPermanentDeleteInstitution()}
              >
                {isDeleting ? 'Menghapus...' : 'Hapus permanen'}
              </button>
            </div>
          </section>
        </div>
      )}

      {restoredInstitution && (
        <div
          className="user-delete-modal-backdrop"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setRestoredInstitution(null);
          }}
        >
          <section
            className="user-delete-modal user-restore-modal"
            role="status"
            aria-live="polite"
            aria-labelledby="restore-institution-title"
            aria-describedby="restore-institution-description"
          >
            <div className="user-delete-modal-icon user-restore-modal-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <path d="m5 12 4.2 4.2L19 6.5" />
              </svg>
            </div>
            <p className="admin-kicker">Pemulihan data</p>
            <h2 id="restore-institution-title">Institut Berhasil Dipulihkan</h2>
            <p id="restore-institution-description">
              Institut <strong>{restoredInstitution.name}</strong> telah dipulihkan dari status hapus dan kembali tersedia pada daftar.
            </p>
            <div className="user-delete-modal-actions">
              <button type="button" className="user-restore-confirm" onClick={() => setRestoredInstitution(null)}>
                Tutup
              </button>
            </div>
          </section>
        </div>
      )}

      {feedback && (
        <LocationFeedback
          message={feedback.message}
          variant={feedback.variant}
          resource="institution"
          onClose={() => setFeedback(null)}
        />
      )}
    </UsersPageShell>
  );
}
