import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import gsap from 'gsap';
import BlueScrollArea from '../../../components/BlueScrollArea';
import FormInputField from '../../../components/FormInputField';
import LocationMap from '../../../components/LocationMap';
import SearchInput from '../../../components/SearchInput';
import SelectDropdown, { type SelectDropdownOption } from '../../../components/SelectDropdown';
import { useModalGsap } from '../../../utils/useModalGsap';
import formStyles from '../../../styles/staffPage/lokasiForm.module.css';
import styles from '../../../styles/staffPage/lokasiPage.module.css';
import extStyles from '../../../styles/staffPage/ShiftScheduleExtension.module.css';
import editOrUpdateIcon from '../../../assets/icons/icon-edit-or-update.svg';
import deleteIcon from '../../../assets/icons/icon-delete.svg';
import searchIcon from '../../../assets/icons/icons-search.svg';

export type StaffLocationItem = {
  id: string;
  alamat: string;
  latitude: number;
  longitude: number;
  radiusMeters: number;
  status: 'Aktif' | 'Non Aktif';
  participants: number;
  createdAt: string;
};

type LocationFormState = {
  alamat: string;
  status: 'Aktif' | 'Non Aktif';
  latitude: number;
  longitude: number;
  radiusMeters: number;
};

const DEFAULT_COORDINATES = {
  latitude: -6.2088,
  longitude: 106.8456,
  radiusMeters: 150,
};

const LOCATION_STATUS_FILTER_OPTIONS: SelectDropdownOption<'Semua' | 'Aktif' | 'Non Aktif'>[] = [
  { value: 'Semua', label: 'Semua status' },
  { value: 'Aktif', label: 'Aktif' },
  { value: 'Non Aktif', label: 'Non Aktif' },
];

const LOCATION_FORM_STATUS_OPTIONS: SelectDropdownOption<'Aktif' | 'Non Aktif'>[] = [
  { value: 'Aktif', label: 'Aktif' },
  { value: 'Non Aktif', label: 'Non Aktif' },
];

async function readJsonResponse<T>(response: Response, fallbackMessage: string): Promise<T> {
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(typeof data.message === 'string' ? data.message : fallbackMessage);
  }
  return data as T;
}

