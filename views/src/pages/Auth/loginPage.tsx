import { useCallback, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import gsap from 'gsap';
import '../../styles/authPage/Login.css';
import { cacheUser, clearPasswordReminderDismissed } from '../../api/authSession';
import {
  loginWithCredentials,
  requestQuickAttendanceChallenge,
  submitQuickAttendance,
  type AuthTab,
  type QuickAction,
  type QuickChallengeState,
  type QuickReceiptState,
} from '../../api/authLogin';
import AuthMessage from '../../components/AuthMessage';
import type { AttendanceCameraPayload } from '../../components/AttendanceCameraCapture';
import { QuickAttendanceCamera, QuickAttendanceReceipt } from './QuickAttendanceViews';

const LOGIN_ANIMATION_DURATION = 0.55;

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

  const pageRef = useRef<HTMLElement>(null);
  const hasPlayedEntranceRef = useRef(false);
  const previousViewKeyRef = useRef<string | null>(null);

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
      const user = await loginWithCredentials(identifier, password);
      clearPasswordReminderDismissed();
      cacheUser(user);
      const redirectPath = user.role === 'staff_presensi' ? '/staff/dashboard' : '/peserta/dashboard';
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
      const challenge = await requestQuickAttendanceChallenge(identifier, password, quickAction);
      setPassword('');
      setQuickChallenge(challenge);
    } catch (reason) {
      setMessage(reason instanceof Error ? reason.message : 'Verifikasi presensi cepat gagal.');
    } finally {
      setQuickLoading(false);
    }
  }

  const handleQuickSubmit = useCallback(async (payload: AttendanceCameraPayload) => {
    if (!quickChallenge) return;
    const result = await submitQuickAttendance(quickChallenge, payload);
    if (result.status === 'challenge_invalid') {
      setQuickChallenge(null);
      setMessage(result.message);
      return;
    }
    setQuickReceipt(result.receipt);
    setQuickChallenge(null);
  }, [quickChallenge]);

  const handleQuickCancel = useCallback(() => {
    setQuickChallenge(null);
    setMessage('');
  }, []);

  const handleQuickExpire = useCallback((expiredMessage: string) => {
    setQuickChallenge(null);
    setMessage(expiredMessage);
  }, []);

  function resetQuickFlow() {
    setQuickChallenge(null);
    setQuickReceipt(null);
    setIdentifier('');
    setPassword('');
    setMessage('');
  }

  const isQuickCameraOpen = activeTab === 'quick_attendance' && Boolean(quickChallenge);
  const viewKey = isQuickCameraOpen
    ? 'quick_camera'
    : activeTab === 'login'
      ? 'login'
      : quickReceipt
        ? 'quick_receipt'
        : 'quick_form';

  // GSAP Quiet Hierarchical Cascade on initial Login page mount
  useLayoutEffect(() => {
    const root = pageRef.current;
    if (!root || hasPlayedEntranceRef.current) return undefined;

    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      hasPlayedEntranceRef.current = true;
      return undefined;
    }

    const ctx = gsap.context(() => {
      const cardEl = root.querySelector<HTMLElement>('[data-gsap-login-card]');
      const headerEl = root.querySelector<HTMLElement>('[data-gsap-login-header]');
      const tabsEl = root.querySelector<HTMLElement>('[data-gsap-login-tabs]');
      const panelEl = root.querySelector<HTMLElement>('[data-gsap-login-panel]');
      const footerEl = root.querySelector<HTMLElement>('[data-gsap-login-footer]');

      const tl = gsap.timeline({
        defaults: { ease: 'power3.out' },
        onComplete: () => {
          hasPlayedEntranceRef.current = true;
          previousViewKeyRef.current = viewKey;
        },
      });

      if (cardEl) {
        tl.fromTo(
          cardEl,
          { opacity: 0, y: 18, scale: 0.985 },
          { opacity: 1, y: 0, scale: 1, duration: LOGIN_ANIMATION_DURATION, clearProps: 'transform,opacity' },
          0,
        );
      }

      if (headerEl) {
        tl.fromTo(
          headerEl,
          { opacity: 0, y: 10 },
          { opacity: 1, y: 0, duration: 0.45, clearProps: 'transform,opacity' },
          0.08,
        );
      }

      if (tabsEl) {
        tl.fromTo(
          tabsEl,
          { opacity: 0, y: 8 },
          { opacity: 1, y: 0, duration: 0.4, clearProps: 'transform,opacity' },
          0.14,
        );
      }

      if (panelEl) {
        tl.fromTo(
          panelEl,
          { opacity: 0, y: 12 },
          { opacity: 1, y: 0, duration: 0.46, clearProps: 'transform,opacity' },
          0.18,
        );
      }

      if (footerEl) {
        tl.fromTo(
          footerEl,
          { opacity: 0 },
          { opacity: 1, duration: 0.4, clearProps: 'opacity' },
          0.26,
        );
      }
    }, root);

    return () => ctx.revert();
  }, []);

  // GSAP transition when switching tabs, opening camera, or showing receipt
  useLayoutEffect(() => {
    const root = pageRef.current;
    if (!root || !hasPlayedEntranceRef.current) return undefined;
    if (previousViewKeyRef.current === viewKey) return undefined;

    const prevKey = previousViewKeyRef.current;
    previousViewKeyRef.current = viewKey;

    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;

    const slideX = prevKey === 'login' && viewKey !== 'login'
      ? 14
      : prevKey !== 'login' && viewKey === 'login'
        ? -14
        : 0;

    const ctx = gsap.context(() => {
      const titleEl = root.querySelector<HTMLElement>('#login-title');
      const panelEl = root.querySelector<HTMLElement>('[data-gsap-login-panel]');
      const cameraShellEl = root.querySelector<HTMLElement>('[data-gsap-camera-shell]');
      const receiptBadgeEl = root.querySelector<HTMLElement>('[data-gsap-receipt-badge]');

      const tl = gsap.timeline({ defaults: { ease: 'power3.out', overwrite: 'auto' } });

      if (cameraShellEl) {
        tl.fromTo(
          cameraShellEl,
          { opacity: 0, y: 12 },
          { opacity: 1, y: 0, duration: 0.38, clearProps: 'transform,opacity' },
          0,
        );
        return;
      }

      if (titleEl && (prevKey === 'login' || viewKey === 'login')) {
        tl.fromTo(
          titleEl,
          { opacity: 0.35, y: 6 },
          { opacity: 1, y: 0, duration: 0.28, clearProps: 'transform,opacity' },
          0,
        );
      }

      if (panelEl) {
        tl.fromTo(
          panelEl,
          { opacity: 0, x: slideX, y: slideX === 0 ? 10 : 0 },
          { opacity: 1, x: 0, y: 0, duration: 0.34, clearProps: 'transform,opacity' },
          0,
        );
      }

      if (receiptBadgeEl) {
        tl.fromTo(
          receiptBadgeEl,
          { scale: 0.72, opacity: 0 },
          { scale: 1, opacity: 1, duration: 0.36, ease: 'back.out(2)', clearProps: 'transform,opacity' },
          0.08,
        );
      }
    }, root);

    return () => ctx.revert();
  }, [viewKey]);

  return (
    <main ref={pageRef} className="login-page">
      <section
        className={`login-card ${isQuickCameraOpen ? 'login-card-wide' : ''}`}
        aria-labelledby="login-title"
        data-gsap-login-card
      >
        {isQuickCameraOpen && quickChallenge ? (
          <QuickAttendanceCamera
            challenge={quickChallenge}
            onSubmit={handleQuickSubmit}
            onCancel={handleQuickCancel}
            onExpire={handleQuickExpire}
          />
        ) : (
          <>
            <header className="login-header" data-gsap-login-header>
              <span className="login-brand">SIGMA</span>
              <h1 id="login-title">
                {activeTab === 'login' ? 'Masuk ke akun' : 'Presensi cepat'}
              </h1>
            </header>

            <div className="login-tabs" role="tablist" aria-label="Pilih mode akses" data-gsap-login-tabs>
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
              <div data-gsap-login-panel>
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
              </div>
            ) : quickReceipt ? (
              <QuickAttendanceReceipt receipt={quickReceipt} onReset={resetQuickFlow} />
            ) : (
              <form className="login-form" onSubmit={handleQuickChallenge} data-gsap-login-panel>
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

            <footer className="login-footer" data-gsap-login-footer>PT. Vaiotech Lintas Nusantara</footer>
          </>
        )}
      </section>
      <AuthMessage message={message} onClose={() => setMessage('')} />
    </main>
  );
}
