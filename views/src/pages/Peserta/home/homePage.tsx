import { useCallback, useEffect, useMemo, useState } from 'react';
import AttendanceCalendarBoard, {
  MonthNavigatorField,
  formatCalendarMonthTitle,
  getCurrentJakartaMonth,
  type SharedCalendarDayRecord,
  type SharedCalendarSummary,
} from '../../../components/AttendanceCalendarBoard';
import UsersPageShell from '../../../components/usersPageShell';
import calendarStyles from '../../../styles/components-styles/AttendanceCalendarCard.module.css';
import styles from '../../../styles/HomePage.module.css';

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
    check_in_window_open?: boolean;
    check_in_window_status?: 'open' | 'not_open' | 'closed';
    check_in_at: string | null;
    check_out_at: string | null;
    is_late: boolean;
    late_minutes: number;
    late_duration_label?: string;
    current_late_minutes?: number;
    current_late_duration_label?: string;
    late_reason: string | null;
    checkout_outside_radius: boolean;
    leave_type: string | null;
    leave_reason: string | null;
    active_shift: {
      nama_shift: string;
      check_in_open_time?: string;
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
  summary: SharedCalendarSummary;
  days: SharedCalendarDayRecord[];
  recentLeaves: LeaveItem[];
};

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

function leaveStatusLabel(status: LeaveItem['status']): string {
  if (status === 'approved') return 'Disetujui';
  if (status === 'rejected') return 'Ditolak';
  if (status === 'cancelled') return 'Dibatalkan';
  return 'Menunggu';
}

function Icon({ name }: { name: 'clock' | 'check' | 'alert' | 'request' | 'profile' }) {
  const paths: Record<typeof name, string> = {
    clock: 'M12 6v6l4 2M21 12a9 9 0 1 1-18 0a9 9 0 0 1 18 0Z',
    check: 'M20 6 9 17l-5-5',
    alert: 'M12 9v4m0 4h.01M10.3 3.9 2.5 17.5a1.8 1.8 0 0 0 1.5 2.7h16a1.8 1.8 0 0 0 1.5-2.7L13.7 3.9a1.9 1.9 0 0 0-3.4 0Z',
    request: 'M5 4h14v16H5zM8 8h8M8 12h8M8 16h5',
    profile: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7 8a7 7 0 0 1 14 0',
  };
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={paths[name]} />
    </svg>
  );
}

