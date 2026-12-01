import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import UsersPageShell from '../../Admin/users/usersPageShell';
import styles from '../../../styles/HomePage.module.css';

type CalendarDayStatus =
  | 'Hadir'
  | 'Izin'
  | 'Tidak Hadir'
  | 'Belum Presensi'
  | 'Belum Presensi Pulang'
  | 'Non Aktif'
  | 'Tidak Ada Jadwal';

type CalendarDayRecord = {
  date: string;
  day: number;
  status: CalendarDayStatus;
  check_in_at: string | null;
  check_out_at: string | null;
  is_late: boolean;
  late_minutes: number;
  late_reason: string | null;
  checkout_outside_radius: boolean;
  leave_type: string | null;
  leave_reason: string | null;
  attendance_note: string | null;
};

type LeaveItem = {
  id: string;
  type: string;
  start_date: string;
  end_date: string;
  reason: string;
  status: 'pending' | 'approved' | 'rejected' | 'cancelled';
  decision_reason: string | null;
};

type DashboardResponse = {
  month: string;
  today_date: string;
  participant: {
    user_id: string;
    user_name: string;
    nama_lengkap: string;
    jenis_institut_pendidikan: string;
    nama_institut_pendidikan: string;
    jenis_prakerin: string;
    mulai_prakerin: string;
    selesai_prakerin: string;
    placement_status: 'Aktif' | 'Selesai';
    staff_name: string | null;
  };
  today: {
    work_date: string;
    status: string;
    is_open_today: boolean;
    check_in_at: string | null;
    check_out_at: string | null;
    is_late: boolean;
    late_minutes: number;
    late_reason: string | null;
    checkout_outside_radius: boolean;
    leave_type: string | null;
    leave_reason: string | null;
    active_shift: {
      nama_shift: string;
      start_shift: string;
      end_shift: string;
      hari: string[];
      late_tolerance_minutes: number;
      allow_checkout_outside_radius: boolean;
      alamat: string;
      radius_meters: string;
    } | null;
  };
  missedCheckout: {
    work_date: string;
    check_in_at: string;
    location: { alamat: string };
  } | null;
  summary: {
    hadir: number;
    izin: number;
    tidakHadir: number;
    belumPresensi: number;
    totalTerjadwal: number;
  };
  days: CalendarDayRecord[];
  recentLeaves: LeaveItem[];
};

const WEEKDAYS = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'] as const;

function currentJakartaMonth(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date()).slice(0, 7);
}

function shiftMonth(month: string, delta: number): string {
  const [y, m] = month.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
}

function formatMonthTitle(month: string): string {
  const date = new Date(`${month}-01T00:00:00+07:00`);
  if (Number.isNaN(date.getTime())) return month;
  return new Intl.DateTimeFormat('id-ID', { month: 'long', year: 'numeric', timeZone: 'Asia/Jakarta' }).format(date);
}

