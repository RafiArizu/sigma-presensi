import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import BlueScrollArea from '../../../components/BlueScrollArea';
import LocationMap from '../../../components/LocationMap';
import styles from '../../../styles/lokasiPage.module.css';
import formStyles from '../../../styles/lokasiForm.module.css';
import extStyles from '../../../styles/ShiftScheduleExtension.module.css';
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
              <label>
                Alamat lokasi
                <input
                  required
                  minLength={3}
                  maxLength={150}
                  value={form.alamat}
                  onChange={(event) => setForm((current) => ({ ...current, alamat: event.target.value }))}
                  placeholder="Contoh: Jl. Sudirman No. 18, Jakarta Selatan"
                />
              </label>
              <label>
                Status
                <select
                  value={form.status}
                  onChange={(event) => setForm((current) => ({ ...current, status: event.target.value as 'Aktif' | 'Non Aktif' }))}
                >
                  <option value="Aktif">Aktif</option>
                  <option value="Non Aktif">Non Aktif</option>
                </select>
              </label>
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
                <label>
                  Radius lokasi (meter)
                  <input
                    type="number"
                    min="1"
                    max="10000"
                    step="1"
                    value={form.radiusMeters}
                    onChange={(event) => setForm((current) => ({ ...current, radiusMeters: Number(event.target.value) || 1 }))}
                  />
                </label>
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
      <section className={extStyles.locationFilters} aria-label="Filter data lokasi">
        <label>
          <span>Cari Alamat Lokasi</span>
          <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Cari alamat kantor atau titik presensi" />
        </label>
        <label>
          <span>Status Lokasi</span>
          <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value as 'Semua' | 'Aktif' | 'Non Aktif')}>
            <option value="Semua">Semua status</option>
            <option value="Aktif">Aktif</option>
            <option value="Non Aktif">Non Aktif</option>
          </select>
        </label>
      </section>

      {error && <p className="dashboard-stats-note" role="alert">{error}</p>}

      <div className={extStyles.locationWorkspace}>
        <section className={`staff-participants-card ${extStyles.locationTableCard}`} aria-label="Daftar lokasi presensi">
          <div className="staff-participants-toolbar">
            <div>
              <span className="admin-kicker">DAFTAR TITIK PETA</span>
              <h2>Lokasi presensi terkelola</h2>
            </div>
            <div className={extStyles.toolbarMeta}>
              <span className={styles.resultCount}>{visible.length} lokasi</span>
            </div>
          </div>

          <BlueScrollArea className="staff-participants-table-wrap staff-participants-list-wrap staff-shift-table-wrap">
            <div className="staff-participants-hscroll">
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
                        className={`${location.status === 'Aktif' ? 'staff-shift-row-active' : ''} ${extStyles.locationRowSelectable} ${isSelected ? extStyles.locationRowSelected : ''}`}
                        onClick={() => setSelectedId(location.id)}
                      >
                        <td className="staff-shift-address-cell">
                          <strong>{location.alamat}</strong>
                          <small>
                            {location.latitude.toFixed(6)}, {location.longitude.toFixed(6)} · Dibuat{' '}
                            {new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium' }).format(new Date(location.createdAt))}
                          </small>
                          <button
                            type="button"
                            className={`${extStyles.locationMapBtn} ${isSelected ? extStyles.locationMapBtnActive : ''}`}
                            aria-pressed={isSelected}
                            onClick={(event) => {
                              event.stopPropagation();
                              setSelectedId(location.id);
                            }}
                          >
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                              <path d="M12 21s-6-5.2-6-10a6 6 0 1 1 12 0c0 4.8-6 10-6 10Z" />
                              <circle cx="12" cy="11" r="2.2" />
                            </svg>
                            <span>{isSelected ? 'Ditampilkan di peta' : 'Tampilkan di peta'}</span>
                          </button>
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

        <section className={extStyles.mapPreviewCard} aria-label="Pratinjau peta lokasi">
          <div className="staff-participants-toolbar">
            <div>
              <span className="admin-kicker">PRATINJAU PETA</span>
              <h2>{selectedLocation ? selectedLocation.alamat : 'Peta titik presensi'}</h2>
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
          className={styles.deleteModalBackdrop}
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !deletingId) setPendingDelete(null);
          }}
        >
          <section className={styles.deleteModal} role="dialog" aria-modal="true" aria-labelledby="staff-delete-location-title" aria-describedby="staff-delete-location-description">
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
