import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import gsap from 'gsap';
import BlueScrollArea from './BlueScrollArea';
import styles from '../styles/components-reusable/AttendanceCalendarCard.module.css';
import { formatLateDurationHms } from '../utils/lateDuration';

export type SharedCalendarDayStatus =
  | 'Hadir'
  | 'Izin'
  | 'Tidak Hadir'
  | 'Belum Presensi'
  | 'Belum Presensi Pulang'
  | 'Non Aktif'
  | 'Libur'
  | 'Tidak Ada Jadwal';

export type SharedCalendarDayRecord = {
  date: string;
  day: number;
  status: SharedCalendarDayStatus;
  check_in_at: string | null;
  check_out_at: string | null;
  check_in_photo_id?: string | null;
  check_out_photo_id?: string | null;
  check_in_by_staff?: boolean;
  check_out_by_staff?: boolean;
  is_late?: boolean;
  late_minutes?: number;
  late_seconds?: number;
  late_duration_compact_label?: string;
  late_reason?: string | null;
  checkout_outside_radius?: boolean;
  leave_type: string | null;
  leave_reason: string | null;
  attendance_note?: string | null;
  can_late_checkout?: boolean;
};

export type SharedCalendarSummary = {
  hadir: number;
  izin: number;
  tidakHadir: number;
  belumPresensi: number;
  totalTerjadwal: number;
};

type StatusMeta = {
  cellClass: string;
  badgeClass: string;
  label: string;
};

const WEEKDAY_LABELS = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'] as const;
const MONTH_SHORT_LABELS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'] as const;
const MONTH_FULL_LABELS = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
] as const;

export const CALENDAR_STATUS_STYLE_MAP: Record<SharedCalendarDayStatus, StatusMeta> = {
  'Hadir': { cellClass: styles.cellPresent, badgeClass: styles.badgePresent, label: 'Hadir' },
  'Izin': { cellClass: styles.cellLeave, badgeClass: styles.badgeLeave, label: 'Izin' },
  'Tidak Hadir': { cellClass: styles.cellAbsent, badgeClass: styles.badgeAbsent, label: 'Tidak Hadir' },
  'Belum Presensi': { cellClass: styles.cellPending, badgeClass: styles.badgePending, label: 'Belum' },
  'Belum Presensi Pulang': { cellClass: styles.cellPendingCheckout, badgeClass: styles.badgePendingCheckout, label: 'Belum Pulang' },
  'Non Aktif': { cellClass: styles.cellInactive, badgeClass: styles.badgeInactive, label: 'Non Aktif' },
  'Libur': { cellClass: styles.cellHoliday, badgeClass: styles.badgeHoliday, label: 'Libur' },
  'Tidak Ada Jadwal': { cellClass: styles.cellEmpty, badgeClass: '', label: '' },
};

export function getCurrentJakartaMonth(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date()).slice(0, 7);
}

export function shiftCalendarMonth(month: string, delta: number): string {
  const [yearStr, monthStr] = month.split('-');
  const date = new Date(Date.UTC(Number(yearStr), Number(monthStr) - 1 + delta, 1));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
}

export function formatCalendarMonthTitle(month: string): string {
  const date = new Date(`${month}-01T00:00:00+07:00`);
  if (Number.isNaN(date.getTime())) return month;
  return new Intl.DateTimeFormat('id-ID', { month: 'long', year: 'numeric', timeZone: 'Asia/Jakarta' }).format(date);
}

export function formatCalendarFullDate(value: string): string {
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

export function formatCalendarTime(value: string | null): string {
  if (!value) return '-';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '-';
  return new Intl.DateTimeFormat('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Jakarta',
  }).format(date);
}

function buildCalendarSlots(month: string, days: SharedCalendarDayRecord[]): Array<SharedCalendarDayRecord | null> {
  if (!days.length) return [];
  const firstDate = new Date(`${month}-01T00:00:00Z`);
  const mondayFirstOffset = (firstDate.getUTCDay() + 6) % 7;
  const slots: Array<SharedCalendarDayRecord | null> = Array.from({ length: mondayFirstOffset }, () => null);
  for (const day of days) slots.push(day);
  while (slots.length % 7 !== 0) slots.push(null);
  return slots;
}

