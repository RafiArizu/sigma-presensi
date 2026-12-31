import nodemailer, { type Transporter } from 'nodemailer';

export type SendEmailInput = {
  to: string;
  subject: string;
  text: string;
  html: string;
};

export type EmailSendResult = {
  mode: 'smtp' | 'dev_console' | 'test';
  messageId?: string;
};

type CustomEmailSender = (input: SendEmailInput) => Promise<EmailSendResult>;

let cachedTransporter: Transporter | null = null;
let cachedConfigSignature = '';
let testEmailSender: CustomEmailSender | null = null;

function readSmtpConfig() {
  const host = (process.env.SMTP_HOST ?? '').trim();
  const port = Number(process.env.SMTP_PORT ?? 587);
  const secure = process.env.SMTP_SECURE === 'true' || port === 465;
  const user = (process.env.SMTP_USER ?? '').trim();
  const pass = process.env.SMTP_PASS ?? '';
  const fromEmail = (process.env.SMTP_FROM_EMAIL ?? user) || 'no-reply@sigma.local';
  const fromName = (process.env.SMTP_FROM_NAME ?? 'SIGMA Presensi').trim() || 'SIGMA Presensi';
  return { host, port, secure, user, pass, fromEmail, fromName };
}

function getSmtpTransporter(): Transporter | null {
  const config = readSmtpConfig();
  if (!config.host) return null;

  const signature = `${config.host}|${config.port}|${config.secure}|${config.user}|${config.pass.length}`;
  if (cachedTransporter && cachedConfigSignature === signature) {
    return cachedTransporter;
  }

  cachedTransporter?.close();
  cachedTransporter = nodemailer.createTransport({
    host: config.host,
    port: Number.isFinite(config.port) && config.port > 0 ? config.port : 587,
    secure: config.secure,
    pool: true,
    maxConnections: 3,
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 15_000,
    ...(config.user ? { auth: { user: config.user, pass: config.pass } } : {}),
  });
  cachedConfigSignature = signature;
  return cachedTransporter;
}

export function setEmailSenderForTests(sender: CustomEmailSender | null): void {
  testEmailSender = sender;
}

export async function closeEmailTransporter(): Promise<void> {
  cachedTransporter?.close();
  cachedTransporter = null;
  cachedConfigSignature = '';
}

export async function sendEmail(input: SendEmailInput): Promise<EmailSendResult> {
  if (testEmailSender) {
    return testEmailSender(input);
  }

  const config = readSmtpConfig();
  const transporter = getSmtpTransporter();

  if (!transporter) {
    const nodeEnv = (process.env.NODE_ENV ?? '').trim();
    const isExplicitDevOrTest = nodeEnv === 'development' || nodeEnv === 'test';
    if (!isExplicitDevOrTest) {
      throw Object.assign(new Error('SMTP_HOST belum dikonfigurasi pada environment non-development.'), {
        code: 'EMAIL_NOT_CONFIGURED',
      });
    }
    // Development fallback when SMTP_HOST is not yet configured.
    console.info(`\n[DEV EMAIL PREVIEW]\nTo: ${input.to}\nSubject: ${input.subject}\n${input.text}\n`);
    return { mode: 'dev_console' };
  }

  const info = await transporter.sendMail({
    from: `"${config.fromName.replaceAll('"', '')}" <${config.fromEmail}>`,
    to: input.to,
    subject: input.subject,
    text: input.text,
    html: input.html,
  });

  return { mode: 'smtp', messageId: info.messageId };
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export async function sendPasswordResetOtpEmail(input: {
  to: string;
  recipientName: string;
  otp: string;
  expiresMinutes: number;
}): Promise<EmailSendResult> {
  const safeName = escapeHtml(input.recipientName);
  const safeOtp = escapeHtml(input.otp);
  const subject = '[SIGMA Presensi] Kode OTP Reset Password';

  const text = [
    `Halo ${input.recipientName},`,
    '',
    'Kami menerima permintaan reset password untuk akun SIGMA Presensi Anda.',
    `Kode OTP Anda: ${input.otp}`,
    `Kode ini berlaku selama ${input.expiresMinutes} menit dan hanya dapat digunakan satu kali.`,
    '',
    'Jangan bagikan kode ini kepada siapa pun. Jika Anda tidak merasa meminta reset password, abaikan email ini.',
    '',
    'PT. Vaiotech Lintas Nusantara',
  ].join('\n');

  const html = `<!doctype html>
<html lang="id">
<head><meta charset="utf-8" /></head>
<body style="margin:0;padding:24px;background:#EEF3F9;font-family:'Segoe UI',Arial,sans-serif;color:#1E293B;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:520px;margin:0 auto;background:#FFFFFF;border:1px solid #C6D6EC;border-radius:14px;overflow:hidden;">
    <tr>
      <td style="background:#244E96;padding:20px 28px;color:#FFFFFF;">
        <div style="font-size:11px;font-weight:700;letter-spacing:0.14em;opacity:0.85;">SIGMA PRESENSI</div>
        <h1 style="margin:6px 0 0;font-size:20px;font-weight:700;">Kode OTP Reset Password</h1>
      </td>
    </tr>
    <tr>
      <td style="padding:26px 28px;">
        <p style="margin:0 0 12px;font-size:14px;line-height:1.6;">Halo <strong>${safeName}</strong>,</p>
        <p style="margin:0 0 20px;font-size:14px;line-height:1.6;color:#475569;">
          Gunakan kode OTP berikut untuk melanjutkan proses reset password akun peserta Anda:
        </p>
        <div style="margin:0 0 20px;padding:18px;border:1px dashed #9FB8E2;border-radius:12px;background:#F4F8FE;text-align:center;">
          <span style="display:inline-block;font-family:Consolas,'Courier New',monospace;font-size:32px;font-weight:800;letter-spacing:0.3em;color:#244E96;">${safeOtp}</span>
        </div>
        <p style="margin:0 0 12px;font-size:13px;line-height:1.6;color:#475569;">
          Kode berlaku selama <strong>${input.expiresMinutes} menit</strong> dan hanya dapat dipakai 1 kali.
        </p>
        <p style="margin:0;padding:12px 14px;border-radius:8px;background:#FDF8EC;border:1px solid #DDB36B;font-size:12px;line-height:1.5;color:#8A5A1E;">
          Demi keamanan akun, jangan pernah membagikan kode OTP ini kepada siapa pun. Abaikan email ini jika Anda tidak meminta reset password.
        </p>
      </td>
    </tr>
    <tr>
      <td style="padding:14px 28px;background:#F8FAFD;border-top:1px solid #E2EBF6;font-size:12px;color:#64748B;">
       SIGMA Presensi
      </td>
    </tr>
  </table>
</body>
</html>`;

  return sendEmail({ to: input.to, subject, text, html });
}
