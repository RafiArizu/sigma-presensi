import { useCallback, useEffect, useMemo, useState, type ClipboardEvent, type FormEvent } from 'react';
import UsersPageShell from '../../../components/usersPageShell';
import BlueScrollArea from '../../../components/BlueScrollArea';
import FormInputField from '../../../components/FormInputField';
import SearchInput from '../../../components/SearchInput';
import SearchSelectDropdown, { type SearchSelectOption } from '../../../components/SearchSelectDropdown';
import SelectDropdown, { type SelectDropdownOption } from '../../../components/SelectDropdown';
import InstitutPendidikanSection, { type InstitutionItem, type InstitutionMetrics } from '../institut-pendidikan/InstitutPendidikanSection';
import '../../../styles/AppShell.css';
import extStyles from '../../../styles/staffPage/ShiftScheduleExtension.module.css';
import locationStyles from '../../../styles/staffPage/lokasiPage.module.css';
import LocationFeedback from '../../../components/LocationFeedback';
import { formatIndonesianPhoneForSubmit, stripIndonesianPrefixForInput } from '../../../utils/phone';
import editOrUpdateIcon from '../../../assets/icons/icon-edit-or-update.svg';
import deleteIcon from '../../../assets/icons/icon-delete.svg';
import searchIcon from '../../../assets/icons/icons-search.svg';

type Participant = { placement_id: string; participant_user_id: string; user_name: string; email: string; participant_name: string; phone: string; institution_type: 'Sekolah' | 'Perguruan Tinggi'; institution_name: string; jurusan: string | null; divisi: string | null; program_type: 'PKL' | 'Magang/Kerja Praktik'; start_date: string; end_date: string; placement_status: 'Aktif' | 'Selesai'; password_changed: boolean; created_at?: string };
type SortOrder = 'name_asc' | 'created_desc';
type InstitutionOption = { id: string; name: string; type: Participant['institution_type']; status: 'Aktif' | 'Non Aktif' };
type FormState = { userName: string; name: string; email: string; phone: string; institutionType: Participant['institution_type']; institutionName: string; jurusan: string; divisi: string; programType: Participant['program_type']; startDate: string; endDate: string };
const blankForm: FormState = { userName: '', name: '', email: '', phone: '', institutionType: 'Sekolah', institutionName: '', jurusan: '', divisi: '', programType: 'PKL', startDate: '', endDate: '' };
const PROGRAM_FILTER_OPTIONS: readonly SelectDropdownOption[] = [
  { value: 'all', label: 'Semua jenis' },
  { value: 'PKL', label: 'PKL' },
  { value: 'Magang/Kerja Praktik', label: 'Magang/Kerja Praktik' },
];
const PARTICIPANT_STATUS_FILTER_OPTIONS: readonly SelectDropdownOption[] = [
  { value: 'all', label: 'Semua status' },
  { value: 'Aktif', label: 'Aktif' },
  { value: 'Selesai', label: 'Selesai' },
];
const INSTITUTION_TYPE_OPTIONS: readonly SelectDropdownOption<FormState['institutionType']>[] = [
  { value: 'Sekolah', label: 'Sekolah' },
  { value: 'Perguruan Tinggi', label: 'Perguruan Tinggi' },
];
const DIVISI_OPTIONS: readonly SelectDropdownOption[] = [
  { value: '', label: 'Belum ditentukan' },
  { value: 'NOC (Network Operational Center)', label: 'NOC (Network Operational Center)' },
  { value: 'Digital Marketing', label: 'Digital Marketing' },
  { value: 'Teknisi', label: 'Teknisi' },
  { value: 'Sales', label: 'Sales' },
  { value: 'Admin', label: 'Admin' },
  { value: 'Customer Service', label: 'Customer Service' },
  { value: 'RND (Research and Development)', label: 'RND (Research and Development)' },
];
function programTypeForInstitution(value: FormState['institutionType']): FormState['programType'] { return value === 'Sekolah' ? 'PKL' : 'Magang/Kerja Praktik'; }

