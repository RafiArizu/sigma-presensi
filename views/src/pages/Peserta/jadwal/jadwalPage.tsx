import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import UsersPageShell from '../../../components/usersPageShell';
import { fetchPesertaSchedules, type ScheduleOverview } from '../../../api/pesertaJadwal';
import styles from '../../../styles/pesertaPage/JadwalPage.module.css';
import {
  ActiveShiftCard,
  AllSchedulesCard,
  JadwalLoadingSkeleton,
  JadwalMetricsRow,
} from './JadwalComponents';

const JADWAL_ANIMATION_DURATION = 0.55;

export default function PesertaJadwalPage() {
  const [data, setData] = useState<ScheduleOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const pageRef = useRef<HTMLDivElement>(null);
  const hasPlayedEntranceRef = useRef(false);

  const loadSchedules = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setData(await fetchPesertaSchedules());
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Data jadwal prakerin gagal dimuat.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSchedules();
  }, [loadSchedules]);

  const activeShift = data?.activeShift ?? null;
  const schedules = data?.schedules ?? [];
  const summary = data?.summary ?? { total: 0, active: 0, inactive: 0 };
  const hasInitialContent = !(loading && !data);

  const statusPillClass = loading && !data
    ? styles.statusPillMuted
    : !activeShift
      ? styles.statusPillDanger
      : activeShift.is_open_today
        ? styles.statusPillOpen
        : styles.statusPillWarning;

  const statusPillText = loading && !data
    ? 'Memuat jadwal...'
    : !activeShift
      ? 'Belum Ada Shift Aktif'
      : activeShift.is_open_today
        ? `Berlaku Hari Ini (${activeShift.today_day})`
        : `Libur Hari Ini (${activeShift.today_day})`;

  // GSAP Option 1 — Quiet Hierarchical Cascade on initial page mount
  useLayoutEffect(() => {
    const root = pageRef.current;
    if (!root || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;

    const ctx = gsap.context(() => {
      const introEl = root.querySelector<HTMLElement>('[data-gsap-intro]');
      if (introEl) {
        gsap.fromTo(
          introEl,
          { opacity: 0, y: 10 },
          { opacity: 1, y: 0, duration: JADWAL_ANIMATION_DURATION, ease: 'power3.out', clearProps: 'transform,opacity' },
        );
      }
    }, root);

    return () => ctx.revert();
  }, []);

  useLayoutEffect(() => {
    const root = pageRef.current;
    if (!root || !hasInitialContent || hasPlayedEntranceRef.current) return undefined;

    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      hasPlayedEntranceRef.current = true;
      return undefined;
    }

    const ctx = gsap.context(() => {
      const metricEls = root.querySelectorAll<HTMLElement>('[data-gsap-metric]');
      const activeCardEl = root.querySelector<HTMLElement>('[data-gsap-active-card]');
      const detailBlocks = root.querySelectorAll<HTMLElement>('[data-gsap-detail-block]');
      const tableCardEl = root.querySelector<HTMLElement>('[data-gsap-table-card]');

      const tl = gsap.timeline({
        defaults: { duration: JADWAL_ANIMATION_DURATION, ease: 'power3.out' },
        onComplete: () => {
          hasPlayedEntranceRef.current = true;
        },
      });

      if (metricEls.length > 0) tl.fromTo(metricEls, { opacity: 0, y: 14 }, { opacity: 1, y: 0, stagger: 0.06, clearProps: 'transform,opacity' }, 0.06);
      if (activeCardEl) tl.fromTo(activeCardEl, { opacity: 0, y: 16 }, { opacity: 1, y: 0, clearProps: 'transform,opacity' }, 0.14);
      if (detailBlocks.length > 0) tl.fromTo(detailBlocks, { opacity: 0, y: 10 }, { opacity: 1, y: 0, stagger: 0.045, clearProps: 'transform,opacity' }, 0.2);
      if (tableCardEl) tl.fromTo(tableCardEl, { opacity: 0, y: 16 }, { opacity: 1, y: 0, clearProps: 'transform,opacity' }, 0.22);
    }, root);

    return () => ctx.revert();
  }, [hasInitialContent]);

  return (
    <UsersPageShell
      role="peserta"
      eyebrow="PESERTA"
      title="Jadwal Prakerin"
      description="Informasi shift aktif, toleransi keterlambatan, dan lokasi presensi."
    >
      <div ref={pageRef} className={styles.page}>
        <section className={styles.intro} data-gsap-intro>
          <div className={styles.introCopy}>
            <h1 className={styles.introTitle}>Jadwal Prakerin</h1>
          </div>
          <span className={`${styles.statusPill} ${statusPillClass}`}>{statusPillText}</span>
        </section>

        {loading && !data ? (
          <JadwalLoadingSkeleton />
        ) : (
          <>
            {error && <p className={styles.errorNote} role="alert">{error}</p>}
            <JadwalMetricsRow activeShift={activeShift} />
            <section className={styles.mainGrid}>
              <ActiveShiftCard activeShift={activeShift} />
              <AllSchedulesCard schedules={schedules} totalCount={summary.total} loading={loading} />
            </section>
          </>
        )}
      </div>
    </UsersPageShell>
  );
}