function StaffLocationFormModal({
  mode,
  initialLocation,
  onClose,
  onSaved,
}: {
  mode: 'create' | 'edit';
  initialLocation?: StaffLocationItem | null;
  onClose: () => void;
  onSaved: (message: string) => void | Promise<void>;
}) {
  const [form, setForm] = useState<LocationFormState>(() => ({
    alamat: initialLocation?.alamat ?? '',
    status: initialLocation?.status ?? 'Aktif',
    latitude: initialLocation?.latitude ?? DEFAULT_COORDINATES.latitude,
    longitude: initialLocation?.longitude ?? DEFAULT_COORDINATES.longitude,
    radiusMeters: initialLocation?.radiusMeters ?? DEFAULT_COORDINATES.radiusMeters,
  }));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError('');
    try {
      const endpoint = mode === 'edit' && initialLocation
        ? `/api/staff/locations/${encodeURIComponent(initialLocation.id)}`
        : '/api/staff/locations';
      const method = mode === 'edit' ? 'PUT' : 'POST';

      await readJsonResponse(
        await fetch(endpoint, {
          method,
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(form),
        }),
        mode === 'edit' ? 'Lokasi gagal diperbarui' : 'Lokasi gagal disimpan',
      );
      await onSaved(mode === 'edit' ? 'Data lokasi berhasil diperbarui.' : 'Lokasi berhasil ditambahkan.');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Permintaan lokasi gagal diproses');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="user-create-modal-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !saving) onClose();
      }}
    >
      <BlueScrollArea className="staff-participant-modal-scroll">
        <section
          className={`user-create-modal ${extStyles.locationModal}`}
          role="dialog"
          aria-modal="true"
          aria-labelledby="staff-location-form-title"
        >
          <div className="staff-participant-modal-heading">
            <div>
              <span className="admin-kicker">{mode === 'edit' ? 'EDIT LOKASI' : 'LOKASI BARU'}</span>
              <h2 id="staff-location-form-title">{mode === 'edit' ? 'Edit lokasi presensi' : 'Tambah lokasi presensi'}</h2>
            </div>
            <button type="button" onClick={onClose} disabled={saving} aria-label="Tutup">×</button>
          </div>

          <form className="user-form staff-participant-form staff-institution-form" onSubmit={submit}>
            <div className={formStyles.fields}>
              <FormInputField
                label="Alamat lokasi"
                required
                minLength={3}
                maxLength={150}
                size="lg"
                leadingIcon="location"
                value={form.alamat}
                onChange={(nextAlamat) => setForm((current) => ({ ...current, alamat: nextAlamat }))}
                placeholder="Contoh: Jl. Sudirman No. 18, Jakarta Selatan"
              />
              <SelectDropdown
                label="Status"
                required
                size="lg"
                value={form.status}
                options={LOCATION_FORM_STATUS_OPTIONS}
                onChange={(nextStatus) => setForm((current) => ({ ...current, status: nextStatus }))}
              />
            </div>

            <div className={extStyles.locationMapSection}>
              <div className={extStyles.locationMapHeader}>
                <span>Titik pusat &amp; radius presensi (klik peta atau geser marker)</span>
                <output className={formStyles.radiusOutput}>{Math.round(form.radiusMeters)} m radius</output>
              </div>
              <LocationMap
                latitude={form.latitude}
                longitude={form.longitude}
                radiusMeters={form.radiusMeters}
                onChange={(coords) => setForm((current) => ({ ...current, ...coords }))}
                className={extStyles.locationModalMap}
              />
              <div className={formStyles.mapControls}>
                <FormInputField
                  label="Radius lokasi (meter)"
                  required
                  type="number"
                  min={1}
                  max={10000}
                  step={1}
                  size="lg"
                  className={formStyles.radiusField}
                  value={String(form.radiusMeters)}
                  onChange={(nextRadius) => setForm((current) => ({ ...current, radiusMeters: Number(nextRadius) || 1 }))}
                />
                <div className={formStyles.coordinateReadout}>
                  <span>Latitude <strong>{form.latitude.toFixed(6)}</strong></span>
                  <span>Longitude <strong>{form.longitude.toFixed(6)}</strong></span>
                </div>
              </div>
            </div>

            {error && <p className={formStyles.error} role="alert">{error}</p>}

            <div className="staff-participant-form-actions">
              <button type="button" className="secondary-action" onClick={onClose} disabled={saving}>
                Batal
              </button>
              <button type="submit" className="primary-action" disabled={saving}>
                {saving ? 'Menyimpan...' : mode === 'edit' ? 'Simpan perubahan' : 'Simpan lokasi'}
              </button>
            </div>
          </form>
        </section>
      </BlueScrollArea>
    </div>
  );
}

