import { useEffect, useRef, useState, type CSSProperties, type RefObject } from 'react';
import {
  MonthNavigatorField,
  formatCalendarFullDate,
  resolveCalendarDisplayStatus,
  formatCalendarTime,
  type SharedCalendarDayRecord,
} from '../../../components/AttendanceCalendarBoard';
import BlueScrollArea from '../../../components/BlueScrollArea';
import SelectDropdown, { type SelectDropdownOption } from '../../../components/SelectDropdown';
import type {
  AttendanceRecapMetrics,
  LeaveItem,
  MonthlyBreakdownItem,
  RecapStatusFilter,
} from '../../../api/pesertaHome';
import calendarStyles from '../../../styles/components-reusable/AttendanceCalendarCard.module.css';
import styles from '../../../styles/pesertaPage/HomePage.module.css';
import { formatLateDurationHms } from '../../../utils/lateDuration';
import {
  formatClock,
  formatDate,
  formatShortWeekdayDate,
  leaveStatusLabel,
  resolveDayBadgeClass,
  resolveRecapDayToneClass,
  resolveRecapNote,
  resolveRecapTimeLine,
  statusToneClass,
} from './homeAttendanceUtils';

const RECAP_MAX_VISIBLE_CARDS = 5;

function useRecapMaxCardsStyle(
  contentRef: RefObject<HTMLDivElement | null>,
  rowCount: number,
  maxCards = RECAP_MAX_VISIBLE_CARDS,
  enabled = true,
): CSSProperties | undefined {
  const [maxHeight, setMaxHeight] = useState<number | null>(null);

  useEffect(() => {
    if (!enabled || rowCount <= maxCards) {
      setMaxHeight(null);
      return undefined;
    }

    const contentEl = contentRef.current;
    if (!contentEl) return undefined;

    const measure = () => {
      const rows = Array.from(contentEl.querySelectorAll<HTMLElement>('[data-recap-row]'));
      if (rows.length <= maxCards) {
        setMaxHeight(null);
        return;
      }
      const top = contentEl.getBoundingClientRect().top;
      const lastVisibleRow = rows[maxCards - 1];
      const nextHeight = Math.ceil(lastVisibleRow.getBoundingClientRect().bottom - top + 2);
      if (nextHeight <= 0) {
        setMaxHeight(null);
        return;
      }
      setMaxHeight((current) => (current === nextHeight ? current : nextHeight));
    };

    measure();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(measure);
    observer.observe(contentEl);
    return () => observer.disconnect();
  }, [contentRef, enabled, maxCards, rowCount]);

  if (!enabled || rowCount <= maxCards) {
    return { '--recap-max-height': 'none' } as CSSProperties;
  }
  if (maxHeight !== null) {
    return { '--recap-max-height': `${maxHeight}px` } as CSSProperties;
  }
  return undefined;
}

export function HomeIcon({ name }: { name: 'clock' | 'check' | 'alert' | 'request' }) {
  const paths: Record<typeof name, string> = {
    clock: 'M12 6v6l4 2M21 12a9 9 0 1 1-18 0a9 9 0 0 1 18 0Z',
    check: 'M20 6 9 17l-5-5',
    alert: 'M12 9v4m0 4h.01M10.3 3.9 2.5 17.5a1.8 1.8 0 0 0 1.5 2.7h16a1.8 1.8 0 0 0 1.5-2.7L13.7 3.9a1.9 1.9 0 0 0-3.4 0Z',
    request: 'M5 4h14v16H5zM8 8h8M8 12h8M8 16h5',
  };
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={paths[name]} />
    </svg>
  );
}

