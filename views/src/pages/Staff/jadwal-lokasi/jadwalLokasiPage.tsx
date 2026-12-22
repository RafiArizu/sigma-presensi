import { useEffect, useRef, useState } from 'react';
import UsersPageShell from '../../../components/usersPageShell';
import BlueScrollArea from '../../../components/BlueScrollArea';
import '../../../styles/AppShell.css';
import LocationFeedback from '../../../components/LocationFeedback';
import StaffScheduleLocationDetailPage from './jadwalLokasiDetailPage';
import StaffScheduleLocationEditPage from './jadwalLokasiEditPage';
import StaffScheduleLocationCreatePage, {
  DEFAULT_SHIFT_DAYS,
  formatLateToleranceLabel,
  formatShiftDaysSummary,
  type ShiftDay,
} from './jadwalLokasiCreatePage';
import LokasiPresensiSection from './LokasiPresensiSection';
import styles from '../../../styles/staffPage/lokasiPage.module.css';
import extStyles from '../../../styles/staffPage/ShiftScheduleExtension.module.css';
import editOrUpdateIcon from '../../../assets/icons/icon-edit-or-update.svg';
import deleteIcon from '../../../assets/icons/icon-delete.svg';
import searchIcon from '../../../assets/icons/icons-search.svg';

type Shift = {
  shift_id: string;
  nama_shift: string;
  check_in_open_time?: string;
  start_shift: string;
  end_shift: string;
  hari: ShiftDay[];
  late_tolerance_hours?: number;
  late_tolerance_minute?: number;
  late_tolerance_minutes?: number;
  allow_checkout_outside_radius?: boolean;
  alamat: string;
  location_id: string;
  radius_meters: string;
  shift_status: 'Aktif' | 'Non Aktif';
};
type ActiveShift = Shift & { is_open_today: boolean; today_day: string };
type Location = { id: string; alamat: string; radius_meters: string; status: string };
type LocationMetrics = { total: number; active: number; inactive: number };

function ShiftCalendarIcon() {
  return (
    <svg className="dashboard-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3" y="4" width="18" height="17" rx="2" />
      <line x1="8" y1="2" x2="8" y2="6" />
      <line x1="16" y1="2" x2="16" y2="6" />
      <line x1="3" y1="9.5" x2="21" y2="9.5" />
    </svg>
  );
}

function ShiftClockIcon() {
  return (
    <svg className="dashboard-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="8.5" />
      <polyline points="12 7.5 12 12 15 13.8" />
    </svg>
  );
}

function MapIcon() {
  return (
    <svg className="dashboard-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <polygon points="3 6 9 3 15 6 21 3 21 18 15 21 9 18 3 21" />
      <line x1="9" y1="3" x2="9" y2="18" />
      <line x1="15" y1="6" x2="15" y2="21" />
    </svg>
  );
}

function LocationPinIcon() {
  return (
    <svg className="dashboard-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 21s-6-5.2-6-10a6 6 0 1 1 12 0c0 4.8-6 10-6 10Z" />
      <circle cx="12" cy="11" r="2.2" />
    </svg>
  );
}

function ChevronDownIcon({ rotated = false }: { rotated?: boolean }) {
  return (
    <svg
      className={`${extStyles.shiftSwitcherChevron} ${rotated ? extStyles.shiftSwitcherChevronOpen : ''}`}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="m6 9 6 6 6-6" />
    </svg>
  );
}

function CheckIcon() {
  return (
    <svg className={extStyles.shiftOptionCheck} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="m5 12.5 4.2 4.2L19 7" />
    </svg>
  );
}

function truncateMaxWords(text: string, maxWords = 90): string {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length <= maxWords) return text;
  return `${words.slice(0, maxWords).join(' ')}....`;
}

function timeValue(value: string) { return value.slice(0, 5); }
async function readResponse(response: Response) {
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(typeof data.message === 'string' ? data.message : 'Permintaan gagal diproses');
  return data as { schedules?: Shift[]; locations?: Location[]; locationMetrics?: LocationMetrics; activeShift?: ActiveShift | null };
}

