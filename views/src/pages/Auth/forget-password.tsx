import { useState, type FormEvent } from 'react';
import '../../styles/authPage/Login.css';
import AuthMessage from '../../components/AuthMessage';

export default function ForgetPasswordPage() {
  const [email, setEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState('');

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmedEmail = email.trim();
    if (!/^\S+@\S+\.\S+$/.test(trimmedEmail)) {
      setMessage('Masukkan email yang valid.');
      return;
    }

    setSubmitting(true);
    setMessage('');
    try {
      const response = await fetch('/api/auth/forgot-password', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: trimmedEmail }),
      });
      const payload = (await response.json().catch(() => ({}))) as {
        message?: string;
        cooldownSeconds?: number;
        expiresInSeconds?: number;
      };
      if (!response.ok) {
        setMessage(payload.message ?? 'Gagal mengirim kode OTP. Coba lagi.');
        return;
      }

      const now = Date.now();
      const cooldownSeconds = Number(payload.cooldownSeconds ?? 60);
      const expiresInSeconds = Number(payload.expiresInSeconds ?? 300);
      sessionStorage.setItem('sigma.reset.email', trimmedEmail);
      sessionStorage.setItem('sigma.reset.cooldownUntil', String(now + cooldownSeconds * 1000));
      sessionStorage.setItem('sigma.reset.expiresAt', String(now + expiresInSeconds * 1000));
      window.location.assign('/auth/reset-password');
    } catch {
      setMessage('Tidak dapat terhubung ke server. Periksa koneksi Anda.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="login-page">
      <section className="login-card" aria-labelledby="forgot-password-title">
        <header className="login-header">
          <span className="login-brand">SIGMA</span>
          <h1 id="forgot-password-title">Lupa password?</h1>
          <p>Masukkan email akun peserta aktif untuk menerima kode OTP.</p>
        </header>
        <form className="login-form" onSubmit={(event) => void handleSubmit(event)}>
          <div className="login-field">
            <label htmlFor="forgot-email">Email akun</label>
            <input
              id="forgot-email"
              name="email"
              type="email"
              autoComplete="email"
              placeholder="nama@contoh.com"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              disabled={submitting}
              maxLength={254}
              required
            />
          </div>
          <button className="login-submit" type="submit" disabled={submitting}>
            {submitting ? 'Mengirim kode OTP...' : 'Kirim kode OTP'}
          </button>
        </form>
        <a className="login-back" href="/login">Kembali ke login</a>
        <footer className="login-footer">PT. Vaiotech Lintas Nusantara</footer>
      </section>
      <AuthMessage message={message} status="error" onClose={() => setMessage('')} />
    </main>
  );
}
