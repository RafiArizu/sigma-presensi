import { useRef } from 'react';
import BlueScrollArea, { useTableMaxRowsStyle } from '../../../components/BlueScrollArea';
import { MonthNavigatorField } from '../../../components/AttendanceCalendarBoard';
import SelectDropdown from '../../../components/SelectDropdown';
import type { HistoryItem, PresensiOverview } from '../../../api/pesertaPresensi';
import styles from '../../../styles/pesertaPage/PresensiPage.module.css';
import { formatLateDurationHms } from '../../../utils/lateDuration';
import {
  HISTORY_STATUS_OPTIONS,
  formatClock,
  formatDate,
  formatLongDate,
  formatTableTime,
  resolveDisplayHistoryStatus,
  stageTagToneClass,
  statusPillClass,
  statusTextClass,
  type CameraStageConfig,
} from './presensiUtils';

function PresensiIcon({ name }: { name: 'in' | 'out' | 'count' | 'photo' | 'camera' }) {
  if (name === 'camera') {
    return (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3Z" />
        <circle cx="12" cy="13" r="3.5" />
      </svg>
    );
  }
  if (name === 'photo') {
    return (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <rect x="3" y="5" width="18" height="14" rx="2" />
        <circle cx="8.5" cy="10" r="1.4" />
        <path d="m21 15-4.5-4.5L7 19" />
      </svg>
    );
  }
  const paths: Record<'in' | 'out' | 'count', string> = {
    in: 'M12 6v6l4 2M21 12a9 9 0 1 1-18 0a9 9 0 0 1 18 0Z',
    out: 'M12 6v6l4 2M21 12a9 9 0 1 1-18 0a9 9 0 0 1 18 0Z',
    count: 'M8 2v4m8-4v4M3 10h18M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z',
  };
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={paths[name]} />
    </svg>
  );
}

export function PresensiLoadingSkeleton() {
  return (
    <div className={styles.loadingShell} role="status" aria-live="polite" aria-busy="true">
      <div className={styles.loadingBanner}>
        <span className={styles.loadingSpinner} aria-hidden="true" />
        <div className={styles.loadingCopy}>
          <strong>Memuat data presensi...</strong>
          <span>Menyiapkan status kehadiran hari ini dan daftar riwayat bulanan Anda.</span>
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

      <div className={styles.card} aria-hidden="true">
        <div className={styles.skeletonHeaderRow}>
          <span className={`${styles.skeletonBox} ${styles.skeletonTitle}`} />
          <span className={`${styles.skeletonBox} ${styles.skeletonPill}`} />
        </div>
        <div className={styles.todayGrid}>
          <span className={`${styles.skeletonBox} ${styles.skeletonPanelLg}`} />
          <span className={`${styles.skeletonBox} ${styles.skeletonPanelMd}`} />
        </div>
      </div>

      <div className={styles.card} aria-hidden="true">
        <div className={styles.skeletonHeaderRow}>
          <span className={`${styles.skeletonBox} ${styles.skeletonTitle}`} />
          <span className={`${styles.skeletonBox} ${styles.skeletonControl}`} />
        </div>
        <span className={`${styles.skeletonBox} ${styles.skeletonTable}`} />
      </div>
    </div>
  );
}

export function PresensiMetricsRow({ data }: { data: PresensiOverview | null }) {
  return (
    <section className={styles.metrics} aria-label="Ringkasan presensi hari ini">
      <article className={styles.metric} data-gsap-metric>
        <span className={`${styles.metricIcon} ${styles.toneIn}`}><PresensiIcon name="in" /></span>
        <div className={styles.metricBody}>
          <span className={styles.metricLabel}>Masuk hari ini</span>
          <strong className={`${styles.metricValue} ${!data?.today.check_in_at ? styles.metricValueMuted : ''}`}>
            {data?.today.check_in_at ? `${formatTableTime(data.today.check_in_at)} WIB` : 'Belum'}
          </strong>
        </div>
      </article>
      <article className={styles.metric} data-gsap-metric>
        <span className={`${styles.metricIcon} ${styles.toneOut}`}><PresensiIcon name="out" /></span>
        <div className={styles.metricBody}>
          <span className={styles.metricLabel}>Pulang hari ini</span>
          <strong className={`${styles.metricValue} ${!data?.today.check_out_at ? styles.metricValueMuted : ''}`}>
            {data?.today.check_out_at ? `${formatTableTime(data.today.check_out_at)} WIB` : 'Belum'}
          </strong>
        </div>
      </article>
      <article className={styles.metric} data-gsap-metric>
        <span className={`${styles.metricIcon} ${styles.tonePresent}`}><PresensiIcon name="count" /></span>
        <div className={styles.metricBody}>
          <span className={styles.metricLabel}>Total hadir bulan ini</span>
          <strong className={styles.metricValue} data-gsap-total-hadir>{data?.summary.hadir ?? 0}</strong>
        </div>
      </article>
    </section>
  );
}

