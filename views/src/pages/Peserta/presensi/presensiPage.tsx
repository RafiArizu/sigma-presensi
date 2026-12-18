import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import UsersPageShell from '../../../components/usersPageShell';
import BlueScrollArea, { useTableMaxRowsStyle } from '../../../components/BlueScrollArea';
import PresensiFeedback, { consumePresensiFeedbackFlash, type PresensiFeedbackNotice } from '../../../components/PresensiFeedback';
import styles from '../../../styles/PresensiPage.module.css';
import { formatLateDurationHms } from '../../../utils/lateDuration';

type ShiftInfo = {
  shift_id: string;
  nama_shift: string;
  check_in_open_time?: string;
  start_shift: string;
  end_shift: string;
  hari: string[];
  late_tolerance_minutes: number;
  allow_checkout_outside_radius: boolean;
  alamat: string;
  radius_meters: string;
  location_latitude: string;
  location_longitude: string;
};

type HistoryItem = {
  work_date: string;
  shift_name: string;
  location_name: string;
  status: string;
  check_in_at: string | null;
  check_out_at: string | null;
  is_late: boolean;
  late_minutes: number;
  late_seconds?: number;
  late_duration_label?: string;
  late_duration_compact_label?: string;
  late_reason: string | null;
  checkout_outside_radius: boolean;
  leave_type: string | null;
  leave_reason: string | null;
  check_in_photo_id: string | null;
  check_out_photo_id: string | null;
  attendance_note: string | null;
};

type MissedCheckoutInfo = {
  work_date: string;
  check_in_at: string;
  allow_checkout_outside_radius: boolean;
  location: {
    alamat: string;
    latitude: string;
    longitude: string;
    radius_meters: number;
  };
};

type PresensiOverview = {
  month: string;
  today_date: string;
  today: {
    work_date: string;
    status: string;
    is_open_today: boolean;
    check_in_window_open?: boolean;
    check_in_window_status?: 'open' | 'not_open' | 'closed';
    active_shift: ShiftInfo | null;
    check_in_at: string | null;
    check_out_at: string | null;
    is_late: boolean;
    late_minutes: number;
    late_seconds?: number;
    late_duration_label?: string;
    late_duration_compact_label?: string;
    late_reason: string | null;
    checkout_outside_radius: boolean;
    leave_type: string | null;
    leave_reason: string | null;
    check_in_photo_id: string | null;
    check_out_photo_id: string | null;
  };
  missedCheckout: MissedCheckoutInfo | null;
  summary: {
    hadir: number;
    izin: number;
    tidakHadir: number;
    belumPresensi: number;
    totalTerjadwal: number;
  };
  history: HistoryItem[];
};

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

function formatLongDate(isoDate: string): string {
  const date = new Date(`${isoDate}T00:00:00+07:00`);
  if (Number.isNaN(date.getTime())) return isoDate;
  return new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Jakarta' }).format(date);
}

function formatTableTime(timestamp: string | null): string {
  if (!timestamp) return '-';
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return '-';
  return new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta' }).format(date);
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
  return `${formatTableTime(timestamp)} WIB`;
}

function statusTextClass(status: string): string {
  if (status === 'Hadir') return styles.statusTextOk;
  if (status === 'Hadir (Telat)' || status === 'Belum Presensi') return styles.statusTextNavy;
  if (status === 'Belum Presensi Pulang' || status === 'Izin') return styles.statusTextWarn;
  if (status === 'Tidak Hadir') return styles.statusTextAlert;
  return styles.statusTextMuted;
}

function statusPillClass(status: string): string {
  if (status === 'Hadir') return styles.toneOk;
  if (status === 'Hadir (Telat)' || status === 'Belum Presensi Pulang' || status === 'Izin') return styles.toneWarn;
  if (status === 'Tidak Hadir') return styles.toneAlert;
  if (status === 'Belum Presensi') return styles.tonePending;
  return styles.toneOff;
}

type CameraStageConfig = {
  tone: 'default' | 'success' | 'warning' | 'danger' | 'muted';
  icon: 'camera' | 'check' | 'warning';
  title: string;
  subtitle: ReactNode;
  mode: 'navigate' | 'static';
};

