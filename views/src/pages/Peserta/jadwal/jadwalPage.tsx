import { useCallback, useEffect, useRef, useState } from 'react';
import UsersPageShell from '../../../components/usersPageShell';
import BlueScrollArea, { useTableMaxRowsStyle } from '../../../components/BlueScrollArea';
import styles from '../../../styles/JadwalPage.module.css';

type ShiftStatus = 'Aktif' | 'Non Aktif';

type ScheduleItem = {
  shift_id: string;
  nama_shift: string;
  check_in_open_time?: string;
  start_shift: string;
  end_shift: string;
  hari: string[];
  late_tolerance_minutes: number;
  allow_checkout_outside_radius: boolean;
  shift_status: ShiftStatus;
  location_id: string;
  alamat: string;
  radius_meters: string;
};

type ScheduleOverview = {
  activeShift: (ScheduleItem & { is_open_today: boolean; today_day: string }) | null;
  schedules: ScheduleItem[];
  summary: {
    total: number;
    active: number;
    inactive: number;
  };
  currentMonth: string;
};

const ALL_SIX_DAYS = ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'] as const;
const FIVE_WEEKDAYS = ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat'] as const;
const DAY_SHORT_LABELS: Record<(typeof ALL_SIX_DAYS)[number], string> = {
  Senin: 'Sen',
  Selasa: 'Sel',
  Rabu: 'Rab',
  Kamis: 'Kam',
  Jumat: 'Jum',
  Sabtu: 'Sab',
};

function formatShiftDays(days: string[]): string {
  if (days.length === ALL_SIX_DAYS.length && ALL_SIX_DAYS.every((d, idx) => days[idx] === d)) {
    return 'Senin – Sabtu';
  }
  if (days.length === FIVE_WEEKDAYS.length && FIVE_WEEKDAYS.every((d, idx) => days[idx] === d)) {
    return 'Senin – Jumat';
  }
  return days.length ? days.join(', ') : '-';
}

function formatMonthTitle(month: string): string {
  const date = new Date(`${month}-01T00:00:00+07:00`);
  if (Number.isNaN(date.getTime())) return month;
  return new Intl.DateTimeFormat('id-ID', { month: 'long', year: 'numeric', timeZone: 'Asia/Jakarta' }).format(date);
}

function currentJakartaMonth(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date()).slice(0, 7);
}

function formatToleranceDuration(totalMinutes: number, compact = false): string {
  const safeMinutes = Math.max(0, Math.floor(totalMinutes));
  const hours = Math.floor(safeMinutes / 60);
  const minutes = safeMinutes % 60;
  if (hours === 0) return `${minutes} ${compact ? 'mnt' : 'menit'}`;
  if (minutes === 0) return `${hours} jam`;
  return `${hours} jam ${minutes} ${compact ? 'mnt' : 'menit'}`;
}

function CalendarIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3" y="5" width="18" height="16" rx="2" />
      <line x1="16" y1="3" x2="16" y2="7" />
      <line x1="8" y1="3" x2="8" y2="7" />
      <line x1="3" y1="10" x2="21" y2="10" />
    </svg>
  );
}

function ClockIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="9" />
      <polyline points="12 7 12 12 15 14" />
    </svg>
  );
}

function LocationIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 21s-6-5.2-6-10a6 6 0 1 1 12 0c0 4.8-6 10-6 10Z" />
      <circle cx="12" cy="11" r="2.3" />
    </svg>
  );
}