export function HomeLoadingSkeleton() {
  return (
    <div className={styles.loadingShell} role="status" aria-live="polite" aria-busy="true">
      <div className={styles.loadingBanner}>
        <span className={styles.loadingSpinner} aria-hidden="true" />
        <div className={styles.loadingCopy}>
          <strong>Memuat ringkasan kehadiran...</strong>
          <span>Menyiapkan data kehadiran, kalender bulanan, dan status izin hari ini.</span>
        </div>
      </div>

      <div className={styles.metrics} aria-hidden="true">
        {[0, 1, 2, 3].map((item) => (
          <div className={`${styles.metric} ${styles.skeletonMetric}`} key={item}>
            <span className={`${styles.skeletonBox} ${styles.skeletonIcon}`} />
            <div className={styles.skeletonMetricBody}>
              <span className={`${styles.skeletonBox} ${styles.skeletonLineSm}`} />
              <span className={`${styles.skeletonBox} ${styles.skeletonLineLg}`} />
            </div>
          </div>
        ))}
      </div>

      <div className={styles.workspaceGrid} aria-hidden="true">
        <div className={`${styles.card} ${styles.skeletonMainCard}`}>
          <div className={styles.skeletonHeaderRow}>
            <span className={`${styles.skeletonBox} ${styles.skeletonTitle}`} />
            <span className={`${styles.skeletonBox} ${styles.skeletonControl}`} />
          </div>
          <div className={styles.skeletonCalendarGrid}>
            {Array.from({ length: 14 }, (_, idx) => (
              <span className={`${styles.skeletonBox} ${styles.skeletonCell}`} key={idx} />
            ))}
          </div>
        </div>

        <div className={styles.sideColumn}>
          <div className={styles.card}>
            <span className={`${styles.skeletonBox} ${styles.skeletonTitle}`} />
            <span className={`${styles.skeletonBox} ${styles.skeletonBlockMd}`} />
          </div>
          <div className={styles.card}>
            <span className={`${styles.skeletonBox} ${styles.skeletonTitle}`} />
            <span className={`${styles.skeletonBox} ${styles.skeletonBlockSm}`} />
          </div>
        </div>
      </div>
    </div>
  );
}

export function HomeMetricsRow({
  activeMetrics,
  isAllModePending,
}: {
  activeMetrics: AttendanceRecapMetrics;
  isAllModePending: boolean;
}) {
  const metrics = [
    { label: 'Total hadir', value: isAllModePending ? '…' : activeMetrics.hadir, tone: styles.tonePresent, icon: 'check' as const },
    {
      label: 'Tingkat kehadiran',
      value: isAllModePending ? '…' : `${activeMetrics.attendanceRate}%`,
      progress: isAllModePending ? 0 : activeMetrics.attendanceRate,
      tone: styles.toneRate,
      icon: 'clock' as const,
    },
    { label: 'Tidak hadir', value: isAllModePending ? '…' : activeMetrics.tidakHadir, tone: styles.toneAbsent, icon: 'alert' as const },
    { label: 'Izin / sakit', value: isAllModePending ? '…' : activeMetrics.izin, tone: styles.toneLeave, icon: 'request' as const },
  ];

  return (
    <section className={styles.metrics} aria-label="Ringkasan statistik kehadiran">
      {metrics.map((metric) => (
        <article
          className={`${styles.metric} ${metric.progress !== undefined ? styles.metricWithProgress : ''}`}
          key={metric.label}
          data-gsap-metric
        >
          <span className={`${styles.metricIcon} ${metric.tone}`}>
            <HomeIcon name={metric.icon} />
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
                aria-label="Progres tingkat kehadiran"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={metric.progress}
              >
                <span
                  className={styles.metricProgressFill}
                  data-gsap-progress
                  style={{ transform: `scaleX(${Math.max(0, Math.min(100, metric.progress)) / 100})` }}
                />
              </div>
            )}
          </div>
        </article>
      ))}
    </section>
  );
}

type HomeFullRecapPanelProps = {
  todayDate: string;
  placementRangeLabel: string;
  fullRecapCount: number;
  filteredRecapRows: SharedCalendarDayRecord[];
  groupedVisibleRecap: Array<{ month: string; label: string; rows: SharedCalendarDayRecord[] }>;
  recapStatusFilter: RecapStatusFilter;
  statusDropdownOptions: SelectDropdownOption<RecapStatusFilter>[];
  recapMonthFilter: string | null;
  recapPickerMonth: string;
  controlsDisabled: boolean;
  scrollActive: boolean;
  onStatusFilterChange: (nextStatus: RecapStatusFilter) => void;
  onMonthFilterChange: (nextMonth: string | null) => void;
};

