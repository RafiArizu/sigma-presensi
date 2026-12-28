import { useMemo, useState, type FormEvent } from 'react';
import BlueScrollArea from '../../../components/BlueScrollArea';
import SelectDropdown, { type SelectDropdownOption } from '../../../components/SelectDropdown';
import TimePickerDropdown, { padTwoDigits } from '../../../components/TimePickerDropdown';
import scheduleStyles from '../../../styles/staffPage/ShiftScheduleExtension.module.css';
import '../../../styles/AppShell.css';

const ALLOWED_SHIFT_DAYS = ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'] as const;

export type ShiftDay = (typeof ALLOWED_SHIFT_DAYS)[number];

export const DEFAULT_SHIFT_DAYS: ShiftDay[] = ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];

const START_DAY_OPTIONS: readonly SelectDropdownOption<ShiftDay>[] = ALLOWED_SHIFT_DAYS.map((day) => ({
  value: day,
  label: day,
}));

const SHIFT_STATUS_OPTIONS: readonly SelectDropdownOption<'Aktif' | 'Non Aktif'>[] = [
  { value: 'Aktif', label: 'Aktif' },
  { value: 'Non Aktif', label: 'Non Aktif' },
];

const CHECKOUT_OUTSIDE_OPTIONS: readonly SelectDropdownOption<'true' | 'false'>[] = [
  { value: 'true', label: 'Diizinkan' },
  { value: 'false', label: 'Wajib di area kantor' },
];

type Location = { id: string; alamat: string; radius_meters: string; status: string };
type FormState = {
  name: string;
  days: ShiftDay[];
  checkInOpenTime: string;
  startTime: string;
  endTime: string;
  lateToleranceHours: number;
  lateToleranceMinute: number;
  allowCheckoutOutsideRadius: boolean;
  locationId: string;
  status: 'Aktif' | 'Non Aktif';
};
type CreateProps = { locations: Location[]; onClose: () => void; onSaved: () => void | Promise<void> };
type ShiftDaysFieldProps = { value: ShiftDay[]; onChange: (days: ShiftDay[]) => void };

function orderShiftDays(days: readonly ShiftDay[]): ShiftDay[] {
  const selected = new Set(days);
  return ALLOWED_SHIFT_DAYS.filter((day) => selected.has(day));
}

function buildShiftDayRange(startDay: ShiftDay, endDay: ShiftDay): ShiftDay[] {
  const startIndex = ALLOWED_SHIFT_DAYS.indexOf(startDay);
  const endIndex = ALLOWED_SHIFT_DAYS.indexOf(endDay);
  if (startIndex < 0 || endIndex < startIndex) return [startDay];
  return ALLOWED_SHIFT_DAYS.slice(startIndex, endIndex + 1);
}

export function formatShiftDaysSummary(days: readonly string[]): string {
  const ordered = ALLOWED_SHIFT_DAYS.filter((day) => days.includes(day));
  if (ordered.length === 0) return '-';
  if (ordered.length === 1) return ordered[0];
  const startIdx = ALLOWED_SHIFT_DAYS.indexOf(ordered[0]);
  const endIdx = ALLOWED_SHIFT_DAYS.indexOf(ordered[ordered.length - 1]);
  if (endIdx - startIdx + 1 === ordered.length) {
    return `${ordered[0]} – ${ordered[ordered.length - 1]}`;
  }
  return ordered.join(', ');
}

export function formatLateToleranceLabel(totalMinutes: number, compact = false): string {
  const safeMinutes = Math.max(0, Math.min(180, Math.floor(Number.isFinite(totalMinutes) ? totalMinutes : 0)));
  const hours = Math.floor(safeMinutes / 60);
  const minutes = safeMinutes % 60;
  if (hours === 0) return `${minutes} ${compact ? 'mnt' : 'menit'}`;
  if (minutes === 0) return `${hours} jam`;
  return `${hours} jam ${minutes} ${compact ? 'mnt' : 'menit'}`;
}

export function validateShiftScheduleInput(input: {
  days: readonly ShiftDay[];
  checkInOpenTime?: string;
  startTime: string;
  endTime: string;
  lateToleranceMinutes?: number;
}): string {
  if (!input.days.length) return 'Pilih rentang hari jadwal berlaku (Senin–Sabtu).';
  if (input.checkInOpenTime && input.checkInOpenTime > input.startTime) {
    return 'Jam presensi dibuka tidak boleh lebih lambat dari jam masuk.';
  }
  if (input.endTime <= input.startTime) {
    return 'Jam pulang harus lebih lambat dari jam masuk.';
  }
  if (
    input.lateToleranceMinutes !== undefined
    && (!Number.isInteger(input.lateToleranceMinutes) || input.lateToleranceMinutes < 0 || input.lateToleranceMinutes > 180)
  ) {
    return 'Toleransi telat harus antara 0 menit sampai 3 jam (180 menit).';
  }
  return '';
}