function resolveCameraStageConfig(data: PresensiOverview): CameraStageConfig {
  if (data.missedCheckout) {
    return {
      tone: 'warning',
      icon: 'camera',
      title: 'Anda belum presensi pulang kemarin! Lakukan presensi pulang susulan dengan kesempatan maksimal H+1.',
      subtitle: 'Lakukan pemotretan wajah untuk menyelesaikan presensi pulang susulan H+1.',
      mode: 'navigate',
    };
  }

  const status = data.today.status;
  const checkedInTitle = data.today.is_late || status === 'Hadir (Telat)'
    ? (Number(data.today.late_seconds ?? 0) > 0 || data.today.late_minutes > 0)
      ? `Anda sudah melakukan presensi masuk (telat ${data.today.late_duration_label ?? formatLateDurationHms(data.today.late_seconds, data.today.late_minutes)})`
      : 'Anda sudah melakukan presensi masuk (telat)'
    : 'Anda sudah melakukan presensi masuk';

  if (status === 'Hadir' || status === 'Hadir (Telat)') {
    return {
      tone: 'success',
      icon: 'check',
      title: checkedInTitle,
      subtitle: 'Presensi masuk dan pulang hari ini sudah tercatat lengkap.',
      mode: 'static',
    };
  }

  if (status === 'Belum Presensi Pulang') {
    const checkoutTime = data.today.active_shift?.end_shift
      ? `${data.today.active_shift.end_shift.slice(0, 5)} WIB`
      : 'jam pulang shift aktif';
    return {
      tone: 'success',
      icon: 'check',
      title: checkedInTitle,
      subtitle: (
        <>
          Tunggu pada jam <span className={styles.cameraPromptTime}>{checkoutTime}</span>, dan lakukan pemotretan wajah untuk presensi pulang.
        </>
      ),
      mode: 'static',
    };
  }

  if (status === 'Tidak Hadir') {
    return {
      tone: 'danger',
      icon: 'warning',
      title: 'Anda tidak melakukan presensi hari ini, Anda dinyatakan tidak hadir.',
      subtitle: 'Batas waktu sesi presensi hari ini telah berakhir.',
      mode: 'static',
    };
  }

  if (status === 'Belum Presensi' && data.today.is_open_today) {
    if (data.today.check_in_window_open === false) {
      if (data.today.check_in_window_status === 'closed') {
        const endTime = data.today.active_shift?.end_shift
          ? `${data.today.active_shift.end_shift.slice(0, 5)} WIB`
          : 'jam pulang shift aktif';
        return {
          tone: 'danger',
          icon: 'warning',
          title: 'Presensi masuk hari ini sudah ditutup',
          subtitle: (
            <>
              Batas presensi masuk berakhir pukul <span className={styles.cameraPromptTime}>{endTime}</span> sesuai jam pulang shift.
            </>
          ),
          mode: 'static',
        };
      }
      const openTime = data.today.active_shift?.check_in_open_time
        ? `${data.today.active_shift.check_in_open_time.slice(0, 5)} WIB`
        : data.today.active_shift?.start_shift
          ? `${data.today.active_shift.start_shift.slice(0, 5)} WIB`
          : 'jam buka shift aktif';
      return {
        tone: 'muted',
        icon: 'camera',
        title: 'Presensi masuk belum dibuka',
        subtitle: (
          <>
            Presensi masuk dibuka pukul <span className={styles.cameraPromptTime}>{openTime}</span>. Anda dapat melakukan pemotretan wajah setelah jam buka presensi.
          </>
        ),
        mode: 'static',
      };
    }

    return {
      tone: 'default',
      icon: 'camera',
      title: 'Anda Belum Presensi Masuk!',
      subtitle: 'Lakukan Pemotretan wajah untuk Presensi',
      mode: 'navigate',
    };
  }

  if (status === 'Izin') {
    return {
      tone: 'muted',
      icon: 'check',
      title: `Status hari ini: ${data.today.leave_type ?? 'Izin'} disetujui`,
      subtitle: data.today.leave_reason ?? 'Pengajuan izin Anda telah disetujui.',
      mode: 'static',
    };
  }

  return {
    tone: 'muted',
    icon: 'camera',
    title: data.today.active_shift ? 'Hari ini di luar jadwal operasional shift' : 'Belum ada shift aktif',
    subtitle: 'Kamera presensi dibuka pada hari operasional shift aktif.',
    mode: 'static',
  };
}