export function HomeFullRecapPanel({
  todayDate,
  placementRangeLabel,
  fullRecapCount,
  filteredRecapRows,
  groupedVisibleRecap,
  recapStatusFilter,
  statusDropdownOptions,
  recapMonthFilter,
  recapPickerMonth,
  controlsDisabled,
  scrollActive,
  onStatusFilterChange,
  onMonthFilterChange,
}: HomeFullRecapPanelProps) {
  const recapContentRef = useRef<HTMLDivElement | null>(null);
  const recapScrollStyle = useRecapMaxCardsStyle(
    recapContentRef,
    filteredRecapRows.length,
    RECAP_MAX_VISIBLE_CARDS,
    scrollActive,
  );

  useEffect(() => {
    const scroller = recapContentRef.current?.parentElement;
    if (scroller) {
      scroller.scrollTop = 0;
    }
  }, [recapMonthFilter, recapStatusFilter]);

  if (fullRecapCount === 0) {
    return (
      <div className={styles.compactEmpty}>
        <strong>Belum ada data kehadiran pada rentang penempatan aktif</strong>
        <span>Catatan antara {placementRangeLabel} akan tampil di sini.</span>
      </div>
    );
  }

  return (
    <>
      <div className={styles.recapFilterBar}>
        <div className={styles.recapStatusSelect}>
          <SelectDropdown<RecapStatusFilter>
            ariaLabel="Filter status kehadiran"
            size="md"
            value={recapStatusFilter}
            options={statusDropdownOptions}
            onChange={onStatusFilterChange}
          />
        </div>

        <div className={styles.recapDateControl}>
          {recapMonthFilter && (
            <button
              type="button"
              className={styles.inlineResetLink}
              onClick={() => onMonthFilterChange(null)}
            >
              Semua bulan
            </button>
          )}
          <MonthNavigatorField
            month={recapPickerMonth}
            disabled={controlsDisabled}
            showLabel={false}
            comfortable
            onChange={onMonthFilterChange}
          />
        </div>
      </div>

      {groupedVisibleRecap.length > 0 ? (
        <BlueScrollArea
          className={`${styles.recapScrollArea} ${
            filteredRecapRows.length > RECAP_MAX_VISIBLE_CARDS ? styles.recapScrollAreaActive : ''
          }`.trim()}
          style={recapScrollStyle}
        >
          <div ref={recapContentRef} className={styles.recapMonthGroups}>
            {groupedVisibleRecap.map((group) => (
              <section className={styles.recapMonthGroup} key={group.month} aria-label={group.label}>
                <h3 className={styles.recapMonthHeading}>{group.label}</h3>
                <div className={styles.recapList}>
                  {group.rows.map((row) => {
                    const statusLabel = resolveCalendarDisplayStatus(row, row.status);
                    const timeLine = resolveRecapTimeLine(row);
                    const note = resolveRecapNote(row);
                    return (
                      <article className={styles.recapRow} key={row.date} data-recap-row>
                        <span className={`${styles.recapDayNum} ${resolveRecapDayToneClass(row)}`} aria-hidden="true">
                          {row.day}
                        </span>
                        <div className={styles.recapRowMain}>
                          <div className={styles.recapRowTop}>
                            <div className={styles.recapRowTitleWrap}>
                              <strong className={styles.recapRowTitle}>{formatShortWeekdayDate(row.date)}</strong>
                              {row.date === todayDate && (
                                <span className={styles.recapTodayBadge}>Hari ini</span>
                              )}
                            </div>
                            <span className={`${calendarStyles.statusPill} ${resolveDayBadgeClass(row)}`}>
                              {statusLabel}
                            </span>
                          </div>
                          {timeLine && <p className={styles.recapRowMeta}>{timeLine}</p>}
                          {note && <p className={styles.recapRowNote}>{note}</p>}
                        </div>
                      </article>
                    );
                  })}
                </div>
              </section>
            ))}
          </div>
        </BlueScrollArea>
      ) : (
        <div className={styles.compactEmpty}>
          <strong>Tidak ada catatan sesuai filter</strong>
          <span>Ubah filter status atau bulan untuk melihat catatan kehadiran lainnya.</span>
        </div>
      )}

      <div className={styles.recapFooter}>
        <span className={styles.recapFooterCount}>
          {filteredRecapRows.length > RECAP_MAX_VISIBLE_CARDS
            ? `Menampilkan ${RECAP_MAX_VISIBLE_CARDS} dari ${filteredRecapRows.length} catatan · Scroll untuk lainnya`
            : `${filteredRecapRows.length} catatan`}
        </span>
        <a className={styles.sectionLink} href="/peserta/presensi">
          Lihat riwayat lengkap
        </a>
      </div>
    </>
  );
}