function formatDate(isoDate: string): string {
  const date = new Date(`${isoDate}T00:00:00+07:00`);
  if (Number.isNaN(date.getTime())) return isoDate;
  return new Intl.DateTimeFormat('id-ID', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Jakarta' }).format(date);
}

function formatClock(timestamp: string | null): string {
  if (!timestamp) return '-';
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return '-';
  return `${new Intl.DateTimeFormat('id-ID', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta' }).format(date)} WIB`;
}

function statusToneClass(status: string): string {
  if (status === 'Hadir' || status === 'approved') return styles.toneOk;
  if (status === 'Hadir (Telat)' || status === 'Belum Presensi Pulang' || status === 'Izin' || status === 'pending') return styles.toneWarn;
  if (status === 'Tidak Hadir' || status === 'rejected') return styles.toneAlert;
  if (status === 'Belum Presensi') return styles.tonePending;
  return styles.toneOff;
}

function dayTextToneClass(status: CalendarDayStatus): string {
  if (status === 'Hadir') return styles.textOk;
  if (status === 'Izin' || status === 'Belum Presensi Pulang') return styles.textWarn;
  if (status === 'Tidak Hadir') return styles.textAlert;
  if (status === 'Belum Presensi') return styles.textPending;
  return styles.textOff;
}

function dayShortLabel(status: CalendarDayStatus): string {
  if (status === 'Hadir') return 'Hadir';
  if (status === 'Izin') return 'Izin';
  if (status === 'Tidak Hadir') return 'Absen';
  if (status === 'Belum Presensi Pulang') return 'Pulang';
  if (status === 'Belum Presensi') return 'Belum';
  if (status === 'Non Aktif') return 'Off';
  return 'Libur';
}

function leaveStatusLabel(status: LeaveItem['status']): string {
  if (status === 'approved') return 'Disetujui';
  if (status === 'rejected') return 'Ditolak';
  if (status === 'cancelled') return 'Dibatalkan';
  return 'Menunggu';
}

function Icon({ name }: { name: 'clock' | 'check' | 'alert' | 'request' | 'profile' | 'calendar' }) {
  const paths: Record<typeof name, string> = {
    clock: 'M12 6v6l4 2M21 12a9 9 0 1 1-18 0a9 9 0 0 1 18 0Z',
    check: 'M20 6 9 17l-5-5',
    alert: 'M12 9v4m0 4h.01M10.3 3.9 2.5 17.5a1.8 1.8 0 0 0 1.5 2.7h16a1.8 1.8 0 0 0 1.5-2.7L13.7 3.9a1.9 1.9 0 0 0-3.4 0Z',
    request: 'M5 4h14v16H5zM8 8h8M8 12h8M8 16h5',
    profile: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7 8a7 7 0 0 1 14 0',
    calendar: 'M8 2v4m8-4v4M3 10h18M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z',
  };
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={paths[name]} />
    </svg>
  );
}

