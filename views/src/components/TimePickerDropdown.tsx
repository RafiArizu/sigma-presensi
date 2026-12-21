import { useEffect, useId, useMemo, useRef, useState } from 'react';
import styles from '../styles/components-reusable/TimePickerDropdown.module.css';

const MINUTE_OPTIONS = Array.from({ length: 60 }, (_, index) => index);

export function padTwoDigits(value: number): string {
  return String(value).padStart(2, '0');
}

function parseTimeValue(
  value: string,
  minHour: number,
  maxHour: number,
  minTotalMinutes?: number,
  maxTotalMinutes?: number,
): { hours: number; minutes: number } {
  const [rawHour = '0', rawMinute = '0'] = (value || '00:00').split(':');
  const parsedHour = Number.parseInt(rawHour, 10);
  const parsedMinute = Number.parseInt(rawMinute, 10);
  const clampedHour = Math.max(minHour, Math.min(maxHour, Number.isFinite(parsedHour) ? parsedHour : minHour));
  const clampedMinute = Math.max(0, Math.min(59, Number.isFinite(parsedMinute) ? parsedMinute : 0));

  if (minTotalMinutes !== undefined || maxTotalMinutes !== undefined) {
    const floorTotal = minTotalMinutes ?? 0;
    const ceilTotal = maxTotalMinutes ?? Number.POSITIVE_INFINITY;
    const total = Math.max(floorTotal, Math.min(ceilTotal, clampedHour * 60 + clampedMinute));
    return {
      hours: Math.floor(total / 60),
      minutes: total % 60,
    };
  }

  return { hours: clampedHour, minutes: clampedMinute };
}

export type TimePickerDropdownProps = {
  id?: string;
  label?: string;
  required?: boolean;
  helperText?: string;
  value: string;
  onChange: (value: string) => void;
  minHour?: number;
  maxHour?: number;
  minTotalMinutes?: number;
  maxTotalMinutes?: number;
  valueHint?: string;
  placement?: 'down' | 'up';
  disabled?: boolean;
  ariaLabel?: string;
  className?: string;
};

