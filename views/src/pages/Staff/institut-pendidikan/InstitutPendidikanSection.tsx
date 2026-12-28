import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import gsap from 'gsap';
import BlueScrollArea from '../../../components/BlueScrollArea';
import FormInputField from '../../../components/FormInputField';
import LocationFeedback from '../../../components/LocationFeedback';
import SearchInput from '../../../components/SearchInput';
import SelectDropdown, { type SelectDropdownOption } from '../../../components/SelectDropdown';
import styles from '../../../styles/staffPage/institutPendidikanPage.module.css';
import editOrUpdateIcon from '../../../assets/icons/icon-edit-or-update.svg';
import deleteIcon from '../../../assets/icons/icon-delete.svg';
import searchIcon from '../../../assets/icons/icons-search.svg';

export type InstitutionType = 'Sekolah' | 'Perguruan Tinggi';
export type InstitutionStatus = 'Aktif' | 'Non Aktif';
export type InstitutionItem = {
  id: string;
  name: string;
  type: InstitutionType;
  owner?: string;
  status: InstitutionStatus;
  createdAt?: string;
};
type InstitutionForm = { name: string; type: InstitutionType; status: InstitutionStatus };

export type InstitutionMetrics = {
  total: number;
  schools: number;
  colleges: number;
};

const TYPE_FILTER_OPTIONS: readonly SelectDropdownOption<'Semua' | InstitutionType>[] = [
  { value: 'Semua', label: 'Semua jenis' },
  { value: 'Sekolah', label: 'Sekolah' },
  { value: 'Perguruan Tinggi', label: 'Perguruan Tinggi' },
];

const STATUS_FILTER_OPTIONS: readonly SelectDropdownOption<'Semua' | InstitutionStatus>[] = [
  { value: 'Semua', label: 'Semua status' },
  { value: 'Aktif', label: 'Aktif' },
  { value: 'Non Aktif', label: 'Non Aktif' },
];

const INSTITUTION_FORM_TYPE_OPTIONS: readonly SelectDropdownOption<InstitutionType>[] = [
  { value: 'Sekolah', label: 'Sekolah' },
  { value: 'Perguruan Tinggi', label: 'Perguruan Tinggi' },
];

const INSTITUTION_FORM_STATUS_OPTIONS: readonly SelectDropdownOption<InstitutionStatus>[] = [
  { value: 'Aktif', label: 'Aktif' },
  { value: 'Non Aktif', label: 'Non Aktif' },
];

const emptyForm: InstitutionForm = { name: '', type: 'Sekolah', status: 'Aktif' };