export function HomeSelectedDateCard({
  record,
  todayDate,
}: {
  record: SharedCalendarDayRecord;
  todayDate?: string;
}) {
  return (
    <article
      className={styles.card}
      aria-live="polite"
      aria-label="Detail tanggal terpilih"
      data-gsap-side
      data-gsap-detail-card
    >
      <div className={styles.cardHeading}>
        <h2 className={styles.cardTitle}>Detail Tanggal</h2>
        <span className={`${calendarStyles.statusPill} ${resolveDayBadgeClass(record)}`}>
          {resolveCalendarDisplayStatus(record, record.status)}
        </span>
      </div>

      <div className={styles.detailDateRow} data-gsap-detail-item>
        <span className={styles.detailDayBadge} aria-hidden="true">{record.day}</span>
        <div className={styles.detailDateMeta}>
          <strong>{formatCalendarFullDate(record.date)}</strong>
          {record.date === todayDate && <span>Hari ini</span>}
        </div>
      </div>

      <dl className={styles.detailGrid}>
        <div className={styles.detailCell} data-gsap-detail-item>
          <dt>Jam masuk</dt>
          <dd>{record.check_in_at ? `${formatCalendarTime(record.check_in_at)} WIB` : '-'}</dd>
        </div>
        <div className={styles.detailCell} data-gsap-detail-item>
          <dt>Jam pulang</dt>
          <dd>{record.check_out_at ? `${formatCalendarTime(record.check_out_at)} WIB` : '-'}</dd>
        </div>
        {record.is_late && (
          <div className={`${styles.detailCell} ${styles.detailCellFull}`} data-gsap-detail-item>
            <dt>Keterlambatan ({record.late_duration_compact_label ?? formatLateDurationHms(record.late_seconds, record.late_minutes)})</dt>
            <dd>{record.late_reason || '-'}</dd>
          </div>
        )}
        {record.checkout_outside_radius && (
          <div className={`${styles.detailCell} ${styles.detailCellFull}`} data-gsap-detail-item>
            <dt>Lokasi pulang</dt>
            <dd>Di luar area kantor</dd>
          </div>
        )}
        {resolveRecapNote(record) && !record.is_late && (
          <div className={`${styles.detailCell} ${styles.detailCellFull}`} data-gsap-detail-item>
            <dt>Keterangan</dt>
            <dd>{resolveRecapNote(record)}</dd>
          </div>
        )}
      </dl>
    </article>
  );
}