type DetailIconType = "user" | "email" | "phone" | "institution" | "program" | "calendar"; function DetailIcon({ type }: { type: DetailIconType }) { const paths: Record<DetailIconType, React.ReactNode> = { user: <><circle cx="12" cy="8" r="3.5" /><path d="M5 20a7 7 0 0 1 14 0" /></>, email: <><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m4 7 8 6 8-6" /></>, phone: <><path d="M7 3.5h3l1.2 4-2 1.5a14 14 0 0 0 5.3 5.3l1.5-2 4 1.2v3c0 1.1-.9 2-2 2C10.3 18.5 5.5 13.7 5.5 7c0-1.9.6-3.5 1.5-3.5Z" /></>, institution: <><path d="M4 20V9l8-4 8 4v11" /><path d="M2 20h20M8 20v-6h8v6" /></>, program: <><path d="M4 7h16v13H4z" /><path d="M8 7V5h8v2M8 12h8" /></>, calendar: <><rect x="4" y="5" width="16" height="15" rx="2" /><path d="M8 3v4m8-4v4M4 10h16" /></> }; return <svg className="staff-participant-detail-icon-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[type]}</svg>; }
function UserIcon() { return <svg className="dashboard-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="8" r="3.5" /><path d="M5 20a7 7 0 0 1 14 0" /></svg>; } function PeopleIcon() { return <svg className="dashboard-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M16 19v-1.4a3.6 3.6 0 0 0-3.6-3.6H6.6A3.6 3.6 0 0 0 3 17.6V19m6-7a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Zm5.4-6.2a3.5 3.5 0 0 1 0 6.4M15.4 14a3.6 3.6 0 0 1 4.6 3.4V19" /></svg>; }
function formatDate(value: string) { const date = new Date(value.includes('T') ? value : `${value}T00:00:00`); return Number.isNaN(date.getTime()) ? '-' : new Intl.DateTimeFormat('id-ID', { day: '2-digit', month: 'short', year: 'numeric' }).format(date); }
function toInputDate(value: string) { return value ? value.slice(0, 10) : ''; }
async function readResponse(response: Response) { const text = await response.text(); let data: { message?: string; participants?: Participant[]; participant?: Participant; account?: { username?: string }; institutions?: InstitutionOption[] } = {}; if (text.trim()) { try { data = JSON.parse(text); } catch { /* non-JSON server response */ } } if (!response.ok) throw new Error(data.message ?? `Server error (${response.status})`); return data; }

function BuildingIcon() {
  return (
    <svg className="dashboard-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3 20.5H21M5 20.5V8.5L12 4L19 8.5V20.5M8 20.5V14.5H16V20.5M8 9.5H8.01M12 9.5H12.01M16 9.5H16.01" />
    </svg>
  );
}

export type ParticipantsTab = 'peserta' | 'institusi';

export default function StaffParticipantsPage({
  initialTab = 'peserta',
  embedded = false,
}: {
  initialTab?: ParticipantsTab;
  embedded?: boolean;
}) {
  const [activeTab, setActiveTab] = useState<ParticipantsTab>(initialTab);
  const [institutionCreateTrigger, setInstitutionCreateTrigger] = useState(0);
  const [institutionMetrics, setInstitutionMetrics] = useState<InstitutionMetrics>({ total: 0, schools: 0, colleges: 0 });
  const [participants, setParticipants] = useState<Participant[]>([]);
  const [institutions, setInstitutions] = useState<InstitutionOption[]>([]);
  const [filter, setFilter] = useState('all');
  const [participantQuery, setParticipantQuery] = useState('');
  const [institutionQuery, setInstitutionQuery] = useState('');
  const [programFilter, setProgramFilter] = useState('all');
  const [startPeriod, setStartPeriod] = useState('');
  const [endPeriod, setEndPeriod] = useState('');
  const [sortOrder, setSortOrder] = useState<SortOrder>('name_asc');
  const [error, setError] = useState('');
  const [phoneError, setPhoneError] = useState('');
  const [feedback, setFeedback] = useState<{ message: string; variant: 'success' | 'danger' } | null>(null);
  const [modal, setModal] = useState<'create' | 'edit' | 'detail' | null>(null);
  const [selected, setSelected] = useState<Participant | null>(null);
  const [form, setForm] = useState<FormState>(blankForm);
  const [saving, setSaving] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<Participant | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  async function loadParticipants() { try { setError(''); const data = await readResponse(await fetch('/api/staff/participants', { credentials: 'include', cache: 'no-store' })); setParticipants(data.participants ?? []); } catch (reason) { setError(reason instanceof Error ? reason.message : 'Data peserta gagal dimuat'); } }
  async function loadInstitutions() {
    try {
      const response = await fetch('/api/staff/institutions', { credentials: 'include', cache: 'no-store' });
      if (!response.ok) return;
      const data = await response.json() as { institutions?: InstitutionOption[] };
      const list = data.institutions ?? [];
      setInstitutions(list);
      setInstitutionMetrics({
        total: list.length,
        schools: list.filter((item) => item.type === 'Sekolah').length,
        colleges: list.filter((item) => item.type === 'Perguruan Tinggi').length,
      });
    } catch { /* keep cached institution options */ }
  }
  useEffect(() => { void loadParticipants(); void loadInstitutions(); }, []);

  const handleInstitutionsMutated = useCallback((nextInstitutions: InstitutionItem[]) => {
    setInstitutions(nextInstitutions.map((item) => ({
      id: item.id,
      name: item.name,
      type: item.type,
      status: item.status,
    })));
  }, []);

  const handleInstitutionMetricsChange = useCallback((metrics: InstitutionMetrics) => {
    setInstitutionMetrics(metrics);
  }, []);
  useEffect(() => { if (!pendingDelete) return; const onKeyDown = (event: KeyboardEvent) => { if (event.key === 'Escape' && !deletingId) setPendingDelete(null); }; window.addEventListener('keydown', onKeyDown); return () => window.removeEventListener('keydown', onKeyDown); }, [pendingDelete, deletingId]);

  function openCreate() { setSelected(null); setForm(blankForm); setError(''); setPhoneError(''); setModal('create'); void loadInstitutions(); }
  function openEdit(participant: Participant) { setSelected(participant); setForm({ userName: participant.user_name, name: participant.participant_name, email: participant.email ?? '', phone: stripIndonesianPrefixForInput(participant.phone), institutionType: participant.institution_type, institutionName: participant.institution_name, jurusan: participant.jurusan ?? '', divisi: participant.divisi ?? '', programType: programTypeForInstitution(participant.institution_type), startDate: toInputDate(participant.start_date), endDate: toInputDate(participant.end_date) }); setError(''); setPhoneError(''); setModal('edit'); void loadInstitutions(); }
  function updateField<K extends keyof FormState>(key: K, value: FormState[K]) { setForm((current) => ({ ...current, [key]: value })); }
  function handlePhoneChange(value: string) {
    setPhoneError('');
    const compact = value.trim().replace(/[\s().-]+/g, '');
    const nextValue = value.length - form.phone.length >= 6 && /^(?:\+62|62|0)8\d{7,}$/.test(compact)
      ? stripIndonesianPrefixForInput(value)
      : value;
    updateField('phone', nextValue);
  }
  function handlePhonePaste(event: ClipboardEvent<HTMLInputElement>) {
    const pasted = event.clipboardData.getData('text');
    if (!pasted) return;
    const input = event.currentTarget;
    const start = input.selectionStart ?? 0;
    const end = input.selectionEnd ?? form.phone.length;
    const isFullReplace = form.phone.length === 0 || (start === 0 && end === form.phone.length);
    const compact = pasted.trim().replace(/[\s().-]+/g, '');
    const looksLikeFullPrefixedPhone = /^(?:\+62|62|0)8\d/.test(compact);
    if (isFullReplace || looksLikeFullPrefixedPhone) {
      event.preventDefault();
      setPhoneError('');
      updateField('phone', stripIndonesianPrefixForInput(pasted));
    }
  }
  function updateInstitutionType(value: FormState['institutionType']) {
    setForm((current) => {
      const matchesCurrent = institutions.some((item) => item.status === 'Aktif' && item.type === value && item.name === current.institutionName);
      return { ...current, institutionType: value, programType: programTypeForInstitution(value), institutionName: matchesCurrent ? current.institutionName : '' };
    });
  }

  const availableInstitutions = useMemo(() => {
    const matching = institutions.filter((item) => item.status === 'Aktif' && item.type === form.institutionType);
    if (form.institutionName && !matching.some((item) => item.name === form.institutionName)) {
      return [{ id: 'current-institution', name: form.institutionName, type: form.institutionType, status: 'Aktif' as const }, ...matching];
    }
    return matching;
  }, [form.institutionName, form.institutionType, institutions]);

  const institutionDropdownOptions = useMemo<SearchSelectOption[]>(
    () => availableInstitutions.map((item) => ({ value: item.name, label: item.name })),
    [availableInstitutions],
  );

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setPhoneError('');
    const normalizedEmail = form.email.trim();
    if (!normalizedEmail) {
      setError('Email peserta wajib diisi.');
      return;
    }
    if (!form.institutionName.trim()) {
      setError(`Pilih ${form.institutionType === 'Sekolah' ? 'sekolah' : 'perguruan tinggi'} terlebih dahulu.`);
      return;
    }
    const normalizedPhone = formatIndonesianPhoneForSubmit(form.phone);
    if (!normalizedPhone) {
      setPhoneError('Masukkan nomor seluler Indonesia yang valid tanpa 0 di depan setelah +62 (contoh: 858823450921).');
      return;
    }
    setSaving(true);
    try {
      const endpoint = selected ? `/api/staff/participants/${selected.placement_id}` : '/api/staff/participants';
      const payload = selected
        ? { ...form, email: normalizedEmail, phone: normalizedPhone, jurusan: form.jurusan.trim() || null, divisi: form.divisi.trim() || null }
        : (({ userName: _userName, ...createForm }) => ({ ...createForm, email: normalizedEmail, phone: normalizedPhone, jurusan: form.jurusan.trim() || null, divisi: form.divisi.trim() || null }))(form);
      const response = await fetch(endpoint, { method: selected ? 'PUT' : 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
      const data = await readResponse(response);
      await loadParticipants();
      if (!selected && data.participant) {
        setSelected(data.participant);
        setModal('detail');
      } else {
        setModal(null);
      }
      setFeedback({ message: selected ? 'Data Peserta Berhasil Diubah' : 'Peserta dan Akun Berhasil Ditambahkan', variant: 'success' });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Data peserta gagal disimpan');
    } finally {
      setSaving(false);
    }
  }
  async function remove() { if (!pendingDelete) return; const participant = pendingDelete; setDeletingId(participant.placement_id); setError(''); try { await readResponse(await fetch(`/api/staff/participants/${participant.placement_id}`, { method: 'DELETE', credentials: 'include' })); await loadParticipants(); setPendingDelete(null); setFeedback({ message: 'Peserta Berhasil Dihapus', variant: 'danger' }); } catch (reason) { setError(reason instanceof Error ? reason.message : 'Peserta gagal dihapus'); } finally { setDeletingId(null); } }

  const visibleParticipants = useMemo(() => {
    const filtered = participants.filter((participant) => {
      const nameMatches = participant.participant_name.toLowerCase().includes(participantQuery.trim().toLowerCase());
      const institutionMatches = participant.institution_name.toLowerCase().includes(institutionQuery.trim().toLowerCase());
      const participantStart = participant.start_date.slice(0, 10);
      const participantEnd = participant.end_date.slice(0, 10);
      const periodMatches = (!startPeriod || participantStart === startPeriod) && (!endPeriod || participantEnd === endPeriod);
      return nameMatches && institutionMatches && (programFilter === 'all' || participant.program_type === programFilter) && (filter === 'all' || participant.placement_status === filter) && periodMatches;
    });

    return [...filtered].sort((a, b) => {
      if (sortOrder === 'created_desc') {
        const aTime = a.created_at ? Date.parse(a.created_at) : 0;
        const bTime = b.created_at ? Date.parse(b.created_at) : 0;
        if (Number.isFinite(aTime) && Number.isFinite(bTime) && bTime !== aTime) return bTime - aTime;
        const aId = /^\d+$/.test(a.placement_id) ? BigInt(a.placement_id) : 0n;
        const bId = /^\d+$/.test(b.placement_id) ? BigInt(b.placement_id) : 0n;
        return bId > aId ? 1 : bId < aId ? -1 : 0;
      }
      const byName = a.participant_name.localeCompare(b.participant_name, 'id', { sensitivity: 'base' });
      if (byName !== 0) return byName;
      return a.placement_id.localeCompare(b.placement_id, undefined, { numeric: true });
    });
  }, [endPeriod, filter, institutionQuery, participantQuery, participants, programFilter, sortOrder, startPeriod]);
  const active = participants.filter((participant) => participant.placement_status === 'Aktif').length;
  const inactive = participants.length - active;

  const isParticipantTab = activeTab === 'peserta';
  const pageContent = (
    <>
    <div className="staff-participants-page">
      <section className="staff-input-card">
        <div>
          <span className="staff-input-card-kicker">{isParticipantTab ? 'KONTROL PESERTA' : 'DATA MASTER PENDIDIKAN'}</span>
          <h1>{isParticipantTab ? 'Peserta dan Penempatan' : 'Data Institut Pendidikan'}</h1>
          <p>{isParticipantTab ? 'Kelola data peserta dan penempatan Staff Presensi.' : 'Satu sumber data untuk nama sekolah dan perguruan tinggi peserta.'}</p>
        </div>
        <button
          className={locationStyles.primaryButton}
          type="button"
          onClick={() => {
            if (isParticipantTab) {
              openCreate();
            } else {
              setInstitutionCreateTrigger((count) => count + 1);
            }
          }}
        >
          <span aria-hidden="true">+</span>{isParticipantTab ? 'Tambah Peserta' : 'Tambah Institut'}
        </button>
      </section>

      <section className="staff-participants-metrics" aria-label={isParticipantTab ? 'Ringkasan peserta' : 'Ringkasan institut'}>
        {isParticipantTab ? (
          <>
            <article><span className="staff-participants-icon"><PeopleIcon /></span><div><span>Total peserta</span><strong>{participants.length}</strong></div></article>
            <article><span className="staff-participants-icon staff-participants-icon-active"><PeopleIcon /></span><div><span>Penempatan aktif</span><strong>{active}</strong></div></article>
            <article><span className="staff-participants-icon staff-participants-icon-muted"><PeopleIcon /></span><div><span>Penempatan selesai</span><strong>{inactive}</strong></div></article>
          </>
        ) : (
          <>
            <article><span className="staff-participants-icon"><BuildingIcon /></span><div><span>Total institut</span><strong>{institutionMetrics.total}</strong></div></article>
            <article><span className="staff-participants-icon staff-participants-icon-active"><BuildingIcon /></span><div><span>Sekolah</span><strong>{institutionMetrics.schools}</strong></div></article>
            <article><span className="staff-participants-icon staff-participants-icon-muted"><BuildingIcon /></span><div><span>Perguruan tinggi</span><strong>{institutionMetrics.colleges}</strong></div></article>
          </>
        )}
      </section>

      <div className={extStyles.tabBar} role="tablist" aria-label="Kelola peserta dan institut pendidikan">
        <button
          type="button"
          role="tab"
          id="tab-peserta"
          aria-selected={isParticipantTab}
          aria-controls="panel-peserta"
          className={`${extStyles.tabButton} ${isParticipantTab ? extStyles.tabButtonActive : ''}`}
          onClick={() => setActiveTab('peserta')}
        >
          <span>Peserta &amp; Penempatan</span>
          <span className={extStyles.tabBadge}>{participants.length}</span>
        </button>
        <button
          type="button"
          role="tab"
          id="tab-institusi"
          aria-selected={!isParticipantTab}
          aria-controls="panel-institusi"
          className={`${extStyles.tabButton} ${!isParticipantTab ? extStyles.tabButtonActive : ''}`}
          onClick={() => setActiveTab('institusi')}
        >
          <span>Institut Pendidikan</span>
          <span className={extStyles.tabBadge}>{institutionMetrics.total}</span>
        </button>
      </div>

      {isParticipantTab ? (
        <div id="panel-peserta" role="tabpanel" aria-labelledby="tab-peserta" className={extStyles.panelContent}>
          {error && <p className="dashboard-stats-note" role="alert">{error}</p>}
          <section className="staff-recap-filters staff-participant-filters" aria-label="Sortir data peserta">
            <SearchInput label="Cari Nama Peserta" value={participantQuery} onChange={setParticipantQuery} placeholder="Nama peserta" size="md" />
            <SearchInput label="Cari Institusi Pendidikan" value={institutionQuery} onChange={setInstitutionQuery} placeholder="Nama sekolah/perguruan tinggi" size="md" />
            <SelectDropdown label="Jenis Prakerin" value={programFilter} options={PROGRAM_FILTER_OPTIONS} onChange={setProgramFilter} size="md" />
            <label><span>Mulai Periode</span><input type="date" value={startPeriod} max={endPeriod || undefined} onChange={(event) => setStartPeriod(event.target.value)} /></label>
            <label><span>Sampai Periode</span><input type="date" value={endPeriod} min={startPeriod || undefined} onChange={(event) => setEndPeriod(event.target.value)} /></label>
            <SelectDropdown label="Status Prakerin" value={filter} options={PARTICIPANT_STATUS_FILTER_OPTIONS} onChange={setFilter} size="md" />
          </section>
          <section className="staff-participants-card"><div className="staff-participants-toolbar"><div><span className="admin-kicker">DAFTAR PESERTA</span><h2>Peserta dalam penempatan</h2></div><label className="staff-participants-filter" htmlFor="staff-participant-sort"><span>Urutkan</span><select id="staff-participant-sort" value={sortOrder} onChange={(event) => setSortOrder(event.target.value as SortOrder)}><option value="name_asc">A-Z (Nama Peserta)</option><option value="created_desc">Terbaru (Tanggal Input)</option></select></label></div><BlueScrollArea className="staff-participants-table-wrap staff-participants-list-wrap"><div className="staff-participants-hscroll"><table className="staff-participants-table"><thead><tr><th>Nama peserta</th><th>Institut pendidikan</th><th>Jenis prakerin</th><th>Periode</th><th>Status</th><th>Aksi</th></tr></thead><tbody>{visibleParticipants.length ? visibleParticipants.map((participant) => <tr key={participant.placement_id}><td><strong>{participant.participant_name}</strong><small>{participant.user_name}</small></td><td><strong>{participant.institution_name}</strong><small>{[participant.institution_type, participant.jurusan, participant.divisi].filter(Boolean).join(' · ')}</small></td><td>{participant.program_type}</td><td>{formatDate(participant.start_date)} – {formatDate(participant.end_date)}</td><td><span className={`staff-placement-status staff-placement-status-${participant.placement_status === 'Aktif' ? 'active' : 'completed'}`}>{participant.placement_status === 'Aktif' ? 'Aktif' : 'Selesai'}</span></td><td><div className="staff-participant-actions"><button type="button" className="staff-action-icon-btn staff-action-detail-icon" onClick={() => { setSelected(participant); setModal('detail'); }} aria-label={`Detail peserta ${participant.participant_name}`} title="Detail"><img src={searchIcon} alt="" aria-hidden="true" className="staff-action-icon-svg" /></button><button type="button" className="staff-action-icon-btn staff-action-edit-icon" onClick={() => openEdit(participant)} aria-label={`Edit peserta ${participant.participant_name}`} title="Edit"><img src={editOrUpdateIcon} alt="" aria-hidden="true" className="staff-action-icon-svg" /></button><button type="button" className="staff-action-icon-btn staff-action-delete-icon" onClick={() => setPendingDelete(participant)} aria-label={`Hapus peserta ${participant.participant_name}`} title="Hapus"><img src={deleteIcon} alt="" aria-hidden="true" className="staff-action-icon-svg" /></button></div></td></tr>) : <tr><td className="staff-participants-empty" colSpan={6}>{participants.length ? 'Tidak ada peserta sesuai filter.' : 'Belum ada peserta dalam penempatan.'}</td></tr>}</tbody></table></div></BlueScrollArea></section>
        </div>
      ) : (
        <div id="panel-institusi" role="tabpanel" aria-labelledby="tab-institusi" className={extStyles.panelContent}>
          <InstitutPendidikanSection
            createTrigger={institutionCreateTrigger}
            onMetricsChange={handleInstitutionMetricsChange}
            onInstitutionsMutated={handleInstitutionsMutated}
          />
        </div>
      )}
    </div>
    {modal && <div className="user-create-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setModal(null); }}><BlueScrollArea className="staff-participant-modal-scroll">
      <section className="user-create-modal" role="dialog" aria-modal="true" aria-labelledby="participant-modal-title">
        <div className="staff-participant-modal-heading"><div><span className="admin-kicker">{modal === 'detail' ? 'DETAIL PESERTA' : modal === 'edit' ? 'EDIT PESERTA' : 'PESERTA BARU'}</span><h2 id="participant-modal-title">{modal === 'detail' ? selected?.participant_name : modal === 'edit' ? 'Perbarui data peserta' : 'Tambah peserta dan akun'}</h2></div><button type="button" onClick={() => setModal(null)} aria-label="Tutup">×</button></div>{modal === 'detail' && selected ? <><div className="staff-participant-detail-profile"><span className="staff-participant-profile-icon"><UserIcon /></span><div><span>Profil peserta</span><strong>{selected.participant_name}</strong></div></div><aside className="staff-participant-note staff-participant-password-note" role="note"><span className="staff-participant-note-mark" aria-hidden="true">!</span><p>{selected.password_changed ? 'note : password default sudah di ubah oleh pengguna' : <>password default : <strong>prakerin@vt.net</strong> pengguna belum merubah password</>}</p></aside><div className="staff-participant-detail-grid"><span className="staff-participant-detail-item"><div><small>Username</small><strong>{selected.user_name}</strong></div><DetailIcon type="user" /></span><span className="staff-participant-detail-item"><div><small>Email</small><strong>{selected.email || "-"}</strong></div><DetailIcon type="email" /></span><span className="staff-participant-detail-item"><div><small>No. telepon</small><strong>{selected.phone}</strong></div><DetailIcon type="phone" /></span><span className="staff-participant-detail-item"><div><small>Jenis institut</small><strong>{selected.institution_type}</strong></div><DetailIcon type="institution" /></span><span className="staff-participant-detail-item"><div><small>Nama sekolah/perguruan tinggi</small><strong>{selected.institution_name}</strong></div><DetailIcon type="institution" /></span><span className="staff-participant-detail-item"><div><small>Jenis prakerin</small><strong>{selected.program_type}</strong></div><DetailIcon type="program" /></span><span className="staff-participant-detail-item"><div><small>Jurusan</small><strong>{selected.jurusan || '-'}</strong></div><DetailIcon type="program" /></span><span className="staff-participant-detail-item"><div><small>Divisi</small><strong>{selected.divisi || '-'}</strong></div><DetailIcon type="institution" /></span><span className="staff-participant-detail-item"><div><small>Mulai prakerin</small><strong>{formatDate(selected.start_date)}</strong></div><DetailIcon type="calendar" /></span><span className="staff-participant-detail-item"><div><small>Selesai prakerin</small><strong>{formatDate(selected.end_date)}</strong></div><DetailIcon type="calendar" /></span></div></> : <form className="user-form staff-participant-form" onSubmit={submit}><div><aside className="staff-participant-note" role="note"><span className="staff-participant-note-mark" aria-hidden="true">{modal === 'edit' ? '!' : 'i'}</span><p>{modal === 'edit' ? (selected?.password_changed ? 'note : password default sudah di ubah oleh pengguna' : <>password default : <strong>prakerin@vt.net</strong> pengguna belum merubah password</>) : 'Note: Username dan password pengguna akan dibuat otomatis oleh sistem'}</p></aside>{modal === 'edit' && <FormInputField label="USERNAME SAAT INI" required helperText="(Format Username : nama_YY-MM-DD waktu akun dibuat)" size="lg" className="staff-participant-dropdown-field" leadingIcon="user" value={form.userName} onChange={(nextValue) => updateField('userName', nextValue)} />}<FormInputField label="Nama lengkap" required size="lg" className="staff-participant-dropdown-field" leadingIcon="user" value={form.name} onChange={(nextValue) => updateField('name', nextValue)} /><FormInputField id="participant-phone-input" label="No. telepon" required helperText="(Tanpa 0 di depan)" type="tel" inputMode="numeric" autoComplete="tel-national" prefix="+62" placeholder="858823450921" size="lg" className="staff-participant-dropdown-field" error={phoneError} value={form.phone} onChange={handlePhoneChange} onPaste={handlePhonePaste} /><FormInputField label="Email" required type="email" placeholder="nama@contoh.com" size="lg" className="staff-participant-dropdown-field" leadingIcon="email" value={form.email} onChange={(nextValue) => updateField('email', nextValue)} /></div><div><SelectDropdown label="Jenis institut" required size="lg" className="staff-participant-dropdown-field" value={form.institutionType} options={INSTITUTION_TYPE_OPTIONS} onChange={(nextType) => updateInstitutionType(nextType)} /><SearchSelectDropdown label="Nama sekolah/perguruan tinggi" required size="lg" className="staff-participant-dropdown-field" value={form.institutionName} options={institutionDropdownOptions} placeholder={availableInstitutions.length ? `Pilih ${form.institutionType === 'Sekolah' ? 'sekolah' : 'perguruan tinggi'}` : form.institutionType === 'Sekolah' ? 'Tidak ada data sekolah' : 'Tidak ada data perguruan tinggi'} searchPlaceholder={`Cari ${form.institutionType === 'Sekolah' ? 'nama sekolah...' : 'perguruan tinggi...'}`} emptyText={availableInstitutions.length ? 'Institut pendidikan tidak ditemukan' : form.institutionType === 'Sekolah' ? 'Belum ada data sekolah aktif' : 'Belum ada data perguruan tinggi aktif'} onChange={(nextName) => updateField('institutionName', nextName)} /><FormInputField label="Jurusan" placeholder="Contoh: RPL / Teknik Informatika" size="lg" className="staff-participant-dropdown-field" value={form.jurusan} onChange={(nextValue) => updateField('jurusan', nextValue)} /><SelectDropdown label="Divisi penempatan" size="lg" className="staff-participant-dropdown-field" value={form.divisi} options={DIVISI_OPTIONS} onChange={(nextDivisi) => updateField('divisi', nextDivisi)} /><label><span className="staff-form-label-row">Jenis prakerin (otomatis)<span className="staff-required-mark" aria-hidden="true">*</span></span><select className="staff-participant-program-type" value={form.programType} disabled aria-label="Jenis prakerin otomatis"><option>PKL</option><option>Magang/Kerja Praktik</option></select></label><div className="staff-participant-date-row"><label><span className="staff-form-label-row">Mulai<span className="staff-required-mark" aria-hidden="true">*</span></span><input required type="date" value={form.startDate} onChange={(event) => updateField('startDate', event.target.value)} /></label><label><span className="staff-form-label-row">Selesai<span className="staff-required-mark" aria-hidden="true">*</span></span><input required type="date" value={form.endDate} onChange={(event) => updateField('endDate', event.target.value)} /></label></div></div>{error && <p className="dashboard-stats-note" role="alert" style={{ gridColumn: '1 / -1', margin: 0 }}>{error}</p>}<div className="staff-participant-form-actions"><button type="button" className="secondary-action" onClick={() => setModal(null)}>Batal</button><button type="submit" className="primary-action" disabled={saving}>{saving ? 'Menyimpan...' : modal === 'edit' ? 'Simpan perubahan' : 'Buat peserta'}</button></div></form>}</section></BlueScrollArea></div>}
    {feedback && <LocationFeedback message={feedback.message} variant={feedback.variant} resource="participant" onClose={() => setFeedback(null)} />}
    {pendingDelete && <div className={locationStyles.deleteModalBackdrop} role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !deletingId) setPendingDelete(null); }}><section className={locationStyles.deleteModal} role="dialog" aria-modal="true" aria-labelledby="delete-participant-title" aria-describedby="delete-participant-description"><div className={locationStyles.deleteModalIcon} aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3 2.8 20h18.4L12 3Z" /><path d="M12 9v4m0 4h.01" /></svg></div><div className={locationStyles.deleteModalContent}><span className={locationStyles.kicker}>KONFIRMASI TINDAKAN</span><h2 id="delete-participant-title">Hapus peserta?</h2><p id="delete-participant-description">Akun Peserta <strong>{pendingDelete.participant_name}</strong> akan dihapus dari daftar akun.</p></div><div className={locationStyles.deleteModalActions}><button className={locationStyles.deleteCancel} type="button" disabled={Boolean(deletingId)} onClick={() => setPendingDelete(null)}>Batal</button><button className={locationStyles.deleteConfirm} type="button" disabled={Boolean(deletingId)} onClick={() => void remove()}>{deletingId ? 'Menghapus...' : 'Hapus peserta'}</button></div></section></div>}
  </>
  );

  if (embedded) return pageContent;

  return (
    <UsersPageShell
      role="staff_presensi"
      eyebrow={isParticipantTab ? 'STAFF PRESENSI / PESERTA DAN PENEMPATAN' : 'STAFF PRESENSI / DATA INSTITUT'}
      title={isParticipantTab ? 'Peserta dan Penempatan' : 'Data Institut Pendidikan'}
      description={isParticipantTab ? 'Kelola peserta yang berada dalam penempatan Staff Presensi.' : 'Kelola data sekolah dan perguruan tinggi dengan nama yang konsisten.'}
    >
      {pageContent}
    </UsersPageShell>
  );
}









