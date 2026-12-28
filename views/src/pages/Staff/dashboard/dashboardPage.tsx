import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import UsersPageShell from '../../../components/usersPageShell';
import BlueScrollArea from '../../../components/BlueScrollArea';
import '../../../styles/AppShell.css';

type Attendance = { name: string; institution_type: string; institution_name: string; program_type: string; phone: string };
type AbsentParticipant = { name: string; institution_name: string; program_type: string; phone: string };
type StaffStats = { participants: number; checkedIn: number; pendingRequests: number; notPresent: number; attendance: Attendance[]; absentParticipants: AbsentParticipant[] };
type Metric = { label: string; value: number; tone: 'navy' | 'teal' | 'gold' | 'red'; icon: string };

const DASHBOARD_ANIMATION_DURATION = 0.55;

function Icon({ name }: { name: string }) {
  const paths: Record<string, string> = {
    users: 'M16 19v-1.4a3.6 3.6 0 0 0-3.6-3.6H6.6A3.6 3.6 0 0 0 3 17.6V19m6-7a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Zm5.4-6.2a3.5 3.5 0 0 1 0 6.4M15.4 14a3.6 3.6 0 0 1 4.6 3.4V19',
    clock: 'M12 6v6l4 2M21 12a9 9 0 1 1-18 0a9 9 0 0 1 18 0Z',
    request: 'M5 4h14v16H5zM8 8h8M8 12h8M8 16h5',
  };
  return (
    <svg className="dashboard-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={paths[name] ?? paths.users} />
    </svg>
  );
}