export default function PesertaHomePage() {
  const [month, setMonth] = useState(getCurrentJakartaMonth);
  const [data, setData] = useState<DashboardResponse | null>(null);
  const [selectedDate, setSelectedDate] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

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
      const todayCell = payload.days.find((day) => day.date === payload.today_date) ?? payload.days[0];
      setSelectedDate(todayCell?.date ?? '');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Statistik dashboard peserta gagal dimuat');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDashboard(month);
  }, [loadDashboard, month]);

  const cardMetricsSummary = useMemo(() => {
    const source = data;
    if (!source) {
      return { hadir: 0, tidakHadir: 0, izin: 0, attendanceRate: 0 };
    }

    const todayDate = source.today_date;

    let hadir = 0;
    let tidakHadir = 0;
    let izin = 0;
    let obligatorySessions = 0;

    for (const day of source.days) {
      if (day.date > todayDate) continue;

      let effectiveStatus = day.status;
      if (day.date === source.today.work_date) {
        if (source.today.status === 'Hadir' || source.today.status === 'Hadir (Telat)') {
          effectiveStatus = 'Hadir';
        } else if (source.today.status === 'Izin') {
          effectiveStatus = 'Izin';
        } else if (source.today.status === 'Tidak Hadir') {
          effectiveStatus = 'Tidak Hadir';
        } else if (source.today.status === 'Belum Presensi Pulang') {
          effectiveStatus = 'Belum Presensi Pulang';
        } else if (source.today.status === 'Belum Presensi' && source.today.is_open_today) {
          effectiveStatus = 'Belum Presensi';
        }
      }

      if (effectiveStatus === 'Hadir') {
        hadir += 1;
        obligatorySessions += 1;
      } else if (effectiveStatus === 'Tidak Hadir') {
        tidakHadir += 1;
        obligatorySessions += 1;
      } else if (effectiveStatus === 'Izin') {
        izin += 1;
        obligatorySessions += 1;
      } else if (effectiveStatus === 'Belum Presensi' || effectiveStatus === 'Belum Presensi Pulang') {
        obligatorySessions += 1;
      }
    }

    const attendanceRate = hadir === 0 || obligatorySessions === 0
      ? 0
      : hadir >= obligatorySessions
        ? 100
        : Math.min(100, Math.round((hadir / obligatorySessions) * 100));

    return { hadir, tidakHadir, izin, attendanceRate };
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

    const isLateNow = today.status === 'Belum Presensi'
      && today.is_open_today
      && Boolean(activeShift)
      && Number(today.current_late_minutes ?? 0) > 0;
    const lateDurationNow = today.current_late_duration_label ?? `${today.current_late_minutes ?? 0} menit`;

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
      if (today.check_in_window_open === false) {
        if (today.check_in_window_status === 'closed') {
          const endTime = `${activeShift.end_shift.slice(0, 5)} WIB`;
          return {
            toneClass: styles.alertToneDanger,
            ctaClass: styles.alertLinkDanger,
            href: '/peserta/jadwal',
            title: 'Presensi masuk hari ini sudah ditutup',
            description: `Shift ${activeShift.nama_shift} (${shiftWindow}) berakhir pukul ${endTime}. Anda tidak dapat melakukan presensi masuk lagi hari ini.`,
            ctaLabel: 'Lihat jadwal',
          };
        }
        const openTime = activeShift.check_in_open_time
          ? `${activeShift.check_in_open_time.slice(0, 5)} WIB`
          : `${activeShift.start_shift.slice(0, 5)} WIB`;
        return {
          toneClass: styles.alertToneMuted,
          ctaClass: '',
          href: '/peserta/jadwal',
          title: `Presensi masuk dibuka pukul ${openTime}`,
          description: `Shift ${activeShift.nama_shift} (${shiftWindow}). Presensi masuk dapat dilakukan mulai pukul ${openTime}.`,
          ctaLabel: 'Lihat jadwal',
        };
      }

      if (isLateNow) {
        return {
          toneClass: styles.alertToneDanger,
          ctaClass: styles.alertLinkDanger,
          href: '/peserta/presensi',
          title: `Anda belum presensi masuk hari ini (Terlambat ${lateDurationNow})`,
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
      const checkoutTime = activeShift?.end_shift
        ? `${activeShift.end_shift.slice(0, 5)} WIB`
        : 'jadwal pulang';
      return {
        toneClass: styles.alertTonePresent,
        ctaClass: '',
        href: '/peserta/presensi',
        title: today.is_late
          ? today.late_minutes > 0
            ? `Anda sudah melakukan presensi masuk (telat ${today.late_duration_label ?? `${today.late_minutes} menit`})`
            : 'Anda sudah melakukan presensi masuk (telat)'
          : 'Anda sudah melakukan presensi masuk',
        description: `Masuk tercatat pukul ${formatClock(today.check_in_at)}. Selesaikan presensi pulang sesuai jadwal shift.`,
        hideDescriptionOnMobile: true,
        ctaLabel: 'Presensi pulang',
        badgeLabel: `Tunggu presensi pulang pada ${checkoutTime}`,
      };
    }

    if (today.status === 'Hadir' || today.status === 'Hadir (Telat)') {
      return {
        toneClass: styles.alertTonePresent,
        ctaClass: styles.alertLinkPresent,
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
    { label: 'Total hadir bulan ini', value: cardMetricsSummary.hadir, tone: styles.tonePurple, icon: 'check' as const },
    { label: 'Tingkat kehadiran', value: `${cardMetricsSummary.attendanceRate}%`, progress: cardMetricsSummary.attendanceRate, tone: styles.toneTeal, icon: 'clock' as const },
    { label: 'Tidak hadir', value: cardMetricsSummary.tidakHadir, tone: styles.toneRed, icon: 'alert' as const },
    { label: 'Izin / sakit', value: cardMetricsSummary.izin, tone: styles.toneGold, icon: 'request' as const },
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
            <span className={statusReminder.hideDescriptionOnMobile ? styles.alertDescriptionHideMobile : undefined}>
              {statusReminder.description}
            </span>
          </div>
          {statusReminder.badgeLabel ? (
            <span className={styles.alertBadgePresent}>{statusReminder.badgeLabel}</span>
          ) : (
            <a className={`${styles.alertLink} ${statusReminder.ctaClass}`} href={statusReminder.href}>
              {statusReminder.ctaLabel}
            </a>
          )}
        </section>

        <section className={styles.metrics} aria-label="Ringkasan kehadiran">
          {metrics.map((metric) => (
            <article
              className={`${styles.metric} ${metric.progress !== undefined ? styles.metricWithProgress : ''}`}
              key={metric.label}
            >
              <span className={`${styles.metricIcon} ${metric.tone}`}>
                <Icon name={metric.icon} />
              </span>
              <div className={styles.metricBody}>
                <span className={styles.metricLabel}>{metric.label}</span>
                <strong className={styles.metricValue}>
                  {typeof metric.value === 'number' ? metric.value.toLocaleString('id-ID') : metric.value}
                </strong>
                {metric.progress !== undefined && (
                  <div
                    className={styles.metricProgressTrack}
                    role="progressbar"
                    aria-label="Progression tingkat kehadiran bulan ini"
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={metric.progress}
                  >
                    <span className={styles.metricProgressFill} style={{ width: `${metric.progress}%` }} />
                  </div>
                )}
              </div>
            </article>
          ))}
        </section>

        {error && <p className={styles.errorNote} role="alert">{error}. Coba muat ulang halaman.</p>}

        <section className={styles.grid}>
          <article className={`${calendarStyles.card} ${styles.calendarCard}`} aria-labelledby="peserta-calendar-title">
            <div className={calendarStyles.headerInline}>
              <div className={calendarStyles.titleHeader}>
                <span className={calendarStyles.kicker}>REKAP BULANAN</span>
                <h2 id="peserta-calendar-title" className={calendarStyles.title}>
                  Kalender kehadiran
                </h2>
              </div>
              <MonthNavigatorField month={month} disabled={loading} onChange={setMonth} />
            </div>

            {loading && (
              <div className={calendarStyles.stateBox} role="status">
                <strong>Memuat kalender presensi...</strong>
                <span>Mengambil catatan kehadiran bulan {formatCalendarMonthTitle(month)}.</span>
              </div>
            )}

            {!loading && error && (
              <div className={calendarStyles.stateBox} role="alert">
                <strong>Gagal memuat kalender presensi</strong>
                <span>{error}</span>
                <button
                  type="button"
                  className={calendarStyles.retryButton}
                  onClick={() => void loadDashboard(month)}
                >
                  Muat ulang
                </button>
              </div>
            )}

            {!loading && !error && data && (
              <AttendanceCalendarBoard
                month={data.month}
                today={data.today_date}
                days={data.days}
                summary={data.summary}
                selectedDate={selectedDate}
                onSelectDate={setSelectedDate}
              />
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
