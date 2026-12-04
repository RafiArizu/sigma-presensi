import { useCallback, useEffect, useState } from 'react';
import UsersPageShell from '../../Admin/users/usersPageShell';
import BlueScrollArea from '../../../components/BlueScrollArea';
import styles from '../../../styles/JadwalPage.module.css';

type ShiftStatus = 'Aktif' | 'Non Aktif';

type ScheduleItem = {
  shift_id: string;
  nama_shift: string;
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

const ALL_SIX_DAYS = ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
const FIVE_WEEKDAYS = ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat'];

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

export default function PesertaJadwalPage() {
  const [data, setData] = useState<ScheduleOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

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

  return (
    <UsersPageShell
      role="peserta"
      eyebrow="PESERTA"
      title="Jadwal Prakerin"
      description="Informasi shift aktif, toleransi keterlambatan, dan lokasi presensi."
    >
      <div className={styles.page}>
        <section className={styles.intro}>
          <h1 className={styles.introTitle}>Jadwal Prakerin</h1>
        </section>

        {error && <p className={styles.errorNote} role="alert">{error}</p>}

        <section className={styles.metrics} aria-label="Ringkasan shift prakerin">
          <article className={styles.metric}>
            <span className={`${styles.metricIcon} ${styles.tonePurple}`}>
              <CalendarIcon />
            </span>
            <div className={styles.metricBody}>
              <span className={styles.metricLabel}>Total Shift</span>
              <strong className={styles.metricValue}>{summary.total}</strong>
            </div>
          </article>

          <article className={styles.metric}>
            <span className={`${styles.metricIcon} ${styles.toneTeal}`}>
              <ClockIcon />
            </span>
            <div className={styles.metricBody}>
              <span className={styles.metricLabel}>Shift Aktif</span>
              <strong className={styles.metricValue}>{summary.active}</strong>
            </div>
          </article>

          <article className={styles.metric}>
            <span className={`${styles.metricIcon} ${styles.toneMuted}`}>
              <ClockIcon />
            </span>
            <div className={styles.metricBody}>
              <span className={styles.metricLabel}>Shift Non Aktif</span>
              <strong className={styles.metricValue}>{summary.inactive}</strong>
            </div>
          </article>
        </section>

        <section className={styles.activeShiftCard} aria-label="Informasi shift aktif">
          <div className={styles.activeShiftHeader}>
            <span className={styles.infoBadge} aria-hidden="true">i</span>
            <h2 className={styles.activeShiftTitle}>
              {activeShift ? `Shift aktif : ${activeShift.nama_shift}` : loading ? 'Memuat informasi shift...' : 'Belum ada shift aktif'}
            </h2>
          </div>

          {activeShift ? (
            <div className={styles.activeShiftSpecs}>
              <p className={styles.specRow}>
                Jadwal : <strong>{formatShiftDays(activeShift.hari)}</strong>
              </p>
              <p className={styles.specRow}>
                Waktu Shift : <strong>{activeShift.start_shift.slice(0, 5)}–{activeShift.end_shift.slice(0, 5)} WIB</strong>
              </p>
              <p className={styles.specRow}>
                Toleransi telat : <strong>{activeShift.late_tolerance_minutes} menit</strong>
              </p>
              <p className={styles.specRow}>
                Lokasi : <strong>{activeShift.alamat}</strong>
              </p>
            </div>
          ) : !loading ? (
            <p className={styles.activeShiftEmpty}>
              Staff Presensi belum menetapkan jadwal shift aktif untuk lokasi penempatan Anda.
            </p>
          ) : null}
        </section>

        <section className={styles.card} aria-label="Daftar jadwal dan shift">
          <div className={styles.cardHeading}>
            <div>
              <span className={styles.kicker}>DAFTAR SHIFT</span>
              <h2>Daftar Jadwal dan Shift</h2>
            </div>
            <span className={styles.monthTag}>
              <CalendarIcon />
              <span>{formatMonthTitle(displayMonth)}</span>
            </span>
          </div>

          <BlueScrollArea className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>Nama Shift</th>
                  <th>Hari dan Jam</th>
                  <th>Lokasi Masuk</th>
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
                      </td>
                      <td>
                        <strong>{formatShiftDays(shift.hari)}</strong>
                        <small>{shift.start_shift.slice(0, 5)} – {shift.end_shift.slice(0, 5)} WIB</small>
                      </td>
                      <td>
                        <strong>Di Kantor</strong>
                        <small className={styles.addressSub} title={shift.alamat}>{shift.alamat}</small>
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
        </section>
      </div>
    </UsersPageShell>
  );
}
