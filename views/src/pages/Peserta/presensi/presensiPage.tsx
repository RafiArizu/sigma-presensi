import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import gsap from 'gsap';
import { getCurrentJakartaMonth } from '../../../components/AttendanceCalendarBoard';
import UsersPageShell from '../../../components/usersPageShell';
import PresensiFeedback, { consumePresensiFeedbackFlash, type PresensiFeedbackNotice } from '../../../components/PresensiFeedback';
import { fetchPesertaPresensiOverview, type PresensiOverview } from '../../../api/pesertaPresensi';
import styles from '../../../styles/pesertaPage/PresensiPage.module.css';
import { resolveCameraStageConfig } from './presensiUtils';
import {
  PresensiHistoryCard,
  PresensiLoadingSkeleton,
  PresensiMetricsRow,
  PresensiTodayCard,
} from './PresensiComponents';

const PRESENSI_ANIMATION_DURATION = 0.55;

export default function PesertaPresensiPage() {
  const [month, setMonth] = useState(getCurrentJakartaMonth);
  const [statusFilter, setStatusFilter] = useState('all');
  const [data, setData] = useState<PresensiOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [feedbackNotice, setFeedbackNotice] = useState<PresensiFeedbackNotice | null>(null);
  const [previewPhotoUrl, setPreviewPhotoUrl] = useState<{ title: string; url: string } | null>(null);

  const pageRef = useRef<HTMLDivElement | null>(null);
  const modalRef = useRef<HTMLDivElement | null>(null);
  const hasPlayedEntranceRef = useRef(false);
  const previousHistoryKeyRef = useRef('');
  const previousLoadedMonthRef = useRef('');

  useEffect(() => {
    const flash = consumePresensiFeedbackFlash();
    if (flash) setFeedbackNotice(flash);
  }, []);

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!previewPhotoUrl) return undefined;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setPreviewPhotoUrl(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [previewPhotoUrl]);

  const loadOverview = useCallback(async (targetMonth: string) => {
    setLoading(true);
    setError('');
    try {
      setData(await fetchPesertaPresensiOverview(targetMonth));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Data presensi gagal dimuat.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadOverview(month);
  }, [loadOverview, month]);

  const visibleHistory = useMemo(() => {
    const rows = data?.history ?? [];
    if (statusFilter === 'all') return rows;
    if (statusFilter === 'Hadir (Telat)') return rows.filter((item) => item.status === 'Hadir (Telat)' || Boolean(item.is_late));
    if (statusFilter === 'Hadir') return rows.filter((item) => item.status === 'Hadir' && !item.is_late);
    return rows.filter((item) => item.status === statusFilter);
  }, [data?.history, statusFilter]);

  const cameraStageConfig = useMemo(
    () => (data ? resolveCameraStageConfig(data, nowMs) : null),
    [data, nowMs],
  );

  const activeShift = data?.today.active_shift ?? null;
  const todayStatusLabel = data
    ? data.today.status === 'Hadir' && data.today.is_late
      ? 'Hadir (Telat)'
      : data.today.status
    : '';
  const hasInitialContent = !(loading && !data);
  const historyContentKey = loading ? `loading:${month}` : `ready:${month}:${statusFilter}`;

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
          { opacity: 1, y: 0, duration: PRESENSI_ANIMATION_DURATION, ease: 'power3.out', clearProps: 'transform,opacity' },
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
      const shiftPillEl = root.querySelector<HTMLElement>('[data-gsap-shift-pill]');
      const metricEls = root.querySelectorAll<HTMLElement>('[data-gsap-metric]');
      const todayCardEl = root.querySelector<HTMLElement>('[data-gsap-today-card]');
      const todayPanels = root.querySelectorAll<HTMLElement>('[data-gsap-today-panel]');
      const historyCardEl = root.querySelector<HTMLElement>('[data-gsap-history-card]');

      const tl = gsap.timeline({
        defaults: { duration: PRESENSI_ANIMATION_DURATION, ease: 'power3.out' },
        onComplete: () => {
          hasPlayedEntranceRef.current = true;
        },
      });

      if (shiftPillEl) tl.fromTo(shiftPillEl, { opacity: 0, y: 10 }, { opacity: 1, y: 0, clearProps: 'transform,opacity' }, 0);
      if (metricEls.length > 0) tl.fromTo(metricEls, { opacity: 0, y: 14 }, { opacity: 1, y: 0, stagger: 0.06, clearProps: 'transform,opacity' }, 0.06);
      if (todayCardEl) tl.fromTo(todayCardEl, { opacity: 0, y: 16 }, { opacity: 1, y: 0, clearProps: 'transform,opacity' }, 0.14);
      if (todayPanels.length > 0) tl.fromTo(todayPanels, { opacity: 0, y: 12 }, { opacity: 1, y: 0, stagger: 0.08, clearProps: 'transform,opacity' }, 0.2);
      if (historyCardEl) tl.fromTo(historyCardEl, { opacity: 0, y: 16 }, { opacity: 1, y: 0, clearProps: 'transform,opacity' }, 0.22);
    }, root);

    return () => ctx.revert();
  }, [hasInitialContent]);

  // Smooth GSAP transition when changing month or status filter in Riwayat Kehadiran
  useLayoutEffect(() => {
    const root = pageRef.current;
    if (!root || !hasInitialContent) return undefined;

    if (!previousHistoryKeyRef.current || previousHistoryKeyRef.current === historyContentKey) {
      previousHistoryKeyRef.current = historyContentKey;
      if (!loading && data?.month) previousLoadedMonthRef.current = data.month;
      return undefined;
    }

    previousHistoryKeyRef.current = historyContentKey;

    if (!hasPlayedEntranceRef.current || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      if (!loading && data?.month) previousLoadedMonthRef.current = data.month;
      return undefined;
    }

    const monthChanged = !loading && Boolean(data?.month) && previousLoadedMonthRef.current !== data?.month;
    if (!loading && data?.month) previousLoadedMonthRef.current = data.month;

    const ctx = gsap.context(() => {
      const historyBodyEl = root.querySelector<HTMLElement>('[data-gsap-history-body]');
      const totalHadirEl = root.querySelector<HTMLElement>('[data-gsap-total-hadir]');

      if (historyBodyEl) {
        gsap.fromTo(
          historyBodyEl,
          { opacity: 0.35, y: 12 },
          { opacity: 1, y: 0, duration: PRESENSI_ANIMATION_DURATION, ease: 'power3.out', overwrite: 'auto', clearProps: 'transform,opacity' },
        );
      }
      if (monthChanged && totalHadirEl) {
        gsap.fromTo(
          totalHadirEl,
          { opacity: 0.4, y: 6 },
          { opacity: 1, y: 0, duration: PRESENSI_ANIMATION_DURATION, ease: 'power3.out', overwrite: 'auto', clearProps: 'transform,opacity' },
        );
      }
    }, root);

    return () => ctx.revert();
  }, [historyContentKey, hasInitialContent, loading, data?.month]);

  // Subtle GSAP entrance for photo evidence preview modal
  useLayoutEffect(() => {
    const backdropEl = modalRef.current;
    if (!previewPhotoUrl || !backdropEl || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;

    const ctx = gsap.context(() => {
      const dialogEl = backdropEl.querySelector<HTMLElement>('[data-gsap-modal-card]');
      gsap.fromTo(backdropEl, { opacity: 0 }, { opacity: 1, duration: 0.22, ease: 'power2.out', clearProps: 'opacity' });
      if (dialogEl) {
        gsap.fromTo(
          dialogEl,
          { opacity: 0, y: 12, scale: 0.96 },
          { opacity: 1, y: 0, scale: 1, duration: 0.32, ease: 'power3.out', clearProps: 'transform,opacity' },
        );
      }
    }, backdropEl);

    return () => ctx.revert();
  }, [previewPhotoUrl]);

  return (
    <UsersPageShell role="peserta" eyebrow="PESERTA" title="Presensi" description="Ambil foto bukti, deteksi lokasi, dan pantau riwayat kehadiran Anda.">
      <div ref={pageRef} className={styles.page}>
        <section className={styles.intro} data-gsap-intro>
          <div className={styles.introCopy}>
            <h1 className={styles.introTitle}>Presensi Saya</h1>
          </div>
          {data && (
            <span
              data-gsap-shift-pill
              className={`${styles.shiftPill} ${
                !activeShift
                  ? styles.shiftInactive
                  : data.today.is_open_today
                    ? styles.shiftOpen
                    : styles.shiftClosed
              }`}
            >
              {!activeShift
                ? 'Shift Non Aktif'
                : data.today.is_open_today
                  ? `${activeShift.nama_shift} · ${activeShift.start_shift.slice(0, 5)}–${activeShift.end_shift.slice(0, 5)} WIB`
                  : 'Di luar jadwal hari ini'}
            </span>
          )}
        </section>

        {loading && !data ? (
          <PresensiLoadingSkeleton />
        ) : (
          <>
            <PresensiMetricsRow data={data} />
            {error && <p className={styles.feedbackError} role="alert">{error}</p>}
            {data && cameraStageConfig && (
              <PresensiTodayCard
                data={data}
                cameraStageConfig={cameraStageConfig}
                todayStatusLabel={todayStatusLabel}
                onPreviewPhoto={setPreviewPhotoUrl}
              />
            )}
            <PresensiHistoryCard
              month={month}
              statusFilter={statusFilter}
              loading={loading}
              visibleHistory={visibleHistory}
              totalHistoryCount={data?.history.length ?? 0}
              onStatusFilterChange={setStatusFilter}
              onMonthChange={setMonth}
              onPreviewPhoto={setPreviewPhotoUrl}
            />
          </>
        )}
      </div>

      {previewPhotoUrl && (
        <div
          ref={modalRef}
          className={styles.modalBackdrop}
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setPreviewPhotoUrl(null);
          }}
        >
          <section className={styles.modalCard} role="dialog" aria-modal="true" aria-labelledby="photo-preview-title" data-gsap-modal-card>
            <div className={styles.modalHeader}>
              <h3 id="photo-preview-title">{previewPhotoUrl.title}</h3>
              <button
                type="button"
                className={styles.modalCloseButton}
                onClick={() => setPreviewPhotoUrl(null)}
                aria-label="Tutup pratinjau foto"
              >
                ×
              </button>
            </div>
            <img className={styles.modalImage} src={previewPhotoUrl.url} alt={previewPhotoUrl.title} />
          </section>
        </div>
      )}
      {feedbackNotice && (
        <PresensiFeedback
          title={feedbackNotice.title}
          kicker={feedbackNotice.kicker}
          message={feedbackNotice.message}
          detail={feedbackNotice.detail}
          onClose={() => setFeedbackNotice(null)}
        />
      )}
    </UsersPageShell>
  );
}
