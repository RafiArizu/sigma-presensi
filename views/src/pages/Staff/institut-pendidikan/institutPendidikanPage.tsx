import { useEffect, useMemo, useState, type FormEvent } from 'react';
import UsersPageShell from '../../Admin/users/usersPageShell';
import BlueScrollArea from '../../../components/BlueScrollArea';
import LocationFeedback from '../../../components/LocationFeedback';
import styles from '../../../styles/institutPendidikanPage.module.css';
import editOrUpdateIcon from '../../../assets/icons/icon-edit-or-update.svg';
import deleteIcon from '../../../assets/icons/icon-delete.svg';
import searchIcon from '../../../assets/icons/icons-search.svg';

type InstitutionType = 'Sekolah' | 'Perguruan Tinggi';
type InstitutionStatus = 'Aktif' | 'Non Aktif';
type Institution = { id: string; name: string; type: InstitutionType; owner?: string; status: InstitutionStatus; createdAt?: string };
type InstitutionForm = { name: string; type: InstitutionType; status: InstitutionStatus };

function BuildingIcon() { return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 20.5H21M5 20.5V8.5L12 4L19 8.5V20.5M8 20.5V14.5H16V20.5M8 9.5H8.01M12 9.5H12.01M16 9.5H16.01" /></svg>; }

const emptyForm: InstitutionForm = { name: '', type: 'Sekolah', status: 'Aktif' };

export default function InstitutPendidikanPage({ role = 'staff_presensi' }: { role?: 'staff_presensi' | 'super_admin' }) {
  const [query, setQuery] = useState('');
  const [type, setType] = useState<'Semua' | InstitutionType>('Semua');
  const [status, setStatus] = useState<'Semua' | InstitutionStatus>('Semua');
  const [institutions, setInstitutions] = useState<Institution[]>([]);
  const [form, setForm] = useState<InstitutionForm>(emptyForm);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [detailInstitution, setDetailInstitution] = useState<Institution | null>(null);
  const [pendingDelete, setPendingDelete] = useState<Institution | null>(null);
  const [isCreateOpen, setCreateOpen] = useState(false);
  const [isLoading, setLoading] = useState(true);
  const [isSaving, setSaving] = useState(false);
  const [isDeleting, setDeleting] = useState(false);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState<{ message: string; variant: 'success' | 'danger' } | null>(null);
  const isSuperAdmin = role === 'super_admin';

  const loadInstitutions = async () => {
    setLoading(true);
    try {
      const response = await fetch('/api/staff/institutions', { credentials: 'include', cache: 'no-store' });
      if (!response.ok) throw new Error('Data institut pendidikan gagal dimuat');
      const payload = await response.json() as { institutions: Institution[] };
      setInstitutions(payload.institutions);
      setError('');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Data institut pendidikan gagal dimuat');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { void loadInstitutions(); }, []);

  useEffect(() => {
    if (!isCreateOpen && !detailInstitution && !pendingDelete) return undefined;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || isSaving || isDeleting) return;
      setCreateOpen(false);
      setDetailInstitution(null);
      setPendingDelete(null);
    };
    document.addEventListener('keydown', handleKeyDown);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = '';
    };
  }, [isCreateOpen, detailInstitution, pendingDelete, isSaving, isDeleting]);

  const filteredInstitutions = useMemo(() => institutions.filter((institution) => {
    const matchesQuery = institution.name.toLowerCase().includes(query.toLowerCase());
    const matchesType = type === 'Semua' || institution.type === type;
    const matchesStatus = status === 'Semua' || institution.status === status;
    return matchesQuery && matchesType && matchesStatus;
  }), [institutions, query, type, status]);

  function openCreate()  {
    setEditingId(null);
    setForm(emptyForm);
    setError('');
    setCreateOpen(true);
  }

  function openEdit(institution: Institution) {
    setEditingId(institution.id);
    setForm({ name: institution.name, type: institution.type, status: institution.status });
    setError('');
    setCreateOpen(true);
  }

  async function submitForm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError('');
    try {
      const response = await fetch(editingId ? `/api/staff/institutions/${encodeURIComponent(editingId)}` : '/api/staff/institutions', {
        method: editingId ? 'PUT' : 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      const payload = await response.json().catch(() => ({})) as { institution?: Institution; message?: string };
      if (!response.ok || !payload.institution) throw new Error(payload.message || 'Data institut gagal disimpan');
      setInstitutions((current) => editingId
        ? current.map((item) => item.id === editingId ? payload.institution! : item)
        : [payload.institution!, ...current]);
      setCreateOpen(false);
      setEditingId(null);
      setForm(emptyForm);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Data institut gagal disimpan');
    } finally {
      setSaving(false);
    }
  }

  async function confirmDeleteInstitution() {
    if (!pendingDelete) return;
    setDeleting(true);
    setError('');
    try {
      const response = await fetch(`/api/staff/institutions/${encodeURIComponent(pendingDelete.id)}`, { method: 'DELETE', credentials: 'include' });
      if (!response.ok) {
        const payload = await response.json().catch(() => ({})) as { message?: string };
        throw new Error(payload.message || 'Institut gagal dihapus');
      }
      setInstitutions((current) => current.filter((item) => item.id !== pendingDelete.id));
      setPendingDelete(null);
      setFeedback({ message: 'Data institut berhasil dihapus', variant: 'danger' });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Institut gagal dihapus');
      setPendingDelete(null);
    } finally {
      setDeleting(false);
    }
  }

  return <UsersPageShell role={role} eyebrow={`${isSuperAdmin ? 'SUPER ADMIN' : 'STAFF PRESENSI'} / DATA INSTITUT`} title="Data Institut Pendidikan" description="Kelola data sekolah dan perguruan tinggi dengan nama yang konsisten.">
    <div className={styles.page}>
      <section className={styles.heroCard}><div><span className={styles.kicker}>DATA MASTER PENDIDIKAN</span><h1>Data Institut Pendidikan</h1><p>Satu sumber data untuk nama sekolah dan perguruan tinggi peserta.</p></div><button className={styles.primaryButton} type="button" onClick={openCreate}><span aria-hidden="true">+</span>Tambah Institut</button></section>
      {error && <p role="alert">{error}</p>}
      <section className={styles.metrics} aria-label="Ringkasan institut"><article className={styles.metricCard}><span className={styles.metricIcon}><BuildingIcon /></span><div><span>Total institut</span><strong>{institutions.length}</strong></div></article><article className={`${styles.metricCard} ${styles.metricSchool}`}><span className={styles.metricIcon}><BuildingIcon /></span><div><span>Sekolah</span><strong>{institutions.filter((item) => item.type === 'Sekolah').length}</strong></div></article><article className={`${styles.metricCard} ${styles.metricCollege}`}><span className={styles.metricIcon}><BuildingIcon /></span><div><span>Perguruan tinggi</span><strong>{institutions.filter((item) => item.type === 'Perguruan Tinggi').length}</strong></div></article></section>
      <section className="staff-recap-filters staff-participant-filters staff-institution-filters" aria-label="Sortir data institut pendidikan">
        <label><span>Cari Nama Institut</span><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Nama sekolah/perguruan tinggi" /></label>
        <label><span>Jenis Institut</span><select value={type} onChange={(event) => setType(event.target.value as typeof type)}><option value="Semua">Semua jenis</option><option>Sekolah</option><option>Perguruan Tinggi</option></select></label>
        <label><span>Status Data</span><select value={status} onChange={(event) => setStatus(event.target.value as typeof status)}><option value="Semua">Semua status</option><option>Aktif</option><option>Non Aktif</option></select></label>
      </section>
      <section className="staff-participants-card"><div className="staff-participants-toolbar"><div><span className="admin-kicker">DAFTAR INSTITUT</span><h2>Institut pendidikan terkelola</h2></div></div><BlueScrollArea className="staff-participants-table-wrap"><table className="staff-participants-table"><thead><tr><th>Nama institut</th><th>Jenis institut</th><th>Status</th><th>Aksi</th></tr></thead><tbody>{isLoading ? <tr><td className="staff-participants-empty" colSpan={4}>Memuat data institut pendidikan...</td></tr> : filteredInstitutions.length ? filteredInstitutions.map((institution) => <tr key={institution.id}><td><strong>{institution.name}</strong></td><td>{institution.type}</td><td><span className={`staff-placement-status staff-placement-status-${institution.status === 'Aktif' ? 'active' : 'completed'}`}>{institution.status}</span></td><td><div className="staff-participant-actions"><button type="button" className="staff-action-icon-btn staff-action-detail-icon" onClick={() => setDetailInstitution(institution)} aria-label={`Detail institut ${institution.name}`} title="Detail"><img src={searchIcon} alt="" aria-hidden="true" className="staff-action-icon-svg" /></button><button type="button" className="staff-action-icon-btn staff-action-edit-icon" onClick={() => openEdit(institution)} aria-label={`Edit institut ${institution.name}`} title="Edit"><img src={editOrUpdateIcon} alt="" aria-hidden="true" className="staff-action-icon-svg" /></button><button type="button" className="staff-action-icon-btn staff-action-delete-icon" onClick={() => setPendingDelete(institution)} aria-label={`Hapus institut ${institution.name}`} title="Hapus"><img src={deleteIcon} alt="" aria-hidden="true" className="staff-action-icon-svg" /></button></div></td></tr>) : <tr><td className="staff-participants-empty" colSpan={4}>{institutions.length ? 'Tidak ada institut sesuai filter.' : 'Belum ada data institut pendidikan.'}</td></tr>}</tbody></table></BlueScrollArea></section>
    </div>
    {(isCreateOpen || detailInstitution) && <div className="user-create-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !isSaving) { setCreateOpen(false); setDetailInstitution(null); } }}>
      <BlueScrollArea className="staff-participant-modal-scroll"><section className="user-create-modal" role="dialog" aria-modal="true" aria-labelledby="institution-modal-title"><div className="staff-participant-modal-heading"><div><span className="admin-kicker">{detailInstitution ? 'DETAIL INSTITUT' : editingId ? 'EDIT INSTITUT' : 'INSTITUT PENDIDIKAN BARU'}</span><h2 id="institution-modal-title">{detailInstitution ? detailInstitution.name : editingId ? 'Edit institut pendidikan' : 'Tambah institut pendidikan'}</h2></div><button type="button" onClick={() => { setCreateOpen(false); setDetailInstitution(null); }} aria-label="Tutup">×</button></div>{detailInstitution ? <div className="staff-participant-form"><label><span className="staff-form-label-row">Jenis institut pendidikan</span><input value={detailInstitution.type} readOnly /></label><label><span className="staff-form-label-row">Status</span><input value={detailInstitution.status} readOnly /></label><div className="staff-participant-form-actions"><button className="secondary-action" type="button" onClick={() => setDetailInstitution(null)}>Tutup</button></div></div> : <form className="user-form staff-participant-form staff-institution-form" onSubmit={submitForm}><div><aside className="staff-participant-note" role="note"><span className="staff-participant-note-mark" aria-hidden="true">i</span><p>Pastikan nama institut ditulis sesuai data resmi.</p></aside><label><span className="staff-form-label-row">Nama institut<span className="staff-required-mark" aria-hidden="true">*</span></span><input required value={form.name} onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))} placeholder="Nama sekolah/perguruan tinggi" /></label><label><span className="staff-form-label-row">Jenis institut pendidikan<span className="staff-required-mark" aria-hidden="true">*</span></span><select value={form.type} onChange={(event) => setForm((current) => ({ ...current, type: event.target.value as InstitutionType }))}><option>Sekolah</option><option>Perguruan Tinggi</option></select></label><label><span className="staff-form-label-row">Status<span className="staff-required-mark" aria-hidden="true">*</span></span><select value={form.status} onChange={(event) => setForm((current) => ({ ...current, status: event.target.value as InstitutionStatus }))}><option>Aktif</option><option>Non Aktif</option></select></label></div><div className="staff-participant-form-actions"><button className="secondary-action" type="button" onClick={() => setCreateOpen(false)}>Batal</button><button className="primary-action" type="submit" disabled={isSaving}>{isSaving ? 'Menyimpan...' : editingId ? 'Simpan Perubahan' : 'Simpan Institut'}</button></div></form>}</section></BlueScrollArea>
    </div>}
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
          <p className="admin-kicker">Konfirmasi hapus</p>
          <h2 id="delete-institution-title">Hapus institut ini?</h2>
          <p id="delete-institution-description">
            Data institut <strong>{pendingDelete.name}</strong> akan dihapus dari daftar institut pendidikan terkelola.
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
    {feedback && (
      <LocationFeedback
        message={feedback.message}
        variant={feedback.variant}
        resource="institution"
        onClose={() => setFeedback(null)}
      />
    )}
  </UsersPageShell>;
}