export default function StaffDashboardPage() {
  const [stats, setStats] = useState<StaffStats | null>(null);
  const [error, setError] = useState('');
  const pageRef = useRef<HTMLDivElement | null>(null);
  const hasPlayedEntranceRef = useRef(false);

  useEffect(() => {
    fetch('/api/staff/dashboard/stats', { credentials: 'include', cache: 'no-store' })
      .then(async (response) => {
        if (!response.ok) throw new Error('Statistik dashboard gagal dimuat');
        return response.json() as Promise<{ metrics: Omit<StaffStats, 'attendance' | 'absentParticipants'>; attendance: Attendance[]; absentParticipants: AbsentParticipant[] }>;
      })
      .then(({ metrics, attendance, absentParticipants }) => setStats({ ...metrics, attendance, absentParticipants }))
      .catch((reason: Error) => setError(reason.message));
  }, []);

  const metrics: Metric[] = [
    { label: 'Peserta aktif', value: stats?.participants ?? 0, tone: 'navy', icon: 'users' },
    { label: 'Sudah hadir', value: stats?.checkedIn ?? 0, tone: 'teal', icon: 'clock' },
    { label: 'Tidak hadir', value: stats?.notPresent ?? 0, tone: 'red', icon: 'users' },
    { label: 'Izin menunggu', value: stats?.pendingRequests ?? 0, tone: 'gold', icon: 'request' },
  ];
  const progress = stats?.participants ? Math.min(100, Math.round((stats.checkedIn / stats.participants) * 100)) : 0;
  const pendingRequests = stats?.pendingRequests ?? 0;
  const notPresentCount = stats?.notPresent ?? 0;
  const progressRef = useRef(progress);
  progressRef.current = progress;

  // GSAP Quiet Hierarchical Cascade (matching Home Peserta)
  useLayoutEffect(() => {
    const root = pageRef.current;
    if (!root || hasPlayedEntranceRef.current) return undefined;

    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      hasPlayedEntranceRef.current = true;
      return undefined;
    }

    const ctx = gsap.context(() => {
      const introEl = root.querySelector<HTMLElement>('[data-gsap-intro]');
      const metricEls = root.querySelectorAll<HTMLElement>('[data-gsap-metric]');
      const progressCardEl = root.querySelector<HTMLElement>('[data-gsap-progress-card]');
      const progressBarEl = root.querySelector<HTMLElement>('[data-gsap-progress]');
      const mainCardEl = root.querySelector<HTMLElement>('[data-gsap-main]');
      const sideCards = root.querySelectorAll<HTMLElement>('[data-gsap-side]');

      const initialProgressScale = Math.max(0, Math.min(100, progressRef.current)) / 100;
      const tl = gsap.timeline({
        defaults: { duration: DASHBOARD_ANIMATION_DURATION, ease: 'power3.out' },
        onComplete: () => {
          hasPlayedEntranceRef.current = true;
          const latestScale = Math.max(0, Math.min(100, progressRef.current)) / 100;
          if (progressBarEl && latestScale !== initialProgressScale) {
            ctx.add(() => {
              gsap.to(progressBarEl, { scaleX: latestScale, duration: DASHBOARD_ANIMATION_DURATION, ease: 'power3.out', overwrite: 'auto' });
            });
          }
        },
      });

      if (introEl) tl.fromTo(introEl, { opacity: 0, y: 10 }, { opacity: 1, y: 0, clearProps: 'transform,opacity' }, 0);
      if (metricEls.length > 0) tl.fromTo(metricEls, { opacity: 0, y: 14 }, { opacity: 1, y: 0, stagger: 0.06, clearProps: 'transform,opacity' }, 0.08);
      if (progressCardEl) tl.fromTo(progressCardEl, { opacity: 0, y: 12 }, { opacity: 1, y: 0, clearProps: 'transform,opacity' }, 0.14);
      if (progressBarEl) tl.fromTo(progressBarEl, { scaleX: 0 }, { scaleX: initialProgressScale, ease: 'power2.out' }, 0.18);
      if (mainCardEl) tl.fromTo(mainCardEl, { opacity: 0, y: 16 }, { opacity: 1, y: 0, clearProps: 'transform,opacity' }, 0.16);
      if (sideCards.length > 0) tl.fromTo(sideCards, { opacity: 0, y: 16 }, { opacity: 1, y: 0, stagger: 0.08, clearProps: 'transform,opacity' }, 0.22);
    }, root);

    return () => ctx.revert();
  }, []);

  // Smooth progress bar fill when dashboard stats finish loading or change
  useEffect(() => {
    const root = pageRef.current;
    if (!root) return undefined;
    const progressBarEl = root.querySelector<HTMLElement>('[data-gsap-progress]');
    if (!progressBarEl) return undefined;

    const targetScale = Math.max(0, Math.min(100, progress)) / 100;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      gsap.set(progressBarEl, { scaleX: targetScale });
      return undefined;
    }
    if (!hasPlayedEntranceRef.current) return undefined;
    const tween = gsap.to(progressBarEl, { scaleX: targetScale, duration: DASHBOARD_ANIMATION_DURATION, ease: 'power3.out', overwrite: 'auto' });
    return () => {
      tween.kill();
    };
  }, [progress]);

  return (
    <UsersPageShell role="staff_presensi" eyebrow="STAFF PRESENSI / DASHBOARD" title="Dashboard Staff Presensi" description="Pantau kehadiran dan tindak lanjuti pekerjaan operasional hari ini.">
      <div ref={pageRef} className="staff-dashboard-page">
        <section className="staff-dashboard-intro" data-gsap-intro>
          <div>
            <h1>Ringkasan Presensi</h1>
          </div>
        </section>

        <section className="staff-dashboard-metrics" aria-label="Ringkasan operasional">
          {metrics.map((metric) => (
            <article className={`staff-dashboard-metric staff-dashboard-metric-${metric.tone}`} key={metric.label} data-gsap-metric>
              <span className="staff-dashboard-metric-icon"><Icon name={metric.icon} /></span>
              <div>
                <span>{metric.label}</span>
                <strong>{metric.value.toLocaleString('id-ID')}</strong>
              </div>
            </article>
          ))}
        </section>

        {error && <p className="dashboard-stats-note">{error}. Coba muat ulang halaman.</p>}

        <section className="staff-dashboard-progress" aria-label="Progress presensi hari ini" data-gsap-progress-card>
          <div className="staff-dashboard-progress-heading">
            <div>
              <h2>Progres presensi</h2>
            </div>
            <strong>{stats?.checkedIn ?? 0}/{stats?.participants ?? 0}</strong>
          </div>
          <div className="staff-dashboard-progress-track">
            <span data-gsap-progress style={{ transform: `scaleX(${progress / 100})` }} />
          </div>
          <div className="staff-dashboard-progress-meta">
            <span>{progress}% hadir</span>
            <span>{stats?.absentParticipants.length ?? 0} belum</span>
          </div>
        </section>

        <section className="staff-dashboard-grid">
          <article className="staff-dashboard-card staff-dashboard-attendance-card" data-gsap-main>
            <div className="staff-dashboard-card-heading">
              <div><h2>Presensi masuk</h2></div>
              <span className="staff-dashboard-count"><Icon name="users" /> {stats?.attendance.length ?? 0}</span>
            </div>
            {stats?.attendance.length ? (
              <BlueScrollArea className="staff-dashboard-table-wrap">
                <table className="staff-dashboard-table">
                  <thead>
                    <tr>
                      <th>Nama</th>
                      <th>Jenis</th>
                      <th>Institusi</th>
                      <th>Program</th>
                      <th>No. Telp</th>
                    </tr>
                  </thead>
                  <tbody>
                    {stats.attendance.map((participant) => (
                      <tr key={`${participant.name}-${participant.phone}`}>
                        <td>{participant.name}</td>
                        <td>{participant.institution_type}</td>
                        <td>{participant.institution_name}</td>
                        <td>{participant.program_type}</td>
                        <td>{participant.phone}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </BlueScrollArea>
            ) : (
              <div className="staff-dashboard-empty">
                <Icon name="users" />
                <strong>Belum ada presensi masuk</strong>
              </div>
            )}
          </article>

          <article className="staff-dashboard-card staff-dashboard-absent-card" data-gsap-side>
            <div className="staff-dashboard-card-heading">
              <div>
                <h2>Belum presensi</h2>
              </div>
              <span className="staff-dashboard-count">{stats?.absentParticipants.length ?? 0}</span>
            </div>
            {stats?.absentParticipants.length ? (
              <BlueScrollArea className="staff-dashboard-absent-list">
                {stats.absentParticipants.map((participant) => (
                  <div className="staff-dashboard-absent-item" key={`${participant.name}-${participant.phone}`}>
                    <span className="staff-dashboard-absent-icon"><Icon name="users" /></span>
                    <span className="staff-dashboard-absent-copy">
                      <strong>{participant.name}</strong>
                      <small>{participant.program_type} · {participant.institution_name}</small>
                    </span>
                  </div>
                ))}
              </BlueScrollArea>
            ) : (
              <div className="staff-dashboard-empty staff-dashboard-empty-compact">
                <Icon name="users" />
                <strong>Semua peserta sudah presensi</strong>
              </div>
            )}
          </article>

          <article className="staff-dashboard-card staff-dashboard-actions-card" data-gsap-side>
            <div className="staff-dashboard-card-heading">
              <div>
                <h2>Tindakan</h2>
              </div>
            </div>
            <div className="staff-dashboard-action-list">
              <a href="/staff/izin-kehadiran">
                <span className="staff-dashboard-action-icon"><Icon name="request" /></span>
                <span>
                  <strong>Pengajuan izin</strong>
                  <small>{pendingRequests > 0 ? `${pendingRequests} menunggu` : 'Tidak ada antrean'}</small>
                </span>
                <b>↗</b>
              </a>
              <a href="/staff/pantau-presensi">
                <span className="staff-dashboard-action-icon"><Icon name="clock" /></span>
                <span>
                  <strong>Pantau presensi</strong>
                  <small>{notPresentCount > 0 ? `${notPresentCount} belum hadir` : 'Semua sudah hadir'}</small>
                </span>
                <b>↗</b>
              </a>
            </div>
          </article>
        </section>
      </div>
    </UsersPageShell>
  );
}
