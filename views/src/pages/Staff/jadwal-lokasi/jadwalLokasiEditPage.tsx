import { useState, type FormEvent } from 'react';
import BlueScrollArea from '../../../components/BlueScrollArea';
import { ShiftDaysField, DEFAULT_SHIFT_DAYS, validateShiftScheduleInput, type ShiftDay } from './jadwalLokasiCreatePage';
import '../../../styles/AdminDashboard.css';

type Shift = {
  shift_id: string;
  nama_shift: string;
  check_in_open_time?: string;
  start_shift: string;
  end_shift: string;
  hari: ShiftDay[];
  late_tolerance_minutes?: number;
  allow_checkout_outside_radius?: boolean;
  alamat: string;
  location_id: string;
  radius_meters: string;
  shift_status: 'Aktif' | 'Non Aktif';
};
type Location = { id: string; alamat: string; radius_meters: string; status: string };
type FormState = {
  name: string;
  days: ShiftDay[];
  checkInOpenTime: string;
  startTime: string;
  endTime: string;
  lateToleranceMinutes: number;
  allowCheckoutOutsideRadius: boolean;
  locationId: string;
  status: 'Aktif' | 'Non Aktif';
};
type EditProps = { shift: Shift; locations: Location[]; onClose: () => void; onSaved: () => void | Promise<void> };

function timeValue(value: string) { return value.slice(0, 5); }
async function readResponse(response: Response) {
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(typeof data.message === 'string' ? data.message : 'Permintaan gagal diproses');
  return data;
}

export default function StaffScheduleLocationEditPage({ shift, locations, onClose, onSaved }: EditProps) {
  const [form, setForm] = useState<FormState>({
    name: shift.nama_shift,
    days: shift.hari?.length ? [...shift.hari] : [...DEFAULT_SHIFT_DAYS],
    checkInOpenTime: shift.check_in_open_time ? timeValue(shift.check_in_open_time) : timeValue(shift.start_shift),
    startTime: timeValue(shift.start_shift),
    endTime: timeValue(shift.end_shift),
    lateToleranceMinutes: shift.late_tolerance_minutes ?? 5,
    allowCheckoutOutsideRadius: shift.allow_checkout_outside_radius ?? true,
    locationId: shift.location_id,
    status: shift.shift_status,
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  function update<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((current) => ({ ...current, [key]: value }));
    setError('');
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    const validationError = validateShiftScheduleInput({
      days: form.days,
      checkInOpenTime: form.checkInOpenTime,
      startTime: form.startTime,
      endTime: form.endTime,
    });
    if (validationError) {
      setError(validationError);
      return;
    }

    setSaving(true);
    setError('');
    try {
      await readResponse(await fetch(`/api/staff/schedules/${shift.shift_id}`, {
        method: 'PUT',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      }));
      await onSaved();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Shift gagal diperbarui');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="user-create-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <BlueScrollArea className="staff-participant-modal-scroll">
        <section className="user-create-modal" role="dialog" aria-modal="true" aria-labelledby="shift-modal-title">
          <div className="staff-participant-modal-heading">
            <div>
              <span className="admin-kicker">EDIT SHIFT</span>
              <h2 id="shift-modal-title">Perbarui shift presensi</h2>
            </div>
            <button type="button" onClick={onClose} aria-label="Tutup">×</button>
          </div>

          <form className="user-form staff-participant-form staff-institution-form staff-shift-create-form" onSubmit={submit}>
            <div>
              <aside className="staff-participant-note" role="note">
                <span className="staff-participant-note-mark" aria-hidden="true">i</span>
                <p>Jadwal berlaku hari Senin–Sabtu. Mengaktifkan shift ini akan menonaktifkan shift aktif lainnya.</p>
              </aside>

              <label>
                <span className="staff-form-label-row">Nama shift<span className="staff-required-mark" aria-hidden="true">*</span></span>
                <input required maxLength={250} value={form.name} onChange={(event) => update('name', event.target.value)} placeholder="Contoh: Shift Pagi" />
              </label>

              <ShiftDaysField value={form.days} onChange={(days) => update('days', days)} />

              <label>
                <span className="staff-form-label-row">Lokasi presensi<span className="staff-required-mark" aria-hidden="true">*</span></span>
                <select required value={form.locationId} onChange={(event) => update('locationId', event.target.value)}>
                  <option value="">Pilih lokasi aktif</option>
                  {locations.map((location) => (
                    <option key={location.id} value={location.id}>
                      {location.alamat} · radius {Number(location.radius_meters).toLocaleString('id-ID')} m
                    </option>
                  ))}
                </select>
              </label>

              <div className="staff-shift-form-row">
                <label>
                  <span className="staff-form-label-row">Status<span className="staff-required-mark" aria-hidden="true">*</span></span>
                  <select required value={form.status} onChange={(event) => update('status', event.target.value as FormState['status'])}>
                    <option value="Aktif">Aktif</option>
                    <option value="Non Aktif">Non Aktif</option>
                  </select>
                </label>
                <label>
                  <span className="staff-form-label-row">Jam presensi dibuka<span className="staff-required-mark" aria-hidden="true">*</span></span>
                  <input required type="time" value={form.checkInOpenTime} onClick={(event) => event.currentTarget.showPicker?.()} onChange={(event) => update('checkInOpenTime', event.target.value)} />
                </label>
              </div>

              <div className="staff-shift-form-row">
                <label>
                  <span className="staff-form-label-row">Jam masuk<span className="staff-required-mark" aria-hidden="true">*</span></span>
                  <input required type="time" value={form.startTime} onClick={(event) => event.currentTarget.showPicker?.()} onChange={(event) => update('startTime', event.target.value)} />
                </label>
                <label>
                  <span className="staff-form-label-row">Jam pulang<span className="staff-required-mark" aria-hidden="true">*</span></span>
                  <input required type="time" value={form.endTime} onClick={(event) => event.currentTarget.showPicker?.()} onChange={(event) => update('endTime', event.target.value)} />
                </label>
              </div>

              <div className="staff-shift-form-row">
                <label>
                  <span className="staff-form-label-row">
                    Toleransi telat (menit)<span className="staff-required-mark" aria-hidden="true">*</span>
                  </span>
                  <input
                    required
                    type="number"
                    min={0}
                    max={180}
                    value={form.lateToleranceMinutes}
                    onChange={(event) => update('lateToleranceMinutes', Math.max(0, Math.min(180, Number(event.target.value) || 0)))}
                  />
                </label>
                <label>
                  <span className="staff-form-label-row">
                    Presensi pulang di luar kantor<span className="staff-required-mark" aria-hidden="true">*</span>
                  </span>
                  <select
                    value={form.allowCheckoutOutsideRadius ? 'true' : 'false'}
                    onChange={(event) => update('allowCheckoutOutsideRadius', event.target.value === 'true')}
                  >
                    <option value="true">Di izinkan</option>
                    <option value="false">Wajib di area kantor</option>
                  </select>
                </label>
              </div>

              {error && <p className="dashboard-stats-note" role="alert">{error}</p>}
            </div>

            <div className="staff-participant-form-actions">
              <button type="button" className="secondary-action" onClick={onClose}>Batal</button>
              <button type="submit" className="primary-action" disabled={saving}>
                {saving ? 'Menyimpan...' : 'Simpan perubahan'}
              </button>
            </div>
          </form>
        </section>
      </BlueScrollArea>
    </div>
  );
}
