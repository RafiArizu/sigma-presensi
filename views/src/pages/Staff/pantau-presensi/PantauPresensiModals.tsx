import { useLayoutEffect, useRef, type FormEvent } from 'react';
import gsap from 'gsap';
import BlueScrollArea from '../../../components/BlueScrollArea';
import { AttendanceEvidenceCards, type EvidencePreviewTarget } from '../../../components/EvidencePreviewModal';
import TimePickerDropdown, { padTwoDigits } from '../../../components/TimePickerDropdown';
import { formatLateDurationHms } from '../../../utils/lateDuration';
import type {
  AttendanceModeValue,
  CheckoutLocationOption,
  LeaveTypeOption,
  TodayParticipant,
  UpdateStatusValue,
} from '../../../api/staffPantauPresensi';
import {
  MAX_LATE_DURATION_MINUTES,
  formatClock,
  formatLateDurationLabel,
  formatStatusLabel,
  type UpdateFormState,
} from './pantauPresensiUtils';

function ClockBadgeIcon() {
  return (
    <svg className="dashboard-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 6v6l4 2M21 12a9 9 0 1 1-18 0a9 9 0 0 1 18 0Z" />
    </svg>
  );
}

function useModalEntrance(backdropRef: React.RefObject<HTMLDivElement | null>, dialogRef: React.RefObject<HTMLElement | null>) {
  useLayoutEffect(() => {
    const backdrop = backdropRef.current;
    const dialog = dialogRef.current;
    if (!backdrop || !dialog || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;

    const scrollWrap = dialog.closest<HTMLElement>('.staff-participant-modal-scroll');
    const prevDialogOverflow = dialog.style.overflow;
    const prevScrollOverflow = scrollWrap ? scrollWrap.style.overflow : '';

    dialog.style.overflow = 'hidden';
    if (scrollWrap) scrollWrap.style.overflow = 'hidden';

    const restoreOverflow = () => {
      dialog.style.overflow = prevDialogOverflow;
      if (scrollWrap) scrollWrap.style.overflow = prevScrollOverflow;
    };

    const ctx = gsap.context(() => {
      gsap.set([backdrop, dialog], { animation: 'none' });
      const tl = gsap.timeline({ defaults: { ease: 'power3.out' }, onComplete: restoreOverflow });
      tl.fromTo(backdrop, { opacity: 0 }, { opacity: 1, duration: 0.22, ease: 'power2.out', clearProps: 'opacity' }, 0);
      tl.fromTo(
        dialog,
        { opacity: 0, y: 14, scale: 0.96 },
        { opacity: 1, y: 0, scale: 1, duration: 0.34, clearProps: 'transform,opacity' },
        0.04,
      );
      const items = dialog.querySelectorAll<HTMLElement>('[data-gsap-modal-item]');
      if (items.length > 0) {
        tl.fromTo(
          items,
          { opacity: 0, y: 6 },
          { opacity: 1, y: 0, duration: 0.24, stagger: 0.035, ease: 'power2.out', clearProps: 'transform,opacity' },
          0.12,
        );
      }
    }, backdrop);

    return () => {
      restoreOverflow();
      ctx.revert();
    };
  }, [backdropRef, dialogRef]);
}

export function PantauDetailModal({
  participant,
  isViewingToday,
  selectedDateLabel,
  onClose,
  onOpenUpdate,
  onPreviewEvidence,
}: {
  participant: TodayParticipant;
  isViewingToday: boolean;
  selectedDateLabel: string;
  onClose: () => void;
  onOpenUpdate: (participant: TodayParticipant) => void;
  onPreviewEvidence: (target: EvidencePreviewTarget) => void;
}) {
  const backdropRef = useRef<HTMLDivElement | null>(null);
  const dialogRef = useRef<HTMLElement | null>(null);
  useModalEntrance(backdropRef, dialogRef);

  return (
    <div
      ref={backdropRef}
      className="user-create-modal-backdrop"
      style={{ animation: 'none' }}
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <BlueScrollArea className="staff-participant-modal-scroll">
        <section ref={dialogRef} className="user-create-modal" style={{ animation: 'none' }} role="dialog" aria-modal="true" aria-labelledby="today-status-view-title">
          <div className="staff-participant-modal-heading" data-gsap-modal-item>
            <div>
              <span className="admin-kicker">
                {isViewingToday ? 'DETAIL PRESENSI HARI INI' : `DETAIL PRESENSI · ${selectedDateLabel.toUpperCase()}`}
              </span>
              <h2 id="today-status-view-title">{participant.name}</h2>
            </div>
            <button type="button" onClick={onClose} aria-label="Tutup">×</button>
          </div>

          <div className="staff-participant-detail-profile" data-gsap-modal-item>
            <span className="staff-participant-profile-icon"><ClockBadgeIcon /></span>
            <div>
              <span>Detail presensi</span>
              <strong>{participant.name}</strong>
            </div>
          </div>

          <aside className="staff-participant-note staff-participant-password-note" role="note">
            <span className="staff-participant-note-mark" aria-hidden="true">i</span>
            <p>Status hari ini : <strong>{formatStatusLabel(participant)}</strong></p>
          </aside>

          <div className="staff-participant-detail-grid" data-gsap-modal-item>
            <span className="staff-participant-detail-item"><div><small>Status hari ini</small><strong>{formatStatusLabel(participant)}</strong></div></span>
            <span className="staff-participant-detail-item">
              <div>
                <small>Keterlambatan</small>
                <strong>
                  {participant.is_late
                    ? (participant.late_duration_label ?? formatLateDurationHms(participant.late_seconds, participant.late_minutes))
                    : 'Tidak telat'}
                </strong>
              </div>
            </span>
            <span className="staff-participant-detail-item">
              <div>
                <small>Lokasi presensi pulang</small>
                <strong>{participant.check_out_at ? (participant.checkout_outside_radius ? 'Di Luar Kantor' : 'Di Kantor') : '-'}</strong>
              </div>
            </span>
            <span className="staff-participant-detail-item">
              <div>
                <small>Keterangan</small>
                <strong>
                  {participant.late_reason
                    || participant.leave_reason
                    || (participant.status === 'Tidak Hadir' && participant.check_in_at
                      ? 'Presensi masuk tercatat, tidak melakukan presensi pulang'
                      : participant.status === 'Belum Presensi Pulang'
                        ? 'Sudah presensi masuk, menunggu presensi pulang'
                        : '-')}
                </strong>
              </div>
            </span>
            <span className="staff-participant-detail-item"><div><small>Jam masuk</small><strong>{formatClock(participant.check_in_at)}</strong></div></span>
            <span className="staff-participant-detail-item"><div><small>Jam pulang</small><strong>{formatClock(participant.check_out_at)}</strong></div></span>
          </div>

          <AttendanceEvidenceCards
            checkInPhotoId={participant.check_in_photo_id}
            checkOutPhotoId={participant.check_out_photo_id}
            checkInAt={participant.check_in_at}
            checkOutAt={participant.check_out_at}
            checkInByStaff={participant.check_in_by_staff}
            checkOutByStaff={participant.check_out_by_staff}
            participantName={participant.name}
            dateLabel={isViewingToday ? undefined : selectedDateLabel}
            onSelect={onPreviewEvidence}
          />

          <div className="staff-monitor-modal-actions" data-gsap-modal-item>
            <button type="button" className="secondary-action" onClick={onClose}>Tutup</button>
            <button type="button" className="primary-action" onClick={() => onOpenUpdate(participant)}>Update status</button>
          </div>
        </section>
      </BlueScrollArea>
    </div>
  );
}

export function PantauUpdateModal({
  participant,
  isViewingToday,
  selectedDateLabel,
  form,
  saving,
  saveError,
  onFormChange,
  onClearError,
  onClose,
  onSubmit,
}: {
  participant: TodayParticipant;
  isViewingToday: boolean;
  selectedDateLabel: string;
  form: UpdateFormState;
  saving: boolean;
  saveError: string;
  onFormChange: (updater: (current: UpdateFormState) => UpdateFormState) => void;
  onClearError: () => void;
  onClose: () => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}) {
  const backdropRef = useRef<HTMLDivElement | null>(null);
  const dialogRef = useRef<HTMLElement | null>(null);
  useModalEntrance(backdropRef, dialogRef);

  return (
    <div
      ref={backdropRef}
      className="user-create-modal-backdrop"
      style={{ animation: 'none' }}
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !saving) onClose();
      }}
    >
      <BlueScrollArea className="staff-participant-modal-scroll">
        <section ref={dialogRef} className="user-create-modal" style={{ animation: 'none' }} role="dialog" aria-modal="true" aria-labelledby="today-status-edit-title">
          <div className="staff-participant-modal-heading" data-gsap-modal-item>
            <div>
              <span className="admin-kicker">
                {isViewingToday ? 'KELOLA PRESENSI HARI INI' : `KELOLA PRESENSI · ${selectedDateLabel.toUpperCase()}`}
              </span>
              <h2 id="today-status-edit-title">Update status presensi</h2>
            </div>
            <button type="button" onClick={() => { if (!saving) onClose(); }} aria-label="Tutup">×</button>
          </div>

          <form className="user-form staff-participant-form staff-institution-form" onSubmit={onSubmit} data-gsap-modal-item>
            <div>
              <aside className="staff-participant-note" role="note">
                <span className="staff-participant-note-mark" aria-hidden="true">i</span>
                <p>Peserta : <strong>{participant.name}</strong> ({participant.institution_name})</p>
              </aside>

              <label htmlFor="today-attendance-mode">
                <span className="staff-form-label-row">Pilih Presensi<span className="staff-required-mark" aria-hidden="true">*</span></span>
                <select
                  id="today-attendance-mode"
                  value={form.attendanceMode}
                  onChange={(event) => {
                    onClearError();
                    onFormChange((current) => ({ ...current, attendanceMode: event.target.value as AttendanceModeValue }));
                  }}
                >
                  <option value="check_in">Presensi Masuk</option>
                  <option value="check_out">Presensi Pulang</option>
                </select>
              </label>

              {form.attendanceMode === 'check_in' ? (
                <>
                  <label htmlFor="today-status-select">
                    <span className="staff-form-label-row">Status presensi hari ini<span className="staff-required-mark" aria-hidden="true">*</span></span>
                    <select
                      id="today-status-select"
                      value={form.status}
                      onChange={(event) => {
                        onClearError();
                        onFormChange((current) => ({ ...current, status: event.target.value as UpdateStatusValue }));
                      }}
                    >
                      <option value="hadir">Hadir</option>
                      <option value="hadir_telat">Hadir (Telat)</option>
                      <option value="izin">Izin</option>
                      <option value="tidak_hadir">Tidak Hadir</option>
                    </select>
                  </label>

                  {form.status === 'hadir_telat' && (
                    <>
                      <TimePickerDropdown
                        id="today-late-minutes"
                        label="Durasi telat (Jam & Menit)"
                        required
                        helperText="(maks. 12 jam)"
                        className="staff-participant-dropdown-field"
                        value={`${padTwoDigits(Math.floor(form.lateMinutes / 60))}:${padTwoDigits(form.lateMinutes % 60)}`}
                        valueHint={`(${formatLateDurationLabel(form.lateMinutes)})`}
                        minHour={0}
                        maxHour={12}
                        minTotalMinutes={1}
                        maxTotalMinutes={MAX_LATE_DURATION_MINUTES}
                        placement="up"
                        ariaLabel={`Durasi telat ${formatLateDurationLabel(form.lateMinutes)}`}
                        onChange={(nextValue) => {
                          const [rawHours = '0', rawMinutes = '0'] = nextValue.split(':');
                          const total = Math.max(1, Math.min(MAX_LATE_DURATION_MINUTES, Number(rawHours) * 60 + Number(rawMinutes)));
                          onClearError();
                          onFormChange((current) => ({ ...current, lateMinutes: total }));
                        }}
                      />
                      <label htmlFor="today-late-reason">
                        <span className="staff-form-label-row">Keterangan keterlambatan<span className="staff-required-mark" aria-hidden="true">*</span></span>
                        <input
                          id="today-late-reason"
                          required
                          maxLength={300}
                          value={form.reason}
                          onChange={(event) => {
                            onClearError();
                            onFormChange((current) => ({ ...current, reason: event.target.value }));
                          }}
                          placeholder="Contoh: Kendala perjalanan / macet"
                        />
                      </label>
                    </>
                  )}

                  {form.status === 'izin' && (
                    <>
                      <label htmlFor="today-leave-type">
                        <span className="staff-form-label-row">Jenis izin<span className="staff-required-mark" aria-hidden="true">*</span></span>
                        <select
                          id="today-leave-type"
                          value={form.leaveType}
                          onChange={(event) => {
                            onClearError();
                            onFormChange((current) => ({ ...current, leaveType: event.target.value as LeaveTypeOption }));
                          }}
                        >
                          <option value="Izin">Izin</option>
                          <option value="Sakit">Sakit</option>
                        </select>
                      </label>
                      <label htmlFor="today-leave-reason">
                        <span className="staff-form-label-row">Keterangan izin</span>
                        <input
                          id="today-leave-reason"
                          maxLength={300}
                          value={form.reason}
                          onChange={(event) => {
                            onClearError();
                            onFormChange((current) => ({ ...current, reason: event.target.value }));
                          }}
                          placeholder="Contoh: Keperluan keluarga / sakit"
                        />
                      </label>
                    </>
                  )}
                </>
              ) : (
                <label htmlFor="today-checkout-location">
                  <span className="staff-form-label-row">Lokasi absen<span className="staff-required-mark" aria-hidden="true">*</span></span>
                  <select
                    id="today-checkout-location"
                    value={form.checkoutLocation}
                    onChange={(event) => {
                      onClearError();
                      onFormChange((current) => ({ ...current, checkoutLocation: event.target.value as CheckoutLocationOption }));
                    }}
                  >
                    <option value="in_office">Di Kantor</option>
                    <option value="outside_office">Di Luar Kantor</option>
                  </select>
                </label>
              )}

              {saveError && <p className="dashboard-stats-note" role="alert">{saveError}</p>}
            </div>

            <div className="staff-participant-form-actions">
              <button type="button" className="secondary-action" disabled={saving} onClick={onClose}>Batal</button>
              <button type="submit" className="primary-action" disabled={saving}>{saving ? 'Menyimpan...' : 'Simpan status'}</button>
            </div>
          </form>
        </section>
      </BlueScrollArea>
    </div>
  );
}