export default function PesertaJadwalPage() {
  const [data, setData] = useState<ScheduleOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const schedulesTableRef = useRef<HTMLTableElement>(null);

  const loadSchedules = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const response = await fetch('/api/peserta/schedules', { credentials: 'include', cache: 'no-store' });
      const json = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(typeof json.message === 'string' ? json.message : 'Data jadwal prakerin gagal dimuat.');
      }
      setData(json as ScheduleOverview);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Data jadwal prakerin gagal dimuat.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSchedules();
  }, [loadSchedules]);

  const activeShift = data?.activeShift ?? null;
  const schedules = data?.schedules ?? [];
  const summary = data?.summary ?? { total: 0, active: 0, inactive: 0 };
  const displayMonth = data?.currentMonth ?? currentJakartaMonth();
  const schedulesScrollStyle = useTableMaxRowsStyle(
    schedulesTableRef,
    schedules.length,
    '--schedule-table-max-height',
    5,
    loading,
  );

  const statusPillClass = !activeShift
    ? styles.statusPillDanger
    : activeShift.is_open_today
      ? styles.statusPillOpen
      : styles.statusPillWarning;

  const statusPillText = loading
    ? 'Memuat status jadwal...'
    : !activeShift
      ? 'Belum Ada Shift Aktif'
      : activeShift.is_open_today
        ? `Berlaku Hari Ini (${activeShift.today_day})`
        : `Libur Hari Ini (${activeShift.today_day})`;

  return (
    <UsersPageShell
      role="peserta"
      eyebrow="PESERTA"
      title="Jadwal Prakerin"
      description="Informasi shift aktif, toleransi keterlambatan, dan lokasi presensi."
    >
      <div className={styles.page}>
        <section className={styles.intro}>
          <div className={styles.introCopy}>
            <h1 className={styles.introTitle}>Jadwal Prakerin</h1>
          </div>
          <span className={`${styles.statusPill} ${statusPillClass}`}>{statusPillText}</span>
        </section>

        {error && <p className={styles.errorNote} role="alert">{error}</p>}

        <section className={styles.metrics} aria-label="Ringkasan jadwal aktif">
          <article className={styles.metric}>
            <span className={`${styles.metricIcon} ${styles.tonePurple}`}>
              <ClockIcon />
            </span>
            <div className={styles.metricBody}>
              <span className={styles.metricLabel}>Jam Shift Aktif</span>
              <strong className={styles.metricValue}>
                {activeShift ? `${activeShift.start_shift.slice(0, 5)} – ${activeShift.end_shift.slice(0, 5)} WIB` : '-'}
              </strong>
            </div>
          </article>

          <article className={styles.metric}>
            <span className={`${styles.metricIcon} ${styles.toneTeal}`}>
              <CalendarIcon />
            </span>
            <div className={styles.metricBody}>
              <span className={styles.metricLabel}>Hari Operasional</span>
              <strong className={styles.metricValue}>
                {activeShift ? formatShiftDays(activeShift.hari) : '-'}
              </strong>
            </div>
          </article>

          <article className={styles.metric}>
            <span className={`${styles.metricIcon} ${styles.toneGold}`}>
              <LocationIcon />
            </span>
            <div className={styles.metricBody}>
              <span className={styles.metricLabel}>Toleransi &amp; Radius</span>
              <strong className={styles.metricValue}>
                {activeShift ? `${formatToleranceDuration(activeShift.late_tolerance_minutes, true)} · ${activeShift.radius_meters} m` : '-'}
              </strong>
            </div>
          </article>
        </section>

        <section className={styles.mainGrid}>
          <article className={styles.card} aria-label="Informasi shift aktif">
            <div className={styles.cardHeading}>
              <div>
                <span className={styles.kicker}>KETENTUAN AKTIF</span>
                <h2>{activeShift ? activeShift.nama_shift : loading ? 'Memuat shift aktif...' : 'Belum ada shift aktif'}</h2>
              </div>
              {activeShift && (
                <span className={`${styles.activeBadge} ${activeShift.is_open_today ? styles.activeBadgeOpen : styles.activeBadgeClosed}`}>
                  {activeShift.is_open_today ? 'Beroperasi' : 'Libur'}
                </span>
              )}
            </div>

            {activeShift ? (
              <div className={styles.detailBody}>
                <div className={`${styles.shiftBanner} ${activeShift.is_open_today ? styles.shiftBannerActive : styles.shiftBannerWarn}`}>
                  <span className={styles.infoBadge} aria-hidden="true">i</span>
                  <div className={styles.shiftBannerText}>
                    <strong>Presensi mengikuti {activeShift.nama_shift}</strong>
                    <span>
                      Hari ini {activeShift.today_day} — {activeShift.is_open_today
                        ? activeShift.check_in_open_time
                          ? `presensi masuk dibuka mulai pukul ${activeShift.check_in_open_time.slice(0, 5)} WIB.`
                          : 'sesi presensi dibuka sesuai jam shift.'
                        : 'tidak ada sesi presensi terjadwal hari ini.'}
                    </span>
                  </div>
                </div>

                <div className={styles.dayStripBlock}>
                  <span className={styles.detailLabel}>Hari Berlaku ({formatShiftDays(activeShift.hari)})</span>
                  <div className={styles.dayStrip} role="list" aria-label="Hari operasional shift aktif">
                    {ALL_SIX_DAYS.map((day) => {
                      const isOperating = activeShift.hari.includes(day);
                      const isTodayOperating = isOperating && activeShift.today_day === day;
                      return (
                        <span
                          key={day}
                          role="listitem"
                          className={[
                            styles.dayChip,
                            isOperating ? styles.dayChipActive : styles.dayChipInactive,
                            isTodayOperating ? styles.dayChipToday : '',
                          ].filter(Boolean).join(' ')}
                        >
                          {DAY_SHORT_LABELS[day]}
                        </span>
                      );
                    })}
                  </div>
                </div>

                <dl className={styles.specList}>
                  <div className={styles.specItem}>
                    <dt>Jam Presensi Dibuka</dt>
                    <dd>{activeShift.check_in_open_time ? `${activeShift.check_in_open_time.slice(0, 5)} WIB` : '-'}</dd>
                  </div>
                  <div className={styles.specItem}>
                    <dt>Waktu Shift</dt>
                    <dd>{activeShift.start_shift.slice(0, 5)} – {activeShift.end_shift.slice(0, 5)} WIB</dd>
                  </div>
                  <div className={styles.specItem}>
                    <dt>Toleransi Telat</dt>
                    <dd>{formatToleranceDuration(activeShift.late_tolerance_minutes)}</dd>
                  </div>
                  <div className={styles.specItem}>
                    <dt>Aturan Pulang</dt>
                    <dd>{activeShift.allow_checkout_outside_radius ? 'Pulang di luar kantor diizinkan' : 'Wajib di dalam radius kantor'}</dd>
                  </div>
                  <div className={styles.specItem}>
                    <dt>Lokasi &amp; Radius Kantor</dt>
                    <dd>
                      <span>{activeShift.alamat}</span>
                    </dd>
                  </div>
                </dl>
              </div>
            ) : !loading ? (
              <div className={styles.emptyPanel}>
                <strong>Shift aktif belum tersedia</strong>
                <p>Staff Presensi belum menetapkan jadwal shift aktif untuk lokasi penempatan Anda.</p>
              </div>
            ) : (
              <div className={styles.emptyPanel}>
                <strong>Memuat rincian jadwal...</strong>
              </div>
            )}
          </article>

          <article className={styles.card} aria-label="Daftar jadwal dan shift">
            <div className={styles.cardHeading}>
              <div>
                <span className={styles.kicker}>DAFTAR SHIFT</span>
                <h2>Semua jadwal shift</h2>
              </div>
              <div className={styles.tableMeta}>
                <span className={styles.monthTag}>
                  <CalendarIcon />
                  <span>{formatMonthTitle(displayMonth)}</span>
                </span>
                <span className={styles.countTag}>{summary.total} shift</span>
              </div>
            </div>

            <BlueScrollArea className={styles.tableWrap} style={schedulesScrollStyle}>
              <table ref={schedulesTableRef} className={styles.table}>
                  <thead>
                    <tr>
                      <th>Nama Shift</th>
                      <th>Hari &amp; Jam</th>
                      <th>Lokasi</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {loading ? (
                      <tr>
                        <td colSpan={4} className={styles.emptyCell}>Memuat daftar jadwal shift...</td>
                      </tr>
                    ) : schedules.length ? (
                      schedules.map((shift) => (
                        <tr key={shift.shift_id}>
                          <td>
                            <strong>{shift.nama_shift}</strong>
                            <small>
                              Toleransi {formatToleranceDuration(shift.late_tolerance_minutes, true)} · {shift.allow_checkout_outside_radius ? 'Pulang bebas' : 'Wajib di kantor'}
                            </small>
                          </td>
                          <td>
                            <strong>{formatShiftDays(shift.hari)}</strong>
                            <small>
                              {shift.check_in_open_time ? `Dibuka ${shift.check_in_open_time.slice(0, 5)} · ` : ''}
                              {shift.start_shift.slice(0, 5)} – {shift.end_shift.slice(0, 5)} WIB
                            </small>
                          </td>
                          <td>
                            <strong className={styles.addressPrimary} title={shift.alamat}>{shift.alamat}</strong>
                            <small>Radius {shift.radius_meters} m</small>
                          </td>
                          <td>
                            <span className={`${styles.statusText} ${shift.shift_status === 'Aktif' ? styles.statusActive : styles.statusInactive}`}>
                              {shift.shift_status}
                            </span>
                          </td>
                        </tr>
                      ))
                    ) : (
                      <tr>
                        <td colSpan={4} className={styles.emptyCell}>Belum ada jadwal shift yang terdaftar.</td>
                      </tr>
                    )}
                  </tbody>
                </table>
            </BlueScrollArea>
          </article>
        </section>
      </div>
    </UsersPageShell>
  );
}
