import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import UsersPageShell from '../../../components/usersPageShell';
import BlueScrollArea from '../../../components/BlueScrollArea';
import SearchInput from '../../../components/SearchInput';
import SelectDropdown, { type SelectDropdownOption } from '../../../components/SelectDropdown';
import '../../../styles/AppShell.css';
import LocationFeedback from '../../../components/LocationFeedback';
import { useModalGsap } from '../../../utils/useModalGsap';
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

function timeValue(value: string) { return value.slice(0, 5); }
const DAY_FILTER_OPTIONS: SelectDropdownOption<'Semua' | ShiftDay>[] = [
  { value: 'Semua', label: 'Semua hari' },
  { value: 'Senin', label: 'Senin' },
  { value: 'Selasa', label: 'Selasa' },
  { value: 'Rabu', label: 'Rabu' },
  { value: 'Kamis', label: 'Kamis' },
  { value: 'Jumat', label: 'Jumat' },
  { value: 'Sabtu', label: 'Sabtu' },
];
const SHIFT_STATUS_FILTER_OPTIONS: SelectDropdownOption<'Semua' | 'Aktif' | 'Non Aktif'>[] = [
  { value: 'Semua', label: 'Semua status' },
  { value: 'Aktif', label: 'Aktif' },
  { value: 'Non Aktif', label: 'Non Aktif' },
];
async function readResponse(response: Response) {
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(typeof data.message === 'string' ? data.message : 'Permintaan gagal diproses');
  return data as { schedules?: Shift[]; locations?: Location[]; locationMetrics?: LocationMetrics; activeShift?: ActiveShift | null };
}

