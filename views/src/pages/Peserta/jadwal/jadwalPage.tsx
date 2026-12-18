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
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3" y="5" width="18" height="16" rx="2" />
      <line x1="16" y1="3" x2="16" y2="7" />
      <line x1="8" y1="3" x2="8" y2="7" />
      <line x1="3" y1="10" x2="21" y2="10" />
    </svg>
  );
}

function ClockIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="9" />
      <polyline points="12 7 12 12 15 14" />
    </svg>
  );
}

function LocationIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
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
  const schedulesScrollStyle = useTableMaxRowsStyle(
    schedulesTableRef,
    schedules.length,
    '--schedule-table-max-height',
    5,
    loading,
  );

  const statusPillClass = loading && !data
    ? styles.statusPillMuted
    : !activeShift
      ? styles.statusPillDanger
      : activeShift.is_open_today
        ? styles.statusPillOpen
        : styles.statusPillWarning;

  const statusPillText = loading && !data
    ? 'Memuat jadwal...'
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

        {loading && !data ? (
          <div className={styles.loadingShell} role="status" aria-live="polite" aria-busy="true">
            <div className={styles.loadingBanner}>
              <span className={styles.loadingSpinner} aria-hidden="true" />
              <div className={styles.loadingCopy}>
                <strong>Memuat jadwal prakerin...</strong>
                <span>Menyiapkan ketentuan shift aktif dan daftar seluruh jadwal Anda.</span>
              </div>
            </div>

            <div className={styles.metrics} aria-hidden="true">
              {[0, 1, 2].map((item) => (
                <div className={`${styles.metric} ${styles.skeletonMetric}`} key={item}>
                  <span className={`${styles.skeletonBox} ${styles.skeletonIcon}`} />
                  <div className={styles.skeletonMetricBody}>
                    <span className={`${styles.skeletonBox} ${styles.skeletonLineSm}`} />
                    <span className={`${styles.skeletonBox} ${styles.skeletonLineLg}`} />
                  </div>
                </div>
              ))}
            </div>

            <div className={styles.mainGrid} aria-hidden="true">
              <div className={styles.card}>
                <span className={`${styles.skeletonBox} ${styles.skeletonTitle}`} />
                <span className={`${styles.skeletonBox} ${styles.skeletonBlock}`} />
              </div>
              <div className={styles.card}>
                <span className={`${styles.skeletonBox} ${styles.skeletonTitle}`} />
                <span className={`${styles.skeletonBox} ${styles.skeletonBlock}`} />
              </div>
            </div>
          </div>
        ) : (
          <>
            {error && <p className={styles.errorNote} role="alert">{error}</p>}

            <section className={styles.metrics} aria-label="Ringkasan jadwal aktif">
              <article className={styles.metric}>
                <span className={`${styles.metricIcon} ${styles.tonePurple}`}>
                  <ClockIcon />
                </span>
                <div className={styles.metricBody}>
                  <span className={styles.metricLabel}>Jam shift aktif</span>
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
                  <span className={styles.metricLabel}>Hari operasional</span>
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
                  <span className={styles.metricLabel}>Toleransi &amp; radius</span>
                  <strong className={styles.metricValue}>
                    {activeShift ? `${formatToleranceDuration(activeShift.late_tolerance_minutes, true)} · ${activeShift.radius_meters} m` : '-'}
                  </strong>
                </div>
              </article>
            </section>

            <section className={styles.mainGrid}>
              <article className={styles.card} aria-label="Informasi shift aktif">
                <div className={styles.cardHeading}>
                  <h2 className={styles.cardTitle}>
                    {activeShift ? activeShift.nama_shift : 'Shift Aktif'}
                  </h2>
                  {activeShift && (
                    <span className={`${styles.activeBadge} ${activeShift.is_open_today ? styles.activeBadgeOpen : styles.activeBadgeClosed}`}>
                      {activeShift.is_open_today ? 'Beroperasi' : 'Libur'}
                    </span>
                  )}
                </div>

                {activeShift ? (
                  <div className={styles.detailBody}>
                    <div className={styles.detailSurface}>
                      <div className={`${styles.shiftStatusLine} ${activeShift.is_open_today ? styles.shiftStatusOpen : styles.shiftStatusClosed}`}>
                        <span className={styles.shiftStatusDot} aria-hidden="true" />
                        <span>
                          Hari ini {activeShift.today_day} ·{' '}
                          {activeShift.is_open_today
                            ? activeShift.check_in_open_time
                              ? `presensi masuk dibuka mulai ${activeShift.check_in_open_time.slice(0, 5)} WIB`
                              : 'sesi presensi dibuka sesuai jam shift'
                            : 'tidak ada sesi presensi terjadwal hari ini'}
                        </span>
                      </div>

                      <div className={styles.dayStripBlock}>
                        <span className={styles.detailLabel}>Hari berlaku · {formatShiftDays(activeShift.hari)}</span>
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
                    </div>

                    <dl className={styles.specGrid}>
                      <div className={styles.specCard}>
                        <dt>Dibuka masuk</dt>
                        <dd>{activeShift.check_in_open_time ? `${activeShift.check_in_open_time.slice(0, 5)} WIB` : '-'}</dd>
                      </div>
                      <div className={styles.specCard}>
                        <dt>Waktu shift</dt>
                        <dd>{activeShift.start_shift.slice(0, 5)} – {activeShift.end_shift.slice(0, 5)} WIB</dd>
                      </div>
                      <div className={styles.specCard}>
                        <dt>Toleransi telat</dt>
                        <dd>{formatToleranceDuration(activeShift.late_tolerance_minutes)}</dd>
                      </div>
                      <div className={styles.specCard}>
                        <dt>Aturan pulang</dt>
                        <dd>{activeShift.allow_checkout_outside_radius ? 'Luar kantor diizinkan' : 'Wajib di radius kantor'}</dd>
                      </div>
                      <div className={`${styles.specCard} ${styles.specCardFull}`}>
                        <dt>Lokasi &amp; radius kantor</dt>
                        <dd>{activeShift.alamat}</dd>
                        <span className={styles.specMeta}>Radius presensi {activeShift.radius_meters} meter</span>
                      </div>
                    </dl>
                  </div>
                ) : (
                  <div className={styles.emptyPanel}>
                    <strong>Shift aktif belum tersedia</strong>
                    <p>Staff Presensi belum menetapkan jadwal shift aktif untuk lokasi penempatan Anda.</p>
                  </div>
                )}
              </article>

              <article className={styles.card} aria-label="Daftar jadwal dan shift">
                <div className={styles.cardHeading}>
                  <h2 className={styles.cardTitle}>Semua Jadwal Shift</h2>
                  <span className={styles.countTag}>{summary.total} shift</span>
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
                      {schedules.length ? (
                        schedules.map((shift) => (
                          <tr key={shift.shift_id}>
                            <td>
                              <strong>{shift.nama_shift}</strong>
                              <small>
                                Toleransi {formatToleranceDuration(shift.late_tolerance_minutes, true)} · {shift.allow_checkout_outside_radius ? 'Pulang bebas' : 'Wajib di kantor'}
                              </small>
                            </td>
                            <td className={styles.timeCell}>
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
          </>
        )}
      </div>
    </UsersPageShell>
  );
}