type LateToleranceDurationFieldProps = {
  value: number;
  onChange: (minutes: number) => void;
};

export function LateToleranceDurationField({ value, onChange }: LateToleranceDurationFieldProps) {
  const safeTotal = Math.max(0, Math.min(180, Math.floor(Number.isFinite(value) ? value : 0)));
  const hours = Math.floor(safeTotal / 60);
  const minutes = safeTotal % 60;

  return (
    <TimePickerDropdown
      label="Toleransi telat (Jam & Menit)"
      required
      helperText="(maks. 3 jam)"
      value={`${padTwoDigits(hours)}:${padTwoDigits(minutes)}`}
      valueHint={`(${formatLateToleranceLabel(safeTotal, true)})`}
      minHour={0}
      maxHour={3}
      maxTotalMinutes={180}
      placement="up"
      ariaLabel={`Toleransi telat ${formatLateToleranceLabel(safeTotal)}`}
      onChange={(nextValue) => {
        const [rawHours = '0', rawMinutes = '0'] = nextValue.split(':');
        const total = Math.max(0, Math.min(180, Number(rawHours) * 60 + Number(rawMinutes)));
        onChange(total);
      }}
    />
  );
}

export function ShiftDaysField({ value, onChange }: ShiftDaysFieldProps) {
  const ordered = orderShiftDays(value.length ? value : DEFAULT_SHIFT_DAYS);
  const startDay: ShiftDay = ordered[0] ?? 'Senin';
  const endDay: ShiftDay = ordered[ordered.length - 1] ?? 'Sabtu';
  const startIndex = ALLOWED_SHIFT_DAYS.indexOf(startDay);

  function handleStartChange(nextStart: ShiftDay) {
    const nextStartIndex = ALLOWED_SHIFT_DAYS.indexOf(nextStart);
    const currentEndIndex = ALLOWED_SHIFT_DAYS.indexOf(endDay);
    const resolvedEnd = currentEndIndex < nextStartIndex ? nextStart : endDay;
    onChange(buildShiftDayRange(nextStart, resolvedEnd));
  }

  function handleEndChange(nextEnd: ShiftDay) {
    onChange(buildShiftDayRange(startDay, nextEnd));
  }

  const endDayOptions = useMemo<SelectDropdownOption<ShiftDay>[]>(
    () => ALLOWED_SHIFT_DAYS.map((day, idx) => ({
      value: day,
      label: day,
      disabled: idx < startIndex,
    })),
    [startIndex],
  );

  return (
    <div className={scheduleStyles.daysField} role="group" aria-labelledby="shift-days-label">
      <div className={scheduleStyles.daysHeader}>
        <span id="shift-days-label" className={scheduleStyles.daysTitle}>
          Hari berlaku<span className="staff-required-mark" aria-hidden="true">*</span>
          <small className="staff-field-helper">(Rentang Senin–Sabtu)</small>
        </span>
        <span className={scheduleStyles.rangeBadge}>{formatShiftDaysSummary(ordered)} ({ordered.length} hari)</span>
      </div>

      <div className={scheduleStyles.rangeRow}>
        <SelectDropdown
          id="shift-day-start"
          label="Dari hari"
          ariaLabel="Dari hari"
          size="lg"
          className={scheduleStyles.rangeSelectField}
          value={startDay}
          options={START_DAY_OPTIONS}
          onChange={handleStartChange}
        />

        <span className={scheduleStyles.rangeSeparator} aria-hidden="true">–</span>

        <SelectDropdown
          id="shift-day-end"
          label="Sampai hari"
          ariaLabel="Sampai hari"
          size="lg"
          className={scheduleStyles.rangeSelectField}
          value={endDay}
          options={endDayOptions}
          onChange={handleEndChange}
        />
      </div>
    </div>
  );
}

async function readResponse(response: Response) {
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(typeof data.message === 'string' ? data.message : 'Permintaan gagal diproses');
  return data;
}