export default function PesertaHomePage() {
  const [month, setMonth] = useState(currentJakartaMonth);
  const [data, setData] = useState<DashboardResponse | null>(null);
  const [selectedDay, setSelectedDay] = useState<CalendarDayRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const monthInputRef = useRef<HTMLInputElement>(null);

  const loadDashboard = useCallback(async (targetMonth: string) => {
    setLoading(true);
    setError('');
    try {
      const response = await fetch(`/api/peserta/dashboard?month=${encodeURIComponent(targetMonth)}`, {
        credentials: 'include',
        cache: 'no-store',
      });
      const json = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(typeof json.message === 'string' ? json.message : 'Statistik dashboard peserta gagal dimuat');
      }
      const payload = json as DashboardResponse;
      setData(payload);
      const todayCell = payload.days.find((day) => day.date === payload.today_date) ?? payload.days[0] ?? null;
      setSelectedDay(todayCell);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Statistik dashboard peserta gagal dimuat');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDashboard(month);
  }, [loadDashboard, month]);

  const calendarSlots = useMemo(() => {
    if (!data?.days.length) return [];
    const first = new Date(`${data.month}-01T00:00:00Z`);
    const offset = (first.getUTCDay() + 6) % 7;
    const slots: Array<CalendarDayRecord | null> = Array.from({ length: offset }, () => null);
    for (const day of data.days) slots.push(day);
    return slots;
  }, [data]);

  const attendanceRate = useMemo(() => {
    if (!data || data.summary.totalTerjadwal === 0) return 0;
    return Math.min(100, Math.round((data.summary.hadir / data.summary.totalTerjadwal) * 100));
  }, [data]);

  const activeShift = data?.today.active_shift ?? null;

  const statusReminder = useMemo(() => {
    if (!data) {
      return {
        toneClass: styles.alertToneMuted,
        ctaClass: '',
        href: '/peserta/presensi',
        title: 'Memuat status presensi hari ini...',
        description: 'Mengambil data jadwal shift dan catatan presensi terbaru.',
        ctaLabel: 'Buka presensi',
      };
    }

    const today = data.today;
    const shiftWindow = activeShift
      ? `${activeShift.start_shift.slice(0, 5)}–${activeShift.end_shift.slice(0, 5)} WIB`
      : null;

    let isLateNow = false;
    let lateMinutesNow = 0;
    if (today.status === 'Belum Presensi' && today.is_open_today && activeShift) {
      const normalizedStart = activeShift.start_shift.length === 5 ? `${activeShift.start_shift}:00` : activeShift.start_shift.slice(0, 8);
      const startMs = new Date(`${today.work_date}T${normalizedStart}+07:00`).getTime();
      const deadlineMs = startMs + activeShift.late_tolerance_minutes * 60_000;
      const nowMs = Date.now();
      isLateNow = !Number.isNaN(deadlineMs) && nowMs > deadlineMs;
      lateMinutesNow = isLateNow ? Math.max(1, Math.floor((nowMs - startMs) / 60_000)) : 0;
    }

    if (data.missedCheckout) {
      return {
        toneClass: styles.alertToneWarning,
        ctaClass: styles.alertLinkWarning,
        href: '/peserta/presensi',
        title: `Presensi pulang kemarin (${formatDate(data.missedCheckout.work_date)}) belum tercatat`,
        description: 'Anda masih dapat menyelesaikan presensi pulang susulan sebelum batas waktu berakhir.',
        ctaLabel: 'Selesaikan H+1',
      };
    }

    if (today.status === 'Belum Presensi' && today.is_open_today && activeShift) {
      if (isLateNow) {
        return {
          toneClass: styles.alertToneDanger,
          ctaClass: styles.alertLinkDanger,
          href: '/peserta/presensi',
          title: `Anda belum presensi masuk hari ini (Terlambat ${lateMinutesNow} menit)`,
          description: `Jam masuk shift ${activeShift.nama_shift} (${shiftWindow}) sudah melewati batas toleransi.`,
          ctaLabel: 'Presensi masuk',
        };
      }

      return {
        toneClass: styles.alertToneInfo,
        ctaClass: '',
        href: '/peserta/presensi',
        title: 'Anda belum presensi masuk hari ini',
        description: `Shift ${activeShift.nama_shift} (${shiftWindow}) sudah dibuka.`,
        ctaLabel: 'Presensi masuk',
      };
    }

    if (today.status === 'Belum Presensi Pulang') {
      return {
        toneClass: styles.alertToneWarning,
        ctaClass: styles.alertLinkWarning,
        href: '/peserta/presensi',
        title: 'Anda belum presensi pulang hari ini',
        description: `Masuk tercatat pukul ${formatClock(today.check_in_at)}. Selesaikan presensi pulang sesuai jadwal shift.`,
        ctaLabel: 'Presensi pulang',
      };
    }

    if (today.status === 'Hadir' || today.status === 'Hadir (Telat)') {
      return {
        toneClass: styles.alertToneOk,
        ctaClass: '',
        href: '/peserta/presensi',
        title: `Presensi hari ini tercatat (${today.status})`,
        description: `Masuk ${formatClock(today.check_in_at)} · Pulang ${formatClock(today.check_out_at)}.`,
        ctaLabel: 'Lihat riwayat',
      };
    }

    if (today.status === 'Izin') {
      return {
        toneClass: styles.alertToneWarning,
        ctaClass: styles.alertLinkWarning,
        href: '/peserta/pengajuan-izin',
        title: `Status hari ini: ${today.leave_type ?? 'Izin'} disetujui`,
        description: `Keterangan: ${today.leave_reason ?? '-'}.`,
        ctaLabel: 'Detail izin',
      };
    }

    if (today.status === 'Tidak Hadir') {
      return {
        toneClass: styles.alertToneDanger,
        ctaClass: styles.alertLinkDanger,
        href: '/peserta/presensi',
        title: 'Status presensi hari ini: Tidak Hadir',
        description: 'Sesi kerja hari ini berakhir tanpa catatan presensi lengkap.',
        ctaLabel: 'Lihat riwayat',
      };
    }

    return {
      toneClass: styles.alertToneMuted,
      ctaClass: '',
      href: '/peserta/presensi',
      title: activeShift ? 'Hari ini di luar jadwal operasional shift' : 'Belum ada shift aktif',
      description: `Tidak ada kewajiban presensi untuk tanggal ${formatDate(today.work_date)}.`,
      ctaLabel: 'Lihat riwayat',
    };
  }, [activeShift, data]);

  const metrics = [
    { label: 'Total hadir bulan ini', value: data?.summary.hadir ?? 0, tone: styles.tonePurple, icon: 'check' as const },
    { label: 'Tingkat kehadiran', value: `${attendanceRate}%`, tone: styles.toneTeal, icon: 'clock' as const },
    { label: 'Tidak hadir', value: data?.summary.tidakHadir ?? 0, tone: styles.toneRed, icon: 'alert' as const },
    { label: 'Izin / sakit', value: data?.summary.izin ?? 0, tone: styles.toneGold, icon: 'request' as const },
  ];

  return (
    <UsersPageShell role="peserta" eyebrow="PESERTA" title="Home Peserta" description="Ringkasan presensi, shift aktif, dan pengajuan izin Anda.">
      <div className={styles.page}>
        <section className={styles.intro}>
          <div className={styles.introCopy}>
            <h1 className={styles.introTitle}>Ringkasan absensi saya</h1>
          </div>
        </section>

        <section className={`${styles.alertStrip} ${statusReminder.toneClass}`} role="status" aria-label="Status presensi hari ini">
          <div className={styles.alertText}>
            <strong>{statusReminder.title}</strong>
            <span>{statusReminder.description}</span>
          </div>
          <a className={`${styles.alertLink} ${statusReminder.ctaClass}`} href={statusReminder.href}>
            {statusReminder.ctaLabel}
          </a>
        </section>

        <section className={styles.metrics} aria-label="Ringkasan kehadiran">
          {metrics.map((metric) => (
            <article className={styles.metric} key={metric.label}>
              <span className={`${styles.metricIcon} ${metric.tone}`}>
                <Icon name={metric.icon} />
              </span>
              <div className={styles.metricBody}>
                <span className={styles.metricLabel}>{metric.label}</span>
                <strong className={styles.metricValue}>
                  {typeof metric.value === 'number' ? metric.value.toLocaleString('id-ID') : metric.value}
                </strong>
              </div>
            </article>
          ))}
        </section>

        {error && <p className={styles.errorNote} role="alert">{error}. Coba muat ulang halaman.</p>}

        <section className={styles.grid}>
          <article className={`${styles.card} ${styles.calendarCard}`}>
            <div className={styles.cardHeading}>
              <div>
                <span className={styles.kicker}>REKAP BULANAN</span>
                <h2>Kalender kehadiran</h2>
              </div>
              <div className={styles.monthControls}>
                <div className={styles.calendarPickerAnchor}>
                  <button
                    type="button"
                    className={styles.calendarPickerButton}
                    disabled={loading}
                    aria-label="Pilih bulan dari kalender"
                    title="Pilih bulan"
                    onClick={() => {
                      const input = monthInputRef.current as (HTMLInputElement & { showPicker?: () => void }) | null;
                      if (!input) return;
                      try {
                        if (typeof input.showPicker === 'function') input.showPicker();
                        else input.click();
                      } catch {
                        input.focus();
                        input.click();
                      }
                    }}
                  >
                    <Icon name="calendar" />
                  </button>
                  <input
                    ref={monthInputRef}
                    type="month"
                    tabIndex={-1}
                    aria-hidden="true"
                    className={styles.hiddenMonthInput}
                    value={month}
                    disabled={loading}
                    onChange={(event) => {
                      if (event.target.value) setMonth(event.target.value);
                    }}
                  />
                </div>
                <button
                  type="button"
                  className={styles.monthButton}
                  onClick={() => setMonth((current) => shiftMonth(current, -1))}
                  disabled={loading}
                  aria-label="Bulan sebelumnya"
                >
                  ‹
                </button>
                <span className={styles.monthLabel}>{formatMonthTitle(month)}</span>
                <button
                  type="button"
                  className={styles.monthButton}
                  onClick={() => setMonth((current) => shiftMonth(current, 1))}
                  disabled={loading}
                  aria-label="Bulan berikutnya"
                >
                  ›
                </button>
              </div>
            </div>

            <div className={styles.calendarScroll}>
              <div className={styles.calendarFrame}>
                <div className={styles.weekdays} aria-hidden="true">
                  {WEEKDAYS.map((dayName) => <span key={dayName}>{dayName}</span>)}
                </div>
                <div className={styles.calendarGrid}>
                  {calendarSlots.map((slot, index) => (
                    slot ? (
                      <button
                        type="button"
                        key={slot.date}
                        className={`${styles.dayCell} ${selectedDay?.date === slot.date ? styles.dayCellSelected : ''}`}
                        onClick={() => setSelectedDay(slot)}
                        aria-label={`${formatDate(slot.date)}: ${slot.status}`}
                      >
                        <span className={styles.dayNumber}>{slot.day}</span>
                        <span className={`${styles.dayStatusText} ${dayTextToneClass(slot.status)}`}>
                          {dayShortLabel(slot.status)}
                        </span>
                      </button>
                    ) : (
                      <span className={styles.daySpacer} key={`empty-${index}`} aria-hidden="true" />
                    )
                  ))}
                </div>
              </div>
            </div>

            {selectedDay && (
              <div className={styles.dayDetailStrip}>
                <span>
                  <strong>{formatDate(selectedDay.date)}</strong> · {selectedDay.status}
                </span>
                <span>
                  Masuk {formatClock(selectedDay.check_in_at)} · Pulang {formatClock(selectedDay.check_out_at)}
                  {selectedDay.is_late ? ` · Telat ${selectedDay.late_minutes} mnt` : ''}
                  {selectedDay.leave_reason ? ` · ${selectedDay.leave_type ?? 'Izin'}: ${selectedDay.leave_reason}` : ''}
                </span>
              </div>
            )}
          </article>

          <article className={`${styles.card} ${styles.leaveCard}`}>
            <div className={styles.cardHeading}>
              <div>
                <span className={styles.kicker}>IZIN &amp; SAKIT</span>
                <h2>Pengajuan terbaru</h2>
              </div>
              <span className={styles.countBadge}>{data?.recentLeaves.length ?? 0}</span>
            </div>

            {data?.recentLeaves.length ? (
              <div className={styles.leaveList}>
                {data.recentLeaves.map((item) => (
                  <div className={styles.leaveItem} key={item.id}>
                    <div className={styles.leaveItemLeading}>
                      <span className={styles.leaveItemIcon}>
                        <Icon name="request" />
                      </span>
                      <div className={styles.leaveItemCopy}>
                        <strong>{item.type} · {formatDate(item.start_date)}</strong>
                        <small>{item.decision_reason ? `Staff: ${item.decision_reason}` : item.reason}</small>
                      </div>
                    </div>
                    <span className={`${styles.statusPill} ${statusToneClass(item.status)}`}>
                      {leaveStatusLabel(item.status)}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <div className={styles.emptyState}>
                <Icon name="request" />
                <strong>Belum ada pengajuan izin</strong>
                <span>Pengajuan izin atau sakit Anda akan muncul di daftar ini.</span>
              </div>
            )}
          </article>

          <article className={`${styles.card} ${styles.actionsCard}`}>
            <div className={styles.cardHeading}>
              <div>
                <span className={styles.kicker}>TINDAKAN</span>
                <h2>Akses cepat &amp; info</h2>
              </div>
            </div>

            <div className={styles.actionList}>
              <a className={styles.actionLink} href="/peserta/presensi">
                <span className={styles.actionIcon}><Icon name="clock" /></span>
                <span>
                  <strong>Presensi &amp; riwayat</strong>
                  <small>Ambil foto bukti, cek GPS, &amp; lihat riwayat</small>
                </span>
                <b aria-hidden="true">↗</b>
              </a>
              <a className={styles.actionLink} href="/peserta/pengajuan-izin">
                <span className={styles.actionIcon}><Icon name="request" /></span>
                <span>
                  <strong>Pengajuan izin</strong>
                  <small>Ajukan izin/sakit atau batalkan pengajuan pending</small>
                </span>
                <b aria-hidden="true">↗</b>
              </a>
              <a className={styles.actionLink} href="/peserta/profile">
                <span className={styles.actionIcon}><Icon name="profile" /></span>
                <span>
                  <strong>Profil &amp; penempatan</strong>
                  <small>Pembimbing: {data?.participant.staff_name ?? '-'}</small>
                </span>
                <b aria-hidden="true">↗</b>
              </a>
            </div>
          </article>
        </section>
      </div>
    </UsersPageShell>
  );
}
