import { useEffect, useMemo, useState } from 'react';
import styles from './AttendanceCalendarCard.module.css';

type CalendarDayStatus = 'Hadir' | 'Izin' | 'Tidak Hadir' | 'Belum Presensi' | 'Tidak Ada Jadwal';

type CalendarParticipantOption = {
  participant_user_id: string;
  name: string;
  user_name: string;
  institution_type: string;
  institution_name: string;
  program_type: string;
  start_date: string;
  end_date: string;
};

type CalendarDayRecord = {
  date: string;
  day: number;
  status: CalendarDayStatus;
  check_in_at: string | null;
  check_out_at: string | null;
  leave_type: string | null;
  leave_reason: string | null;
};

type CalendarResponse = {
  month: string;
  today: string;
  participants: CalendarParticipantOption[];
  selectedParticipant: CalendarParticipantOption | null;
  summary: {
    hadir: number;
    izin: number;
    tidakHadir: number;
    belumPresensi: number;
    totalTerjadwal: number;
  };
  days: CalendarDayRecord[];
};

type StatusMeta = {
  cellClass: string;
  badgeClass: string;
  label: string;
};

const WEEKDAY_LABELS = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'] as const;

const STATUS_STYLE_MAP: Record<CalendarDayStatus, StatusMeta> = {
  'Hadir': { cellClass: styles.cellPresent, badgeClass: styles.badgePresent, label: 'Hadir' },
  'Izin': { cellClass: styles.cellLeave, badgeClass: styles.badgeLeave, label: 'Izin' },
  'Tidak Hadir': { cellClass: styles.cellAbsent, badgeClass: styles.badgeAbsent, label: 'Tidak Hadir' },
  'Belum Presensi': { cellClass: styles.cellPending, badgeClass: styles.badgePending, label: 'Belum' },
  'Tidak Ada Jadwal': { cellClass: styles.cellEmpty, badgeClass: styles.badgeEmpty, label: '—' },
};

function getCurrentJakartaMonth(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date()).slice(0, 7);
}

function shiftMonth(month: string, delta: number): string {
  const [yearStr, monthStr] = month.split('-');
  const date = new Date(Date.UTC(Number(yearStr), Number(monthStr) - 1 + delta, 1));
  const nextYear = date.getUTCFullYear();
  const nextMonth = String(date.getUTCMonth() + 1).padStart(2, '0');
  return `${nextYear}-${nextMonth}`;
}

function formatMonthTitle(month: string): string {
  const date = new Date(`${month}-01T00:00:00+07:00`);
  if (Number.isNaN(date.getTime())) return month;
  return new Intl.DateTimeFormat('id-ID', { month: 'long', year: 'numeric', timeZone: 'Asia/Jakarta' }).format(date);
}

function formatFullDate(value: string): string {
  const date = new Date(`${value}T00:00:00+07:00`);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat('id-ID', {
    weekday: 'long',
    day: '2-digit',
    month: 'long',
    year: 'numeric',
    timeZone: 'Asia/Jakarta',
  }).format(date);
}

function formatTime(value: string | null): string {
  if (!value) return '-';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '-';
  return new Intl.DateTimeFormat('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Jakarta',
  }).format(date);
}

function buildCalendarSlots(month: string, days: CalendarDayRecord[]): Array<CalendarDayRecord | null> {
  if (!days.length) return [];
  const firstDate = new Date(`${month}-01T00:00:00Z`);
  const mondayFirstOffset = (firstDate.getUTCDay() + 6) % 7;
  const slots: Array<CalendarDayRecord | null> = Array.from({ length: mondayFirstOffset }, () => null);
  for (const day of days) slots.push(day);
  while (slots.length % 7 !== 0) slots.push(null);
  return slots;
}