export function HomeMonthlyBreakdownCard({
  items,
  selectedMonth,
  onSelectMonth,
}: {
  items: MonthlyBreakdownItem[];
  selectedMonth: string | null;
  onSelectMonth: (nextMonth: string | null) => void;
}) {
  return (
    <article className={styles.card} aria-label="Ringkasan kehadiran per bulan" data-gsap-side>
      <div className={styles.cardHeading}>
        <h2 className={styles.cardTitle}>Ringkasan per Bulan</h2>
        {selectedMonth && (
          <button
            type="button"
            className={styles.inlineResetLink}
            onClick={() => onSelectMonth(null)}
          >
            Semua bulan
          </button>
        )}
      </div>

      {items.length > 0 ? (
        <div className={styles.monthlyList}>
          {items.map((item) => {
            const isSelected = selectedMonth === item.month;
            return (
              <button
                key={item.month}
                type="button"
                className={`${styles.monthlyItem} ${isSelected ? styles.monthlyItemActive : ''}`}
                aria-pressed={isSelected}
                onClick={() => onSelectMonth(isSelected ? null : item.month)}
              >
                <div className={styles.monthlyItemTop}>
                  <strong>{item.label}</strong>
                  <span>{item.summary.attendanceRate}%</span>
                </div>
                <div className={styles.monthlyProgressTrack} aria-hidden="true">
                  <span
                    className={styles.monthlyProgressFill}
                    data-gsap-monthly-progress
                    data-target-scale={String(Math.max(0, Math.min(100, item.summary.attendanceRate)) / 100)}
                    style={{ transform: `scaleX(${Math.max(0, Math.min(100, item.summary.attendanceRate)) / 100})` }}
                  />
                </div>
                <div className={styles.monthlyItemMeta}>
                  <span>{item.summary.hadir}/{item.summary.totalTerjadwal} sesi hadir</span>
                  <span>
                    {item.summary.tidakHadir > 0 ? `${item.summary.tidakHadir} tidak hadir` : '0 tidak hadir'}
                    {item.summary.izin > 0 ? ` · ${item.summary.izin} izin` : ''}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      ) : (
        <div className={styles.compactEmpty}>
          <strong>Belum ada bulan berjalan</strong>
          <span>Ringkasan bulanan muncul saat masa penempatan dimulai.</span>
        </div>
      )}
    </article>
  );
}

export function HomeTodayLeaveCard({
  isInitialLoading,
  hasCheckedInToday,
  checkInAt,
  todayLeaveStatus,
}: {
  isInitialLoading: boolean;
  hasCheckedInToday: boolean;
  checkInAt: string | null | undefined;
  todayLeaveStatus: LeaveItem | null;
}) {
  return (
    <article className={styles.card} aria-label="Status pengajuan izin hari ini" data-gsap-side data-gsap-leave-card>
      <div className={styles.cardHeading}>
        <h2 className={styles.cardTitle}>Status Pengajuan Izin Hari Ini</h2>
        <a className={styles.sectionLink} href="/peserta/pengajuan-izin">
          Riwayat
        </a>
      </div>

      {isInitialLoading ? (
        <div className={styles.compactEmpty}>
          <strong>Memuat status izin hari ini...</strong>
          <span>Menyelaraskan data kehadiran dan pengajuan izin Anda.</span>
        </div>
      ) : hasCheckedInToday ? (
        <div className={styles.todayLeaveNotice} role="status">
          <span className={styles.todayLeaveNoticeIcon}>
            <HomeIcon name="check" />
          </span>
          <div className={styles.todayLeaveNoticeCopy}>
            <strong>Anda sudah presensi masuk hari ini, tidak bisa mengajukan izin</strong>
            {checkInAt && <small>Presensi masuk tercatat pukul {formatClock(checkInAt)}</small>}
          </div>
        </div>
      ) : todayLeaveStatus ? (
        <div className={styles.leaveItem}>
          <div className={styles.leaveItemLeading}>
            <span className={styles.leaveItemIcon}>
              <HomeIcon name="request" />
            </span>
            <div className={styles.leaveItemCopy}>
              <strong>
                {todayLeaveStatus.type} ·{' '}
                {todayLeaveStatus.start_date === todayLeaveStatus.end_date
                  ? formatDate(todayLeaveStatus.start_date)
                  : `${formatDate(todayLeaveStatus.start_date)} – ${formatDate(todayLeaveStatus.end_date)}`}
              </strong>
              <small>
                {todayLeaveStatus.decision_reason
                  ? `Staff: ${todayLeaveStatus.decision_reason}`
                  : todayLeaveStatus.reason}
              </small>
            </div>
          </div>
          <span className={`${styles.statusPill} ${statusToneClass(todayLeaveStatus.status)}`}>
            {leaveStatusLabel(todayLeaveStatus.status)}
          </span>
        </div>
      ) : (
        <div className={styles.compactEmpty}>
          <strong>Belum ada pengajuan izin hari ini</strong>
          <span>Ajukan izin atau sakit jika berhalangan hadir hari ini.</span>
          <a className={styles.emptyActionBtn} href="/peserta/pengajuan-izin">
            Ajukan izin
          </a>
        </div>
      )}
    </article>
  );
}