export default function StaffScheduleLocationCreatePage({ locations, onClose, onSaved }: CreateProps) {
  const [form, setForm] = useState<FormState>({
    name: '',
    days: [...DEFAULT_SHIFT_DAYS],
    checkInOpenTime: '07:00',
    startTime: '08:00',
    endTime: '17:00',
    lateToleranceHours: 0,
    lateToleranceMinute: 5,
    allowCheckoutOutsideRadius: true,
    locationId: locations[0]?.id ?? '',
    status: 'Aktif',
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const locationOptions = useMemo<SelectDropdownOption<string>[]>(
    () => [
      { value: '', label: 'Pilih lokasi aktif', disabled: true },
      ...locations.map((location) => ({
        value: location.id,
        label: location.alamat,
        description: `Radius ${Number(location.radius_meters).toLocaleString('id-ID')} m`,
      })),
    ],
    [locations],
  );

  function update<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((current) => ({ ...current, [key]: value }));
    setError('');
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!form.locationId) {
      setError('Pilih lokasi presensi aktif terlebih dahulu.');
      return;
    }
    const totalToleranceMinutes = form.lateToleranceHours * 60 + form.lateToleranceMinute;
    const validationError = validateShiftScheduleInput({
      days: form.days,
      checkInOpenTime: form.checkInOpenTime,
      startTime: form.startTime,
      endTime: form.endTime,
      lateToleranceMinutes: totalToleranceMinutes,
    });
    if (validationError) {
      setError(validationError);
      return;
    }

    setSaving(true);
    setError('');
    try {
      await readResponse(await fetch('/api/staff/schedules', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...form,
          lateToleranceMinutes: totalToleranceMinutes,
        }),
      }));
      await onSaved();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Shift gagal dibuat');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="user-create-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <BlueScrollArea className="staff-participant-modal-scroll">
        <section className="user-create-modal" role="dialog" aria-modal="true" aria-labelledby="shift-create-modal-title">
          <div className="staff-participant-modal-heading">
            <div>
              <span className="admin-kicker">SHIFT BARU</span>
              <h2 id="shift-create-modal-title">Tambah shift presensi</h2>
            </div>
            <button type="button" onClick={onClose} aria-label="Tutup">×</button>
          </div>

          <form className="user-form staff-participant-form staff-institution-form staff-shift-create-form" onSubmit={submit}>
            <div>
              <aside className="staff-participant-note" role="note">
                <span className="staff-participant-note-mark" aria-hidden="true">i</span>
                <p>Jadwal berlaku hari Senin–Sabtu. Hanya 1 shift aktif yang berlaku untuk sistem presensi.</p>
              </aside>

              <div className={scheduleStyles.identityRow}>
                <label>
                  <span className="staff-form-label-row">Nama shift<span className="staff-required-mark" aria-hidden="true">*</span></span>
                  <input required maxLength={250} value={form.name} onChange={(event) => update('name', event.target.value)} placeholder="Contoh: Shift Pagi" />
                </label>
                <SelectDropdown
                  label="Status"
                  required
                  size="lg"
                  className="staff-participant-dropdown-field"
                  value={form.status}
                  options={SHIFT_STATUS_OPTIONS}
                  onChange={(nextStatus) => update('status', nextStatus)}
                />
              </div>

              <ShiftDaysField value={form.days} onChange={(days) => update('days', days)} />

              <div className={scheduleStyles.timeRow}>
                <TimePickerDropdown
                  label="Jam presensi dibuka"
                  required
                  value={form.checkInOpenTime}
                  onChange={(value) => update('checkInOpenTime', value)}
                />
                <TimePickerDropdown
                  label="Jam masuk"
                  required
                  value={form.startTime}
                  onChange={(value) => update('startTime', value)}
                />
                <TimePickerDropdown
                  label="Jam pulang"
                  required
                  value={form.endTime}
                  onChange={(value) => update('endTime', value)}
                />
              </div>

              <SelectDropdown
                label="Lokasi presensi"
                required
                size="lg"
                className="staff-participant-dropdown-field"
                value={form.locationId}
                options={locationOptions}
                onChange={(nextLocationId) => update('locationId', nextLocationId)}
              />

              <div className="staff-shift-form-row">
                <LateToleranceDurationField
                  value={form.lateToleranceHours * 60 + form.lateToleranceMinute}
                  onChange={(minutes) => {
                    setForm((current) => ({
                      ...current,
                      lateToleranceHours: Math.floor(minutes / 60),
                      lateToleranceMinute: minutes % 60,
                    }));
                    setError('');
                  }}
                />
                <SelectDropdown
                  label="Presensi pulang luar kantor"
                  required
                  size="lg"
                  placement="up"
                  className="staff-participant-dropdown-field"
                  value={form.allowCheckoutOutsideRadius ? 'true' : 'false'}
                  options={CHECKOUT_OUTSIDE_OPTIONS}
                  onChange={(nextAllow) => update('allowCheckoutOutsideRadius', nextAllow === 'true')}
                />
              </div>

              {error && <p className="dashboard-stats-note" role="alert">{error}</p>}
            </div>

            <div className="staff-participant-form-actions">
              <button type="button" className="secondary-action" onClick={onClose}>Batal</button>
              <button type="submit" className="primary-action" disabled={saving || !locations.length}>
                {saving ? 'Menyimpan...' : 'Buat shift'}
              </button>
            </div>
          </form>
        </section>
      </BlueScrollArea>
    </div>
  );
}