export default function AttendanceCalendarCard() {
  const [month, setMonth] = useState<string>(getCurrentJakartaMonth);
  const [participantId, setParticipantId] = useState<string>('');
  const [data, setData] = useState<CalendarResponse | null>(null);
  const [selectedDate, setSelectedDate] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string>('');
  const [reloadTick, setReloadTick] = useState<number>(0);

  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({ month });
    if (participantId) params.set('participant_user_id', participantId);

    setLoading(true);
    setError('');

    fetch(`/api/staff/attendance-calendar?${params}`, {
      credentials: 'include',
      cache: 'no-store',
      signal: controller.signal,
    })
      .then(async (response) => {
        const body = await response.json().catch(() => ({})) as Partial<CalendarResponse> & { message?: string };
        if (!response.ok) {
          throw new Error(typeof body.message === 'string' ? body.message : 'Data kalender rekap gagal dimuat');
        }
        return body as CalendarResponse;
      })
      .then((payload) => {
        setData(payload);
        if (!participantId && payload.selectedParticipant) {
          setParticipantId(payload.selectedParticipant.participant_user_id);
        }
        const defaultDay = payload.days.find((item) => item.date === payload.today) ?? payload.days[0];
        setSelectedDate(defaultDay?.date ?? '');
      })
      .catch((cause: unknown) => {
        if (controller.signal.aborted) return;
        setError(cause instanceof Error ? cause.message : 'Data kalender rekap gagal dimuat');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [month, participantId, reloadTick]);

  const calendarSlots = useMemo(
    () => (data ? buildCalendarSlots(data.month, data.days) : []),
    [data],
  );

  const activeDay = useMemo(
    () => data?.days.find((item) => item.date === selectedDate) ?? data?.days[0] ?? null,
    [data, selectedDate],
  );

  const selectedParticipant = data?.selectedParticipant ?? null;

  return (
    <section className={styles.card} aria-labelledby="attendance-calendar-title">
      <div className={styles.header}>
        <div className={styles.titleBlock}>
          <span className={styles.kicker}>REKAP BULANAN PESERTA</span>
          <h2 id="attendance-calendar-title" className={styles.title}>
            Kalender rekap presensi peserta
          </h2>
          <p className={styles.subtitle}>
            {selectedParticipant
              ? `${selectedParticipant.name} · ${selectedParticipant.institution_name} · ${selectedParticipant.program_type}`
              : 'Pilih peserta dan bulan untuk melihat rincian presensi harian.'}
          </p>
        </div>

        <div className={styles.controls}>
          <label className={styles.controlField} htmlFor="calendar-participant-select">
            <span>Peserta</span>
            <select
              id="calendar-participant-select"
              className={styles.participantSelect}
              value={participantId}
              disabled={loading || !data?.participants.length}
              onChange={(event) => setParticipantId(event.target.value)}
            >
              {!data?.participants.length && <option value="">Belum ada peserta</option>}
              {data?.participants.map((item) => (
                <option key={item.participant_user_id} value={item.participant_user_id}>
                  {item.name}
                </option>
              ))}
            </select>
          </label>

          <div className={styles.controlField}>
            <span>Bulan</span>
            <div className={styles.monthNavigator}>
              <button
                type="button"
                className={styles.navButton}
                aria-label="Bulan sebelumnya"
                disabled={loading}
                onClick={() => setMonth((current) => shiftMonth(current, -1))}
              >
                ‹
              </button>
              <input
                aria-label="Pilih bulan rekap"
                className={styles.monthInput}
                type="month"
                value={month}
                disabled={loading}
                onChange={(event) => {
                  if (event.target.value) setMonth(event.target.value);
                }}
              />
              <button
                type="button"
                className={styles.navButton}
                aria-label="Bulan berikutnya"
                disabled={loading}
                onClick={() => setMonth((current) => shiftMonth(current, 1))}
              >
                ›
              </button>
            </div>
          </div>
        </div>
      </div>

      {data && selectedParticipant && (
        <div className={styles.summaryBar} aria-label="Ringkasan status bulan ini">
          <span className={styles.monthLabel}>{formatMonthTitle(data.month)}</span>
          <div className={styles.legendList}>
            <span className={`${styles.legendChip} ${styles.chipPresent}`}>Hadir: {data.summary.hadir}</span>
            <span className={`${styles.legendChip} ${styles.chipLeave}`}>Izin: {data.summary.izin}</span>
            <span className={`${styles.legendChip} ${styles.chipAbsent}`}>Tidak Hadir: {data.summary.tidakHadir}</span>
            <span className={`${styles.legendChip} ${styles.chipPending}`}>Belum Presensi: {data.summary.belumPresensi}</span>
          </div>
        </div>
      )}

      {loading && (
        <div className={styles.stateBox} role="status">
          <strong>Memuat kalender presensi...</strong>
          <span>Mengambil catatan kehadiran bulan {formatMonthTitle(month)}.</span>
        </div>
      )}

      {!loading && error && (
        <div className={styles.stateBox} role="alert">
          <strong>Gagal memuat kalender presensi</strong>
          <span>{error}</span>
          <button
            type="button"
            className={styles.retryButton}
            onClick={() => setReloadTick((tick) => tick + 1)}
          >
            Muat ulang
          </button>
        </div>
      )}

      {!loading && !error && data && !selectedParticipant && (
        <div className={styles.stateBox}>
          <strong>Belum ada peserta aktif</strong>
          <span>Tambahkan peserta pada menu Peserta dan Penempatan untuk melihat rekap kalender bulanan.</span>
        </div>
      )}

      {!loading && !error && data && selectedParticipant && (
        <>
          <div className={styles.calendarScroll}>
            <div className={styles.calendarGrid} role="grid" aria-label={`Kalender presensi ${formatMonthTitle(data.month)}`}>
              <div className={styles.weekdayRow} role="row">
                {WEEKDAY_LABELS.map((weekday) => (
                  <div key={weekday} className={styles.weekdayCell} role="columnheader">
                    {weekday}
                  </div>
                ))}
              </div>

              <div className={styles.daysGrid}>
                {calendarSlots.map((slot, index) => {
                  if (!slot) {
                    return <div key={`empty-${index}`} className={styles.emptySlot} aria-hidden="true" />;
                  }
                  const meta = STATUS_STYLE_MAP[slot.status];
                  const isToday = slot.date === data.today;
                  const isSelected = activeDay?.date === slot.date;
                  return (
                    <button
                      key={slot.date}
                      type="button"
                      className={`${styles.dayCell} ${meta.cellClass} ${isSelected ? styles.dayCellSelected : ''}`}
                      aria-pressed={isSelected}
                      aria-label={`${formatFullDate(slot.date)}, status ${slot.status}`}
                      onClick={() => setSelectedDate(slot.date)}
                    >
                      <div className={styles.dayTop}>
                        <span className={styles.dayNumber}>{slot.day}</span>
                        {isToday && <span className={styles.todayTag}>Hari ini</span>}
                      </div>
                      <div className={styles.dayBody}>
                        <span className={`${styles.statusPill} ${meta.badgeClass}`}>{meta.label}</span>
                        {slot.check_in_at && (
                          <span className={styles.dayTime}>{formatTime(slot.check_in_at)}</span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {activeDay && (
            <div className={styles.detailBar} aria-live="polite">
              <div className={styles.detailDateGroup}>
                <small>Detail tanggal terpilih</small>
                <strong>{formatFullDate(activeDay.date)}</strong>
              </div>
              <div className={styles.detailMetrics}>
                <div className={styles.detailItem}>
                  <span>Status</span>
                  <strong>{activeDay.status}</strong>
                </div>
                <div className={styles.detailItem}>
                  <span>Jam masuk</span>
                  <strong>{formatTime(activeDay.check_in_at)}</strong>
                </div>
                <div className={styles.detailItem}>
                  <span>Jam pulang</span>
                  <strong>{formatTime(activeDay.check_out_at)}</strong>
                </div>
                {activeDay.leave_type && (
                  <div className={styles.detailItem}>
                    <span>Keterangan izin</span>
                    <strong>
                      {activeDay.leave_type}
                      {activeDay.leave_reason ? ` — ${activeDay.leave_reason}` : ''}
                    </strong>
                  </div>
                )}
              </div>
            </div>
          )}
        </>
      )}
    </section>
  );
}