function stageIconToneClass(tone: CameraStageConfig['tone']): string {
  if (tone === 'success') return styles.cameraPromptIconSuccess;
  if (tone === 'warning') return styles.cameraPromptIconWarning;
  if (tone === 'danger') return styles.cameraPromptIconDanger;
  if (tone === 'muted') return styles.cameraPromptIconMuted;
  return '';
}

function stageTitleToneClass(tone: CameraStageConfig['tone']): string {
  if (tone === 'success') return styles.cameraPromptTitleSuccess;
  if (tone === 'warning') return styles.cameraPromptTitleWarning;
  if (tone === 'danger') return styles.cameraPromptTitleDanger;
  if (tone === 'muted') return styles.cameraPromptTitleMuted;
  return '';
}

function Icon({ name }: { name: 'in' | 'out' | 'count' | 'camera' | 'calendar' | 'photo' | 'check' | 'warning' }) {
  if (name === 'camera') {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M4 7h3l2-2h6l2 2h3a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2Z" />
        <circle cx="12" cy="13" r="3.4" />
      </svg>
    );
  }
  if (name === 'check') {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle cx="12" cy="12" r="9.2" />
        <path d="m8.2 12.3 2.5 2.5 5.1-5.2" />
      </svg>
    );
  }
  if (name === 'warning') {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M10.3 3.9 2.3 18a2 2 0 0 0 1.7 3h16a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z" />
        <path d="M12 9.2v4.6" />
        <path d="M12 17h.01" />
      </svg>
    );
  }
  if (name === 'photo') {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <rect x="3" y="5" width="18" height="14" rx="2" />
        <circle cx="8.5" cy="10" r="1.4" />
        <path d="m21 15-4.5-4.5L7 19" />
      </svg>
    );
  }
  const paths: Record<'in' | 'out' | 'count' | 'calendar', string> = {
    in: 'M12 6v6l4 2M21 12a9 9 0 1 1-18 0a9 9 0 0 1 18 0Z',
    out: 'M12 6v6l4 2M21 12a9 9 0 1 1-18 0a9 9 0 0 1 18 0Z',
    count: 'M8 2v4m8-4v4M3 10h18M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z',
    calendar: 'M8 2v4m8-4v4M3 10h18M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z',
  };
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={paths[name]} />
    </svg>
  );
}