export function MonthNavigatorField({
  month,
  disabled,
  onChange,
  showLabel = true,
  comfortable = false,
}: {
  month: string;
  disabled: boolean;
  onChange: (nextMonth: string) => void;
  showLabel?: boolean;
  comfortable?: boolean;
}) {
  const popoverId = useId();
  const anchorRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const popoverTlRef = useRef<gsap.core.Timeline | null>(null);
  const yearSlideDirRef = useRef<number>(0);

  const currentJakartaMonth = getCurrentJakartaMonth();
  const parsedYear = Number(month.slice(0, 4)) || Number(currentJakartaMonth.slice(0, 4));
  const [pickerOpen, setPickerOpen] = useState(false);
  const [popoverMounted, setPopoverMounted] = useState(false);
  const [pickerYear, setPickerYear] = useState(parsedYear);

  useEffect(() => {
    if (pickerOpen) {
      setPickerYear(parsedYear);
      setPopoverMounted(true);
    }
  }, [pickerOpen, parsedYear]);

  useEffect(() => {
    if (disabled && pickerOpen) {
      setPickerOpen(false);
    }
  }, [disabled, pickerOpen]);

  useEffect(() => {
    if (!pickerOpen) return undefined;
    const handleOutside = (event: MouseEvent) => {
      if (anchorRef.current && !anchorRef.current.contains(event.target as Node)) {
        setPickerOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        setPickerOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [pickerOpen]);

  useLayoutEffect(() => {
    if (!popoverMounted) return undefined;
    const el = popoverRef.current;
    if (!el) return undefined;

    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    popoverTlRef.current?.kill();

    if (reduced) {
      if (!pickerOpen) setPopoverMounted(false);
      return undefined;
    }

    const monthCells = el.querySelectorAll<HTMLElement>('[data-gsap-month-cell]');
    const tl = gsap.timeline({
      onComplete: () => {
        if (!pickerOpen) {
          setPopoverMounted(false);
        }
      },
    });

    const origin = window.matchMedia('(max-width: 560px)').matches ? 'top center' : 'top right';
    if (pickerOpen) {
      gsap.set(el, { transformOrigin: origin });
      tl.fromTo(
        el,
        { opacity: 0, y: -8, scale: 0.95 },
        { opacity: 1, y: 0, scale: 1, duration: 0.26, ease: 'power3.out', clearProps: 'transform,opacity' },
        0,
      );
      if (monthCells.length > 0) {
        tl.fromTo(
          monthCells,
          { opacity: 0, y: -4 },
          { opacity: 1, y: 0, duration: 0.18, stagger: 0.012, ease: 'power2.out', clearProps: 'transform,opacity' },
          0.04,
        );
      }
    } else {
      gsap.set(el, { transformOrigin: origin });
      tl.to(el, {
        opacity: 0,
        y: -6,
        scale: 0.96,
        duration: 0.15,
        ease: 'power2.in',
      });
    }

    popoverTlRef.current = tl;
    return () => {
      tl.kill();
    };
  }, [pickerOpen, popoverMounted]);

  useLayoutEffect(() => {
    const dir = yearSlideDirRef.current;
    if (!dir || !pickerOpen || !gridRef.current) return;
    yearSlideDirRef.current = 0;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    gsap.fromTo(
      gridRef.current,
      { opacity: 0.45, x: dir * 10 },
      { opacity: 1, x: 0, duration: 0.2, ease: 'power2.out', clearProps: 'transform,opacity' },
    );
  }, [pickerYear, pickerOpen]);

  function handleYearStep(delta: number) {
    yearSlideDirRef.current = delta;
    setPickerYear((year) => Math.max(1900, Math.min(2100, year + delta)));
  }

  function selectMonthValue(nextMonth: string) {
    setPickerOpen(false);
    if (nextMonth !== month) {
      onChange(nextMonth);
    }
    triggerRef.current?.focus();
  }

  return (
    <div className={styles.controlField}>
      {showLabel && <span>Bulan</span>}
      <div className={styles.monthPickerAnchor} ref={anchorRef}>
        <div className={`${styles.monthNavigator} ${comfortable ? styles.monthNavigatorComfortable : ''}`}>
          <button
            type="button"
            className={styles.navButton}
            aria-label="Bulan sebelumnya"
            disabled={disabled}
            onClick={() => {
              setPickerOpen(false);
              onChange(shiftCalendarMonth(month, -1));
            }}
          >
            ‹
          </button>
          <div className={styles.monthPickerWrap}>
            <button
              ref={triggerRef}
              type="button"
              className={`${styles.monthDisplayButton} ${pickerOpen ? styles.monthDisplayButtonOpen : ''}`}
              aria-haspopup="dialog"
              aria-expanded={pickerOpen}
              aria-controls={popoverId}
              aria-label={`Pilih bulan rekap, saat ini ${formatCalendarMonthTitle(month)}`}
              disabled={disabled}
              onClick={() => {
                if (disabled) return;
                setPickerOpen((open) => !open);
              }}
            >
              <span>{formatCalendarMonthTitle(month)}</span>
              <svg
                className={styles.monthDisplayIcon}
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.9"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <rect x="3" y="5" width="18" height="16" rx="2" />
                <line x1="16" y1="3" x2="16" y2="7" />
                <line x1="8" y1="3" x2="8" y2="7" />
                <line x1="3" y1="10" x2="21" y2="10" />
              </svg>
            </button>
          </div>
          <button
            type="button"
            className={styles.navButton}
            aria-label="Bulan berikutnya"
            disabled={disabled}
            onClick={() => {
              setPickerOpen(false);
              onChange(shiftCalendarMonth(month, 1));
            }}
          >
            ›
          </button>
        </div>

        {popoverMounted && (
          <div
            ref={popoverRef}
            id={popoverId}
            className={styles.monthPickerPopover}
            role="dialog"
            aria-label="Pilih bulan dan tahun"
          >
            <div className={styles.monthPickerHeader}>
              <button
                type="button"
                className={styles.monthPickerYearBtn}
                aria-label="Tahun sebelumnya"
                onClick={() => handleYearStep(-1)}
              >
                ‹
              </button>
              <strong className={styles.monthPickerYearLabel}>{pickerYear}</strong>
              <button
                type="button"
                className={styles.monthPickerYearBtn}
                aria-label="Tahun berikutnya"
                onClick={() => handleYearStep(1)}
              >
                ›
              </button>
            </div>

            <div ref={gridRef} className={styles.monthPickerGrid}>
              {MONTH_SHORT_LABELS.map((shortLabel, idx) => {
                const candidate = `${pickerYear}-${String(idx + 1).padStart(2, '0')}`;
                const isSelected = candidate === month;
                const isCurrent = candidate === currentJakartaMonth;
                return (
                  <button
                    key={candidate}
                    type="button"
                    data-gsap-month-cell
                    aria-pressed={isSelected}
                    aria-label={`${MONTH_FULL_LABELS[idx]} ${pickerYear}`}
                    className={[
                      styles.monthPickerCell,
                      isCurrent ? styles.monthPickerCellCurrent : '',
                      isSelected ? styles.monthPickerCellSelected : '',
                    ].filter(Boolean).join(' ')}
                    onClick={() => selectMonthValue(candidate)}
                  >
                    {shortLabel}
                  </button>
                );
              })}
            </div>

            <div className={styles.monthPickerFooter}>
              <button
                type="button"
                className={styles.monthPickerTodayBtn}
                onClick={() => selectMonthValue(currentJakartaMonth)}
              >
                Bulan ini
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export function resolveCalendarDisplayStatus(
  record: Pick<SharedCalendarDayRecord, 'status' | 'leave_type' | 'is_late'>,
  fallbackLabel: string,
): string {
  if (record.status === 'Izin' && record.leave_type) {
    return record.leave_type;
  }
  if (record.status === 'Hadir' && record.is_late) {
    return 'Hadir (Telat)';
  }
  return fallbackLabel;
}

function resolveCleanCellCue(record: SharedCalendarDayRecord): { circleClass: string; caption: string; captionClass: string } {
  if (record.status === 'Hadir' && record.is_late) {
    return { circleClass: styles.cleanCircleLate, caption: 'Telat', captionClass: styles.cleanCaptionLate };
  }
  if (record.status === 'Hadir') {
    return { circleClass: styles.cleanCirclePresent, caption: 'Hadir', captionClass: styles.cleanCaptionPresent };
  }
  if (record.status === 'Izin') {
    return { circleClass: styles.cleanCircleWarn, caption: record.leave_type ?? 'Izin', captionClass: styles.cleanCaptionWarn };
  }
  if (record.status === 'Tidak Hadir') {
    return { circleClass: styles.cleanCircleAbsent, caption: 'Alpa', captionClass: styles.cleanCaptionAbsent };
  }
  if (record.status === 'Belum Presensi Pulang') {
    return { circleClass: styles.cleanCirclePending, caption: 'Pulang', captionClass: styles.cleanCaptionPending };
  }
  if (record.status === 'Belum Presensi') {
    return { circleClass: styles.cleanCirclePending, caption: 'Belum', captionClass: styles.cleanCaptionPending };
  }
  if (record.status === 'Libur') {
    return { circleClass: styles.cleanCircleMuted, caption: 'Libur', captionClass: styles.cleanCaptionMuted };
  }
  if (record.status === 'Non Aktif') {
    return { circleClass: styles.cleanCircleMuted, caption: 'Nonaktif', captionClass: styles.cleanCaptionMuted };
  }
  return { circleClass: '', caption: '', captionClass: '' };
}

export default function AttendanceCalendarBoard({
  month,
  today,
  days,
  summary,
  selectedDate,
  onSelectDate,
  inactiveNotice,
  renderExtraDetailItems,
  showOverview = true,
  showPeriodBadge = true,
  showDetailBar = true,
  variant = 'default',
}: {
  month: string;
  today: string;
  days: SharedCalendarDayRecord[];
  summary: SharedCalendarSummary;
  selectedDate: string;
  onSelectDate: (date: string) => void;
  inactiveNotice?: ReactNode;
  renderExtraDetailItems?: (activeDay: SharedCalendarDayRecord) => ReactNode;
  showOverview?: boolean;
  showPeriodBadge?: boolean;
  showDetailBar?: boolean;
  variant?: 'default' | 'clean';
}) {
  const calendarSlots = useMemo(
    () => buildCalendarSlots(month, days),
    [days, month],
  );

  const activeDay = useMemo(
    () => days.find((item) => item.date === selectedDate) ?? days[0] ?? null,
    [days, selectedDate],
  );

  const statItems = [
    { label: 'Hadir', count: summary.hadir, dotClass: styles.dotPresent },
    { label: 'Izin', count: summary.izin, dotClass: styles.dotLeave },
    { label: 'Tidak Hadir', count: summary.tidakHadir, dotClass: styles.dotAbsent },
    { label: 'Belum Presensi', count: summary.belumPresensi, dotClass: styles.dotPending },
  ];

  return (
    <>
      {showOverview && (
        <div
          className={`${styles.overviewGrid} ${!showPeriodBadge ? styles.overviewGridNoPeriod : ''}`}
          aria-label="Ringkasan status bulan ini"
        >
          {showPeriodBadge && (
            <div className={styles.monthBadgeCard}>
              <span>Periode</span>
              <strong>{formatCalendarMonthTitle(month)}</strong>
            </div>
          )}
          {statItems.map((item) => (
            <div className={styles.statTile} key={item.label}>
              <span className={styles.statLabelGroup}>
                <span className={`${styles.statDot} ${item.dotClass}`} aria-hidden="true" />
                <span className={styles.statLabel}>{item.label}</span>
              </span>
              <strong className={styles.statCount}>{item.count}</strong>
            </div>
          ))}
        </div>
      )}

      {inactiveNotice}

      {variant === 'clean' ? (
        <div className={styles.cleanCalendarWrap}>
          <div className={styles.cleanGrid} role="grid" aria-label={`Kalender kehadiran ${formatCalendarMonthTitle(month)}`}>
            <div className={styles.cleanWeekdayRow} role="row">
              {WEEKDAY_LABELS.map((weekday, idx) => (
                <div
                  key={weekday}
                  className={`${styles.cleanWeekdayCell} ${idx >= 5 ? styles.weekdayWeekend : ''}`}
                  role="columnheader"
                >
                  {weekday}
                </div>
              ))}
            </div>

            <div className={styles.cleanDaysGrid}>
              {calendarSlots.map((slot, index) => {
                if (!slot) {
                  return <div key={`empty-${index}`} className={styles.cleanEmptySlot} aria-hidden="true" />;
                }
                const meta = CALENDAR_STATUS_STYLE_MAP[slot.status] ?? CALENDAR_STATUS_STYLE_MAP['Tidak Ada Jadwal'];
                const statusLabel = resolveCalendarDisplayStatus(slot, meta.label);
                const cue = resolveCleanCellCue(slot);
                const isToday = slot.date === today;
                const isSelected = activeDay?.date === slot.date;
                return (
                  <button
                    key={slot.date}
                    type="button"
                    className={`${styles.cleanDayCell} ${isSelected ? styles.cleanDayCellSelected : ''}`}
                    aria-pressed={isSelected}
                    aria-label={`${formatCalendarFullDate(slot.date)}, status ${statusLabel || slot.status}`}
                    onClick={() => onSelectDate(slot.date)}
                  >
                    <span
                      className={`${styles.cleanDayCircle} ${cue.circleClass} ${isToday ? styles.cleanDayCircleToday : ''}`}
                    >
                      {slot.day}
                    </span>
                    {cue.caption && (
                      <span className={`${styles.cleanDayCaption} ${cue.captionClass}`}>{cue.caption}</span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          <div className={styles.cleanLegend} aria-label="Keterangan warna status kalender">
            <span className={styles.cleanLegendItem}>
              <span className={`${styles.statDot} ${styles.dotPresent}`} aria-hidden="true" />
              Hadir
            </span>
            <span className={styles.cleanLegendItem}>
              <span className={`${styles.statDot} ${styles.dotLate}`} aria-hidden="true" />
              Telat
            </span>
            <span className={styles.cleanLegendItem}>
              <span className={`${styles.statDot} ${styles.dotLeave}`} aria-hidden="true" />
              Izin
            </span>
            <span className={styles.cleanLegendItem}>
              <span className={`${styles.statDot} ${styles.dotAbsent}`} aria-hidden="true" />
              Tidak Hadir
            </span>
            <span className={styles.cleanLegendItem}>
              <span className={`${styles.statDot} ${styles.dotPending}`} aria-hidden="true" />
              Belum Selesai
            </span>
            <span className={styles.cleanLegendItem}>
              <span className={`${styles.statDot} ${styles.dotHoliday}`} aria-hidden="true" />
              Libur
            </span>
          </div>
        </div>
      ) : (
        <div className={styles.calendarFrame}>
          <BlueScrollArea className={styles.calendarScroll}>
            <div className={styles.calendarGrid} role="grid" aria-label={`Kalender presensi ${formatCalendarMonthTitle(month)}`}>
              <div className={styles.weekdayRow} role="row">
                {WEEKDAY_LABELS.map((weekday, idx) => (
                  <div
                    key={weekday}
                    className={`${styles.weekdayCell} ${idx >= 5 ? styles.weekdayWeekend : ''}`}
                    role="columnheader"
                  >
                    {weekday}
                  </div>
                ))}
              </div>

              <div className={styles.daysGrid}>
                {calendarSlots.map((slot, index) => {
                  if (!slot) {
                    return <div key={`empty-${index}`} className={styles.emptySlot} aria-hidden="true" />;
                  }
                  const meta = CALENDAR_STATUS_STYLE_MAP[slot.status] ?? CALENDAR_STATUS_STYLE_MAP['Tidak Ada Jadwal'];
                  const statusLabel = resolveCalendarDisplayStatus(slot, meta.label);
                  const isToday = slot.date === today;
                  const isSelected = activeDay?.date === slot.date;
                  return (
                    <button
                      key={slot.date}
                      type="button"
                      className={`${styles.dayCell} ${meta.cellClass} ${isSelected ? styles.dayCellSelected : ''}`}
                      aria-pressed={isSelected}
                      aria-label={`${formatCalendarFullDate(slot.date)}, status ${statusLabel || slot.status}`}
                      onClick={() => onSelectDate(slot.date)}
                    >
                      <div className={styles.dayTop}>
                        <span className={`${styles.dayNumber} ${isToday ? styles.dayNumberToday : ''}`}>
                          {slot.day}
                        </span>
                        {isToday && <span className={styles.todayDot}>Hari ini</span>}
                      </div>
                      <div className={styles.dayBody}>
                        {statusLabel ? (
                          <span className={`${styles.statusPill} ${meta.badgeClass}`}>{statusLabel}</span>
                        ) : (
                          <span className={styles.dayRestMark} aria-hidden="true">·</span>
                        )}
                        {slot.check_in_at && (
                          <span className={styles.dayTime}>{formatCalendarTime(slot.check_in_at)}</span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </BlueScrollArea>
        </div>
      )}

      {showDetailBar && activeDay && (
        <div className={styles.detailBar} aria-live="polite">
          <div className={styles.detailDateBox}>
            <span className={styles.detailDayNum} aria-hidden="true">{activeDay.day}</span>
            <div className={styles.detailDateGroup}>
              <small>Detail tanggal terpilih</small>
              <strong>{formatCalendarFullDate(activeDay.date)}</strong>
            </div>
          </div>
          <div className={styles.detailMetrics}>
            <div className={styles.detailItem}>
              <span>Status</span>
              <span className={`${styles.statusPill} ${(CALENDAR_STATUS_STYLE_MAP[activeDay.status]?.badgeClass) || styles.badgeEmpty}`}>
                {resolveCalendarDisplayStatus(activeDay, activeDay.status)}
              </span>
            </div>
            <div className={styles.detailItem}>
              <span>Jam masuk</span>
              <strong>{formatCalendarTime(activeDay.check_in_at)}</strong>
            </div>
            <div className={styles.detailItem}>
              <span>Jam pulang</span>
              <strong>{formatCalendarTime(activeDay.check_out_at)}</strong>
            </div>
            {activeDay.is_late && (
              <div className={styles.detailItem}>
                <span>Keterangan telat ({activeDay.late_duration_compact_label ?? formatLateDurationHms(activeDay.late_seconds, activeDay.late_minutes)})</span>
                <strong>{activeDay.late_reason || '-'}</strong>
              </div>
            )}
            {activeDay.checkout_outside_radius && (
              <div className={styles.detailItem}>
                <span>Lokasi pulang</span>
                <strong>Di luar area kantor</strong>
              </div>
            )}
            {activeDay.attendance_note && (
              <div className={styles.detailItem}>
                <span>Keterangan presensi</span>
                <strong>{activeDay.attendance_note}</strong>
              </div>
            )}
            {activeDay.leave_type && (
              <div className={styles.detailItem}>
                <span>Keterangan izin</span>
                <strong>
                  {activeDay.leave_type}
                  {activeDay.leave_reason ? ` — ${activeDay.leave_reason}` : ''}
                </strong>
              </div>
            )}
            {activeDay.status === 'Non Aktif' && (
              <div className={styles.detailItem}>
                <span>Keterangan</span>
                <strong>Akun Non Aktif (tidak terhitung Tidak Hadir)</strong>
              </div>
            )}
            {activeDay.status === 'Libur' && (
              <div className={styles.detailItem}>
                <span>Keterangan</span>
                <strong>Hari libur sesuai jadwal shift aktif</strong>
              </div>
            )}
            {renderExtraDetailItems?.(activeDay)}
          </div>
        </div>
      )}
    </>
  );
}