export function PresensiTodayCard({
  data,
  cameraStageConfig,
  todayStatusLabel,
  onPreviewPhoto,
}: {
  data: PresensiOverview;
  cameraStageConfig: CameraStageConfig;
  todayStatusLabel: string;
  onPreviewPhoto: (photo: { title: string; url: string }) => void;
}) {
  const activeShift = data.today.active_shift ?? null;
  return (
    <section className={styles.card} aria-label="Presensi hari ini" data-gsap-today-card>
      <div className={styles.cardHeading}>
        <h2 className={styles.cardTitle}>Presensi Hari Ini</h2>
        <span className={`${styles.statusPill} ${statusPillClass(todayStatusLabel, data.today.is_late)}`}>
          {todayStatusLabel}
        </span>
      </div>

      <div className={styles.todayGrid}>
        <div className={styles.cameraPanel} role="status" data-gsap-today-panel>
          <div className={styles.cameraPanelMain}>
            <span className={`${styles.stageTag} ${stageTagToneClass(cameraStageConfig.tone)}`}>
              <span className={styles.stageTagDot} aria-hidden="true" />
              {cameraStageConfig.statusTag}
            </span>
            <h3 className={styles.cameraHeadline}>{cameraStageConfig.headline}</h3>
            <p className={styles.cameraSubtitle}>{cameraStageConfig.subtitle}</p>
          </div>

          <div className={styles.cameraPanelFooter}>
            {cameraStageConfig.mode === 'navigate' && (
              <a
                className={`${styles.cameraActionButton} ${
                  cameraStageConfig.tone === 'warning' ? styles.cameraActionButtonWarn : ''
                }`}
                href="/peserta/kamera-presensi"
              >
                <PresensiIcon name="camera" />
                <span>{cameraStageConfig.ctaLabel ?? 'Buka Kamera Presensi'}</span>
              </a>
            )}
            {cameraStageConfig.footerMeta && (
              <span className={styles.cameraFooterMeta}>{cameraStageConfig.footerMeta}</span>
            )}
          </div>
        </div>

        <div className={styles.todaySummaryPanel} data-gsap-today-panel>
          <dl className={styles.todayClockGrid}>
            <div className={styles.todayClockCell}>
              <dt>Jam masuk</dt>
              <dd>{formatClock(data.today.check_in_at)}</dd>
            </div>
            <div className={styles.todayClockCell}>
              <dt>Jam pulang</dt>
              <dd>{formatClock(data.today.check_out_at)}</dd>
            </div>
          </dl>

          <div className={styles.todayNoteBlock}>
            <span className={styles.todayNoteLabel}>Catatan sesi</span>
            <p className={styles.todayNoteValue}>
              {data.today.is_late
                ? `Terlambat ${data.today.late_duration_label ?? formatLateDurationHms(data.today.late_seconds, data.today.late_minutes)}${data.today.late_reason ? ` · ${data.today.late_reason}` : ''}`
                : data.today.leave_reason
                  ? `${data.today.leave_type ?? 'Izin'}: ${data.today.leave_reason}`
                  : data.today.checkout_outside_radius
                    ? 'Presensi pulang dari luar area kantor diizinkan oleh kebijakan shift.'
                    : activeShift
                      ? `Shift ${activeShift.nama_shift} (${activeShift.start_shift.slice(0, 5)}–${activeShift.end_shift.slice(0, 5)} WIB).`
                      : 'Belum ada jadwal shift aktif hari ini.'}
            </p>
          </div>

          {(data.today.check_in_photo_id || data.today.check_out_photo_id) && (
            <div className={styles.photoButtons}>
              {data.today.check_in_photo_id && (
                <button
                  type="button"
                  className={styles.photoLinkButton}
                  onClick={() => onPreviewPhoto({
                    title: 'Bukti Foto Masuk Hari Ini',
                    url: `/api/peserta/presensi/photos/${data.today.check_in_photo_id}`,
                  })}
                >
                  <PresensiIcon name="photo" />
                  <span>Foto masuk</span>
                </button>
              )}
              {data.today.check_out_photo_id && (
                <button
                  type="button"
                  className={styles.photoLinkButton}
                  onClick={() => onPreviewPhoto({
                    title: 'Bukti Foto Pulang Hari Ini',
                    url: `/api/peserta/presensi/photos/${data.today.check_out_photo_id}`,
                  })}
                >
                  <PresensiIcon name="photo" />
                  <span>Foto pulang</span>
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

export function PresensiHistoryCard({
  month,
  statusFilter,
  loading,
  visibleHistory,
  totalHistoryCount,
  onStatusFilterChange,
  onMonthChange,
  onPreviewPhoto,
}: {
  month: string;
  statusFilter: string;
  loading: boolean;
  visibleHistory: HistoryItem[];
  totalHistoryCount: number;
  onStatusFilterChange: (nextStatus: string) => void;
  onMonthChange: (nextMonth: string) => void;
  onPreviewPhoto: (photo: { title: string; url: string }) => void;
}) {
  const historyTableRef = useRef<HTMLTableElement>(null);
  const historyScrollStyle = useTableMaxRowsStyle(
    historyTableRef,
    visibleHistory.length,
    '--history-max-height',
    5,
    loading,
  );
  const activeStatusLabel = HISTORY_STATUS_OPTIONS.find((option) => option.value === statusFilter)?.label ?? 'Semua status';

  return (
    <section className={styles.card} aria-label="Riwayat kehadiran peserta" data-gsap-history-card>
      <div className={styles.cardHeading}>
        <h2 className={styles.cardTitle}>Riwayat Kehadiran</h2>

        <div className={styles.toolbar}>
          <div className={styles.statusSelectWrap}>
            <SelectDropdown
              ariaLabel="Filter status riwayat"
              value={statusFilter}
              options={HISTORY_STATUS_OPTIONS}
              size="md"
              onChange={onStatusFilterChange}
            />
          </div>

          <div className={styles.monthControlWrap}>
            <MonthNavigatorField month={month} disabled={loading} showLabel={false} comfortable onChange={onMonthChange} />
          </div>
        </div>
      </div>

      <div className={styles.historyBodyWrap} data-gsap-history-body>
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
                  <td colSpan={5} className={styles.emptyCell}>Memuat riwayat kehadiran...</td>
                </tr>
              ) : visibleHistory.length ? (
                visibleHistory.map((item) => (
                  <tr key={item.work_date}>
                    <td>
                      <strong>{formatLongDate(item.work_date)}</strong>
                      <small className={styles.shiftSub}>{item.shift_name}</small>
                    </td>
                    <td className={styles.timeCell}>
                      <strong>{formatTableTime(item.check_in_at)}</strong>
                      {item.is_late && (
                        <small className={styles.lateMeta}>
                          Telat {item.late_duration_compact_label ?? formatLateDurationHms(item.late_seconds, item.late_minutes)}
                        </small>
                      )}
                    </td>
                    <td className={styles.timeCell}>
                      <strong>{formatTableTime(item.check_out_at)}</strong>
                      {item.checkout_outside_radius && <small>Luar radius</small>}
                    </td>
                    <td>
                      <span className={`${styles.statusText} ${statusTextClass(item.status, item.is_late)}`}>
                        {resolveDisplayHistoryStatus(item)}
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
                            onClick={() => onPreviewPhoto({
                              title: `Foto Masuk (${formatDate(item.work_date)})`,
                              url: `/api/peserta/presensi/photos/${item.check_in_photo_id}`,
                            })}
                          >
                            <PresensiIcon name="photo" />
                            <span className={styles.photoThumbLabel}>Masuk</span>
                          </button>
                        )}
                        {item.check_out_photo_id && (
                          <button
                            type="button"
                            className={styles.photoThumbButton}
                            aria-label={`Lihat bukti foto pulang ${formatLongDate(item.work_date)}`}
                            title="Lihat foto pulang"
                            onClick={() => onPreviewPhoto({
                              title: `Foto Pulang (${formatDate(item.work_date)})`,
                              url: `/api/peserta/presensi/photos/${item.check_out_photo_id}`,
                            })}
                          >
                            <PresensiIcon name="photo" />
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
                    {totalHistoryCount ? 'Tidak ada catatan sesuai filter status.' : 'Belum ada catatan kehadiran pada bulan ini.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </BlueScrollArea>

        {!loading && (
          <p className={styles.historyCount}>
            {activeStatusLabel}: <strong>{visibleHistory.length}</strong>
          </p>
        )}
      </div>
    </section>
  );
}