function StaffLocationDetailModal({
  location,
  onClose,
  onEdit,
}: {
  location: StaffLocationItem;
  onClose: () => void;
  onEdit: () => void;
}) {
  return (
    <div
      className="user-create-modal-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <BlueScrollArea className="staff-participant-modal-scroll">
        <section
          className={`user-create-modal ${extStyles.locationModal}`}
          role="dialog"
          aria-modal="true"
          aria-labelledby="staff-location-detail-title"
        >
          <div className="staff-participant-modal-heading">
            <div>
              <span className="admin-kicker">DETAIL LOKASI</span>
              <h2 id="staff-location-detail-title">{location.alamat}</h2>
            </div>
            <button type="button" onClick={onClose} aria-label="Tutup">×</button>
          </div>

          <div className={extStyles.locationDetailBody}>
            <div className={extStyles.locationDetailGrid}>
              <div className={formStyles.infoItem}>
                <span className={formStyles.infoLabel}>Status lokasi</span>
                <span className={`${formStyles.statusBadge} ${location.status === 'Aktif' ? formStyles.statusActive : formStyles.statusInactive}`}>
                  {location.status}
                </span>
              </div>
              <div className={formStyles.infoItem}>
                <span className={formStyles.infoLabel}>Radius &amp; Peserta Aktif</span>
                <strong className={formStyles.infoValue}>
                  {Math.round(location.radiusMeters).toLocaleString('id-ID')} m · {location.participants} peserta
                </strong>
              </div>
            </div>

            <div className={extStyles.locationMapSection}>
              <div className={extStyles.locationMapHeader}>
                <span>Peta lokasi presensi</span>
                <output className={formStyles.radiusOutput}>{Math.round(location.radiusMeters)} m radius</output>
              </div>
              <LocationMap
                latitude={location.latitude}
                longitude={location.longitude}
                radiusMeters={location.radiusMeters}
                onChange={() => undefined}
                interactive={false}
                className={extStyles.locationModalMap}
              />
              <div className={formStyles.coordinateReadout}>
                <span>Latitude <strong>{location.latitude.toFixed(6)}</strong></span>
                <span>Longitude <strong>{location.longitude.toFixed(6)}</strong></span>
                <span>Dibuat <strong>{new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium' }).format(new Date(location.createdAt))}</strong></span>
              </div>
            </div>

            <div className="staff-participant-form-actions">
              <button type="button" className="secondary-action" onClick={onClose}>
                Tutup
              </button>
              <button type="button" className="primary-action" onClick={onEdit}>
                Edit lokasi
              </button>
            </div>
          </div>
        </section>
      </BlueScrollArea>
    </div>
  );
}

export default function LokasiPresensiSection({
  isCreateOpen,
  onCloseCreate,
  onLocationsMutated,
  onFeedback,
}: {
  isCreateOpen: boolean;
  onCloseCreate: () => void;
  onLocationsMutated: () => void | Promise<void>;
  onFeedback: (message: string, variant: 'success' | 'danger') => void;
}) {
  const [locations, setLocations] = useState<StaffLocationItem[]>([]);
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'Semua' | 'Aktif' | 'Non Aktif'>('Semua');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [detailLocation, setDetailLocation] = useState<StaffLocationItem | null>(null);
  const [editLocation, setEditLocation] = useState<StaffLocationItem | null>(null);
  const [selectedId, setSelectedId] = useState<string>('');
  const [pendingDelete, setPendingDelete] = useState<StaffLocationItem | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const workspaceRef = useRef<HTMLDivElement | null>(null);
  const deleteBackdropRef = useRef<HTMLDivElement | null>(null);
  const deleteDialogRef = useRef<HTMLElement | null>(null);

  useModalGsap({
    active: Boolean(pendingDelete),
    backdropRef: deleteBackdropRef,
    dialogRef: deleteDialogRef,
    dialogDuration: 0.3,
    backdropDuration: 0.2,
    animateItems: false,
  });

  useLayoutEffect(() => {
    const root = workspaceRef.current;
    if (!root || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;

    const ctx = gsap.context(() => {
      const tableCard = root.querySelector<HTMLElement>('[data-gsap-loc-table-card]');
      const filtersEl = root.querySelector<HTMLElement>('[data-gsap-loc-filters]');
      const previewCard = root.querySelector<HTMLElement>('[data-gsap-loc-preview-card]');

      const tl = gsap.timeline({ defaults: { duration: 0.42, ease: 'power3.out', overwrite: 'auto' } });
      if (tableCard) tl.fromTo(tableCard, { opacity: 0, y: 14 }, { opacity: 1, y: 0, clearProps: 'transform,opacity' }, 0);
      if (filtersEl) tl.fromTo(filtersEl, { opacity: 0, y: 8 }, { opacity: 1, y: 0, clearProps: 'transform,opacity' }, 0.06);
      if (previewCard) tl.fromTo(previewCard, { opacity: 0, y: 14 }, { opacity: 1, y: 0, clearProps: 'transform,opacity' }, 0.08);
    }, root);

    return () => ctx.revert();
  }, []);

  // GSAP entrance for Daftar Lokasi table & rows after location data finishes loading
  useLayoutEffect(() => {
    if (loading) return undefined;
    const root = workspaceRef.current;
    if (!root || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;

    const tableWrapEl = root.querySelector<HTMLElement>('[data-gsap-loc-table]');
    const scrollWrapEl = tableWrapEl?.closest<HTMLElement>('.sigma-blue-scroll') ?? null;
    const prevScrollOverflow = scrollWrapEl ? scrollWrapEl.style.overflow : '';
    const prevTableOverflow = tableWrapEl ? tableWrapEl.style.overflow : '';

    if (scrollWrapEl) scrollWrapEl.style.overflow = 'hidden';
    if (tableWrapEl) tableWrapEl.style.overflow = 'hidden';

    const restoreOverflow = () => {
      if (scrollWrapEl) scrollWrapEl.style.overflow = prevScrollOverflow;
      if (tableWrapEl) tableWrapEl.style.overflow = prevTableOverflow;
    };

    const ctx = gsap.context(() => {
      const rowEls = Array.from(root.querySelectorAll<HTMLElement>('[data-gsap-loc-row]')).slice(0, 8);

      const tl = gsap.timeline({
        defaults: { ease: 'power3.out', overwrite: 'auto' },
        onComplete: restoreOverflow,
      });

      if (tableWrapEl) {
        tl.fromTo(
          tableWrapEl,
          { opacity: 0, y: 10 },
          { opacity: 1, y: 0, duration: 0.4, clearProps: 'transform,opacity' },
          0,
        );
      }

      if (rowEls.length > 0) {
        tl.fromTo(
          rowEls,
          { opacity: 0, y: 6 },
          { opacity: 1, y: 0, duration: 0.36, stagger: 0.035, clearProps: 'transform,opacity' },
          0.08,
        );
      }
    }, root);

    return () => {
      restoreOverflow();
      ctx.revert();
    };
  }, [loading]);

  const loadLocations = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const payload = await readJsonResponse<{ locations: StaffLocationItem[] }>(
        await fetch('/api/staff/locations', { credentials: 'include', cache: 'no-store' }),
        'Daftar lokasi gagal dimuat',
      );
      setLocations(payload.locations ?? []);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Daftar lokasi gagal dimuat');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadLocations();
  }, [loadLocations]);

  useEffect(() => {
    if (!pendingDelete) return undefined;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !deletingId) setPendingDelete(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [pendingDelete, deletingId]);

  const visible = useMemo(
    () => locations.filter((location) => {
      const matchesQuery = location.alamat.toLowerCase().includes(query.trim().toLowerCase());
      const matchesStatus = statusFilter === 'Semua' || location.status === statusFilter;
      return matchesQuery && matchesStatus;
    }),
    [locations, query, statusFilter],
  );

  const selectedLocation = useMemo(
    () => visible.find((item) => item.id === selectedId) ?? visible[0] ?? locations[0] ?? null,
    [locations, selectedId, visible],
  );

  async function handleSaved(message: string) {
    onCloseCreate();
    setEditLocation(null);
    await loadLocations();
    await onLocationsMutated();
    onFeedback(message, 'success');
  }

  async function handleDelete() {
    if (!pendingDelete) return;
    const target = pendingDelete;
    setDeletingId(target.id);
    setError('');
    try {
      const response = await fetch(`/api/staff/locations/${encodeURIComponent(target.id)}`, {
        method: 'DELETE',
        credentials: 'include',
      });
      if (!response.ok) {
        const body = await response.json().catch(() => ({})) as { message?: string };
        throw new Error(typeof body.message === 'string' ? body.message : 'Lokasi gagal dihapus');
      }
      setPendingDelete(null);
      await loadLocations();
      await onLocationsMutated();
      onFeedback('Lokasi berhasil dihapus.', 'danger');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Lokasi gagal dihapus');
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <>
      {error && <p className="dashboard-stats-note" role="alert">{error}</p>}

      <div ref={workspaceRef} className={extStyles.locationWorkspace}>
        <section className={`staff-participants-card ${extStyles.locationTableCard}`} aria-label="Daftar lokasi presensi" data-gsap-loc-table-card>
          <div className="staff-participants-toolbar">
            <h2>Daftar Lokasi</h2>
            <span className="staff-dashboard-count">{visible.length} lokasi</span>
          </div>

          <div className="staff-monitor-toolbar" role="search" aria-label="Filter data lokasi" data-gsap-loc-filters>
            <SearchInput
              ariaLabel="Cari alamat kantor atau titik presensi"
              className="staff-monitor-search-input"
              value={query}
              onChange={setQuery}
              placeholder="Cari alamat kantor atau titik presensi..."
              size="sm"
            />
            <SelectDropdown
              ariaLabel="Filter status lokasi"
              className="staff-monitor-status-filter"
              value={statusFilter}
              options={LOCATION_STATUS_FILTER_OPTIONS}
              onChange={setStatusFilter}
              size="sm"
            />
          </div>

          <BlueScrollArea className="staff-participants-table-wrap staff-participants-list-wrap staff-shift-table-wrap">
            <div className="staff-participants-hscroll" data-gsap-loc-table>
              <table className={`staff-participants-table staff-shift-table ${extStyles.locationTable}`}>
                <thead>
                  <tr>
                    <th>Alamat lokasi</th>
                    <th>Radius</th>
                    <th>Status</th>
                    <th>Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  {loading ? (
                    <tr>
                      <td className="staff-participants-empty" colSpan={4}>Memuat daftar lokasi...</td>
                    </tr>
                  ) : visible.length ? visible.map((location) => {
                    const isSelected = selectedLocation?.id === location.id;
                    return (
                      <tr
                        key={location.id}
                        tabIndex={0}
                        aria-selected={isSelected}
                        data-gsap-loc-row
                        className={`${location.status === 'Aktif' ? 'staff-shift-row-active' : ''} ${extStyles.locationRowSelectable} ${isSelected ? extStyles.locationRowSelected : ''}`}
                        onClick={() => setSelectedId(location.id)}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter' || event.key === ' ') {
                            event.preventDefault();
                            setSelectedId(location.id);
                          }
                        }}
                      >
                        <td className="staff-shift-address-cell">
                          <strong title={location.alamat}>{location.alamat}</strong>
                          <small>
                            Dibuat {new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium' }).format(new Date(location.createdAt))}
                          </small>
                        </td>
                        <td>
                          <strong>{Math.round(location.radiusMeters).toLocaleString('id-ID')} m</strong>
                          <small>{location.participants} peserta terjangkau</small>
                        </td>
                        <td>
                          <span className={`staff-placement-status staff-placement-status-${location.status === 'Aktif' ? 'active' : 'completed'}`}>
                            {location.status}
                          </span>
                        </td>
                        <td>
                          <div className="staff-participant-actions" onClick={(event) => event.stopPropagation()}>
                            <button
                              type="button"
                              className="staff-action-icon-btn staff-action-detail-icon"
                              onClick={() => setDetailLocation(location)}
                              aria-label={`Detail lokasi ${location.alamat}`}
                              title="Detail"
                            >
                              <img src={searchIcon} alt="" aria-hidden="true" className="staff-action-icon-svg" />
                            </button>
                            <button
                              type="button"
                              className="staff-action-icon-btn staff-action-edit-icon"
                              onClick={() => setEditLocation(location)}
                              aria-label={`Edit lokasi ${location.alamat}`}
                              title="Edit"
                            >
                              <img src={editOrUpdateIcon} alt="" aria-hidden="true" className="staff-action-icon-svg" />
                            </button>
                            <button
                              type="button"
                              className="staff-action-icon-btn staff-action-delete-icon"
                              onClick={() => setPendingDelete(location)}
                              aria-label={`Hapus lokasi ${location.alamat}`}
                              title="Hapus"
                            >
                              <img src={deleteIcon} alt="" aria-hidden="true" className="staff-action-icon-svg" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  }) : (
                    <tr>
                      <td className="staff-participants-empty" colSpan={4}>
                        {locations.length ? 'Lokasi tidak ditemukan.' : 'Belum ada lokasi terkelola.'}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </BlueScrollArea>
        </section>

        <section className={extStyles.mapPreviewCard} aria-label="Pratinjau peta lokasi" data-gsap-loc-preview-card>
          <div className="staff-participants-toolbar">
            <div className={extStyles.mapPreviewHeading}>
              <h2>{selectedLocation ? selectedLocation.alamat : 'Pratinjau Peta'}</h2>
            </div>
            {selectedLocation && (
              <button
                type="button"
                className="secondary-action"
                onClick={() => setEditLocation(selectedLocation)}
              >
                Edit Titik
              </button>
            )}
          </div>

          {selectedLocation ? (
            <div className={extStyles.mapPreviewBody}>
              <LocationMap
                key={selectedLocation.id}
                latitude={selectedLocation.latitude}
                longitude={selectedLocation.longitude}
                radiusMeters={selectedLocation.radiusMeters}
                onChange={() => undefined}
                interactive={false}
                className={extStyles.mapPreviewCanvas}
              />
              <div className={extStyles.mapPreviewSummary}>
                <div className={extStyles.mapPreviewStat}>
                  <span>Latitude</span>
                  <strong>{selectedLocation.latitude.toFixed(6)}</strong>
                </div>
                <div className={extStyles.mapPreviewStat}>
                  <span>Longitude</span>
                  <strong>{selectedLocation.longitude.toFixed(6)}</strong>
                </div>
                <div className={extStyles.mapPreviewStat}>
                  <span>Radius</span>
                  <strong>{Math.round(selectedLocation.radiusMeters).toLocaleString('id-ID')} m</strong>
                </div>
              </div>
            </div>
          ) : (
            <div className={extStyles.mapEmptyState}>
              <strong>Belum ada titik peta dipilih</strong>
              <span>Tambahkan lokasi baru untuk melihat area radius pada peta Leaflet.</span>
            </div>
          )}
        </section>
      </div>

      {isCreateOpen && (
        <StaffLocationFormModal
          mode="create"
          onClose={onCloseCreate}
          onSaved={handleSaved}
        />
      )}

      {editLocation && (
        <StaffLocationFormModal
          mode="edit"
          initialLocation={editLocation}
          onClose={() => setEditLocation(null)}
          onSaved={handleSaved}
        />
      )}

      {detailLocation && (
        <StaffLocationDetailModal
          location={detailLocation}
          onClose={() => setDetailLocation(null)}
          onEdit={() => {
            const target = detailLocation;
            setDetailLocation(null);
            setEditLocation(target);
          }}
        />
      )}

      {pendingDelete && (
        <div
          ref={deleteBackdropRef}
          className={styles.deleteModalBackdrop}
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !deletingId) setPendingDelete(null);
          }}
        >
          <section ref={deleteDialogRef} className={styles.deleteModal} role="dialog" aria-modal="true" aria-labelledby="staff-delete-location-title" aria-describedby="staff-delete-location-description">
            <div className={styles.deleteModalIcon} aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M12 3 2.8 20h18.4L12 3Z" />
                <path d="M12 9v4m0 4h.01" />
              </svg>
            </div>
            <div className={styles.deleteModalContent}>
              <span className={styles.kicker}>KONFIRMASI TINDAKAN</span>
              <h2 id="staff-delete-location-title">Hapus lokasi?</h2>
              <p id="staff-delete-location-description">
                Lokasi <strong>{pendingDelete.alamat}</strong> akan dinonaktifkan dari daftar lokasi terkelola.
              </p>
            </div>
            <div className={styles.deleteModalActions}>
              <button className={styles.deleteCancel} type="button" disabled={Boolean(deletingId)} onClick={() => setPendingDelete(null)}>
                Batal
              </button>
              <button className={styles.deleteConfirm} type="button" disabled={Boolean(deletingId)} onClick={() => void handleDelete()}>
                {deletingId ? 'Menghapus...' : 'Hapus lokasi'}
              </button>
            </div>
          </section>
        </div>
      )}
    </>
  );
}