const SCHEDULE_ANIMATION_DURATION = 0.52;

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
  const shiftMenuRef = useRef<HTMLDivElement>(null);
  const [pageRootNode, setPageRootNode] = useState<HTMLDivElement | null>(null);
  const pageRootRef = useRef<HTMLDivElement | null>(null);
  const setPageRootRef = useCallback((node: HTMLDivElement | null) => {
    pageRootRef.current = node;
    setPageRootNode(node);
  }, []);
  const shiftPanelRef = useRef<HTMLDivElement | null>(null);
  const previousTabRef = useRef<'shift' | 'lokasi'>('shift');
  const previousActiveShiftIdRef = useRef<string | null | undefined>(undefined);
  const hasPlayedEntranceRef = useRef(false);
  const deleteBackdropRef = useRef<HTMLDivElement | null>(null);
  const deleteDialogRef = useRef<HTMLElement | null>(null);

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

  useModalGsap({
    active: Boolean(pendingDelete),
    backdropRef: deleteBackdropRef,
    dialogRef: deleteDialogRef,
    dialogDuration: 0.3,
    backdropDuration: 0.2,
    animateItems: false,
  });

  // GSAP Quiet Hierarchical Cascade: waits for UsersPageShell to mount pageRootNode (StrictMode-safe)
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
      const cardEl = pageRootNode.querySelector<HTMLElement>('[data-gsap-shift-card]');
      const filtersEl = pageRootNode.querySelector<HTMLElement>('[data-gsap-shift-filters]');

      const tl = gsap.timeline({
        defaults: { duration: SCHEDULE_ANIMATION_DURATION, ease: 'power3.out', overwrite: 'auto' },
        onComplete: () => {
          hasPlayedEntranceRef.current = true;
        },
      });

      if (heroEl) tl.fromTo(heroEl, { opacity: 0, y: 10 }, { opacity: 1, y: 0, clearProps: 'transform,opacity' }, 0);
      if (actionRowEl) tl.fromTo(actionRowEl, { opacity: 0, y: 10 }, { opacity: 1, y: 0, clearProps: 'transform,opacity' }, 0.05);
      if (metricEls.length > 0) tl.fromTo(metricEls, { opacity: 0, y: 14 }, { opacity: 1, y: 0, stagger: 0.06, clearProps: 'transform,opacity' }, 0.1);
      if (cardEl) tl.fromTo(cardEl, { opacity: 0, y: 16 }, { opacity: 1, y: 0, clearProps: 'transform,opacity' }, 0.16);
      if (filtersEl) tl.fromTo(filtersEl, { opacity: 0, y: 8 }, { opacity: 1, y: 0, clearProps: 'transform,opacity' }, 0.22);
    }, pageRootNode);

    return () => ctx.revert();
  }, [pageRootNode]);

  // GSAP subtle KPI refresh and Shift panel entrance when switching tabs
  useLayoutEffect(() => {
    const prevTab = previousTabRef.current;
    previousTabRef.current = activeTab;
    if (prevTab === activeTab) return undefined;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;

    const root = pageRootRef.current;
    const panel = shiftPanelRef.current;

    const ctx = gsap.context(() => {
      if (root) {
        const metricEls = root.querySelectorAll<HTMLElement>('[data-gsap-metric]');
        if (metricEls.length > 0) {
          gsap.fromTo(metricEls, { opacity: 0, y: 8 }, { opacity: 1, y: 0, duration: 0.3, stagger: 0.04, ease: 'power2.out', overwrite: 'auto', clearProps: 'transform,opacity' });
        }
      }

      if (prevTab === 'lokasi' && activeTab === 'shift' && panel) {
        const cardEl = panel.querySelector<HTMLElement>('[data-gsap-shift-card]');
        const filtersEl = panel.querySelector<HTMLElement>('[data-gsap-shift-filters]');
        const tl = gsap.timeline({ defaults: { duration: 0.42, ease: 'power3.out', overwrite: 'auto' } });
        if (cardEl) tl.fromTo(cardEl, { opacity: 0, y: 14 }, { opacity: 1, y: 0, clearProps: 'transform,opacity' }, 0);
        if (filtersEl) tl.fromTo(filtersEl, { opacity: 0, y: 8 }, { opacity: 1, y: 0, clearProps: 'transform,opacity' }, 0.06);
      }
    }, root ?? undefined);

    return () => ctx.revert();
  }, [activeTab]);

  // GSAP entrance for Shift Aktif banner & Daftar Shift table after data loads or returning to Shift tab
  useLayoutEffect(() => {
    if (!pageRootNode || loading || activeTab !== 'shift') return undefined;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;

    const panel = shiftPanelRef.current ?? pageRootNode;
    const tableWrapEl = panel.querySelector<HTMLElement>('[data-gsap-shift-table]');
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
      const activeBannerEl = panel.querySelector<HTMLElement>('[data-gsap-active-shift]');
      const rowEls = Array.from(panel.querySelectorAll<HTMLElement>('[data-gsap-shift-row]')).slice(0, 8);

      const tl = gsap.timeline({
        defaults: { ease: 'power3.out', overwrite: 'auto' },
        onComplete: restoreOverflow,
      });

      if (activeBannerEl) {
        tl.fromTo(
          activeBannerEl,
          { opacity: 0, y: 10 },
          { opacity: 1, y: 0, duration: 0.38, clearProps: 'transform,opacity' },
          0,
        );
      }

      if (tableWrapEl) {
        tl.fromTo(
          tableWrapEl,
          { opacity: 0, y: 10 },
          { opacity: 1, y: 0, duration: 0.4, clearProps: 'transform,opacity' },
          0.06,
        );
      }

      if (rowEls.length > 0) {
        tl.fromTo(
          rowEls,
          { opacity: 0, y: 6 },
          { opacity: 1, y: 0, duration: 0.36, stagger: 0.035, clearProps: 'transform,opacity' },
          0.12,
        );
      }
    }, panel);

    return () => {
      restoreOverflow();
      ctx.revert();
    };
  }, [pageRootNode, loading, activeTab]);

  // GSAP subtle refresh on Shift Aktif banner when user switches active shift via Ganti Shift
  useLayoutEffect(() => {
    const nextShiftId = activeShift?.shift_id ?? null;
    if (loading || activeTab !== 'shift') {
      previousActiveShiftIdRef.current = loading ? undefined : nextShiftId;
      return undefined;
    }

    const prevShiftId = previousActiveShiftIdRef.current;
    previousActiveShiftIdRef.current = nextShiftId;
    if (prevShiftId === undefined || prevShiftId === nextShiftId) return undefined;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;

    const panel = shiftPanelRef.current;
    const activeBannerEl = panel?.querySelector<HTMLElement>('[data-gsap-active-shift]');
    if (!activeBannerEl) return undefined;

    const ctx = gsap.context(() => {
      gsap.fromTo(
        activeBannerEl,
        { opacity: 0.6, y: 4 },
        { opacity: 1, y: 0, duration: 0.28, ease: 'power2.out', overwrite: 'auto', clearProps: 'transform,opacity' },
      );
    }, activeBannerEl);

    return () => ctx.revert();
  }, [activeShift?.shift_id, loading, activeTab]);

  // GSAP pop animation for Ganti Shift dropdown menu
  useLayoutEffect(() => {
    if (!shiftMenuOpen) return undefined;
    const menu = shiftMenuRef.current;
    if (!menu || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;

    const ctx = gsap.context(() => {
      gsap.fromTo(
        menu,
        { opacity: 0, y: -6, scale: 0.98 },
        { opacity: 1, y: 0, scale: 1, duration: 0.2, ease: 'power2.out', overwrite: 'auto', clearProps: 'transform,opacity' },
      );
    }, menu);

    return () => ctx.revert();
  }, [shiftMenuOpen]);

  return (
    <UsersPageShell role="staff_presensi" eyebrow="STAFF PRESENSI" title="Jadwal dan Lokasi" description="Kelola shift presensi dan lokasi pemeriksaan peserta.">
      <div ref={setPageRootRef} className="staff-participants-page">
        <section className="staff-participants-hero-row" data-gsap-hero>
          <h1>Jadwal dan Lokasi</h1>
        </section>

        <div className="staff-participants-action-row" data-gsap-action-row>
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

          <button className={`${styles.primaryButton} staff-participants-primary-btn`} type="button" onClick={openCreate}>
            <span aria-hidden="true">+</span>{activeTab === 'lokasi' ? 'Tambah Lokasi' : 'Tambah Shift'}
          </button>
        </div>

        <section className="staff-participants-metrics" aria-label={isShiftTab ? 'Ringkasan shift' : 'Ringkasan lokasi'}>
          <article data-gsap-metric>
            <span className="staff-participants-icon">{isShiftTab ? <ShiftCalendarIcon /> : <MapIcon />}</span>
            <div>
              <span>{isShiftTab ? 'Total Shift' : 'Total Lokasi'}</span>
              <strong>{isShiftTab ? shifts.length : locationMetrics.total}</strong>
            </div>
          </article>
          <article data-gsap-metric>
            <span className="staff-participants-icon staff-participants-icon-active">
              {isShiftTab ? <ShiftClockIcon /> : <LocationPinIcon />}
            </span>
            <div>
              <span>{isShiftTab ? 'Shift Aktif' : 'Lokasi Aktif'}</span>
              <strong>{isShiftTab ? activeShiftCount : locationMetrics.active}</strong>
            </div>
          </article>
          <article data-gsap-metric>
            <span className="staff-participants-icon staff-participants-icon-muted">
              {isShiftTab ? <ShiftClockIcon /> : <LocationPinIcon />}
            </span>
            <div>
              <span>{isShiftTab ? 'Shift Non Aktif' : 'Lokasi Non Aktif'}</span>
              <strong>{isShiftTab ? inactiveShiftCount : locationMetrics.inactive}</strong>
            </div>
          </article>
        </section>

        {activeTab === 'shift' ? (
          <div ref={shiftPanelRef} id="panel-shift" role="tabpanel" aria-labelledby="tab-shift" className={extStyles.panelContent}>
            {error && <p className="dashboard-stats-note" role="alert">{error}</p>}

            <section className="staff-participants-card" data-gsap-shift-card>
              <div className="staff-participants-toolbar">
                <h2>Daftar Shift</h2>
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
                        ? 'Non Aktif'
                        : activeShift.is_open_today
                          ? `Buka · ${activeShift.today_day}`
                          : `Tutup · ${activeShift.today_day}`}
                    </span>
                  )}
                  <span className="staff-dashboard-count"><ShiftCalendarIcon /> {visible.length}</span>
                </div>
              </div>

              <div className={`staff-monitor-toolbar ${extStyles.shiftFilterToolbar}`} role="search" aria-label="Filter data shift" data-gsap-shift-filters>
                <SearchInput
                  ariaLabel="Cari nama shift, hari, atau lokasi"
                  className={`staff-monitor-search-input ${extStyles.shiftFilterSearch}`}
                  value={filter}
                  onChange={setFilter}
                  placeholder="Cari nama shift, hari, atau lokasi..."
                  size="sm"
                />
                <div className={extStyles.shiftFilterRow}>
                  <SelectDropdown
                    ariaLabel="Filter hari berlaku"
                    className={`staff-monitor-status-filter ${extStyles.shiftFilterSelect}`}
                    value={dayFilter}
                    options={DAY_FILTER_OPTIONS}
                    onChange={setDayFilter}
                    size="sm"
                  />
                  <SelectDropdown
                    ariaLabel="Filter status shift"
                    className={`staff-monitor-status-filter ${extStyles.shiftFilterSelect}`}
                    value={statusFilter}
                    options={SHIFT_STATUS_FILTER_OPTIONS}
                    onChange={setStatusFilter}
                    size="sm"
                  />
                </div>
              </div>

          {!loading && (() => {
            const bannerDescription = activeShift
              ? `${formatShiftDaysSummary(activeShift.hari)} · ${timeValue(activeShift.start_shift)}–${timeValue(activeShift.end_shift)} WIB`
              : 'Aktifkan 1 shift agar jadwal & lokasi presensi peserta berjalan.';

            return (
              <section
                className={`${extStyles.systemBanner} ${extStyles.systemBannerEmbedded} ${activeShift ? extStyles.systemBannerActive : extStyles.systemBannerInactive}`}
                aria-label="Informasi shift aktif"
                data-gsap-active-shift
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
                    <span>{bannerDescription}</span>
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
                    <div ref={shiftMenuRef} className={extStyles.shiftSwitcherMenu} role="listbox" aria-label="Daftar shift tersedia">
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
            <div className="staff-participants-hscroll" data-gsap-shift-table>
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
                    <tr key={shift.shift_id} className={shift.shift_status === 'Aktif' ? 'staff-shift-row-active' : undefined} data-gsap-shift-row>
                      <td>
                        <strong>{shift.nama_shift}</strong>
                        <small>
                          Toleransi {formatLateToleranceLabel(shift.late_tolerance_minutes ?? 5, true)} · Luar kantor: {shift.allow_checkout_outside_radius !== false ? 'Ya' : 'Tidak'}
                        </small>
                      </td>
                      <td>
                        <strong>{formatShiftDaysSummary(shift.hari ?? [])}</strong>
                        <small>{timeValue(shift.start_shift)} – {timeValue(shift.end_shift)} WIB</small>
                      </td>
                      <td className="staff-shift-address-cell">
                        <strong title={shift.alamat}>{shift.alamat}</strong>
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
        <div ref={deleteBackdropRef} className={styles.deleteModalBackdrop} role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !deletingId) setPendingDelete(null); }}>
          <section ref={deleteDialogRef} className={styles.deleteModal} role="dialog" aria-modal="true" aria-labelledby="delete-shift-title" aria-describedby="delete-shift-description">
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