export default function InstitutPendidikanSection({
  createTrigger = 0,
  initialInstitutions,
  onMetricsChange,
  onInstitutionsMutated,
}: {
  createTrigger?: number;
  initialInstitutions?: InstitutionItem[];
  onMetricsChange?: (metrics: InstitutionMetrics) => void;
  onInstitutionsMutated?: (institutions: InstitutionItem[]) => void;
}) {
  const [query, setQuery] = useState('');
  const [type, setType] = useState<'Semua' | InstitutionType>('Semua');
  const [status, setStatus] = useState<'Semua' | InstitutionStatus>('Semua');
  const [institutions, setInstitutions] = useState<InstitutionItem[]>(() => initialInstitutions ?? []);
  const [form, setForm] = useState<InstitutionForm>(emptyForm);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [detailInstitution, setDetailInstitution] = useState<InstitutionItem | null>(null);
  const [pendingDelete, setPendingDelete] = useState<InstitutionItem | null>(null);
  const [isCreateOpen, setCreateOpen] = useState(false);
  const [isLoading, setLoading] = useState(() => initialInstitutions === undefined);
  const [isSaving, setSaving] = useState(false);
  const [isDeleting, setDeleting] = useState(false);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState<{ message: string; variant: 'success' | 'danger' } | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const lastCreateTriggerRef = useRef(createTrigger);

  useLayoutEffect(() => {
    const root = containerRef.current;
    if (!root || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;

    const ctx = gsap.context(() => {
      const cardEl = root.querySelector<HTMLElement>('[data-gsap-inst-card]');
      const filtersEl = root.querySelector<HTMLElement>('[data-gsap-inst-filters]');

      const tl = gsap.timeline({ defaults: { duration: 0.42, ease: 'power3.out', overwrite: 'auto' } });
      if (cardEl) tl.fromTo(cardEl, { opacity: 0, y: 14 }, { opacity: 1, y: 0, clearProps: 'transform,opacity' }, 0);
      if (filtersEl) tl.fromTo(filtersEl, { opacity: 0, y: 8 }, { opacity: 1, y: 0, clearProps: 'transform,opacity' }, 0.06);
    }, root);

    return () => ctx.revert();
  }, []);

  const loadInstitutions = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch('/api/staff/institutions', { credentials: 'include', cache: 'no-store' });
      if (!response.ok) throw new Error('Data institut pendidikan gagal dimuat');
      const payload = (await response.json()) as { institutions: InstitutionItem[] };
      setInstitutions(payload.institutions);
      onInstitutionsMutated?.(payload.institutions);
      setError('');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Data institut pendidikan gagal dimuat');
    } finally {
      setLoading(false);
    }
  }, [onInstitutionsMutated]);

  useEffect(() => {
    if (initialInstitutions !== undefined) {
      setInstitutions(initialInstitutions);
      setLoading(false);
      return;
    }
    void loadInstitutions();
  }, [initialInstitutions, loadInstitutions]);

  useEffect(() => {
    if (!onMetricsChange) return;
    onMetricsChange({
      total: institutions.length,
      schools: institutions.filter((item) => item.type === 'Sekolah').length,
      colleges: institutions.filter((item) => item.type === 'Perguruan Tinggi').length,
    });
  }, [institutions, onMetricsChange]);

  useEffect(() => {
    if (createTrigger === 0 || createTrigger === lastCreateTriggerRef.current) return;
    lastCreateTriggerRef.current = createTrigger;
    setEditingId(null);
    setForm(emptyForm);
    setError('');
    setCreateOpen(true);
  }, [createTrigger]);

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

  function openEdit(institution: InstitutionItem) {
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
      const response = await fetch(
        editingId ? `/api/staff/institutions/${encodeURIComponent(editingId)}` : '/api/staff/institutions',
        {
          method: editingId ? 'PUT' : 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(form),
        },
      );
      const payload = (await response.json().catch(() => ({}))) as { institution?: InstitutionItem; message?: string };
      if (!response.ok || !payload.institution) throw new Error(payload.message || 'Data institut gagal disimpan');
      const nextList = editingId
        ? institutions.map((item) => (item.id === editingId ? payload.institution! : item))
        : [payload.institution!, ...institutions];
      setInstitutions(nextList);
      onInstitutionsMutated?.(nextList);
      setCreateOpen(false);
      setEditingId(null);
      setForm(emptyForm);
      setFeedback({
        message: editingId ? 'Data institut pendidikan berhasil diperbarui' : 'Institut pendidikan berhasil ditambahkan',
        variant: 'success',
      });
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
      const response = await fetch(`/api/staff/institutions/${encodeURIComponent(pendingDelete.id)}`, {
        method: 'DELETE',
        credentials: 'include',
      });
      if (!response.ok) {
        const payload = (await response.json().catch(() => ({}))) as { message?: string };
        throw new Error(payload.message || 'Institut gagal dihapus');
      }
      const nextList = institutions.filter((item) => item.id !== pendingDelete.id);
      setInstitutions(nextList);
      onInstitutionsMutated?.(nextList);
      setPendingDelete(null);
      setFeedback({ message: 'Data institut berhasil dihapus', variant: 'danger' });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Institut gagal dihapus');
      setPendingDelete(null);
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div ref={containerRef}>
      {error && <p className="dashboard-stats-note" role="alert">{error}</p>}

      <section className="staff-participants-card" data-gsap-inst-card>
        <div className="staff-participants-toolbar">
          <h2>Daftar Institut</h2>
          <span className="staff-dashboard-count">{filteredInstitutions.length} institut</span>
        </div>

        <div className="staff-monitor-toolbar" role="search" aria-label="Filter data institut pendidikan" data-gsap-inst-filters>
          <SearchInput
            ariaLabel="Cari nama institut"
            className="staff-monitor-search-input"
            value={query}
            onChange={setQuery}
            placeholder="Cari nama sekolah atau perguruan tinggi..."
            size="sm"
          />
          <div className="staff-participants-filter-pair">
            <SelectDropdown
              ariaLabel="Filter jenis institut"
              className="staff-monitor-status-filter"
              value={type}
              options={TYPE_FILTER_OPTIONS}
              onChange={setType}
              size="sm"
            />
            <SelectDropdown
              ariaLabel="Filter status institut"
              className="staff-monitor-status-filter"
              value={status}
              options={STATUS_FILTER_OPTIONS}
              onChange={setStatus}
              size="sm"
            />
          </div>
        </div>

        <BlueScrollArea className="staff-participants-table-wrap staff-participants-list-wrap">
          <div className="staff-participants-hscroll">
          <table className="staff-participants-table staff-participants-manage-table">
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
                filteredInstitutions.map((institution) => (
                  <tr key={institution.id}>
                    <td><strong>{institution.name}</strong></td>
                    <td>{institution.type}</td>
                    <td>
                      <span className={`staff-placement-status staff-placement-status-${institution.status === 'Aktif' ? 'active' : 'completed'}`}>
                        {institution.status}
                      </span>
                    </td>
                    <td>
                      <div className="staff-participant-actions">
                        <button
                          type="button"
                          className="staff-action-icon-btn staff-action-detail-icon"
                          onClick={() => setDetailInstitution(institution)}
                          aria-label={`Detail institut ${institution.name}`}
                          title="Detail"
                        >
                          <img src={searchIcon} alt="" aria-hidden="true" className="staff-action-icon-svg" />
                        </button>
                        <button
                          type="button"
                          className="staff-action-icon-btn staff-action-edit-icon"
                          onClick={() => openEdit(institution)}
                          aria-label={`Edit institut ${institution.name}`}
                          title="Edit"
                        >
                          <img src={editOrUpdateIcon} alt="" aria-hidden="true" className="staff-action-icon-svg" />
                        </button>
                        <button
                          type="button"
                          className="staff-action-icon-btn staff-action-delete-icon"
                          onClick={() => setPendingDelete(institution)}
                          aria-label={`Hapus institut ${institution.name}`}
                          title="Hapus"
                        >
                          <img src={deleteIcon} alt="" aria-hidden="true" className="staff-action-icon-svg" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td className="staff-participants-empty" colSpan={4}>
                    {institutions.length ? 'Tidak ada institut sesuai filter.' : 'Belum ada data institut pendidikan.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
          </div>
        </BlueScrollArea>
      </section>

      {(isCreateOpen || detailInstitution) && (
        <div
          className="user-create-modal-backdrop"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !isSaving) {
              setCreateOpen(false);
              setDetailInstitution(null);
            }
          }}
        >
          <BlueScrollArea className="staff-participant-modal-scroll">
            <section className="user-create-modal" role="dialog" aria-modal="true" aria-labelledby="institution-modal-title">
              <div className="staff-participant-modal-heading">
                <div>
                  <span className="admin-kicker">
                    {detailInstitution ? 'DETAIL INSTITUT' : editingId ? 'EDIT INSTITUT' : 'INSTITUT PENDIDIKAN BARU'}
                  </span>
                  <h2 id="institution-modal-title">
                    {detailInstitution ? detailInstitution.name : editingId ? 'Edit institut pendidikan' : 'Tambah institut pendidikan'}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setCreateOpen(false);
                    setDetailInstitution(null);
                  }}
                  aria-label="Tutup"
                >
                  ×
                </button>
              </div>

              {detailInstitution ? (
                <div className="staff-participant-form">
                  <label>
                    <span className="staff-form-label-row">Jenis institut pendidikan</span>
                    <input value={detailInstitution.type} readOnly />
                  </label>
                  <label>
                    <span className="staff-form-label-row">Status</span>
                    <input value={detailInstitution.status} readOnly />
                  </label>
                  <div className="staff-participant-form-actions">
                    <button className="secondary-action" type="button" onClick={() => setDetailInstitution(null)}>
                      Tutup
                    </button>
                  </div>
                </div>
              ) : (
                <form className="user-form staff-participant-form staff-institution-form" onSubmit={submitForm}>
                  <div>
                    <aside className="staff-participant-note" role="note">
                      <span className="staff-participant-note-mark" aria-hidden="true">i</span>
                      <p>Pastikan nama institut ditulis sesuai data resmi.</p>
                    </aside>
                    <FormInputField
                      label="Nama institut"
                      required
                      size="lg"
                      className="staff-participant-dropdown-field"
                      leadingIcon="institution"
                      value={form.name}
                      onChange={(nextName) => setForm((current) => ({ ...current, name: nextName }))}
                      placeholder="Nama sekolah/perguruan tinggi"
                    />
                    <SelectDropdown
                      label="Jenis institut pendidikan"
                      required
                      size="lg"
                      className="staff-participant-dropdown-field"
                      value={form.type}
                      options={INSTITUTION_FORM_TYPE_OPTIONS}
                      onChange={(nextType) => setForm((current) => ({ ...current, type: nextType }))}
                    />
                    <SelectDropdown
                      label="Status"
                      required
                      size="lg"
                      className="staff-participant-dropdown-field"
                      value={form.status}
                      options={INSTITUTION_FORM_STATUS_OPTIONS}
                      onChange={(nextStatus) => setForm((current) => ({ ...current, status: nextStatus }))}
                    />
                  </div>
                  <div className="staff-participant-form-actions">
                    <button className="secondary-action" type="button" onClick={() => setCreateOpen(false)}>
                      Batal
                    </button>
                    <button className="primary-action" type="submit" disabled={isSaving}>
                      {isSaving ? 'Menyimpan...' : editingId ? 'Simpan Perubahan' : 'Simpan Institut'}
                    </button>
                  </div>
                </form>
              )}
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
            <div className={styles.deleteIcon} aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M12 3 2.8 20h18.4L12 3Z" />
                <path d="M12 9v4m0 4h.01" />
              </svg>
            </div>
            <div className={styles.deleteContent}>
              <span className="admin-kicker">KONFIRMASI TINDAKAN</span>
              <h2 id="delete-institution-title">Hapus institut pendidikan?</h2>
              <p id="delete-institution-description">
                Data institut <strong>{pendingDelete.name}</strong> akan dihapus dari daftar aktif.
              </p>
            </div>
            <div className="user-delete-modal-actions">
              <button
                className="secondary-action"
                type="button"
                disabled={isDeleting}
                onClick={() => setPendingDelete(null)}
              >
                Batal
              </button>
              <button
                className={styles.deleteConfirm}
                type="button"
                disabled={isDeleting}
                onClick={() => void confirmDeleteInstitution()}
              >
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
    </div>
  );
}
