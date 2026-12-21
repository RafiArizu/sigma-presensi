import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { formatLateDurationHms } from '../../../utils/lateDuration';
import UsersPageShell from '../../../components/usersPageShell';
import BlueScrollArea from '../../../components/BlueScrollArea';
import PresensiFeedback, { type PresensiFeedbackNotice } from '../../../components/PresensiFeedback';
import EvidencePreviewModal, { type EvidencePreviewTarget } from '../../../components/EvidencePreviewModal';
import SearchInput from '../../../components/SearchInput';
import SelectDropdown from '../../../components/SelectDropdown';
import {
  fetchStaffDashboardStats,
  fetchStaffLeaveMetrics,
  updateStaffAttendanceToday,
  type StaffStats,
  type TodayParticipant,
  type TodayParticipantStatus,
} from '../../../api/staffPantauPresensi';
import AttendanceCalendarCard from './AttendanceCalendarCard';
import PengajuanIzinSection, { type LeaveRequestMetrics } from '../pengajuan-izin/PengajuanIzinSection';
import { formatShiftDaysSummary } from '../jadwal-lokasi/jadwalLokasiCreatePage';
import { PantauDetailModal, PantauUpdateModal } from './PantauPresensiModals';
import {
  MAX_LATE_DURATION_MINUTES,
  STATUS_FILTER_OPTIONS,
  currentJakartaDate,
  formatClock,
  formatDisplayDate,
  formatLateDurationLabel,
  formatStatusLabel,
  initialUpdateForm,
  statusClass,
  type UpdateFormState,
} from './pantauPresensiUtils';
import extStyles from '../../../styles/staffPage/ShiftScheduleExtension.module.css';
import '../../../styles/AppShell.css';
import editOrUpdateIcon from '../../../assets/icons/icon-edit-or-update.svg';
import searchIcon from '../../../assets/icons/icons-search.svg';

function MonitorIcon({ type }: { type: 'users' | 'check' | 'clock' }) {
  const paths = {
    users: 'M16 19v-1.4a3.6 3.6 0 0 0-3.6-3.6H6.6A3.6 3.6 0 0 0 3 17.6V19m6-7a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Zm5.4-6.2a3.5 3.5 0 0 1 0 6.4M15.4 14a3.6 3.6 0 0 1 4.6 3.4V19',
    check: 'm5 12 4 4L19 6',
    clock: 'M12 6v6l4 2M21 12a9 9 0 1 1-18 0a9 9 0 0 1 18 0Z',
  };
  return (
    <svg className="dashboard-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={paths[type]} />
    </svg>
  );
}

export type MonitorTab = 'presensi' | 'izin';

