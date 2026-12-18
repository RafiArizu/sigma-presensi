import { useCallback, useState, type FormEvent } from 'react';
import '../../styles/Login.css';
import { cacheUser, clearPasswordReminderDismissed } from '../../api/authSession';
import AuthMessage from '../../components/AuthMessage';
import { formatLateDurationHms } from '../../utils/lateDuration';
import AttendanceCameraCapture, {
  formatFullJakartaDate,
  formatWibClock,
  type AttendanceCameraPayload,
  type AttendanceCameraShiftInfo,
} from '../../components/AttendanceCameraCapture';

type LoginResponse = {
  user: {
    id: string;
    name: string;
    user_name: string;
    email: string | null;
    role: string;
    password_changed?: boolean;
  };
};

function PasswordEyeIcon({ visible }: { visible: boolean }) {
  if (visible) {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M17.94 17.94A10.94 10.94 0 0 1 12 20c-6.2 0-9.6-5.2-10.5-8 .4-1.3 1.4-3 3-4.6" />
        <path d="M9.9 4.24A10.6 10.6 0 0 1 12 4c6.2 0 9.6 5.2 10.5 8a11.3 11.3 0 0 1-2.46 4" />
        <path d="M14.12 14.12a3 3 0 0 1-4.24-4.24" />
        <line x1="2" y1="2" x2="22" y2="22" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M1.5 12S5 5 12 5s10.5 7 10.5 7-3.5 7-10.5 7S1.5 12 1.5 12z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

type AuthTab = 'login' | 'quick_attendance';
type QuickAction = 'check_in' | 'check_out';

type QuickChallengeState = {
  challengeToken: string;
  expiresAt: string;
  action: QuickAction;
  work_date: string;
  shift: AttendanceCameraShiftInfo;
};

type QuickReceiptState = {
  action: QuickAction;
  workDate: string;
  recordedClock: string;
  statusDetail: string;
};

export default function Login() {
  const [activeTab, setActiveTab] = useState<AuthTab>('login');

  // Shared credential state across Masuk Akun & Presensi Cepat
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [message, setMessage] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Quick attendance state
  const [quickAction, setQuickAction] = useState<QuickAction>('check_in');
  const [quickLoading, setQuickLoading] = useState(false);
  const [quickChallenge, setQuickChallenge] = useState<QuickChallengeState | null>(null);
  const [quickReceipt, setQuickReceipt] = useState<QuickReceiptState | null>(null);

  function switchTab(nextTab: AuthTab) {
    setActiveTab(nextTab);
    setMessage('');
    if (nextTab === 'login') {
      setQuickChallenge(null);
      setQuickReceipt(null);
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIsSubmitting(true);
    setMessage('');

    try {
      const response = await fetch('/api/auth/login', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier, password }),
      });
      const rawResponse = await response.text();
      let data: (LoginResponse & { message?: string }) | null = null;
      if (rawResponse.trim()) {
        try { data = JSON.parse(rawResponse) as LoginResponse & { message?: string }; }
        catch { data = null; }
      }

      if (!response.ok) throw new Error(data?.message ?? ('Server gagal memproses login (HTTP ' + response.status + ').'));
      if (!data?.user) throw new Error('Response login tidak valid. Coba muat ulang halaman.');
      clearPasswordReminderDismissed();
      cacheUser(data.user);
      const redirectPath = data.user.role === 'staff_presensi'
        ? '/staff/dashboard'
        : '/peserta/dashboard';
      window.location.assign(redirectPath);
    } catch (reason) {
      setMessage(reason instanceof Error ? reason.message : 'Login gagal');
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleQuickChallenge(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setQuickLoading(true);
    setMessage('');
    setQuickReceipt(null);

    try {
      const response = await fetch('/api/auth/quick-attendance/challenge', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          identifier,
          password,
          action: quickAction,
        }),
      });
      const json = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(typeof json.message === 'string' ? json.message : 'Verifikasi presensi cepat gagal.');
      }

      setPassword('');
      setQuickChallenge(json as QuickChallengeState);
    } catch (reason) {
      setMessage(reason instanceof Error ? reason.message : 'Verifikasi presensi cepat gagal.');
    } finally {
      setQuickLoading(false);
    }
  }

  const handleQuickSubmit = useCallback(async (payload: AttendanceCameraPayload) => {
    if (!quickChallenge) return;

    const response = await fetch('/api/auth/quick-attendance/submit', {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        'Idempotency-Key': payload.idempotencyKey,
      },
      body: JSON.stringify({
        challengeToken: quickChallenge.challengeToken,
        action: quickChallenge.action,
        photoDataUrl: payload.photoDataUrl,
        capturedAt: payload.capturedAt,
        latitude: payload.latitude,
        longitude: payload.longitude,
        accuracyMeters: payload.accuracyMeters,
        lateReason: payload.lateReason,
        idempotencyKey: payload.idempotencyKey,
      }),
    });
    const json = await response.json().catch(() => ({}));
    if (!response.ok) {
      const code = typeof json.code === 'string' ? json.code : undefined;
      if (code === 'CHALLENGE_EXPIRED' || code === 'CHALLENGE_ALREADY_USED' || code === 'INVALID_QUICK_CHALLENGE') {
        setQuickChallenge(null);
        setMessage(typeof json.message === 'string' ? json.message : 'Token presensi cepat kedaluwarsa. Silakan verifikasi ulang.');
        return;
      }
      throw Object.assign(
        new Error(typeof json.message === 'string' ? json.message : 'Presensi cepat gagal disimpan.'),
        { code },
      );
    }

    const attendance = json?.attendance as {
      occurred_at?: string;
      work_date?: string;
      is_late?: boolean;
      late_minutes?: number;
      late_seconds?: number;
      late_duration_label?: string;
      checkout_outside_radius?: boolean;
    } | undefined;
    const recordedClock = attendance?.occurred_at
      ? formatWibClock(new Date(attendance.occurred_at))
      : formatWibClock(new Date());
    const statusDetail = quickChallenge.action === 'check_in'
      ? attendance?.is_late
        ? `Hadir (Telat ${attendance.late_duration_label ?? formatLateDurationHms(attendance.late_seconds, attendance.late_minutes)})`
        : 'Tepat Waktu · Dalam Area Kantor'
      : attendance?.checkout_outside_radius
        ? 'Pulang Di Luar Area Kantor'
        : 'Pulang Dalam Area Kantor';

    setQuickReceipt({
      action: quickChallenge.action,
      workDate: attendance?.work_date ?? quickChallenge.work_date,
      recordedClock,
      statusDetail,
    });
    setQuickChallenge(null);
  }, [quickChallenge]);

  function resetQuickFlow() {
    setQuickChallenge(null);
    setQuickReceipt(null);
    setIdentifier('');
    setPassword('');
    setMessage('');
  }

  const isQuickCameraOpen = activeTab === 'quick_attendance' && Boolean(quickChallenge);

  return (
    <main className="login-page">
      <section
        className={`login-card ${isQuickCameraOpen ? 'login-card-wide' : ''}`}
        aria-labelledby="login-title"
      >
        {isQuickCameraOpen && quickChallenge ? (
          <div className="quick-camera-shell">
            <div className="quick-camera-bar">
              <span className="login-brand">SIGMA · PRESENSI CEPAT</span>
              <span className="quick-camera-expiry">
                Token berlaku hingga {formatWibClock(new Date(quickChallenge.expiresAt))}
              </span>
            </div>
            <AttendanceCameraCapture
              actionMode={quickChallenge.action}
              workDate={quickChallenge.work_date}
              shift={quickChallenge.shift}
              cancelLabel="Batalkan Presensi Cepat"
              onSubmit={handleQuickSubmit}
              onCancel={() => {
                setQuickChallenge(null);
                setMessage('');
              }}
            />
          </div>
        ) : (
          <>
            <header className="login-header">
              <span className="login-brand">SIGMA</span>
              <h1 id="login-title">
                {activeTab === 'login' ? 'Masuk ke akun' : 'Presensi cepat'}
              </h1>
            </header>

            <div className="login-tabs" role="tablist" aria-label="Pilih mode akses">
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'login'}
                className={`login-tab ${activeTab === 'login' ? 'login-tab-active' : ''}`}
                onClick={() => switchTab('login')}
              >
                Masuk Akun
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'quick_attendance'}
                className={`login-tab ${activeTab === 'quick_attendance' ? 'login-tab-active' : ''}`}
                onClick={() => switchTab('quick_attendance')}
              >
                Presensi Cepat
              </button>
            </div>

            {activeTab === 'login' ? (
              <>
                <form className="login-form" onSubmit={handleSubmit}>
                  <div className="login-field">
                    <label htmlFor="identifier">Email atau username</label>
                    <input
                      id="identifier"
                      name="identifier"
                      type="text"
                      autoComplete="username"
                      placeholder="nama@contoh.com atau username peserta"
                      value={identifier}
                      onChange={(event) => setIdentifier(event.target.value)}
                      maxLength={254}
                      required
                    />
                  </div>
                  <div className="login-field">
                    <label htmlFor="password">Password</label>
                    <div className="login-password-group">
                      <input
                        id="password"
                        name="password"
                        type={showPassword ? 'text' : 'password'}
                        autoComplete="current-password"
                        placeholder="Masukkan password"
                        value={password}
                        onChange={(event) => setPassword(event.target.value)}
                        maxLength={128}
                        required
                      />
                      <button
                        type="button"
                        className="login-password-toggle"
                        onClick={() => setShowPassword((current) => !current)}
                        aria-label={showPassword ? 'Sembunyikan password' : 'Lihat password'}
                        title={showPassword ? 'Sembunyikan password' : 'Lihat password'}
                        aria-pressed={showPassword}
                      >
                        <PasswordEyeIcon visible={showPassword} />
                      </button>
                    </div>
                  </div>
                  <button className="login-submit" type="submit" disabled={isSubmitting}>
                    {isSubmitting ? 'Memproses...' : 'Masuk'}
                  </button>
                </form>
                <a className="login-forgot" href="/auth/forget-password">Lupa password?</a>
              </>
            ) : quickReceipt ? (
              <div className="quick-receipt" role="status" aria-live="polite">
                <div className="quick-receipt-badge" aria-hidden="true">✓</div>
                <h2>
                  {quickReceipt.action === 'check_in' ? 'Presensi Masuk Berhasil' : 'Presensi Pulang Berhasil'}
                </h2>
                <p className="quick-receipt-copy">
                  Bukti presensi telah tercatat di server SIGMA tanpa membuka sesi dashboard.
                </p>
                <dl className="quick-receipt-details">
                  <div>
                    <dt>Tanggal</dt>
                    <dd>{formatFullJakartaDate(quickReceipt.workDate)}</dd>
                  </div>
                  <div>
                    <dt>Waktu</dt>
                    <dd>{quickReceipt.recordedClock}</dd>
                  </div>
                  <div>
                    <dt>Status</dt>
                    <dd>{quickReceipt.statusDetail}</dd>
                  </div>
                </dl>
                <button type="button" className="login-submit" onClick={resetQuickFlow}>
                  Selesai
                </button>
              </div>
            ) : (
              <form className="login-form" onSubmit={handleQuickChallenge}>
                <div className="login-field">
                  <label>Jenis presensi</label>
                  <div className="quick-action-group" role="radiogroup" aria-label="Pilih jenis presensi">
                    <button
                      type="button"
                      role="radio"
                      aria-checked={quickAction === 'check_in'}
                      className={`quick-action-option ${quickAction === 'check_in' ? 'quick-action-active' : ''}`}
                      onClick={() => setQuickAction('check_in')}
                    >
                      Presensi Masuk
                    </button>
                    <button
                      type="button"
                      role="radio"
                      aria-checked={quickAction === 'check_out'}
                      className={`quick-action-option ${quickAction === 'check_out' ? 'quick-action-active' : ''}`}
                      onClick={() => setQuickAction('check_out')}
                    >
                      Presensi Pulang
                    </button>
                  </div>
                </div>

                <div className="login-field">
                  <label htmlFor="quick-identifier">Email atau username peserta</label>
                  <input
                    id="quick-identifier"
                    name="identifier"
                    type="text"
                    autoComplete="username"
                    placeholder="nama@contoh.com atau username peserta"
                    value={identifier}
                    onChange={(event) => setIdentifier(event.target.value)}
                    maxLength={254}
                    required
                  />
                </div>

                <div className="login-field">
                  <label htmlFor="quick-password">Password</label>
                  <div className="login-password-group">
                    <input
                      id="quick-password"
                      name="password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="current-password"
                      placeholder="Masukkan password akun peserta"
                      value={password}
                      onChange={(event) => setPassword(event.target.value)}
                      maxLength={128}
                      required
                    />
                    <button
                      type="button"
                      className="login-password-toggle"
                      onClick={() => setShowPassword((current) => !current)}
                      aria-label={showPassword ? 'Sembunyikan password' : 'Lihat password'}
                      title={showPassword ? 'Sembunyikan password' : 'Lihat password'}
                      aria-pressed={showPassword}
                    >
                      <PasswordEyeIcon visible={showPassword} />
                    </button>
                  </div>
                </div>

                <button className="login-submit" type="submit" disabled={quickLoading}>
                  {quickLoading ? 'Memverifikasi...' : 'Lanjut ke Kamera Presensi'}
                </button>
              </form>
            )}

            <footer className="login-footer">PT. Vaiotech Lintas Nusantara</footer>
          </>
        )}
      </section>
      <AuthMessage message={message} onClose={() => setMessage('')} />
    </main>
  );
}
