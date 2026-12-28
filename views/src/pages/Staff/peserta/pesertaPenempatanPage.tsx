import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ClipboardEvent, type FormEvent } from 'react';
import gsap from 'gsap';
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
import { useModalGsap } from '../../../utils/useModalGsap';
import editOrUpdateIcon from '../../../assets/icons/icon-edit-or-update.svg';
import deleteIcon from '../../../assets/icons/icon-delete.svg';
import searchIcon from '../../../assets/icons/icons-search.svg';

type Participant = { placement_id: string; participant_user_id: string; user_name: string; email: string; participant_name: string; phone: string; institution_type: 'Sekolah' | 'Perguruan Tinggi'; institution_name: string; jurusan: string | null; divisi: string | null; program_type: 'PKL' | 'Magang/Kerja Praktik'; start_date: string; end_date: string; placement_status: 'Aktif' | 'Selesai'; password_changed: boolean; created_at?: string };
type SortOrder = 'name_asc' | 'created_desc';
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
const SORT_ORDER_OPTIONS: readonly SelectDropdownOption<SortOrder>[] = [
  { value: 'name_asc', label: 'A–Z (Nama)' },
  { value: 'created_desc', label: 'Terbaru' },
];
const INSTITUTION_TYPE_OPTIONS: readonly SelectDropdownOption<FormState['institutionType']>[] = [
  { value: 'Sekolah', label: 'Sekolah' },
  { value: 'Perguruan Tinggi', label: 'Perguruan Tinggi' },
];
const PROGRAM_TYPE_OPTIONS: readonly SelectDropdownOption<FormState['programType']>[] = [
  { value: 'PKL', label: 'PKL' },
  { value: 'Magang/Kerja Praktik', label: 'Magang/Kerja Praktik' },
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
function formatPeriodRange(startValue: string, endValue: string) {
  const start = new Date(startValue.includes('T') ? startValue : `${startValue}T00:00:00`);
  const end = new Date(endValue.includes('T') ? endValue : `${endValue}T00:00:00`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    return `${formatDate(startValue)} – ${formatDate(endValue)}`;
  }
  const sameYear = start.getFullYear() === end.getFullYear();
  const sameMonth = sameYear && start.getMonth() === end.getMonth();
  const dayFmt = new Intl.DateTimeFormat('id-ID', { day: '2-digit' });
  const dayMonthFmt = new Intl.DateTimeFormat('id-ID', { day: '2-digit', month: 'short' });
  const fullFmt = new Intl.DateTimeFormat('id-ID', { day: '2-digit', month: 'short', year: 'numeric' });
  if (sameMonth) return `${dayFmt.format(start)}–${fullFmt.format(end)}`;
  if (sameYear) return `${dayMonthFmt.format(start)} – ${fullFmt.format(end)}`;
  return `${fullFmt.format(start)} – ${fullFmt.format(end)}`;
}
function shortProgramLabel(programType: Participant['program_type']) {
  return programType === 'Magang/Kerja Praktik' ? 'Magang' : programType;
}
function toInputDate(value: string) { return value ? value.slice(0, 10) : ''; }
async function readResponse(response: Response) { const text = await response.text(); let data: { message?: string; participants?: Participant[]; participant?: Participant; account?: { username?: string }; institutions?: InstitutionItem[] } = {}; if (text.trim()) { try { data = JSON.parse(text); } catch { /* non-JSON server response */ } } if (!response.ok) throw new Error(data.message ?? `Server error (${response.status})`); return data; }

function BuildingIcon() {
  return (
    <svg className="dashboard-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3 20.5H21M5 20.5V8.5L12 4L19 8.5V20.5M8 20.5V14.5H16V20.5M8 9.5H8.01M12 9.5H12.01M16 9.5H16.01" />
    </svg>
  );
}

export type ParticipantsTab = 'peserta' | 'institusi';

const PENEMPATAN_ANIMATION_DURATION = 0.55;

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
  const [participantsLoaded, setParticipantsLoaded] = useState(false);
  const [institutions, setInstitutions] = useState<InstitutionItem[]>([]);
  const [institutionsLoaded, setInstitutionsLoaded] = useState(false);
  const [filter, setFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [programFilter, setProgramFilter] = useState('all');
  const [startPeriod, setStartPeriod] = useState('');
  const [endPeriod, setEndPeriod] = useState('');
  const [showPeriodFilter, setShowPeriodFilter] = useState(false);
  const [periodFilterMounted, setPeriodFilterMounted] = useState(false);
  const [sortOrder, setSortOrder] = useState<SortOrder>('name_asc');
  const periodCollapseRef = useRef<HTMLDivElement | null>(null);
  const periodBarRef = useRef<HTMLDivElement | null>(null);
  const modalBackdropRef = useRef<HTMLDivElement | null>(null);
  const modalDialogRef = useRef<HTMLElement | null>(null);
  const deleteBackdropRef = useRef<HTMLDivElement | null>(null);
  const deleteDialogRef = useRef<HTMLElement | null>(null);
  const [pageRootNode, setPageRootNode] = useState<HTMLDivElement | null>(null);
  const pageRootRef = useRef<HTMLDivElement | null>(null);
  const setPageRootRef = useCallback((node: HTMLDivElement | null) => {
    pageRootRef.current = node;
    setPageRootNode(node);
  }, []);
  const pesertaPanelRef = useRef<HTMLDivElement | null>(null);
  const previousTabRef = useRef<ParticipantsTab>(initialTab);
  const hasPlayedEntranceRef = useRef(false);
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

  async function loadParticipants() {
    try {
      setError('');
      const data = await readResponse(await fetch('/api/staff/participants', { credentials: 'include', cache: 'no-store' }));
      setParticipants(data.participants ?? []);
      setParticipantsLoaded(true);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Data peserta gagal dimuat');
      setParticipantsLoaded(true);
    }
  }
  async function loadInstitutions() {
    try {
      const response = await fetch('/api/staff/institutions', { credentials: 'include', cache: 'no-store' });
      if (!response.ok) return;
      const data = await response.json() as { institutions?: InstitutionItem[] };
      const list = data.institutions ?? [];
      setInstitutions(list);
      setInstitutionsLoaded(true);
      setInstitutionMetrics({
        total: list.length,
        schools: list.filter((item) => item.type === 'Sekolah').length,
        colleges: list.filter((item) => item.type === 'Perguruan Tinggi').length,
      });
    } catch { /* keep cached institution options */ }
  }
  useEffect(() => { void loadParticipants(); void loadInstitutions(); }, []);

  const handleInstitutionsMutated = useCallback((nextInstitutions: InstitutionItem[]) => {
    setInstitutions(nextInstitutions);
    setInstitutionsLoaded(true);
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
    const query = searchQuery.trim().toLowerCase();
    const filtered = participants.filter((participant) => {
      const searchMatches = !query || `${participant.participant_name} ${participant.user_name} ${participant.institution_name} ${participant.jurusan ?? ''} ${participant.divisi ?? ''} ${participant.program_type}`
        .toLowerCase()
        .includes(query);
      const participantStart = participant.start_date.slice(0, 10);
      const participantEnd = participant.end_date.slice(0, 10);
      const periodMatches = (!startPeriod || participantStart === startPeriod) && (!endPeriod || participantEnd === endPeriod);
      return searchMatches && (programFilter === 'all' || participant.program_type === programFilter) && (filter === 'all' || participant.placement_status === filter) && periodMatches;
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
  }, [endPeriod, filter, participants, programFilter, searchQuery, sortOrder, startPeriod]);
  const active = participants.filter((participant) => participant.placement_status === 'Aktif').length;
  const inactive = participants.length - active;

  const isParticipantTab = activeTab === 'peserta';

  // GSAP GPU-only bar reveal paired with CSS grid-template-rows collapse (no forced offsetHeight reflow)
  useLayoutEffect(() => {
    if (!periodFilterMounted) return undefined;
    const bar = periodBarRef.current;
    if (!bar) return undefined;

    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      if (!showPeriodFilter) setPeriodFilterMounted(false);
      return undefined;
    }

    let isCancelled = false;
    const ctx = gsap.context(() => {
      if (showPeriodFilter) {
        gsap.fromTo(
          bar,
          { opacity: 0, y: -8 },
          { opacity: 1, y: 0, duration: 0.28, ease: 'power3.out', overwrite: 'auto', clearProps: 'transform,opacity' },
        );
      } else {
        gsap.to(bar, {
          opacity: 0,
          y: -6,
          duration: 0.2,
          ease: 'power2.in',
          overwrite: 'auto',
          onComplete: () => {
            if (!isCancelled) setPeriodFilterMounted(false);
          },
        });
      }
    }, bar);

    return () => {
      isCancelled = true;
      ctx.revert();
    };
  }, [showPeriodFilter, periodFilterMounted]);

  useModalGsap({ active: Boolean(modal), backdropRef: modalBackdropRef, dialogRef: modalDialogRef });
  useModalGsap({
    active: Boolean(pendingDelete),
    backdropRef: deleteBackdropRef,
    dialogRef: deleteDialogRef,
    dialogDuration: 0.3,
    backdropDuration: 0.2,
    animateItems: false,
  });

  // GSAP Quiet Hierarchical Cascade: waits for UsersPageShell to actually mount pageRootNode (StrictMode-safe)
  useLayoutEffect(() => {
    if (!pageRootNode || hasPlayedEntranceRef.current) return undefined;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      hasPlayedEntranceRef.current = true;
      return undefined;
    }

    const ctx = gsap.context(() => {
      const heroEl = pageRootNode.querySelector<HTMLElement>('[data-gsap-hero]');
      const actionRowEl = pageRootNode.querySelector<HTMLElement>('[data-gsap-action-row]');
      const metricEls = pageRootNode.querySelectorAll<HTMLElement>('[data-gsap-metric]');
      const cardEl = pageRootNode.querySelector<HTMLElement>('.staff-participants-card');
      const toolbarEl = pageRootNode.querySelector<HTMLElement>('.staff-monitor-toolbar');

      const tl = gsap.timeline({
        defaults: { duration: PENEMPATAN_ANIMATION_DURATION, ease: 'power3.out', overwrite: 'auto' },
        onComplete: () => {
          hasPlayedEntranceRef.current = true;
        },
      });

      if (heroEl) tl.fromTo(heroEl, { opacity: 0, y: 10 }, { opacity: 1, y: 0, clearProps: 'transform,opacity' }, 0);
      if (actionRowEl) tl.fromTo(actionRowEl, { opacity: 0, y: 10 }, { opacity: 1, y: 0, clearProps: 'transform,opacity' }, 0.05);
      if (metricEls.length > 0) tl.fromTo(metricEls, { opacity: 0, y: 14 }, { opacity: 1, y: 0, stagger: 0.06, clearProps: 'transform,opacity' }, 0.1);
      if (cardEl) tl.fromTo(cardEl, { opacity: 0, y: 16 }, { opacity: 1, y: 0, clearProps: 'transform,opacity' }, 0.16);
      if (toolbarEl) tl.fromTo(toolbarEl, { opacity: 0, y: 8 }, { opacity: 1, y: 0, clearProps: 'transform,opacity' }, 0.22);
    }, pageRootNode);

    return () => ctx.revert();
  }, [pageRootNode]);

  // GSAP subtle metric & heading refresh when switching between Peserta & Institut tabs
  useLayoutEffect(() => {
    const prevTab = previousTabRef.current;
    previousTabRef.current = activeTab;
    if (prevTab === activeTab) return undefined;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;

    const root = pageRootRef.current;
    const panel = pesertaPanelRef.current;

    const ctx = gsap.context(() => {
      if (root) {
        const heroTitle = root.querySelector<HTMLElement>('[data-gsap-hero] h1');
        const metricEls = root.querySelectorAll<HTMLElement>('[data-gsap-metric]');
        if (heroTitle) {
          gsap.fromTo(heroTitle, { opacity: 0, y: 6 }, { opacity: 1, y: 0, duration: 0.28, ease: 'power2.out', overwrite: 'auto', clearProps: 'transform,opacity' });
        }
        if (metricEls.length > 0) {
          gsap.fromTo(metricEls, { opacity: 0, y: 8 }, { opacity: 1, y: 0, duration: 0.32, stagger: 0.04, ease: 'power2.out', overwrite: 'auto', clearProps: 'transform,opacity' });
        }
      }

      if (prevTab === 'institusi' && activeTab === 'peserta' && panel) {
        const cardEl = panel.querySelector<HTMLElement>('[data-gsap-peserta-card]');
        const filtersEl = panel.querySelector<HTMLElement>('[data-gsap-peserta-filters]');

        const tl = gsap.timeline({ defaults: { duration: 0.42, ease: 'power3.out', overwrite: 'auto' } });
        if (cardEl) tl.fromTo(cardEl, { opacity: 0, y: 14 }, { opacity: 1, y: 0, clearProps: 'transform,opacity' }, 0);
        if (filtersEl) tl.fromTo(filtersEl, { opacity: 0, y: 8 }, { opacity: 1, y: 0, clearProps: 'transform,opacity' }, 0.06);
      }
    }, root ?? undefined);

    return () => ctx.revert();
  }, [activeTab]);

  const hasPeriodFilter = Boolean(startPeriod || endPeriod);

  const pageContent = (
    <>
    <div ref={setPageRootRef} className="staff-participants-page">
      <section className="staff-participants-hero-row" data-gsap-hero>
        <h1>{isParticipantTab ? 'Peserta dan Penempatan' : 'Institut Pendidikan'}</h1>
      </section>

      <div className="staff-participants-action-row" data-gsap-action-row>
        <div className={extStyles.tabBar} role="tablist" aria-label="Kelola peserta dan institut pendidikan">
          <button
            type="button"
            role="tab"
            id="tab-peserta"
            aria-selected={isParticipantTab}
            aria-controls="panel-peserta"
            className={`${extStyles.tabButton} ${isParticipantTab ? extStyles.tabButtonActive : ''}`}
            onClick={() => {
              setInstitutionCreateTrigger(0);
              setActiveTab('peserta');
            }}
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
            onClick={() => {
              setInstitutionCreateTrigger(0);
              setActiveTab('institusi');
            }}
          >
            <span>Institut Pendidikan</span>
            <span className={extStyles.tabBadge}>{institutionMetrics.total}</span>
          </button>
        </div>

        <button
          className={`${locationStyles.primaryButton} staff-participants-primary-btn`}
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
      </div>

      <section className="staff-participants-metrics" aria-label={isParticipantTab ? 'Ringkasan peserta' : 'Ringkasan institut'}>
        {isParticipantTab ? (
          <>
            <article data-gsap-metric><span className="staff-participants-icon"><PeopleIcon /></span><div><span>Total peserta</span><strong>{participants.length}</strong></div></article>
            <article data-gsap-metric><span className="staff-participants-icon staff-participants-icon-active"><PeopleIcon /></span><div><span>Aktif</span><strong>{active}</strong></div></article>
            <article data-gsap-metric><span className="staff-participants-icon staff-participants-icon-muted"><PeopleIcon /></span><div><span>Selesai</span><strong>{inactive}</strong></div></article>
          </>
        ) : (
          <>
            <article data-gsap-metric><span className="staff-participants-icon"><BuildingIcon /></span><div><span>Total institut</span><strong>{institutionMetrics.total}</strong></div></article>
            <article data-gsap-metric><span className="staff-participants-icon staff-participants-icon-active"><BuildingIcon /></span><div><span>Sekolah</span><strong>{institutionMetrics.schools}</strong></div></article>
            <article data-gsap-metric><span className="staff-participants-icon staff-participants-icon-muted"><BuildingIcon /></span><div><span>Perguruan tinggi</span><strong>{institutionMetrics.colleges}</strong></div></article>
          </>
        )}
      </section>

      {isParticipantTab ? (
        <div ref={pesertaPanelRef} id="panel-peserta" role="tabpanel" aria-labelledby="tab-peserta" className={extStyles.panelContent}>
          {error && <p className="dashboard-stats-note" role="alert">{error}</p>}
          <section className="staff-participants-card" data-gsap-peserta-card>
            <div className="staff-participants-toolbar">
              <h2>Daftar Peserta</h2>
              <span className="staff-dashboard-count"><PeopleIcon /> {visibleParticipants.length}</span>
            </div>

            <div className="staff-monitor-toolbar" role="search" aria-label="Filter data peserta" data-gsap-peserta-filters>
              <SearchInput
                ariaLabel="Cari nama peserta atau institusi"
                className="staff-monitor-search-input"
                value={searchQuery}
                onChange={setSearchQuery}
                placeholder="Cari peserta atau institusi..."
                size="sm"
              />
              <div className="staff-participants-filter-pair">
                <SelectDropdown ariaLabel="Filter jenis prakerin" className="staff-monitor-status-filter" value={programFilter} options={PROGRAM_FILTER_OPTIONS} onChange={setProgramFilter} size="sm" />
                <SelectDropdown ariaLabel="Filter status penempatan" className="staff-monitor-status-filter" value={filter} options={PARTICIPANT_STATUS_FILTER_OPTIONS} onChange={setFilter} size="sm" />
              </div>
              <SelectDropdown ariaLabel="Urutkan peserta" className="staff-participants-sort-dropdown" value={sortOrder} options={SORT_ORDER_OPTIONS} onChange={setSortOrder} size="sm" />
              <button
                type="button"
                className={`staff-period-toggle ${showPeriodFilter || hasPeriodFilter ? 'staff-period-toggle-active' : ''}`}
                aria-expanded={showPeriodFilter}
                aria-controls="participant-period-filter-bar"
                onClick={() => {
                  if (!showPeriodFilter) setPeriodFilterMounted(true);
                  setShowPeriodFilter((open) => !open);
                }}
              >
                <svg className="staff-period-toggle-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <rect x="3" y="5" width="18" height="16" rx="2" />
                  <line x1="16" y1="3" x2="16" y2="7" />
                  <line x1="8" y1="3" x2="8" y2="7" />
                  <line x1="3" y1="10" x2="21" y2="10" />
                </svg>
                <span>Filter periode</span>
                {hasPeriodFilter && <span className="staff-period-toggle-dot" aria-label="Filter periode aktif" />}
              </button>
            </div>

            {periodFilterMounted && (
              <div
                ref={periodCollapseRef}
                className={`staff-period-collapse ${showPeriodFilter ? 'staff-period-collapse-open' : ''}`}
              >
                <div className="staff-period-collapse-inner">
                <div
                  ref={periodBarRef}
                  id="participant-period-filter-bar"
                  className="staff-participant-period-bar"
                  aria-label="Filter periode penempatan"
                >
                  <span className="staff-participant-period-label">Periode</span>
                  <input type="date" aria-label="Mulai periode" value={startPeriod} max={endPeriod || undefined} onChange={(event) => setStartPeriod(event.target.value)} />
                  <span className="staff-participant-period-sep" aria-hidden="true">–</span>
                  <input type="date" aria-label="Sampai periode" value={endPeriod} min={startPeriod || undefined} onChange={(event) => setEndPeriod(event.target.value)} />
                  {hasPeriodFilter && (
                    <button
                      type="button"
                      className="staff-participant-period-reset"
                      onClick={() => {
                        setStartPeriod('');
                        setEndPeriod('');
                      }}
                    >
                      Reset
                    </button>
                  )}
                </div>
                </div>
              </div>
            )}

            <BlueScrollArea className="staff-participants-table-wrap staff-participants-list-wrap">
              <div className="staff-participants-hscroll">
                <table className="staff-participants-table staff-participants-manage-table">
                  <thead>
                    <tr>
                      <th>Peserta</th>
                      <th>Institusi</th>
                      <th>Periode</th>
                      <th>Status</th>
                      <th>Aksi</th>
                    </tr>
                  </thead>
                  <tbody>
                    {!participantsLoaded ? (
                      <tr>
                        <td className="staff-participants-empty" colSpan={5}>Memuat daftar peserta...</td>
                      </tr>
                    ) : visibleParticipants.length ? visibleParticipants.map((participant) => (
                      <tr key={participant.placement_id}>
                        <td><strong>{participant.participant_name}</strong></td>
                        <td>
                          <strong>{participant.institution_name}</strong>
                          <small>{shortProgramLabel(participant.program_type)}</small>
                        </td>
                        <td>{formatPeriodRange(participant.start_date, participant.end_date)}</td>
                        <td>
                          <span className={`staff-placement-status staff-placement-status-${participant.placement_status === 'Aktif' ? 'active' : 'completed'}`}>
                            {participant.placement_status === 'Aktif' ? 'Aktif' : 'Selesai'}
                          </span>
                        </td>
                        <td>
                          <div className="staff-participant-actions">
                            <button type="button" className="staff-action-icon-btn staff-action-detail-icon" onClick={() => { setSelected(participant); setModal('detail'); }} aria-label={`Detail peserta ${participant.participant_name}`} title="Detail"><img src={searchIcon} alt="" aria-hidden="true" className="staff-action-icon-svg" /></button>
                            <button type="button" className="staff-action-icon-btn staff-action-edit-icon" onClick={() => openEdit(participant)} aria-label={`Edit peserta ${participant.participant_name}`} title="Edit"><img src={editOrUpdateIcon} alt="" aria-hidden="true" className="staff-action-icon-svg" /></button>
                            <button type="button" className="staff-action-icon-btn staff-action-delete-icon" onClick={() => setPendingDelete(participant)} aria-label={`Hapus peserta ${participant.participant_name}`} title="Hapus"><img src={deleteIcon} alt="" aria-hidden="true" className="staff-action-icon-svg" /></button>
                          </div>
                        </td>
                      </tr>
                    )) : (
                      <tr>
                        <td className="staff-participants-empty" colSpan={5}>
                          {participants.length ? 'Tidak ada peserta sesuai filter.' : 'Belum ada peserta dalam penempatan.'}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </BlueScrollArea>
          </section>
        </div>
      ) : (
        <div id="panel-institusi" role="tabpanel" aria-labelledby="tab-institusi" className={extStyles.panelContent}>
          <InstitutPendidikanSection
            createTrigger={institutionCreateTrigger}
            initialInstitutions={institutionsLoaded ? institutions : undefined}
            onMetricsChange={handleInstitutionMetricsChange}
            onInstitutionsMutated={handleInstitutionsMutated}
          />
        </div>
      )}
    </div>
    {modal && <div ref={modalBackdropRef} className="user-create-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setModal(null); }}><BlueScrollArea className="staff-participant-modal-scroll">
      <section ref={modalDialogRef} className="user-create-modal" role="dialog" aria-modal="true" aria-labelledby="participant-modal-title">
        <div className="staff-participant-modal-heading" data-gsap-modal-item><div><span className="admin-kicker">{modal === 'detail' ? 'DETAIL PESERTA' : modal === 'edit' ? 'EDIT PESERTA' : 'PESERTA BARU'}</span><h2 id="participant-modal-title">{modal === 'detail' ? selected?.participant_name : modal === 'edit' ? 'Perbarui data peserta' : 'Tambah peserta dan akun'}</h2></div><button type="button" onClick={() => setModal(null)} aria-label="Tutup">×</button></div>{modal === 'detail' && selected ? <><div className="staff-participant-detail-profile" data-gsap-modal-item><span className="staff-participant-profile-icon"><UserIcon /></span><div><span>Profil peserta</span><strong>{selected.participant_name}</strong></div></div><aside className="staff-participant-note staff-participant-password-note" role="note" data-gsap-modal-item><span className="staff-participant-note-mark" aria-hidden="true">!</span><p>{selected.password_changed ? 'note : password default sudah di ubah oleh pengguna' : <>password default : <strong>prakerin@vt.net</strong> pengguna belum merubah password</>}</p></aside><div className="staff-participant-detail-grid" data-gsap-modal-item><span className="staff-participant-detail-item"><div><small>Username</small><strong>{selected.user_name}</strong></div><DetailIcon type="user" /></span><span className="staff-participant-detail-item"><div><small>Email</small><strong>{selected.email || "-"}</strong></div><DetailIcon type="email" /></span><span className="staff-participant-detail-item"><div><small>No. telepon</small><strong>{selected.phone}</strong></div><DetailIcon type="phone" /></span><span className="staff-participant-detail-item"><div><small>Jenis institut</small><strong>{selected.institution_type}</strong></div><DetailIcon type="institution" /></span><span className="staff-participant-detail-item"><div><small>Nama sekolah/perguruan tinggi</small><strong>{selected.institution_name}</strong></div><DetailIcon type="institution" /></span><span className="staff-participant-detail-item"><div><small>Jenis prakerin</small><strong>{selected.program_type}</strong></div><DetailIcon type="program" /></span><span className="staff-participant-detail-item"><div><small>Jurusan</small><strong>{selected.jurusan || '-'}</strong></div><DetailIcon type="program" /></span><span className="staff-participant-detail-item"><div><small>Divisi</small><strong>{selected.divisi || '-'}</strong></div><DetailIcon type="institution" /></span><span className="staff-participant-detail-item"><div><small>Mulai prakerin</small><strong>{formatDate(selected.start_date)}</strong></div><DetailIcon type="calendar" /></span><span className="staff-participant-detail-item"><div><small>Selesai prakerin</small><strong>{formatDate(selected.end_date)}</strong></div><DetailIcon type="calendar" /></span></div></> : <form className="user-form staff-participant-form" onSubmit={submit} data-gsap-modal-item><div><aside className="staff-participant-note" role="note"><span className="staff-participant-note-mark" aria-hidden="true">{modal === 'edit' ? '!' : 'i'}</span><p>{modal === 'edit' ? (selected?.password_changed ? 'note : password default sudah di ubah oleh pengguna' : <>password default : <strong>prakerin@vt.net</strong> pengguna belum merubah password</>) : 'Note: Username dan password pengguna akan dibuat otomatis oleh sistem'}</p></aside>{modal === 'edit' && <FormInputField label="USERNAME SAAT INI" required helperText="(Format Username : nama_YY-MM-DD waktu akun dibuat)" size="lg" className="staff-participant-dropdown-field" leadingIcon="user" value={form.userName} onChange={(nextValue) => updateField('userName', nextValue)} />}<FormInputField label="Nama lengkap" required size="lg" className="staff-participant-dropdown-field" leadingIcon="user" value={form.name} onChange={(nextValue) => updateField('name', nextValue)} /><FormInputField id="participant-phone-input" label="No. telepon" required helperText="(Tanpa 0 di depan)" type="tel" inputMode="numeric" autoComplete="tel-national" prefix="+62" placeholder="858823450921" size="lg" className="staff-participant-dropdown-field" error={phoneError} value={form.phone} onChange={handlePhoneChange} onPaste={handlePhonePaste} /><FormInputField label="Email" required type="email" placeholder="nama@contoh.com" size="lg" className="staff-participant-dropdown-field" leadingIcon="email" value={form.email} onChange={(nextValue) => updateField('email', nextValue)} /></div><div><SelectDropdown label="Jenis institut" required size="lg" className="staff-participant-dropdown-field" value={form.institutionType} options={INSTITUTION_TYPE_OPTIONS} onChange={(nextType) => updateInstitutionType(nextType)} /><SearchSelectDropdown label="Nama sekolah/perguruan tinggi" required size="lg" className="staff-participant-dropdown-field" value={form.institutionName} options={institutionDropdownOptions} placeholder={availableInstitutions.length ? `Pilih ${form.institutionType === 'Sekolah' ? 'sekolah' : 'perguruan tinggi'}` : form.institutionType === 'Sekolah' ? 'Tidak ada data sekolah' : 'Tidak ada data perguruan tinggi'} searchPlaceholder={`Cari ${form.institutionType === 'Sekolah' ? 'nama sekolah...' : 'perguruan tinggi...'}`} emptyText={availableInstitutions.length ? 'Institut pendidikan tidak ditemukan' : form.institutionType === 'Sekolah' ? 'Belum ada data sekolah aktif' : 'Belum ada data perguruan tinggi aktif'} onChange={(nextName) => updateField('institutionName', nextName)} /><FormInputField label="Jurusan" placeholder="Contoh: RPL / Teknik Informatika" size="lg" className="staff-participant-dropdown-field" value={form.jurusan} onChange={(nextValue) => updateField('jurusan', nextValue)} /><SelectDropdown label="Divisi penempatan" size="lg" className="staff-participant-dropdown-field" value={form.divisi} options={DIVISI_OPTIONS} onChange={(nextDivisi) => updateField('divisi', nextDivisi)} /><SelectDropdown label="Jenis prakerin (otomatis)" required disabled size="lg" ariaLabel="Jenis prakerin otomatis" className="staff-participant-dropdown-field staff-participant-program-type" value={form.programType} options={PROGRAM_TYPE_OPTIONS} onChange={() => undefined} /><div className="staff-participant-date-row"><label><span className="staff-form-label-row">Mulai<span className="staff-required-mark" aria-hidden="true">*</span></span><input required type="date" value={form.startDate} onChange={(event) => updateField('startDate', event.target.value)} /></label><label><span className="staff-form-label-row">Selesai<span className="staff-required-mark" aria-hidden="true">*</span></span><input required type="date" value={form.endDate} onChange={(event) => updateField('endDate', event.target.value)} /></label></div></div>{error && <p className="dashboard-stats-note" role="alert" style={{ gridColumn: '1 / -1', margin: 0 }}>{error}</p>}<div className="staff-participant-form-actions"><button type="button" className="secondary-action" onClick={() => setModal(null)}>Batal</button><button type="submit" className="primary-action" disabled={saving}>{saving ? 'Menyimpan...' : modal === 'edit' ? 'Simpan perubahan' : 'Buat peserta'}</button></div></form>}</section></BlueScrollArea></div>}
    {feedback && <LocationFeedback message={feedback.message} variant={feedback.variant} resource="participant" onClose={() => setFeedback(null)} />}
    {pendingDelete && <div ref={deleteBackdropRef} className={locationStyles.deleteModalBackdrop} role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !deletingId) setPendingDelete(null); }}><section ref={deleteDialogRef} className={locationStyles.deleteModal} role="dialog" aria-modal="true" aria-labelledby="delete-participant-title" aria-describedby="delete-participant-description"><div className={locationStyles.deleteModalIcon} aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3 2.8 20h18.4L12 3Z" /><path d="M12 9v4m0 4h.01" /></svg></div><div className={locationStyles.deleteModalContent}><span className={locationStyles.kicker}>KONFIRMASI TINDAKAN</span><h2 id="delete-participant-title">Hapus peserta?</h2><p id="delete-participant-description">Akun Peserta <strong>{pendingDelete.participant_name}</strong> akan dihapus dari daftar akun.</p></div><div className={locationStyles.deleteModalActions}><button className={locationStyles.deleteCancel} type="button" disabled={Boolean(deletingId)} onClick={() => setPendingDelete(null)}>Batal</button><button className={locationStyles.deleteConfirm} type="button" disabled={Boolean(deletingId)} onClick={() => void remove()}>{deletingId ? 'Menghapus...' : 'Hapus peserta'}</button></div></section></div>}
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