export default function StaffAttendanceMonitorPage({
  initialTab = 'presensi',
}: {
  initialTab?: MonitorTab;
}) {
  const [activeTab, setActiveTab] = useState<MonitorTab>(initialTab);
  const [leaveMetrics, setLeaveMetrics] = useState<LeaveRequestMetrics>({
    total: 0,
    pending: 0,
    approved: 0,
    rejected: 0,
  });
  const [stats, setStats] = useState<StaffStats | null>(null);
  const [error, setError] = useState('');
  const [selectedDate, setSelectedDate] = useState<string>(currentJakartaDate);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | TodayParticipantStatus>('all');
  const [viewParticipant, setViewParticipant] = useState<TodayParticipant | null>(null);
  const [editParticipant, setEditParticipant] = useState<TodayParticipant | null>(null);
  const [previewEvidence, setPreviewEvidence] = useState<EvidencePreviewTarget | null>(null);
  const [form, setForm] = useState<UpdateFormState>({
    attendanceMode: 'check_in',
    status: 'hadir',
    lateMinutes: 5,
    reason: '',
    leaveType: 'Izin',
    checkoutLocation: 'in_office',
  });
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [feedback, setFeedback] = useState<PresensiFeedbackNotice | null>(null);
  const [calendarRefreshTrigger, setCalendarRefreshTrigger] = useState(0);
  const [calendarFocus, setCalendarFocus] = useState<{ participantId: string; seq: number } | null>(null);
  const [selectedCalendarParticipantId, setSelectedCalendarParticipantId] = useState('');

  const loadStats = useCallback(async (targetDate: string = selectedDate) => {
    try {
      setError('');
      setStats(await fetchStaffDashboardStats(targetDate, currentJakartaDate()));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Data presensi gagal dimuat');
    }
  }, [selectedDate]);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    void loadStats(selectedDate);
  }, [loadStats, selectedDate]);

  useEffect(() => {
    let active = true;
    fetchStaffLeaveMetrics()
      .then((metrics) => {
        if (active && metrics) setLeaveMetrics(metrics);
      })
      .catch(() => { /* fallback when section loads */ });
    return () => { active = false; };
  }, []);

  const handleLeaveMetricsChange = useCallback((metrics: LeaveRequestMetrics) => {
    setLeaveMetrics(metrics);
  }, []);

  const handleLeaveDecided = useCallback(async () => {
    await loadStats(selectedDate);
    setCalendarRefreshTrigger((count) => count + 1);
  }, [loadStats, selectedDate]);

  useEffect(() => {
    if (!viewParticipant && !editParticipant) return undefined;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== 'Escape') return;
      if (editParticipant && !saving) setEditParticipant(null);
      if (viewParticipant) setViewParticipant(null);
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [editParticipant, saving, viewParticipant]);

  const activeShift = stats?.activeShift ?? null;
  const todayDate = stats?.todayDate ?? currentJakartaDate();
  const isViewingToday = selectedDate === todayDate;
  const selectedDateLabel = formatDisplayDate(selectedDate);

  function focusCalendarOnParticipant(participantUserId: string) {
    setSelectedCalendarParticipantId(participantUserId);
    setCalendarFocus((current) => ({ participantId: participantUserId, seq: (current?.seq ?? 0) + 1 }));
  }

  function toggleCalendarParticipantRow(participantUserId: string) {
    if (selectedCalendarParticipantId === participantUserId) {
      setSelectedCalendarParticipantId('');
      return;
    }
    focusCalendarOnParticipant(participantUserId);
  }

  function openDetailModal(participant: TodayParticipant) {
    focusCalendarOnParticipant(participant.participant_user_id);
    setViewParticipant(participant);
  }

  function openUpdateModal(participant: TodayParticipant) {
    setViewParticipant(null);
    setSaveError('');
    focusCalendarOnParticipant(participant.participant_user_id);
    setForm(initialUpdateForm(participant, activeShift?.late_tolerance_minutes ?? 5));
    setEditParticipant(participant);
  }

  async function submitUpdate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editParticipant) return;
    if (form.attendanceMode === 'check_in' && form.status === 'hadir_telat') {
      if (!form.lateMinutes || form.lateMinutes < 1 || form.lateMinutes > MAX_LATE_DURATION_MINUTES) {
        setSaveError('Durasi keterlambatan harus antara 1 menit sampai 12 jam (720 menit).');
        return;
      }
      if (!form.reason.trim()) {
        setSaveError('Keterangan keterlambatan wajib diisi saat status Hadir (Telat).');
        return;
      }
    }

    setSaving(true);
    setSaveError('');
    try {
      const requestBody = form.attendanceMode === 'check_out'
        ? { attendanceMode: 'check_out', workDate: selectedDate, checkoutLocation: form.checkoutLocation }
        : {
            attendanceMode: 'check_in',
            workDate: selectedDate,
            status: form.status,
            ...(form.status === 'hadir_telat' ? { lateMinutes: form.lateMinutes } : {}),
            ...(form.status === 'izin' ? { leaveType: form.leaveType } : {}),
            ...(form.reason.trim() ? { reason: form.reason.trim() } : {}),
          };

      await updateStaffAttendanceToday(editParticipant.participant_user_id, requestBody);
      const targetName = editParticipant.name;
      const isCheckout = form.attendanceMode === 'check_out';
      const statusDetail = isCheckout
        ? (form.checkoutLocation === 'outside_office' ? 'Pulang Di Luar Kantor' : 'Pulang Di Kantor')
        : form.status === 'hadir_telat'
          ? `Hadir (Telat ${formatLateDurationLabel(form.lateMinutes)})`
          : form.status === 'izin'
            ? form.leaveType
            : form.status === 'tidak_hadir'
              ? 'Tidak Hadir'
              : 'Hadir';
      setEditParticipant(null);
      await loadStats();
      setCalendarRefreshTrigger((count) => count + 1);
      setFeedback({
        title: 'Presensi Berhasil',
        kicker: isCheckout
          ? 'PRESENSI PULANG'
          : isViewingToday
            ? 'PRESENSI HARI INI'
            : `PRESENSI ${selectedDateLabel.toUpperCase()}`,
        message: isViewingToday
          ? `Presensi ${targetName} berhasil disimpan ke sistem SIGMA.`
          : `Presensi ${targetName} untuk tanggal ${selectedDateLabel} berhasil disimpan ke sistem SIGMA.`,
        detail: statusDetail,
      });
    } catch (reason) {
      setSaveError(reason instanceof Error ? reason.message : 'Status presensi gagal diperbarui');
    } finally {
      setSaving(false);
    }
  }

  const visibleParticipants = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return (stats?.todayParticipants ?? []).filter((participant) => {
      const matchesStatus = statusFilter === 'all' || participant.status === statusFilter;
      const matchesSearch = !query || `${participant.name} ${participant.user_name} ${participant.institution_name} ${participant.program_type} ${participant.phone}`
        .toLowerCase()
        .includes(query);
      return matchesStatus && matchesSearch;
    });
  }, [searchQuery, stats?.todayParticipants, statusFilter]);

  const checkedIn = stats?.checkedIn ?? 0;
  const participants = stats?.participants ?? 0;
  const progress = participants ? Math.min(100, Math.round((checkedIn / participants) * 100)) : 0;
  const isPresensiTab = activeTab === 'presensi';

  return (
    <UsersPageShell
      role="staff_presensi"
      eyebrow={isPresensiTab ? 'STAFF PRESENSI / PANTAU PRESENSI' : 'STAFF PRESENSI / PENGAJUAN IZIN'}
      title={isPresensiTab ? 'Pantau Presensi' : 'Pengajuan Izin'}
      description={isPresensiTab
        ? 'Pantau status kehadiran peserta pada hari berjalan.'
        : 'Tinjau dan kelola pengajuan izin kehadiran peserta.'}
    >
      <div className="staff-monitor-page">
        <section className="staff-monitor-heading">
          <div><h1>{isPresensiTab ? 'Absensi peserta hari ini' : 'Pengajuan izin peserta'}</h1></div>
          {stats && (
            <span
              className={`${extStyles.systemPill} ${
                !activeShift
                  ? extStyles.systemPillInactive
                  : activeShift.is_open_today
                    ? extStyles.systemPillOpen
                    : extStyles.systemPillClosed
              }`}
            >
              {!activeShift
                ? 'Sistem Presensi Non Aktif'
                : activeShift.is_open_today
                  ? `Aktif · ${activeShift.nama_shift} (${activeShift.start_shift.slice(0, 5)}–${activeShift.end_shift.slice(0, 5)})`
                  : `Hari ini (${activeShift.today_day}) di luar jadwal (${formatShiftDaysSummary(activeShift.hari)})`}
            </span>
          )}
        </section>

        {error && <p className="dashboard-stats-note" role="alert">{error}. Coba muat ulang halaman.</p>}

        <section className="staff-monitor-metrics" aria-label={isPresensiTab ? 'Ringkasan presensi' : 'Ringkasan pengajuan izin'}>
          {isPresensiTab ? (
            <>
              <article><span className="staff-monitor-icon staff-monitor-icon-navy"><MonitorIcon type="users" /></span><div><span>Peserta aktif</span><strong>{participants}</strong></div></article>
              <article><span className="staff-monitor-icon staff-monitor-icon-teal"><MonitorIcon type="check" /></span><div><span>Sudah Absensi</span><strong>{checkedIn}</strong></div></article>
              <article><span className="staff-monitor-icon staff-monitor-icon-red"><MonitorIcon type="clock" /></span><div><span>Belum Absensi</span><strong>{stats?.notPresent ?? 0}</strong></div></article>
            </>
          ) : (
            <>
              <article><span className="staff-monitor-icon staff-monitor-icon-navy"><MonitorIcon type="users" /></span><div><span>Total pengajuan</span><strong>{leaveMetrics.total}</strong></div></article>
              <article><span className="staff-monitor-icon staff-monitor-icon-red"><MonitorIcon type="clock" /></span><div><span>Menunggu ditinjau</span><strong>{leaveMetrics.pending}</strong></div></article>
              <article><span className="staff-monitor-icon staff-monitor-icon-teal"><MonitorIcon type="check" /></span><div><span>Disetujui</span><strong>{leaveMetrics.approved}</strong></div></article>
            </>
          )}
        </section>

        <div className={extStyles.tabBar} role="tablist" aria-label="Pantau presensi dan pengajuan izin">
          <button type="button" role="tab" id="tab-presensi" aria-selected={isPresensiTab} aria-controls="panel-presensi" className={`${extStyles.tabButton} ${isPresensiTab ? extStyles.tabButtonActive : ''}`} onClick={() => setActiveTab('presensi')}>
            <span>Pantau Presensi</span>
            <span className={extStyles.tabBadge}>{participants}</span>
          </button>
          <button type="button" role="tab" id="tab-izin" aria-selected={!isPresensiTab} aria-controls="panel-izin" className={`${extStyles.tabButton} ${!isPresensiTab ? extStyles.tabButtonActive : ''}`} onClick={() => setActiveTab('izin')}>
            <span>Pengajuan Izin</span>
            <span className={extStyles.tabBadge}>{leaveMetrics.pending}</span>
          </button>
        </div>

        {isPresensiTab ? (
          <div id="panel-presensi" role="tabpanel" aria-labelledby="tab-presensi" className={extStyles.panelContent}>
            <section className="staff-dashboard-progress" aria-label="Progress presensi hari ini">
              <div className="staff-dashboard-progress-heading">
                <div><span className="admin-kicker">PROGRESS HARI INI</span><h2>Presensi peserta hari ini</h2></div>
                <strong>{checkedIn} / {participants} peserta</strong>
              </div>
              <div className="staff-dashboard-progress-track"><span style={{ width: `${progress}%` }} /></div>
              <div className="staff-dashboard-progress-meta">
                <span>{progress}% peserta sudah check-in</span>
                <span>{stats?.absentParticipants.length ?? 0} belum presensi</span>
              </div>
            </section>

            <section className="staff-monitor-layout">
              <article className="staff-monitor-table-card staff-participants-card">
                <div className="staff-monitor-card-heading">
                  <div>
                    <span className="admin-kicker">{isViewingToday ? 'KELOLA PRESENSI HARI INI' : 'REKAP PRESENSI HARIAN'}</span>
                    <h2>{isViewingToday ? 'Kelola Presensi Peserta Hari ini' : `Rekap Presensi Peserta · ${selectedDateLabel}`}</h2>
                  </div>
                  <span className="staff-dashboard-count"><MonitorIcon type="users" /> {visibleParticipants.length} peserta</span>
                </div>

                <div className="staff-monitor-toolbar">
                  <SearchInput ariaLabel="Cari peserta" size="sm" className="staff-monitor-search-input" value={searchQuery} onChange={setSearchQuery} placeholder="Cari nama peserta atau institusi..." />
                  <SelectDropdown ariaLabel="Filter status presensi" size="sm" className="staff-monitor-status-filter" value={statusFilter} options={STATUS_FILTER_OPTIONS} onChange={setStatusFilter} />
                  <input type="date" aria-label="Pilih tanggal rekap presensi" value={selectedDate} max={todayDate} onChange={(event) => setSelectedDate(event.target.value || todayDate)} />
                </div>

                <BlueScrollArea className="staff-participants-table-wrap staff-participants-list-wrap staff-monitor-table-wrap">
                  <div className="staff-participants-hscroll">
                    <table className={`staff-participants-table staff-monitor-manage-table ${extStyles.monitorTable}`}>
                      <thead>
                        <tr>
                          <th>Peserta</th>
                          <th>Institusi</th>
                          <th>Status</th>
                          <th>Masuk / Pulang</th>
                          <th>Aksi</th>
                        </tr>
                      </thead>
                      <tbody>
                        {visibleParticipants.length ? visibleParticipants.map((participant) => {
                          const isSelected = participant.participant_user_id === selectedCalendarParticipantId;
                          return (
                            <tr
                              key={participant.participant_user_id}
                              tabIndex={0}
                              aria-selected={isSelected}
                              className={`${extStyles.locationRowSelectable} ${isSelected ? extStyles.locationRowSelected : ''}`}
                              onClick={() => toggleCalendarParticipantRow(participant.participant_user_id)}
                              onKeyDown={(event) => {
                                if (event.key === 'Enter' || event.key === ' ') {
                                  event.preventDefault();
                                  toggleCalendarParticipantRow(participant.participant_user_id);
                                }
                              }}
                            >
                              <td><strong>{participant.name}</strong></td>
                              <td><strong>{participant.institution_name}</strong><small>{participant.program_type}</small></td>
                              <td>
                                <span className={statusClass(participant.status)}>{formatStatusLabel(participant)}</span>
                                {participant.status === 'Belum Presensi Pulang' && participant.is_late && (
                                  <small>Telat {participant.late_duration_compact_label ?? formatLateDurationHms(participant.late_seconds, participant.late_minutes)}</small>
                                )}
                                {participant.status === 'Tidak Hadir' && participant.check_in_at && (
                                  <small>Masuk tercatat · Tidak pulang</small>
                                )}
                              </td>
                              <td><strong>Masuk {formatClock(participant.check_in_at)}</strong><small>Pulang {formatClock(participant.check_out_at)}</small></td>
                              <td>
                                <div className="staff-participant-actions staff-monitor-link-actions" onClick={(event) => event.stopPropagation()} onKeyDown={(event) => event.stopPropagation()}>
                                  <button type="button" className="staff-action-icon-btn staff-action-detail-icon" onClick={() => openDetailModal(participant)} aria-label={`Detail presensi ${participant.name}`} title="Detail">
                                    <img src={searchIcon} alt="" aria-hidden="true" className="staff-action-icon-svg" />
                                  </button>
                                  <button type="button" className="staff-action-icon-btn staff-action-edit-icon" onClick={() => openUpdateModal(participant)} aria-label={`Update presensi ${participant.name}`} title="Update">
                                    <img src={editOrUpdateIcon} alt="" aria-hidden="true" className="staff-action-icon-svg" />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        }) : (
                          <tr>
                            <td className="staff-participants-empty" colSpan={5}>
                              {stats?.todayParticipants.length
                                ? 'Peserta tidak ditemukan. Coba ubah pencarian atau filter status.'
                                : 'Belum ada peserta aktif hari ini.'}
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </BlueScrollArea>
              </article>

              <aside className="staff-monitor-absent-card">
                <div className="staff-monitor-card-heading">
                  <div><span className="admin-kicker">PERLU DITINDAKLANJUTI</span><h2>Belum presensi</h2></div>
                  <span className="staff-dashboard-count">{stats?.absentParticipants.length ?? 0}</span>
                </div>
                {stats?.absentParticipants.length ? (
                  <BlueScrollArea className="staff-monitor-absent-list">
                    {stats.absentParticipants.map((participant) => (
                      <div key={`${participant.name}-${participant.phone}`}>
                        <span className="staff-monitor-absent-icon"><MonitorIcon type="users" /></span>
                        <span><strong>{participant.name}</strong><small>{participant.institution_name} · {participant.program_type}</small></span>
                      </div>
                    ))}
                  </BlueScrollArea>
                ) : (
                  <div className="staff-monitor-empty"><MonitorIcon type="check" /><strong>Semua peserta sudah tercatat</strong></div>
                )}
              </aside>
            </section>

            <AttendanceCalendarCard
              refreshTrigger={calendarRefreshTrigger}
              focusParticipant={calendarFocus}
              onParticipantChange={setSelectedCalendarParticipantId}
              onAttendanceUpdated={(notice) => {
                void loadStats();
                if (notice) setFeedback(notice);
              }}
            />
          </div>
        ) : (
          <div id="panel-izin" role="tabpanel" aria-labelledby="tab-izin" className={extStyles.panelContent}>
            <PengajuanIzinSection onMetricsChange={handleLeaveMetricsChange} onLeaveDecided={handleLeaveDecided} />
          </div>
        )}
      </div>

      {viewParticipant && (
        <PantauDetailModal
          participant={viewParticipant}
          isViewingToday={isViewingToday}
          selectedDateLabel={selectedDateLabel}
          onClose={() => setViewParticipant(null)}
          onOpenUpdate={openUpdateModal}
          onPreviewEvidence={setPreviewEvidence}
        />
      )}

      {editParticipant && (
        <PantauUpdateModal
          participant={editParticipant}
          isViewingToday={isViewingToday}
          selectedDateLabel={selectedDateLabel}
          form={form}
          saving={saving}
          saveError={saveError}
          onFormChange={setForm}
          onClearError={() => setSaveError('')}
          onClose={() => setEditParticipant(null)}
          onSubmit={submitUpdate}
        />
      )}

      {feedback && (
        <PresensiFeedback title={feedback.title} kicker={feedback.kicker} message={feedback.message} detail={feedback.detail} onClose={() => setFeedback(null)} />
      )}
      <EvidencePreviewModal target={previewEvidence} onClose={() => setPreviewEvidence(null)} />
    </UsersPageShell>
  );
}