export default function TimePickerDropdown({
  id,
  label,
  required = false,
  helperText,
  value,
  onChange,
  minHour = 0,
  maxHour = 23,
  minTotalMinutes,
  maxTotalMinutes,
  valueHint,
  placement = 'down',
  disabled = false,
  ariaLabel,
  className = '',
}: TimePickerDropdownProps) {
  const generatedId = useId();
  const baseId = id ?? generatedId;
  const labelId = `${baseId}-label`;

  const safeMinHour = Math.max(0, Math.min(23, Math.trunc(minHour)));
  const safeMaxHour = Math.max(safeMinHour, Math.min(23, Math.trunc(maxHour)));
  const hourOptions = useMemo(
    () => Array.from({ length: safeMaxHour - safeMinHour + 1 }, (_, index) => safeMinHour + index),
    [safeMinHour, safeMaxHour],
  );

  const { hours, minutes } = parseTimeValue(value, safeMinHour, safeMaxHour, minTotalMinutes, maxTotalMinutes);
  const formattedValue = `${padTwoDigits(hours)}:${padTwoDigits(minutes)}`;

  const [open, setOpen] = useState(false);
  const [activeColumn, setActiveColumn] = useState<'hour' | 'minute'>('hour');
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const hourColumnRef = useRef<HTMLDivElement | null>(null);
  const minuteColumnRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return undefined;

    function handlePointerDown(event: MouseEvent) {
      if (wrapRef.current && !wrapRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.stopPropagation();
        setOpen(false);
        triggerRef.current?.focus();
      }
    }

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;

    if (hourColumnRef.current) {
      const selectedHourButton = hourColumnRef.current.querySelector<HTMLButtonElement>('[data-selected="true"]');
      if (selectedHourButton) {
        hourColumnRef.current.scrollTop = Math.max(0, selectedHourButton.offsetTop);
      }
    }

    if (minuteColumnRef.current) {
      const selectedMinuteButton = minuteColumnRef.current.querySelector<HTMLButtonElement>('[data-selected="true"]');
      if (selectedMinuteButton) {
        minuteColumnRef.current.scrollTop = Math.max(0, selectedMinuteButton.offsetTop);
      }
    }
  }, [open]);

  function isMinuteDisabled(minuteOption: number): boolean {
    const total = hours * 60 + minuteOption;
    if (minTotalMinutes !== undefined && total < minTotalMinutes) return true;
    if (maxTotalMinutes !== undefined && total > maxTotalMinutes) return true;
    return false;
  }

  function selectHour(nextHour: number) {
    setActiveColumn('hour');
    const clampedHour = Math.max(safeMinHour, Math.min(safeMaxHour, nextHour));
    let nextMinute = minutes;
    if (minTotalMinutes !== undefined && clampedHour * 60 + nextMinute < minTotalMinutes) {
      nextMinute = Math.min(59, Math.max(0, minTotalMinutes - clampedHour * 60));
    }
    if (maxTotalMinutes !== undefined && clampedHour * 60 + nextMinute > maxTotalMinutes) {
      nextMinute = Math.max(0, maxTotalMinutes - clampedHour * 60);
    }
    onChange(`${padTwoDigits(clampedHour)}:${padTwoDigits(nextMinute)}`);
  }

  function selectMinute(nextMinute: number) {
    if (isMinuteDisabled(nextMinute)) return;
    setActiveColumn('minute');
    const clampedMinute = Math.max(0, Math.min(59, nextMinute));
    onChange(`${padTwoDigits(hours)}:${padTwoDigits(clampedMinute)}`);
  }

  const triggerAriaLabel = ariaLabel ?? (label ? `${label} ${formattedValue}` : `Waktu ${formattedValue}`);

  return (
    <div
      className={`${styles.field} ${className}`.trim()}
      role="group"
      aria-labelledby={label ? labelId : undefined}
    >
      {label && (
        <span id={labelId} className={`staff-form-label-row ${styles.label}`}>
          {label}
          {required && <span className="staff-required-mark" aria-hidden="true">*</span>}
          {helperText && <small className="staff-field-helper">{helperText}</small>}
        </span>
      )}

      <div className={styles.pickerWrap} ref={wrapRef}>
        <button
          id={baseId}
          ref={triggerRef}
          type="button"
          disabled={disabled}
          className={styles.trigger}
          aria-haspopup="dialog"
          aria-expanded={open}
          aria-label={triggerAriaLabel}
          onClick={() => {
            if (disabled) return;
            setOpen((current) => {
              if (!current) setActiveColumn('hour');
              return !current;
            });
          }}
        >
          <span className={styles.valueGroup}>
            <span className={styles.valueClock}>{formattedValue}</span>
            {valueHint && <span className={styles.valueHint}>{valueHint}</span>}
          </span>
          <svg
            className={styles.triggerIcon}
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <circle cx="12" cy="12" r="9" />
            <polyline points="12 7 12 12 15.5 14" />
          </svg>
        </button>

        {open && (
          <div
            className={`${styles.popover} ${placement === 'up' ? styles.popoverUp : styles.popoverDown}`}
            role="dialog"
            aria-label={label ? `Pilih ${label}` : 'Pilih jam dan menit'}
          >
            <div className={styles.columns}>
              <div
                ref={hourColumnRef}
                className={styles.column}
                role="listbox"
                aria-label="Pilih jam"
              >
                {hourOptions.map((hourOption) => {
                  const selected = hourOption === hours;
                  const focused = selected && activeColumn === 'hour';
                  return (
                    <button
                      key={hourOption}
                      type="button"
                      role="option"
                      aria-selected={selected}
                      data-selected={selected ? 'true' : undefined}
                      className={`${styles.option} ${selected ? styles.optionActive : ''} ${focused ? styles.optionFocused : ''}`.trim()}
                      onClick={() => selectHour(hourOption)}
                    >
                      {padTwoDigits(hourOption)}
                    </button>
                  );
                })}
              </div>
              <div
                ref={minuteColumnRef}
                className={styles.column}
                role="listbox"
                aria-label="Pilih menit"
              >
                {MINUTE_OPTIONS.map((minuteOption) => {
                  const selected = minuteOption === minutes;
                  const focused = selected && activeColumn === 'minute';
                  const optionDisabled = isMinuteDisabled(minuteOption);
                  return (
                    <button
                      key={minuteOption}
                      type="button"
                      role="option"
                      aria-selected={selected}
                      data-selected={selected ? 'true' : undefined}
                      disabled={optionDisabled}
                      className={`${styles.option} ${selected ? styles.optionActive : ''} ${focused ? styles.optionFocused : ''}`.trim()}
                      onClick={() => selectMinute(minuteOption)}
                    >
                      {padTwoDigits(minuteOption)}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
