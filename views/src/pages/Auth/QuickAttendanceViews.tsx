import { useEffect, useState } from 'react';
import AttendanceCameraCapture, {
  formatFullJakartaDate,
  formatWibClock,
  type AttendanceCameraPayload,
} from '../../components/AttendanceCameraCapture';
import type { QuickChallengeState, QuickReceiptState } from '../../api/authLogin';

function formatCountdownMmSs(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const minutes = Math.floor(safe / 60);
  const seconds = safe % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

type QuickAttendanceCameraProps = {
  challenge: QuickChallengeState;
  onSubmit: (payload: AttendanceCameraPayload) => Promise<void>;
  onCancel: () => void;
  onExpire: (message: string) => void;
};

export function QuickAttendanceCamera({
  challenge,
  onSubmit,
  onCancel,
  onExpire,
}: QuickAttendanceCameraProps) {
  const [remainingSeconds, setRemainingSeconds] = useState<number | null>(null);

  useEffect(() => {
    const expiresAtMs = Date.parse(challenge.expiresAt);
    if (Number.isNaN(expiresAtMs)) {
      setRemainingSeconds(null);
      return undefined;
    }

    const syncRemaining = () => {
      const remaining = Math.max(0, Math.ceil((expiresAtMs - Date.now()) / 1000));
      setRemainingSeconds(remaining);
      if (remaining <= 0) {
        onExpire('Waktu presensi cepat habis. Silakan verifikasi ulang.');
        return false;
      }
      return true;
    };

    if (!syncRemaining()) return undefined;
    const timer = window.setInterval(() => {
      if (!syncRemaining()) {
        window.clearInterval(timer);
      }
    }, 1000);

    return () => window.clearInterval(timer);
  }, [challenge.expiresAt, onExpire]);

  const isUrgent = remainingSeconds !== null && remainingSeconds <= 60;
  const countdownLabel = remainingSeconds !== null
    ? formatCountdownMmSs(remainingSeconds)
    : `Hingga ${formatWibClock(new Date(challenge.expiresAt))}`;
  const countdownAriaLabel = remainingSeconds !== null
    ? `Sisa waktu presensi cepat ${Math.floor(remainingSeconds / 60)} menit ${remainingSeconds % 60} detik`
    : 'Batas waktu presensi cepat';

  return (
    <div className="quick-camera-shell" data-gsap-camera-shell>
      <div className="quick-camera-bar">
        <div className="quick-camera-leading">
          <button
            type="button"
            className="quick-camera-back"
            aria-label="Kembali ke form Presensi Cepat"
            title="Kembali"
            onClick={onCancel}
          >
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="m15 18-6-6 6-6" />
            </svg>
          </button>
          <span className="login-brand quick-camera-brand">
            <span className="quick-brand-short">SIGMA</span>
            <span className="quick-brand-suffix"> · Presensi Cepat</span>
          </span>
        </div>
        <span
          className={`quick-camera-expiry ${isUrgent ? 'quick-camera-expiry-urgent' : ''}`}
          aria-label={countdownAriaLabel}
          aria-live="off"
          title={countdownAriaLabel}
        >
          <svg
            width="13"
            height="13"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <circle cx="12" cy="12" r="9" />
            <polyline points="12 7 12 12 15.5 14" />
          </svg>
          <span>{countdownLabel}</span>
        </span>
      </div>
      <AttendanceCameraCapture
        actionMode={challenge.action}
        workDate={challenge.work_date}
        shift={challenge.shift}
        cancelLabel="Batalkan Presensi Cepat"
        onSubmit={onSubmit}
        onCancel={onCancel}
      />
    </div>
  );
}

type QuickAttendanceReceiptProps = {
  receipt: QuickReceiptState;
  onReset: () => void;
};

export function QuickAttendanceReceipt({ receipt, onReset }: QuickAttendanceReceiptProps) {
  return (
    <div className="quick-receipt" role="status" aria-live="polite" data-gsap-login-panel>
      <div className="quick-receipt-badge" aria-hidden="true" data-gsap-receipt-badge>✓</div>
      <h2>
        {receipt.action === 'check_in' ? 'Presensi Masuk Berhasil' : 'Presensi Pulang Berhasil'}
      </h2>
      <p className="quick-receipt-copy">
        Bukti presensi telah tercatat di server SIGMA tanpa membuka sesi dashboard.
      </p>
      <dl className="quick-receipt-details">
        <div>
          <dt>Tanggal</dt>
          <dd>{formatFullJakartaDate(receipt.workDate)}</dd>
        </div>
        <div>
          <dt>Waktu</dt>
          <dd>{receipt.recordedClock}</dd>
        </div>
        <div>
          <dt>Status</dt>
          <dd>{receipt.statusDetail}</dd>
        </div>
      </dl>
      <button type="button" className="login-submit" onClick={onReset}>
        Selesai
      </button>
    </div>
  );
}
