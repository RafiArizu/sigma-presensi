import { useMemo, useState } from 'react';
import UsersPageShell from '../../Admin/users/usersPageShell';
import BlueScrollArea from '../../../components/BlueScrollArea';
import styles from '../../../styles/institutPendidikanPage.module.css';

type InstitutionType = 'Sekolah' | 'Perguruan Tinggi';
type Institution = { id: string; name: string; type: InstitutionType; owner: string; status: 'Aktif' | 'Non Aktif' };
type InstitutionForm = { name: string; type: InstitutionType; status: Institution['status'] };

function BuildingIcon() { return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 20.5H21M5 20.5V8.5L12 4L19 8.5V20.5M8 20.5V14.5H16V20.5M8 9.5H8.01M12 9.5H12.01M16 9.5H16.01" /></svg>; }

export default function InstitutPendidikanPage({ role = 'staff_presensi' }: { role?: 'staff_presensi' | 'super_admin' }) {
  const [query, setQuery] = useState('');
  const [ownerQuery, setOwnerQuery] = useState('');
  const [type, setType] = useState<'Semua' | InstitutionType>('Semua');
  const [status, setStatus] = useState<'Semua' | Institution['status']>('Semua');
  const [institutions, setInstitutions] = useState<Institution[]>([]);
  const [isCreateOpen, setCreateOpen] = useState(false);
  const [form, setForm] = useState<InstitutionForm>({ name: '', type: 'Sekolah', status: 'Aktif' });
  const filteredInstitutions = useMemo(() => institutions.filter((institution) => {
    const matchesQuery = institution.name.toLowerCase().includes(query.toLowerCase());
    const matchesOwner = institution.owner.toLowerCase().includes(ownerQuery.trim().toLowerCase());
    const matchesType = type === 'Semua' || institution.type === type;
    const matchesStatus = status === 'Semua' || institution.status === status;
    return matchesQuery && matchesOwner && matchesType && matchesStatus;
  }), [ownerQuery, query, type, status]);
  const isSuperAdmin = role === 'super_admin';
  function submitCreate(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = form.name.trim();
    if (!name) return;
    setInstitutions((current) => [...current, { id: crypto.randomUUID(), name, type: form.type, owner: isSuperAdmin ? 'Super Admin' : 'Staff Presensi', status: form.status }]);
    setForm({ name: '', type: 'Sekolah', status: 'Aktif' });
    setCreateOpen(false);
  }

  return <UsersPageShell role={role} eyebrow={`${isSuperAdmin ? 'SUPER ADMIN' : 'STAFF PRESENSI'} / DATA INSTITUT`} title="Data Institut Pendidikan" description="Kelola data sekolah dan perguruan tinggi dengan nama yang konsisten.">
    <div className={styles.page}>
      <section className={styles.heroCard}><div><span className={styles.kicker}>DATA MASTER PENDIDIKAN</span><h1>Data Institut Pendidikan</h1><p>Satu sumber data untuk nama sekolah dan perguruan tinggi peserta.</p></div><button className={styles.primaryButton} type="button" onClick={() => setCreateOpen(true)}><span aria-hidden="true">+</span>Tambah Institut</button></section>
      <section className={styles.metrics} aria-label="Ringkasan institut"><article className={styles.metricCard}><span className={styles.metricIcon}><BuildingIcon /></span><div><span>Total institut</span><strong>{institutions.length}</strong></div></article><article className={`${styles.metricCard} ${styles.metricSchool}`}><span className={styles.metricIcon}><BuildingIcon /></span><div><span>Sekolah</span><strong>{institutions.filter((item) => item.type === 'Sekolah').length}</strong></div></article><article className={`${styles.metricCard} ${styles.metricCollege}`}><span className={styles.metricIcon}><BuildingIcon /></span><div><span>Perguruan tinggi</span><strong>{institutions.filter((item) => item.type === 'Perguruan Tinggi').length}</strong></div></article></section>
      <section className="staff-recap-filters staff-participant-filters staff-institution-filters" aria-label="Sortir data institut pendidikan">
        <label><span>Cari Nama Institut</span><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Nama sekolah/perguruan tinggi" /></label>
        <label><span>Pemilik Data</span><input value={ownerQuery} onChange={(event) => setOwnerQuery(event.target.value)} placeholder="Nama staff pengelola" /></label>
        <label><span>Jenis Institut</span><select value={type} onChange={(event) => setType(event.target.value as typeof type)}><option>Semua jenis</option><option>Sekolah</option><option>Perguruan Tinggi</option></select></label>
        <label><span>Status Data</span><select value={status} onChange={(event) => setStatus(event.target.value as typeof status)}><option>Semua status</option><option>Aktif</option><option>Non Aktif</option></select></label>
      </section>
      <section className={styles.tableCard} aria-labelledby="institution-table-title"><div className={styles.tableHeading}><div><span className={styles.kicker}>DAFTAR INSTITUT</span><h2 id="institution-table-title">Institut pendidikan terkelola</h2></div><span className={styles.tableMeta}>{filteredInstitutions.length} data tampil</span></div><div className={styles.tableWrap}><table className={styles.table}><thead><tr><th>Nama Institut</th><th>Jenis Institut</th><th>Dikelola Oleh</th><th>Status</th><th>Aksi</th></tr></thead><tbody>{filteredInstitutions.length ? filteredInstitutions.map((institution) => <tr key={institution.id}><td><strong>{institution.name}</strong></td><td>{institution.type}</td><td>{institution.owner}</td><td><span className={styles.status}>{institution.status}</span></td><td><div className={styles.actions}><button className={styles.secondaryButton} type="button">Detail</button><button className={styles.secondaryButton} type="button">Edit</button>{isSuperAdmin && <button className={styles.secondaryButton} type="button">Hapus permanen</button>}</div></td></tr>) : <tr><td className={styles.emptyState} colSpan={5}><strong>Belum ada data institut pendidikan</strong><span>Tambahkan sekolah atau perguruan tinggi untuk mulai mengelola data.</span></td></tr>}</tbody></table></div></section>
    </div>
    {isCreateOpen && <div className="user-create-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setCreateOpen(false); }}><BlueScrollArea className="staff-participant-modal-scroll"><section className="user-create-modal" role="dialog" aria-modal="true" aria-labelledby="institution-create-title"><div className="staff-participant-modal-heading"><div><span className="admin-kicker">INSTITUT PENDIDIKAN BARU</span><h2 id="institution-create-title">Tambah institut pendidikan</h2></div><button type="button" onClick={() => setCreateOpen(false)} aria-label="Tutup">×</button></div><form className="user-form staff-participant-form staff-institution-form" onSubmit={submitCreate}><div><aside className="staff-participant-note" role="note"><span className="staff-participant-note-mark" aria-hidden="true">i</span><p>Pastikan nama institut ditulis sesuai data resmi.</p></aside><label><span className="staff-form-label-row">Nama institut<span className="staff-required-mark" aria-hidden="true">*</span></span><input required value={form.name} onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))} placeholder="Nama sekolah/perguruan tinggi" /></label><label><span className="staff-form-label-row">Jenis institut pendidikan<span className="staff-required-mark" aria-hidden="true">*</span></span><select value={form.type} onChange={(event) => setForm((current) => ({ ...current, type: event.target.value as InstitutionType }))}><option>Sekolah</option><option>Perguruan Tinggi</option></select></label><label><span className="staff-form-label-row">Status<span className="staff-required-mark" aria-hidden="true">*</span></span><select value={form.status} onChange={(event) => setForm((current) => ({ ...current, status: event.target.value as Institution['status'] }))}><option>Aktif</option><option>Non Aktif</option></select></label></div><div className="staff-participant-form-actions"><button className="secondary-action" type="button" onClick={() => setCreateOpen(false)}>Batal</button><button className="primary-action" type="submit">Simpan Institut</button></div></form></section></BlueScrollArea></div>}  </UsersPageShell>;
}