export default function StaffScheduleLocationPage() {
  const [shifts, setShifts] = useState<Shift[]>([]);
  const [locations, setLocations] = useState<Location[]>([]);
  const [locationMetrics, setLocationMetrics] = useState<LocationMetrics>({ total: 0, active: 0, inactive: 0 });
  const [activeShift, setActiveShift] = useState<ActiveShift | null>(null);
  const [activeTab, setActiveTab] = useState<'shift' | 'lokasi'>('shift');
  const [modal, setModal] = useState<'create' | null>(null);
  const [isLocationCreateOpen, setLocationCreateOpen] = useState(false);
  const [detailShift, setDetailShift] = useState<Shift | null>(null);
  const [editShift, setEditShift] = useState<Shift | null>(null);
  const [pendingDelete, setPendingDelete] = useState<Shift | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [filter, setFilter] = useState('');
  const [dayFilter, setDayFilter] = useState<'Semua' | ShiftDay>('Semua');
  const [statusFilter, setStatusFilter] = useState<'Semua' | 'Aktif' | 'Non Aktif'>('Semua');
  const [loading, setLoading] = useState(true);
  const [switchingShiftId, setSwitchingShiftId] = useState<string | null>(null);
  const [shiftMenuOpen, setShiftMenuOpen] = useState(false);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState<{ message: string; variant: 'success' | 'danger'; resource: 'shift' | 'location' } | null>(null);
  const shiftDropdownRef = useRef<HTMLDivElement>(null);

  async function load() {
    try {
      setError('');
      const data = await readResponse(await fetch('/api/staff/schedules', { credentials: 'include', cache: 'no-store' }));
      const nextLocations = data.locations ?? [];
      const activeFallback = nextLocations.filter((location) => location.status === 'Aktif').length;
      setShifts(data.schedules ?? []);
      setLocations(nextLocations);
      setLocationMetrics(data.locationMetrics ?? {
        total: nextLocations.length,
        active: activeFallback,
        inactive: nextLocations.length - activeFallback,
      });
      setActiveShift(data.activeShift ?? null);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Data shift gagal dimuat');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { void load(); }, []);

  useEffect(() => {
    if (!shiftMenuOpen) return undefined;
    const handlePointerDown = (event: MouseEvent) => {
      if (shiftDropdownRef.current && !shiftDropdownRef.current.contains(event.target as Node)) {
        setShiftMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setShiftMenuOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [shiftMenuOpen]);

  async function activateShift(shift: Shift) {
    setShiftMenuOpen(false);
    if (shift.shift_status === 'Aktif' || switchingShiftId) return;
    setSwitchingShiftId(shift.shift_id);
    setError('');
    try {
      await readResponse(await fetch(`/api/staff/schedules/${shift.shift_id}`, {
        method: 'PUT',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: shift.nama_shift,
          days: shift.hari?.length ? shift.hari : DEFAULT_SHIFT_DAYS,
          ...(shift.check_in_open_time ? { checkInOpenTime: timeValue(shift.check_in_open_time) } : {}),
          startTime: timeValue(shift.start_shift),
          endTime: timeValue(shift.end_shift),
          lateToleranceHours: shift.late_tolerance_hours ?? Math.floor((shift.late_tolerance_minutes ?? 5) / 60),
          lateToleranceMinute: shift.late_tolerance_minute ?? ((shift.late_tolerance_minutes ?? 5) % 60),
          lateToleranceMinutes: shift.late_tolerance_minutes ?? 5,
          allowCheckoutOutsideRadius: shift.allow_checkout_outside_radius ?? true,
          locationId: Number(shift.location_id),
          status: 'Aktif',
        }),
      }));
      await load();
      setFeedback({ message: `Shift aktif diubah ke ${shift.nama_shift}.`, variant: 'success', resource: 'shift' });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Shift aktif gagal diubah');
    } finally {
      setSwitchingShiftId(null);
    }
  }

  function openCreate() {
    setEditShift(null);
    setError('');
    setFeedback(null);
    if (activeTab === 'lokasi') {
      setLocationCreateOpen(true);
      return;
    }
    setModal('create');
  }
  async function saveCreate() { await load(); setModal(null); setFeedback({ message: 'Shift berhasil dibuat.', variant: 'success', resource: 'shift' }); }
  async function saveEdit() { await load(); setEditShift(null); setFeedback({ message: 'Shift berhasil diperbarui.', variant: 'success', resource: 'shift' }); }
  async function remove() {
    if (!pendingDelete) return;
    const shift = pendingDelete;
    setDeletingId(shift.shift_id);
    setError('');
    try {
      await readResponse(await fetch(`/api/staff/schedules/${shift.shift_id}`, { method: 'DELETE', credentials: 'include' }));
      await load();
      setPendingDelete(null);
      setFeedback({ message: 'Shift berhasil dihapus.', variant: 'danger', resource: 'shift' });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Shift gagal dihapus');
    } finally {
      setDeletingId(null);
    }
  }

  const activeShiftCount = shifts.filter((shift) => shift.shift_status === 'Aktif').length;
  const inactiveShiftCount = shifts.length - activeShiftCount;
  const isShiftTab = activeTab === 'shift';

  const visible = shifts.filter((shift) => {
    const matchesQuery = `${shift.nama_shift} ${shift.alamat} ${shift.shift_status} ${formatShiftDaysSummary(shift.hari ?? [])}`
      .toLowerCase()
      .includes(filter.toLowerCase());
    const matchesDay = dayFilter === 'Semua' || (shift.hari ?? []).includes(dayFilter);
    const matchesStatus = statusFilter === 'Semua' || shift.shift_status === statusFilter;
    return matchesQuery && matchesDay && matchesStatus;
  });

  return (
    <UsersPageShell role="staff_presensi" eyebrow="STAFF PRESENSI" title="Jadwal dan Lokasi" description="Kelola shift presensi dan lokasi pemeriksaan peserta.">
      <div className={extStyles.pageRoot}>
        <section className="staff-input-card">
          <div>
            <span className="staff-input-card-kicker">KONTROL SHIFT &amp; PETA</span>
            <h1>Jadwal dan Lokasi</h1>
            <p>Kelola nama shift, hari berlaku (Senin–Sabtu), jam presensi, dan titik peta lokasi pemeriksaan.</p>
          </div>
          <button className={styles.primaryButton} type="button" onClick={openCreate}>
            <span aria-hidden="true">+</span>{activeTab === 'lokasi' ? 'Tambah Lokasi' : 'Tambah Shift'}
          </button>
        </section>

        {error && <p className="dashboard-stats-note" role="alert">{error}</p>}

        <section className="staff-participants-metrics" aria-label={isShiftTab ? 'Ringkasan shift' : 'Ringkasan lokasi'}>
          <article>
            <span className="staff-participants-icon">{isShiftTab ? <ShiftCalendarIcon /> : <MapIcon />}</span>
            <div>
              <span>{isShiftTab ? 'Total Shift' : 'Total Lokasi'}</span>
              <strong>{isShiftTab ? shifts.length : locationMetrics.total}</strong>
            </div>
          </article>
          <article>
            <span className="staff-participants-icon staff-participants-icon-active">
              {isShiftTab ? <ShiftClockIcon /> : <LocationPinIcon />}
            </span>
            <div>
              <span>{isShiftTab ? 'Shift Aktif' : 'Lokasi Aktif'}</span>
              <strong>{isShiftTab ? activeShiftCount : locationMetrics.active}</strong>
            </div>
          </article>
          <article>
            <span className="staff-participants-icon staff-participants-icon-muted">
              {isShiftTab ? <ShiftClockIcon /> : <LocationPinIcon />}
            </span>
            <div>
              <span>{isShiftTab ? 'Shift Non Aktif' : 'Lokasi Non Aktif'}</span>
              <strong>{isShiftTab ? inactiveShiftCount : locationMetrics.inactive}</strong>
            </div>
          </article>
        </section>

        <div className={extStyles.tabBar} role="tablist" aria-label="Kelola jadwal shift dan peta lokasi">
          <button
            type="button"
            role="tab"
            id="tab-shift"
            aria-selected={activeTab === 'shift'}
            aria-controls="panel-shift"
            className={`${extStyles.tabButton} ${activeTab === 'shift' ? extStyles.tabButtonActive : ''}`}
            onClick={() => setActiveTab('shift')}
          >
            <span>Shift Presensi</span>
            <span className={extStyles.tabBadge}>{shifts.length}</span>
          </button>
          <button
            type="button"
            role="tab"
            id="tab-lokasi"
            aria-selected={activeTab === 'lokasi'}
            aria-controls="panel-lokasi"
            className={`${extStyles.tabButton} ${activeTab === 'lokasi' ? extStyles.tabButtonActive : ''}`}
            onClick={() => setActiveTab('lokasi')}
          >
            <span>Lokasi &amp; Peta</span>
            <span className={extStyles.tabBadge}>{locationMetrics.total}</span>
          </button>
        </div>

        {activeTab === 'shift' ? (
          <div id="panel-shift" role="tabpanel" aria-labelledby="tab-shift" className={extStyles.panelContent}>
            <section className="staff-recap-filters staff-participant-filters staff-institution-filters" aria-label="Sortir data shift">
          <label>
            <span>Cari Nama Shift</span>
            <input value={filter} onChange={(event) => setFilter(event.target.value)} placeholder="Nama shift, hari, atau lokasi" />
          </label>
          <label>
            <span>Hari Berlaku</span>
            <select value={dayFilter} onChange={(event) => setDayFilter(event.target.value as 'Semua' | ShiftDay)}>
              <option value="Semua">Semua hari</option>
              <option value="Senin">Senin</option>
              <option value="Selasa">Selasa</option>
              <option value="Rabu">Rabu</option>
              <option value="Kamis">Kamis</option>
              <option value="Jumat">Jumat</option>
              <option value="Sabtu">Sabtu</option>
            </select>
          </label>
          <label>
            <span>Status Shift</span>
            <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value as 'Semua' | 'Aktif' | 'Non Aktif')}>
              <option value="Semua">Semua status</option>
              <option value="Aktif">Aktif</option>
              <option value="Non Aktif">Non Aktif</option>
            </select>
          </label>
        </section>

        <section className="staff-participants-card">
          <div className="staff-participants-toolbar">
            <div>
              <span className="admin-kicker">DAFTAR SHIFT</span>
              <h2>Shift yang dikelola</h2>
            </div>
            <div className={extStyles.toolbarMeta}>
              {!loading && (
                <span
                  className={`${extStyles.systemPill} ${
                    !activeShift
                      ? extStyles.systemPillInactive
                      : activeShift.is_open_today
                        ? extStyles.systemPillOpen
                        : extStyles.systemPillClosed
                  }`}
                >
                  {!activeShift
                    ? 'Presensi Non Aktif'
                    : activeShift.is_open_today
                      ? `Berlaku Hari Ini (${activeShift.today_day})`
                      : `Tutup Hari Ini (${activeShift.today_day})`}
                </span>
              )}
              <span className={styles.resultCount}>{visible.length} shift</span>
            </div>
          </div>

          {!loading && (() => {
            const rawBannerDescription = activeShift
              ? `${formatShiftDaysSummary(activeShift.hari)} · Dibuka ${timeValue(activeShift.check_in_open_time ?? activeShift.start_shift)} WIB · ${timeValue(activeShift.start_shift)}–${timeValue(activeShift.end_shift)} WIB · Toleransi telat ${formatLateToleranceLabel(activeShift.late_tolerance_minutes ?? 5, true)} · ${activeShift.allow_checkout_outside_radius !== false ? 'Pulang luar kantor diizinkan' : 'Pulang wajib di kantor'} · ${activeShift.alamat}`
              : 'Aktifkan 1 shift pada daftar di bawah untuk mengaktifkan jadwal & lokasi presensi peserta.';
            const bannerDescription = truncateMaxWords(rawBannerDescription, 90);

            return (
              <section
                className={`${extStyles.systemBanner} ${extStyles.systemBannerEmbedded} ${activeShift ? extStyles.systemBannerActive : extStyles.systemBannerInactive}`}
                aria-label="Informasi shift aktif"
              >
                <div className={extStyles.systemBannerLead}>
                  <span className={extStyles.systemBannerMark} aria-hidden="true">
                    {activeShift ? 'i' : '!'}
                  </span>
                  <div className={extStyles.systemBannerInfo}>
                    <strong>
                      {activeShift
                        ? `Shift Aktif: ${activeShift.nama_shift}`
                        : 'Sistem Presensi Non Aktif'}
                    </strong>
                    <span title={rawBannerDescription}>{bannerDescription}</span>
                  </div>
                </div>

                <div className={extStyles.shiftSwitcher} ref={shiftDropdownRef}>
                  <button
                    type="button"
                    className={`${extStyles.shiftSwitcherTrigger} ${activeShift ? extStyles.shiftSwitcherTriggerActive : extStyles.shiftSwitcherTriggerInactive}`}
                    aria-haspopup="listbox"
                    aria-expanded={shiftMenuOpen}
                    disabled={shifts.length === 0 || Boolean(switchingShiftId)}
                    onClick={() => setShiftMenuOpen((open) => !open)}
                  >
                    <span>
                      {switchingShiftId
                        ? 'Mengubah...'
                        : shifts.length === 0
                          ? 'Belum Ada Shift'
                          : activeShift
                            ? 'Ganti Shift'
                            : 'Pilih Shift'}
                    </span>
                    <ChevronDownIcon rotated={shiftMenuOpen} />
                  </button>

                  {shiftMenuOpen && shifts.length > 0 && (
                    <div className={extStyles.shiftSwitcherMenu} role="listbox" aria-label="Daftar shift tersedia">
                      <span className={extStyles.shiftSwitcherMenuLabel}>Pilih Shift Aktif</span>
                      <div className={extStyles.shiftSwitcherList}>
                        {shifts.map((shift) => {
                          const isCurrent = shift.shift_status === 'Aktif';
                          return (
                            <button
                              key={shift.shift_id}
                              type="button"
                              role="option"
                              aria-selected={isCurrent}
                              className={`${extStyles.shiftOption} ${isCurrent ? extStyles.shiftOptionActive : ''}`}
                              onClick={() => void activateShift(shift)}
                            >
                              <div className={extStyles.shiftOptionBody}>
                                <div className={extStyles.shiftOptionTitleRow}>
                                  <strong>{shift.nama_shift}</strong>
                                  {isCurrent && <span className={extStyles.shiftOptionBadge}>Aktif</span>}
                                </div>
                                <small>
                                  {formatShiftDaysSummary(shift.hari ?? [])} · {timeValue(shift.start_shift)}–{timeValue(shift.end_shift)} WIB
                                </small>
                              </div>
                              {isCurrent && <CheckIcon />}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              </section>
            );
          })()}

          <BlueScrollArea className="staff-participants-table-wrap staff-participants-list-wrap staff-shift-table-wrap">
            <div className="staff-participants-hscroll">
              <table className="staff-participants-table staff-shift-table">
                <thead>
                  <tr>
                    <th>Nama shift</th>
                    <th>Hari &amp; jam</th>
                    <th>Lokasi</th>
                    <th>Status</th>
                    <th>Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  {loading ? (
                    <tr>
                      <td className="staff-participants-empty" colSpan={5}>Memuat shift...</td>
                    </tr>
                  ) : visible.length ? visible.map((shift) => (
                    <tr key={shift.shift_id} className={shift.shift_status === 'Aktif' ? 'staff-shift-row-active' : undefined}>
                      <td>
                        <strong>{shift.nama_shift}</strong>
                        <small>
                          Toleransi {formatLateToleranceLabel(shift.late_tolerance_minutes ?? 5, true)} · {shift.allow_checkout_outside_radius !== false ? 'Pulang luar kantor diizinkan' : 'Pulang wajib di kantor'}
                        </small>
                      </td>
                      <td>
                        <strong>{formatShiftDaysSummary(shift.hari ?? [])}</strong>
                        <small>{timeValue(shift.start_shift)} – {timeValue(shift.end_shift)} WIB</small>
                      </td>
                      <td className="staff-shift-address-cell">
                        <strong>{shift.alamat}</strong>
                        <small>Radius {Number(shift.radius_meters).toLocaleString('id-ID')} m</small>
                      </td>
                      <td>
                        <span className={`staff-placement-status staff-placement-status-${shift.shift_status === 'Aktif' ? 'active' : 'completed'}`}>
                          {shift.shift_status}
                        </span>
                      </td>
                      <td>
                        <div className="staff-participant-actions">
                          <button
                            type="button"
                            className="staff-action-icon-btn staff-action-detail-icon"
                            onClick={() => setDetailShift(shift)}
                            aria-label={`Detail shift ${shift.nama_shift}`}
                            title="Detail"
                          >
                            <img src={searchIcon} alt="" aria-hidden="true" className="staff-action-icon-svg" />
                          </button>
                          <button
                            type="button"
                            className="staff-action-icon-btn staff-action-edit-icon"
                            onClick={() => setEditShift(shift)}
                            aria-label={`Edit shift ${shift.nama_shift}`}
                            title="Edit"
                          >
                            <img src={editOrUpdateIcon} alt="" aria-hidden="true" className="staff-action-icon-svg" />
                          </button>
                          <button
                            type="button"
                            className="staff-action-icon-btn staff-action-delete-icon"
                            onClick={() => setPendingDelete(shift)}
                            aria-label={`Hapus shift ${shift.nama_shift}`}
                            title="Hapus"
                          >
                            <img src={deleteIcon} alt="" aria-hidden="true" className="staff-action-icon-svg" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  )) : (
                    <tr>
                      <td className="staff-participants-empty" colSpan={5}>
                        {shifts.length ? 'Shift tidak ditemukan.' : 'Belum ada shift terkelola.'}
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
          <div id="panel-lokasi" role="tabpanel" aria-labelledby="tab-lokasi" className={extStyles.panelContent}>
            <LokasiPresensiSection
              isCreateOpen={isLocationCreateOpen}
              onCloseCreate={() => setLocationCreateOpen(false)}
              onLocationsMutated={load}
              onFeedback={(message, variant) => setFeedback({ message, variant, resource: 'location' })}
            />
          </div>
        )}
      </div>

      {modal && <StaffScheduleLocationCreatePage locations={locations} onClose={() => setModal(null)} onSaved={saveCreate} />}
      {pendingDelete && (
        <div className={styles.deleteModalBackdrop} role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !deletingId) setPendingDelete(null); }}>
          <section className={styles.deleteModal} role="dialog" aria-modal="true" aria-labelledby="delete-shift-title" aria-describedby="delete-shift-description">
            <div className={styles.deleteModalIcon} aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M12 3 2.8 20h18.4L12 3Z" />
                <path d="M12 9v4m0 4h.01" />
              </svg>
            </div>
            <div className={styles.deleteModalContent}>
              <span className={styles.kicker}>KONFIRMASI TINDAKAN</span>
              <h2 id="delete-shift-title">Hapus shift?</h2>
              <p id="delete-shift-description">Shift <strong>{pendingDelete.nama_shift}</strong> akan dihapus dari jadwal dan lokasi terkelola.</p>
            </div>
            <div className={styles.deleteModalActions}>
              <button className={styles.deleteCancel} type="button" disabled={Boolean(deletingId)} onClick={() => setPendingDelete(null)}>Batal</button>
              <button className={styles.deleteConfirm} type="button" disabled={Boolean(deletingId)} onClick={() => void remove()}>
                {deletingId ? 'Menghapus...' : 'Hapus shift'}
              </button>
            </div>
          </section>
        </div>
      )}
      {detailShift && <StaffScheduleLocationDetailPage shift={detailShift} onClose={() => setDetailShift(null)} />}
      {editShift && <StaffScheduleLocationEditPage shift={editShift} locations={locations} onClose={() => setEditShift(null)} onSaved={saveEdit} />}
      {feedback && <LocationFeedback resource={feedback.resource} message={feedback.message} variant={feedback.variant} onClose={() => setFeedback(null)} />}
    </UsersPageShell>
  );
}