export default function PesertaPresensiPage() {
  const [month, setMonth] = useState(currentJakartaMonth);
  const [statusFilter, setStatusFilter] = useState('all');
  const [data, setData] = useState<PresensiOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [feedbackNotice, setFeedbackNotice] = useState<PresensiFeedbackNotice | null>(null);
  const [previewPhotoUrl, setPreviewPhotoUrl] = useState<{ title: string; url: string } | null>(null);
  const monthInputRef = useRef<HTMLInputElement>(null);
  const historyTableRef = useRef<HTMLTableElement>(null);

  useEffect(() => {
    const flash = consumePresensiFeedbackFlash();
    if (flash) {
      setFeedbackNotice(flash);
    }
  }, []);

  const loadOverview = useCallback(async (targetMonth: string) => {
    setLoading(true);
    setError('');
    try {
      const response = await fetch(`/api/peserta/presensi?month=${encodeURIComponent(targetMonth)}`, {
        credentials: 'include',
        cache: 'no-store',
      });
      const json = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(typeof json.message === 'string' ? json.message : 'Data presensi gagal dimuat.');
      }
      setData(json as PresensiOverview);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Data presensi gagal dimuat.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadOverview(month);
  }, [loadOverview, month]);

  const actionMode: 'check_in' | 'check_out' | null = useMemo(() => {
    if (!data) return null;
    if (data.today.status === 'Belum Presensi' && data.today.is_open_today && data.today.check_in_window_open !== false) {
      return 'check_in';
    }
    if (data.today.status === 'Belum Presensi Pulang') return 'check_out';
    return null;
  }, [data]);

  const visibleHistory = useMemo(() => {
    const rows = data?.history ?? [];
    if (statusFilter === 'all') return rows;
    return rows.filter((item) => item.status === statusFilter);
  }, [data?.history, statusFilter]);

  const historyScrollStyle = useTableMaxRowsStyle(
    historyTableRef,
    visibleHistory.length,
    '--history-max-height',
    5,
    loading,
  );

  const cameraStageConfig = useMemo(
    () => (data ? resolveCameraStageConfig(data) : null),
    [data],
  );

  const activeShift = data?.today.active_shift ?? null;

  return (
    <UsersPageShell role="peserta" eyebrow="PESERTA" title="Presensi" description="Ambil foto bukti, deteksi lokasi, dan pantau riwayat kehadiran Anda.">
      <div className={styles.page}>
        <section className={styles.intro}>
          <div className={styles.introCopy}>
            <h1 className={styles.introTitle}>Presensi saya</h1>
          </div>
          {data && (
            <span
              className={`${styles.shiftPill} ${
                !activeShift
                  ? styles.shiftInactive
                  : data.today.is_open_today
                    ? styles.shiftOpen
                    : styles.shiftClosed
              }`}
            >
              {!activeShift
                ? 'Shift Non Aktif'
                : data.today.is_open_today
                  ? `${activeShift.nama_shift} · ${activeShift.start_shift.slice(0, 5)}–${activeShift.end_shift.slice(0, 5)} WIB`
                  : 'Di luar jadwal hari ini'}
            </span>
          )}
        </section>

        {data?.missedCheckout && (
          <section className={styles.missedStrip} role="status">
            <div className={styles.missedCopy}>
              <strong>Presensi pulang kemarin ({formatDate(data.missedCheckout.work_date)}) belum tercatat</strong>
              <span>Ambil foto bukti wajah melalui kamera untuk menyelesaikan presensi pulang susulan H+1.</span>
            </div>
            <a className={styles.warningButton} href="/peserta/kamera-presensi">
              Selesaikan H+1
            </a>
          </section>
        )}

        <section className={styles.metrics} aria-label="Ringkasan presensi saya">
          <article className={styles.metric}>
            <span className={styles.metricLabel}>Presensi Masuk Hari Ini</span>
            <div className={styles.metricRow}>
              <span className={`${styles.metricIcon} ${styles.tonePurple}`}><Icon name="in" /></span>
              <strong className={styles.metricValue}>
                {data?.today.check_in_at ? formatTableTime(data.today.check_in_at) : 'BELUM !'}
              </strong>
            </div>
          </article>
          <article className={styles.metric}>
            <span className={styles.metricLabel}>Presensi Pulang Hari Ini</span>
            <div className={styles.metricRow}>
              <span className={`${styles.metricIcon} ${styles.toneGold}`}><Icon name="out" /></span>
              <strong className={`${styles.metricValue} ${!data?.today.check_out_at ? styles.metricValueWarn : ''}`}>
                {data?.today.check_out_at ? formatTableTime(data.today.check_out_at) : 'BELUM !'}
              </strong>
            </div>
          </article>
          <article className={styles.metric}>
            <span className={styles.metricLabel}>Total Kehadiran Bulan Ini</span>
            <div className={styles.metricRow}>
              <span className={`${styles.metricIcon} ${styles.toneTeal}`}><Icon name="count" /></span>
              <strong className={styles.metricValue}>{data?.summary.hadir ?? 0}</strong>
            </div>
          </article>
        </section>

        {error && <p className={styles.feedbackError} role="alert">{error}</p>}

        {data && cameraStageConfig && (
          <section className={styles.card} aria-label="Formulir presensi hari ini">
            <div className={styles.cardHeading}>
              <div>
                <span className={styles.kicker}>Kamera Presensi</span>
                <h2>Presensi dengan kamera</h2>
              </div>
              {actionMode === 'check_out' && data.today.check_in_at ? (
                <span className={`${styles.statusPill} ${styles.toneOk}`}>
                  Masuk {formatClock(data.today.check_in_at)}
                </span>
              ) : !actionMode ? (
                <span className={`${styles.statusPill} ${statusPillClass(data.today.status)}`}>
                  {data.today.status}
                </span>
              ) : null}
            </div>

            <div className={styles.cameraWorkspace}>
              <div
                className={`${styles.cameraStage} ${
                  cameraStageConfig.tone === 'success'
                    ? styles.cameraStageSuccess
                    : cameraStageConfig.tone === 'warning'
                      ? styles.cameraStageWarning
                      : cameraStageConfig.tone === 'danger'
                        ? styles.cameraStageDanger
                        : cameraStageConfig.tone === 'muted'
                          ? styles.cameraStageMuted
                          : ''
                }`}
              >
                {cameraStageConfig.mode === 'navigate' ? (
                  <a
                    className={styles.cameraPromptButton}
                    href="/peserta/kamera-presensi"
                    aria-label={cameraStageConfig.title}
                  >
                    <span className={`${styles.cameraPromptIcon} ${stageIconToneClass(cameraStageConfig.tone)}`}>
                      <Icon name={cameraStageConfig.icon} />
                    </span>
                    <strong className={stageTitleToneClass(cameraStageConfig.tone)}>
                      {cameraStageConfig.title}
                    </strong>
                    <p className={styles.cameraPromptSubtitle}>{cameraStageConfig.subtitle}</p>
                  </a>
                ) : (
                  <div className={styles.cameraPromptStatic} role="status">
                    <span className={`${styles.cameraPromptIcon} ${stageIconToneClass(cameraStageConfig.tone)}`}>
                      <Icon name={cameraStageConfig.icon} />
                    </span>
                    <strong className={stageTitleToneClass(cameraStageConfig.tone)}>
                      {cameraStageConfig.title}
                    </strong>
                    <p className={styles.cameraPromptSubtitle}>{cameraStageConfig.subtitle}</p>
                  </div>
                )}
              </div>
            </div>

            {!actionMode && (
              <div className={styles.receiptRow}>
                <div className={styles.receiptCopy}>
                  <strong>Masuk {formatClock(data.today.check_in_at)} · Pulang {formatClock(data.today.check_out_at)}</strong>
                  <span>
                    {data.today.is_late
                      ? `Terlambat ${data.today.late_duration_label ?? formatLateDurationHms(data.today.late_seconds, data.today.late_minutes)} (${data.today.late_reason ?? '-'})`
                      : data.today.leave_reason
                        ? `${data.today.leave_type ?? 'Izin'}: ${data.today.leave_reason}`
                        : data.today.checkout_outside_radius
                          ? 'Presensi pulang dari luar area kantor diizinkan oleh kebijakan shift.'
                          : 'Catatan sesi kerja hari ini tersimpan pada server.'}
                  </span>
                </div>

                {(data.today.check_in_photo_id || data.today.check_out_photo_id) && (
                  <div className={styles.photoButtons}>
                    {data.today.check_in_photo_id && (
                      <button
                        type="button"
                        className={styles.photoLinkButton}
                        onClick={() => setPreviewPhotoUrl({
                          title: 'Bukti Foto Masuk Hari Ini',
                          url: `/api/peserta/presensi/photos/${data.today.check_in_photo_id}`,
                        })}
                      >
                        Lihat foto masuk
                      </button>
                    )}
                    {data.today.check_out_photo_id && (
                      <button
                        type="button"
                        className={styles.photoLinkButton}
                        onClick={() => setPreviewPhotoUrl({
                          title: 'Bukti Foto Pulang Hari Ini',
                          url: `/api/peserta/presensi/photos/${data.today.check_out_photo_id}`,
                        })}
                      >
                        Lihat foto pulang
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}
          </section>
        )}

        <section className={styles.card} aria-label="Riwayat presensi peserta">
          <div className={styles.cardHeading}>
            <div>
              <span className={styles.kicker}>RIWAYAT KEHADIRAN</span>
              <h2>Daftar presensi bulanan</h2>
            </div>

            <div className={styles.toolbar}>
              <div className={styles.statusSelectWrap}>
                <select
                  aria-label="Filter status riwayat"
                  className={styles.statusSelect}
                  value={statusFilter}
                  onChange={(event) => setStatusFilter(event.target.value)}
                >
                  <option value="all">Semua status</option>
                  <option value="Hadir">Hadir</option>
                  <option value="Izin">Izin</option>
                  <option value="Tidak Hadir">Tidak Hadir</option>
                  <option value="Belum Presensi">Belum Presensi</option>
                  <option value="Belum Presensi Pulang">Belum Presensi Pulang</option>
                </select>
                <svg
                  className={styles.statusSelectChevron}
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="m6 9 6 6 6-6" />
                </svg>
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
          </div>

          <BlueScrollArea className={styles.tableWrap} style={historyScrollStyle}>
            <table ref={historyTableRef} className={styles.table}>
              <thead>
                <tr>
                  <th>Tanggal</th>
                  <th>Masuk</th>
                  <th>Pulang</th>
                  <th>Status</th>
                  <th>Bukti Foto</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan={5} className={styles.emptyCell}>Memuat riwayat presensi...</td>
                  </tr>
                ) : visibleHistory.length ? (
                  visibleHistory.map((item) => (
                    <tr key={item.work_date}>
                      <td>
                        <strong>{formatLongDate(item.work_date)}</strong>
                        <small className={styles.shiftSub}>{item.shift_name}</small>
                      </td>
                      <td>
                        <strong>{formatTableTime(item.check_in_at)}</strong>
                        {item.is_late && <small>Telat {item.late_duration_compact_label ?? formatLateDurationHms(item.late_seconds, item.late_minutes)}</small>}
                      </td>
                      <td>
                        <strong>{formatTableTime(item.check_out_at)}</strong>
                        {item.checkout_outside_radius && <small>Luar radius</small>}
                      </td>
                      <td>
                        <span className={`${styles.statusText} ${statusTextClass(item.status)}`}>
                          {item.status === 'Belum Presensi Pulang'
                            ? 'Belum Presensi Pulang !'
                            : item.status === 'Izin' && item.leave_type
                              ? item.leave_type
                              : item.status}
                        </span>
                        {item.late_reason && <small>{item.late_reason}</small>}
                        {item.leave_reason && <small>{item.leave_type}: {item.leave_reason}</small>}
                        {item.attendance_note && <small>{item.attendance_note}</small>}
                      </td>
                      <td>
                        <div className={styles.photoButtons}>
                          {item.check_in_photo_id && (
                            <button
                              type="button"
                              className={styles.photoThumbButton}
                              aria-label={`Lihat bukti foto masuk ${formatLongDate(item.work_date)}`}
                              title="Lihat foto masuk"
                              onClick={() => setPreviewPhotoUrl({
                                title: `Foto Masuk (${formatDate(item.work_date)})`,
                                url: `/api/peserta/presensi/photos/${item.check_in_photo_id}`,
                              })}
                            >
                              <Icon name="photo" />
                              <span className={styles.photoThumbLabel}>Masuk</span>
                            </button>
                          )}
                          {item.check_out_photo_id && (
                            <button
                              type="button"
                              className={styles.photoThumbButton}
                              aria-label={`Lihat bukti foto pulang ${formatLongDate(item.work_date)}`}
                              title="Lihat foto pulang"
                              onClick={() => setPreviewPhotoUrl({
                                title: `Foto Pulang (${formatDate(item.work_date)})`,
                                url: `/api/peserta/presensi/photos/${item.check_out_photo_id}`,
                              })}
                            >
                              <Icon name="photo" />
                              <span className={styles.photoThumbLabel}>Pulang</span>
                            </button>
                          )}
                          {!item.check_in_photo_id && !item.check_out_photo_id && <span>-</span>}
                        </div>
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={5} className={styles.emptyCell}>
                      {data?.history.length ? 'Tidak ada catatan sesuai filter status.' : 'Belum ada catatan presensi pada bulan ini.'}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </BlueScrollArea>
        </section>
      </div>

      {previewPhotoUrl && (
        <div
          className={styles.modalBackdrop}
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setPreviewPhotoUrl(null);
          }}
        >
          <section className={styles.modalCard} role="dialog" aria-modal="true" aria-labelledby="photo-preview-title">
            <div className={styles.modalHeader}>
              <h3 id="photo-preview-title">{previewPhotoUrl.title}</h3>
              <button
                type="button"
                className={styles.modalCloseButton}
                onClick={() => setPreviewPhotoUrl(null)}
                aria-label="Tutup pratinjau foto"
              >
                ×
              </button>
            </div>
            <img className={styles.modalImage} src={previewPhotoUrl.url} alt={previewPhotoUrl.title} />
          </section>
        </div>
      )}
      {feedbackNotice && (
        <PresensiFeedback
          title={feedbackNotice.title}
          kicker={feedbackNotice.kicker}
          message={feedbackNotice.message}
          detail={feedbackNotice.detail}
          onClose={() => setFeedbackNotice(null)}
        />
      )}
    </UsersPageShell>
  );
}
