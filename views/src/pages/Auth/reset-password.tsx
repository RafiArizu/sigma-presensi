import { useEffect, useRef, useState, type ClipboardEvent, type FormEvent, type KeyboardEvent } from 'react';
import '../../styles/authPage/Login.css';
import AuthMessage from '../../components/AuthMessage';

const OTP_LENGTH = 6;
const DEFAULT_OTP_EXPIRY_SECONDS = 300;
const DEFAULT_RESEND_COOLDOWN_SECONDS = 60;

function formatCountdown(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const minutes = Math.floor(safe / 60);
  const seconds = safe % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

function readRemainingSeconds(storageKey: string, fallbackSeconds: number): number {
  const raw = sessionStorage.getItem(storageKey);
  if (!raw) return fallbackSeconds;
  const targetMs = Number(raw);
  if (!Number.isFinite(targetMs)) return fallbackSeconds;
  return Math.max(0, Math.ceil((targetMs - Date.now()) / 1000));
}

export default function ResetPasswordPage() {
  const [emailUser, setEmailUser] = useState('');
  const [otp, setOtp] = useState<string[]>(Array(OTP_LENGTH).fill(''));
  const [expirySeconds, setExpirySeconds] = useState(DEFAULT_OTP_EXPIRY_SECONDS);
  const [cooldownSeconds, setCooldownSeconds] = useState(DEFAULT_RESEND_COOLDOWN_SECONDS);
  const [resetToken, setResetToken] = useState('');
  const [isResetDone, setResetDone] = useState(false);
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [resending, setResending] = useState(false);
  const [feedback, setFeedback] = useState<{ message: string; status: 'error' | 'success' } | null>(null);
  const otpRefs = useRef<Array<HTMLInputElement | null>>([]);

  const isOtpVerified = Boolean(resetToken);
  const isExpired = expirySeconds === 0;
  const otpCode = otp.join('');

  useEffect(() => {
    const storedEmail = sessionStorage.getItem('sigma.reset.email') ?? '';
    setEmailUser(storedEmail);
    setExpirySeconds(readRemainingSeconds('sigma.reset.expiresAt', DEFAULT_OTP_EXPIRY_SECONDS));
    setCooldownSeconds(readRemainingSeconds('sigma.reset.cooldownUntil', DEFAULT_RESEND_COOLDOWN_SECONDS));
  }, []);

  useEffect(() => {
    if (isOtpVerified || (expirySeconds === 0 && cooldownSeconds === 0)) return undefined;
    const timer = window.setInterval(() => {
      setExpirySeconds((seconds) => Math.max(seconds - 1, 0));
      setCooldownSeconds((seconds) => Math.max(seconds - 1, 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isOtpVerified, expirySeconds, cooldownSeconds]);

  function handleOtpChange(index: number, value: string) {
    const digits = value.replace(/\D/g, '');
    if (!digits) {
      const nextOtp = [...otp];
      nextOtp[index] = '';
      setOtp(nextOtp);
      setFeedback(null);
      return;
    }

    const nextOtp = [...otp];
    let cursor = index;
    for (const ch of digits.slice(0, OTP_LENGTH - index)) {
      nextOtp[cursor] = ch;
      cursor += 1;
    }
    setOtp(nextOtp);
    setFeedback(null);

    const nextFocus = Math.min(cursor, OTP_LENGTH - 1);
    if (cursor < OTP_LENGTH) {
      otpRefs.current[nextFocus]?.focus();
    }
  }

  function handleOtpPaste(event: ClipboardEvent<HTMLInputElement>) {
    const pasted = event.clipboardData.getData('text').replace(/\D/g, '').slice(0, OTP_LENGTH);
    if (!pasted) return;
    event.preventDefault();
    const nextOtp = Array(OTP_LENGTH).fill('');
    for (let i = 0; i < pasted.length; i += 1) {
      nextOtp[i] = pasted[i];
    }
    setOtp(nextOtp);
    setFeedback(null);
    otpRefs.current[Math.min(pasted.length, OTP_LENGTH - 1)]?.focus();
  }

  function handleOtpKeyDown(index: number, event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Backspace' && !otp[index] && index > 0) {
      otpRefs.current[index - 1]?.focus();
    }
  }

  async function verifyOtp() {
    if (!emailUser) {
      setFeedback({ message: 'Email tidak ditemukan. Kembali ke halaman lupa password.', status: 'error' });
      return;
    }
    if (isExpired) {
      setFeedback({ message: 'Kode OTP sudah kedaluwarsa. Minta kode baru.', status: 'error' });
      return;
    }
    if (!/^\d{6}$/.test(otpCode)) {
      setFeedback({ message: 'Masukkan 6 digit kode OTP yang dikirim ke email Anda.', status: 'error' });
      return;
    }

    setSubmitting(true);
    setFeedback(null);
    try {
      const response = await fetch('/api/auth/reset-password/verify-otp', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: emailUser, otp: otpCode }),
      });
      const payload = (await response.json().catch(() => ({}))) as {
        verified?: boolean;
        resetToken?: string;
        message?: string;
      };
      if (!response.ok || !payload.verified || !payload.resetToken) {
        setFeedback({ message: payload.message ?? 'Kode OTP salah atau sudah kedaluwarsa.', status: 'error' });
        return;
      }

      setResetToken(payload.resetToken);
      setFeedback({ message: payload.message ?? 'Kode OTP terverifikasi. Buat password baru.', status: 'success' });
    } catch {
      setFeedback({ message: 'Tidak dapat terhubung ke server. Periksa koneksi Anda.', status: 'error' });
    } finally {
      setSubmitting(false);
    }
  }

  async function resendOtp() {
    if (!emailUser || resending || cooldownSeconds > 0) return;

    setResending(true);
    setFeedback(null);
    try {
      const response = await fetch('/api/auth/forgot-password', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: emailUser }),
      });
      const payload = (await response.json().catch(() => ({}))) as {
        message?: string;
        cooldownSeconds?: number;
        expiresInSeconds?: number;
      };
      if (!response.ok) {
        setFeedback({ message: payload.message ?? 'Gagal mengirim ulang OTP.', status: 'error' });
        return;
      }

      const now = Date.now();
      const nextCooldown = Number(payload.cooldownSeconds ?? DEFAULT_RESEND_COOLDOWN_SECONDS);
      const nextExpiry = Number(payload.expiresInSeconds ?? DEFAULT_OTP_EXPIRY_SECONDS);
      sessionStorage.setItem('sigma.reset.cooldownUntil', String(now + nextCooldown * 1000));
      sessionStorage.setItem('sigma.reset.expiresAt', String(now + nextExpiry * 1000));

      setOtp(Array(OTP_LENGTH).fill(''));
      setCooldownSeconds(nextCooldown);
      setExpirySeconds(nextExpiry);
      setFeedback({ message: 'Kode OTP baru telah dikirim jika email terdaftar.', status: 'success' });
      window.setTimeout(() => otpRefs.current[0]?.focus(), 0);
    } catch {
      setFeedback({ message: 'Tidak dapat terhubung ke server. Periksa koneksi Anda.', status: 'error' });
    } finally {
      setResending(false);
    }
  }

  async function submitNewPassword() {
    if (password.length < 8) {
      setFeedback({ message: 'Password baru minimal 8 karakter.', status: 'error' });
      return;
    }
    if (!/\d/.test(password) || !/[^A-Za-z0-9\s]/.test(password)) {
      setFeedback({
        message: 'Password baru wajib kombinasi angka dan karakter unik (seperti *, #, !, @).',
        status: 'error',
      });
      return;
    }
    if (password !== confirmation) {
      setFeedback({ message: 'Konfirmasi password tidak cocok dengan password baru.', status: 'error' });
      return;
    }

    setSubmitting(true);
    setFeedback(null);
    try {
      const response = await fetch('/api/auth/reset-password/confirm', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          resetToken,
          newPassword: password,
          confirmPassword: confirmation,
        }),
      });
      const payload = (await response.json().catch(() => ({}))) as {
        reset?: boolean;
        message?: string;
      };
      if (!response.ok || !payload.reset) {
        setFeedback({ message: payload.message ?? 'Password baru gagal disimpan.', status: 'error' });
        return;
      }

      sessionStorage.removeItem('sigma.reset.email');
      sessionStorage.removeItem('sigma.reset.cooldownUntil');
      sessionStorage.removeItem('sigma.reset.expiresAt');
      setResetDone(true);
      setFeedback({
        message: payload.message ?? 'Password berhasil diperbarui. Mengarahkan ke halaman login...',
        status: 'success',
      });
      window.setTimeout(() => {
        window.location.assign('/login');
      }, 1800);
    } catch {
      setFeedback({ message: 'Tidak dapat terhubung ke server. Periksa koneksi Anda.', status: 'error' });
    } finally {
      setSubmitting(false);
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting || isResetDone) return;
    if (!isOtpVerified) {
      void verifyOtp();
      return;
    }
    void submitNewPassword();
  }

  return (
    <main className="login-page">
      <section className="login-card reset-card" aria-labelledby="reset-password-title">
        <header className="login-header">
          <span className="login-brand">SIGMA / ACCOUNT RECOVERY</span>
          <h1 id="reset-password-title">Reset password</h1>
          <p>
            {emailUser
              ? <>Kode OTP dikirim ke <strong>{emailUser}</strong> jika terdaftar sebagai peserta aktif.</>
              : 'Masukkan email Anda terlebih dahulu melalui halaman lupa password.'}
          </p>
        </header>

        {!emailUser && !isResetDone ? (
          <div className="login-form">
            <a className="login-submit" href="/auth/forget-password" style={{ textAlign: 'center', textDecoration: 'none' }}>
              Kembali ke Lupa Password
            </a>
          </div>
        ) : isResetDone ? (
          <div className="login-form">
            <div className="otp-confirmed">
              <span aria-hidden="true">✓</span>
              <span>Password berhasil diperbarui</span>
            </div>
            <a className="login-submit" href="/login" style={{ textAlign: 'center', textDecoration: 'none' }}>
              Masuk sekarang
            </a>
          </div>
        ) : (
          <form className="login-form" onSubmit={handleSubmit}>
            {!isOtpVerified ? (
              <>
                <div className="otp-status">
                  <span className={`otp-status-dot ${isExpired ? 'otp-status-expired' : ''}`} aria-hidden="true" />
                  <span>
                    {isExpired
                      ? 'Kode OTP kedaluwarsa'
                      : `Kode berlaku ${formatCountdown(expirySeconds)}`}
                  </span>
                </div>
                <div className="otp-field">
                  <label htmlFor="otp-0">Kode OTP (6 digit)</label>
                  <div className="otp-inputs" role="group" aria-label="Kode OTP 6 digit">
                    {otp.map((digit, index) => (
                      <input
                        key={index}
                        ref={(element) => { otpRefs.current[index] = element; }}
                        id={`otp-${index}`}
                        aria-label={`Digit OTP ${index + 1}`}
                        inputMode="numeric"
                        autoComplete={index === 0 ? 'one-time-code' : 'off'}
                        maxLength={OTP_LENGTH}
                        disabled={submitting || resending}
                        value={digit}
                        onChange={(event) => handleOtpChange(index, event.target.value)}
                        onPaste={handleOtpPaste}
                        onKeyDown={(event) => handleOtpKeyDown(index, event)}
                      />
                    ))}
                  </div>
                </div>
                <button className="login-submit" type="submit" disabled={submitting || isExpired || otpCode.length < OTP_LENGTH}>
                  {submitting ? 'Memverifikasi...' : 'Verifikasi OTP'}
                </button>
                <button
                  className="login-resend"
                  type="button"
                  disabled={resending || cooldownSeconds > 0}
                  onClick={() => void resendOtp()}
                >
                  {resending
                    ? 'Mengirim ulang...'
                    : cooldownSeconds > 0
                      ? `Kirim ulang OTP (${cooldownSeconds} dtk)`
                      : 'Kirim ulang OTP'}
                </button>
              </>
            ) : (
              <>
                <div className="otp-confirmed">
                  <span aria-hidden="true">✓</span>
                  <span>Kode OTP terverifikasi</span>
                </div>
                <div className="login-field">
                  <label htmlFor="new-password">Password baru</label>
                  <input
                    id="new-password"
                    name="new-password"
                    type="password"
                    autoComplete="new-password"
                    placeholder="Minimal 8 karakter (angka & simbol)"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    disabled={submitting}
                    minLength={8}
                    maxLength={128}
                    required
                  />
                </div>
                <div className="login-field">
                  <label htmlFor="password-confirmation">Konfirmasi password baru</label>
                  <input
                    id="password-confirmation"
                    name="password-confirmation"
                    type="password"
                    autoComplete="new-password"
                    placeholder="Ulangi password baru"
                    value={confirmation}
                    onChange={(event) => setConfirmation(event.target.value)}
                    disabled={submitting}
                    minLength={8}
                    maxLength={128}
                    required
                  />
                </div>
                <button className="login-submit" type="submit" disabled={submitting}>
                  {submitting ? 'Menyimpan...' : 'Simpan password baru'}
                </button>
              </>
            )}
          </form>
        )}

        <div className="login-link-row">
          <a className="login-back" href="/auth/forget-password">Ganti email</a>
          {!isExpired && !isOtpVerified && !isResetDone && <span className="otp-hint">Cek inbox dan spam</span>}
        </div>
        <footer className="login-footer">PT. Vaiotech Lintas Nusantara</footer>
      </section>
      <AuthMessage
        message={feedback?.message ?? ''}
        status={feedback?.status ?? 'error'}
        onClose={() => setFeedback(null)}
      />
    </main>
  );
}
