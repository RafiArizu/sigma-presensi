import { useEffect, type ReactNode } from 'react';
import BlueScrollArea from '../../../components/BlueScrollArea';
import { formatLateToleranceLabel, formatShiftDaysSummary, type ShiftDay } from './jadwalLokasiCreatePage';
import '../../../styles/AdminDashboard.css';

export type ManagedShiftDetail = {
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

type DetailProps = {
  shift: ManagedShiftDetail;
  onClose: () => void;
};

type DetailIconType = 'status' | 'calendar' | 'clock' | 'location' | 'radius' | 'checkout';

function DetailIcon({ type }: { type: DetailIconType }) {
  const paths: Record<DetailIconType, ReactNode> = {
    status: (
      <>
        <circle cx="12" cy="12" r="8.5" />
        <path d="m8.8 12.2 2.2 2.2 4.4-4.6" />
      </>
    ),
    calendar: (
      <>
        <rect x="4" y="5" width="16" height="15" rx="2" />
        <path d="M8 3v4m8-4v4M4 10h16" />
      </>
    ),
    clock: (
      <>
        <circle cx="12" cy="12" r="8.5" />
        <path d="M12 7.5v4.8l3.2 1.8" />
      </>
    ),
    location: (
      <>
        <path d="M12 21s6.5-5.6 6.5-11.2a6.5 6.5 0 1 0-13 0C5.5 15.4 12 21 12 21Z" />
        <circle cx="12" cy="9.8" r="2.2" />
      </>
    ),
    radius: (
      <>
        <circle cx="12" cy="12" r="8.5" />
        <circle cx="12" cy="12" r="4" />
        <circle cx="12" cy="12" r="1" />
      </>
    ),
    checkout: (
      <>
        <path d="M14 5h4.5A1.5 1.5 0 0 1 20 6.5v11a1.5 1.5 0 0 1-1.5 1.5H14" />
        <path d="M4 12h11m0 0-3.5-3.5M15 12l-3.5 3.5" />
      </>
    ),
  };

  return (
    <svg
      className="staff-participant-detail-icon-svg"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {paths[type]}
    </svg>
  );
}

function ShiftProfileIcon() {
  return (
    <svg
      className="dashboard-icon"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect x="4" y="5" width="16" height="15" rx="2" />
      <path d="M8 3v4m8-4v4M4 10h16" />
      <path d="M12 13v2.6l1.8 1.1" />
    </svg>
  );
}

function formatTime(value: string): string {
  return value ? `${value.slice(0, 5)} WIB` : '-';
}

export default function StaffScheduleLocationDetailPage({ shift, onClose }: DetailProps) {
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const toleranceMinutes =
    shift.late_tolerance_hours !== undefined || shift.late_tolerance_minute !== undefined
      ? (shift.late_tolerance_hours ?? 0) * 60 + (shift.late_tolerance_minute ?? 0)
      : (shift.late_tolerance_minutes ?? 5);
  const allowOutsideCheckout = shift.allow_checkout_outside_radius !== false;
  const daysSummary = `${formatShiftDaysSummary(shift.hari ?? [])} (${(shift.hari ?? []).length} hari)`;

  const detailItems: Array<{ label: string; value: string; icon: DetailIconType }> = [
    { label: 'Status shift', value: shift.shift_status, icon: 'status' },
    { label: 'Hari berlaku', value: daysSummary, icon: 'calendar' },
    { label: 'Toleransi telat', value: formatLateToleranceLabel(toleranceMinutes), icon: 'clock' },
    {
      label: 'Pulang luar kantor',
      value: allowOutsideCheckout ? 'Diizinkan' : 'Wajib di area kantor',
      icon: 'checkout',
    },
    { label: 'Lokasi presensi', value: shift.alamat, icon: 'location' },
    { label: 'Radius lokasi', value: `${Number(shift.radius_meters).toLocaleString('id-ID')} meter`, icon: 'radius' },
    { label: 'Jam presensi dibuka', value: formatTime(shift.check_in_open_time ?? shift.start_shift), icon: 'clock' },
    { label: 'Jam masuk', value: formatTime(shift.start_shift), icon: 'calendar' },
    { label: 'Jam pulang', value: formatTime(shift.end_shift), icon: 'calendar' },
  ];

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
          className="user-create-modal"
          role="dialog"
          aria-modal="true"
          aria-labelledby="shift-detail-modal-title"
        >
          <div className="staff-participant-modal-heading">
            <div>
              <span className="admin-kicker">DETAIL SHIFT</span>
              <h2 id="shift-detail-modal-title">{shift.nama_shift}</h2>
            </div>
            <button type="button" onClick={onClose} aria-label="Tutup">×</button>
          </div>

          <div className="staff-participant-detail-profile">
            <span className="staff-participant-profile-icon">
              <ShiftProfileIcon />
            </span>
            <div>
              <span>Profil shift</span>
              <strong>{shift.nama_shift}</strong>
            </div>
          </div>

          <aside className="staff-participant-note staff-participant-password-note" role="note">
            <span className="staff-participant-note-mark" aria-hidden="true">!</span>
            <p>
              {shift.shift_status === 'Aktif' ? (
                <>
                  Status shift : <strong>Aktif</strong> — menjadi acuan utama jadwal &amp; lokasi presensi peserta
                </>
              ) : (
                <>
                  Status shift : <strong>Non Aktif</strong> — tersimpan sebagai cadangan dan tidak aktif dipakai sistem
                </>
              )}
            </p>
          </aside>

          <div className="staff-participant-detail-grid">
            {detailItems.map((item) => (
              <span className="staff-participant-detail-item" key={item.label}>
                <div>
                  <small>{item.label}</small>
                  <strong>{item.value}</strong>
                </div>
                <DetailIcon type={item.icon} />
              </span>
            ))}
          </div>
        </section>
      </BlueScrollArea>
    </div>
  );
}
