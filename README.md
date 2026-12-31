# SIGMA

**Sistem Identifikasi dan Pengelolaan Magang serta Absensi** — aplikasi web presensi peserta PKL & magang PT. Vaiotech Lintas Nusantara (bukti foto privat, validasi geofence Haversine, penempatan, izin/sakit, pantau/koreksi harian & H+1, rekap kalender, penilaian peserta, dan pembersihan retensi foto Back-End).

**Status:** Draft / MVP | **Role Aktif (2):** `peserta` dan `staff_presensi` (tanpa pendaftaran publik bebas, SSO, atau role lain).

---

## Tech Stack

| Layer | Teknologi |
| --- | --- |
| Backend | Node.js 24, Express 5, TypeScript |
| Frontend | React 19, TypeScript, Vite (`views/`), CSS Modules & CSS global, GSAP (animasi UI) |
| Database | PostgreSQL 14+, Drizzle ORM, migrasi SQL berversi (`database/migrations/`) |
| Auth & Sesi | Cookie `HttpOnly` (`express-session` + `connect-pg-simple` pada `public.express_sessions`), Argon2id (`argon2`) |
| Email & Recovery | Nodemailer (`nodemailer` SMTP pooled via `adapters/emailSender.ts` — reset password OTP 6-digit peserta via email + fallback `[DEV EMAIL PREVIEW]` di development) |
| Logging | Pino (`pino` — structured async JSONL harian di `logs/` via `adapters/activityLogger.ts`, rotasi & retensi otomatis) |
| Foto, Wajah & Lokasi | Storage lokal privat (`storage/private-attendance-photos/`), Leaflet + OSM, Geolocation API, validasi Haversine server, & Face Detection hybrid (`@mediapipe/tasks-vision` BlazeFace lokal di browser + verifikasi ulang `onnxruntime-node` UltraFace + `sharp` di `adapters/faceDetector.ts`, dicatat di Pino, tanpa penyimpanan biometrik/face recognition) |
| Scheduler, CLI & Test | `DailyWorkSession.service.ts`, `PhotoRetention.service.ts`, `database/manageStaff.ts`, Vitest (`tests/`) |

---

## Arsitektur Root MVC

| Direktori / File | Tanggung Jawab |
| --- | --- |
| `models/` | Query/repository Drizzle ORM (`UserModel`, `PesertaModel`, `PesertaPortalModel`, `StaffDashboardModel`, `StaffLeaveModel`, `StaffScheduleModel`, `StaffAttendanceCalendarModel`, `StaffEvaluationModel`, `InstitutPendidikanModel`, `LocationModel`); tidak mengimpor View/Controller |
| `controllers/` | Parsing HTTP, validasi Zod, panggil service/model, DTO (`auth/`, `staff/`, `peserta/`, `Health.controller.ts`) |
| `views/` | Root React + Vite (`src/pages/{Auth,Peserta,Staff}`, `components/`, `api/`, `styles/`) |
| `routes/` & `middlewares/` | Endpoint `/api/*` (`routes/health.routes.ts`), auth & RBAC 2 role (`auth.middleware.ts`), same-origin (`security.middleware.ts`) |
| `services/` & `adapters/` | Aturan bisnis, transaksi lintas model, idempotency, presensi cepat, H+1, kebijakan shift/radius, scheduler harian, retensi foto, notifikasi, penilaian, profil, reset password OTP (`PasswordReset.service.ts`), CLI; adapter SMTP (`emailSender.ts`), logging (`activityLogger.ts`), & penyimpanan privat (`privatePhotoStorage.ts`, `privateDocumentStorage.ts`) |
| `config/`, `db/`, `database/` | Pool PG (`database.ts`), sesi (`session.ts`); Drizzle client & schema (`db/`); migrasi (`migrations/`, `migrate.ts`), CLI (`manageStaff.ts`, `cleanupPhotos.ts`), `seeds/` |
| `tests/`, `app.ts`, `server.ts` | Unit/integration test Vitest; bootstrap Express, listener HTTP, & startup scheduler |

**Alur:** `View → Route → Middleware (sesi & role) → Controller → Service/Adapter → Model (Drizzle) → PostgreSQL`. Browser tidak pernah mengakses PostgreSQL atau berkas privat langsung.

---

## Prasyarat & Setup Native

**Prasyarat:** Node.js 24.x + npm, PostgreSQL 14+ (mis. Laragon), Git, browser modern dengan izin kamera & Geolocation.

```powershell
npm install
npm install --prefix views
Copy-Item .env.example .env
```

Konfigurasi `.env` (jangan commit `.env`):
```env
NODE_ENV=development
PORT=4000
PGHOST=127.0.0.1
PGPORT=5432
PGDATABASE=sigma_presensi
PGUSER=postgres
PGPASSWORD=
FRONTEND_ORIGIN=http://localhost:5173
PHOTO_RETENTION_DAYS=30

# Opsional di development (kosongkan SMTP_HOST untuk preview OTP di terminal server)
SMTP_HOST=
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=
SMTP_PASS=
SMTP_FROM_NAME="SIGMA Presensi"
SMTP_FROM_EMAIL=no-reply@sigma.local
PASSWORD_RESET_OTP_TTL_SECONDS=300
RATE_LIMIT_RECOVERY_MAX_REQUESTS=8

# Test Email OTP Menggunakan Mailpit tanpa login pada tahap development, arahkan SMTP_HOST ke localhost (127.0.0.1) dan SMTP_PORT ke port default Mailpit (1025)
```

Migrasi, seed, dan jalankan development:
```powershell
npm run db:migrate      # Menegakkan users_role_check ('peserta', 'staff_presensi')
npm run db:seed
npm run dev             # Atau terpisah: npm run dev:server & npm run dev:client
```

- Client: `http://localhost:5173` (proxy Vite meneruskan `/api` ke Express hanya saat development).
- Health API: `http://127.0.0.1:4000/api/health`.

---

## Operasi Back-End (CLI, Retensi Foto, & Profil Mandiri)

- **CLI Akun `staff_presensi`** (`database/manageStaff.ts`) — wajib password eksplisit `>= 8` karakter (Argon2id, tanpa default); nonaktif/reset otomatis mencabut sesi di `public.express_sessions`:
  ```powershell
  npm run staff:cli -- list
  npm run staff:cli -- create --name "<Nama>" --email "<email>" [--phone "<08...>"]
  npm run staff:cli -- activate --user "<id|email|username>"
  npm run staff:cli -- deactivate --user "<id|email|username>"
  npm run staff:cli -- reset-password --user "<id|email|username>"
  ```
- **Retensi Foto Otomatis & Manual** (`services/PhotoRetention.service.ts`):
  - Diatur `PHOTO_RETENTION_DAYS` (default `60` hari bila env kosong; `.env.example`: `30`, rentang `1..3650`).
  - Scheduler `server.ts` menjalankan `cleanupExpiredAttendancePhotos()` berkala: hapus file fisik di `storage/private-attendance-photos/`, set `attendance_photos.status = 'deleted'` & `deleted_at`, catat audit. Manual: `npm run photos:cleanup`.
- **Reset Password Mandiri via Email OTP (`peserta` aktif):**
  - Halaman `/auth/forget-password` → `/auth/reset-password` memanggil `POST /api/auth/forgot-password`, `POST /api/auth/reset-password/verify-otp`, dan `POST /api/auth/reset-password/confirm`.
  - Menggunakan Nodemailer SMTP (`adapters/emailSender.ts`) dan `sigma_presensi.account_tokens` (HMAC-SHA256 2-tahap: OTP 6-digit → grant token sekali pakai, *resend cooldown* 60 detik, kunci otomatis setelah 5 percobaan salah, anti-enumerasi, & revokasi seluruh sesi perangkat). Di development, jika `SMTP_HOST` kosong, OTP dicetak di console server (`[DEV EMAIL PREVIEW]`); di production wajib mengonfigurasi `SMTP_*`. Akun `staff_presensi` tidak dilayani self-service email dan tetap memakai `npm run staff:cli`.
- **Profil & Ganti Password Mandiri:** Staff di `/staff/settings` (`/api/staff/profile*`, mencabut sesi perangkat lain); Peserta di `/peserta/profile` (`/api/peserta/profile*`).

---

## Bukti Foto, Lokasi, & Role Aktif

- **Validasi Server:** Foto baru wajib untuk masuk, pulang, & pulang susulan H+1. Server memvalidasi signature/MIME/ukuran foto, akurasi GPS, jarak Haversine ke lokasi shift aktif (SSOT), jam shift, keterlambatan, dan idempotency. Foto & dokumen izin disimpan privat di `storage/private-attendance-photos/` & `storage/private-attendance-documents/` (akses hanya lewat endpoint terotorisasi).

| Role | Cakupan Tanggung Jawab |
| --- | --- |
| `peserta` | Login, lupa/reset password via OTP email (`/auth/forget-password`, `/auth/reset-password`), presensi cepat dari `/login`, lihat jadwal shift aktif, presensi masuk/pulang/H+1 (foto + GPS), ajukan/ubah/batal izin/sakit + lampiran, kalender bulanan, rekap seluruh masa penempatan aktif & riwayat pribadi, notifikasi (`/peserta/notifikasi`), profil & password (`/peserta/profile`). |
| `staff_presensi` | Dashboard harian, pantau/koreksi presensi hari ini/H+1 + tab izin (`/staff/pantau-presensi`), kelola peserta/penempatan + tab institut (`/staff/peserta`), jadwal shift & lokasi geofence SSOT (`/staff/jadwal-lokasi`), penilaian berkala/akhir (`/staff/penilaian`), notifikasi (`/staff/notifikasi`), profil & password (`/staff/settings`). |

**Akun Demo Seed** (password lokal: `password`):
- `peserta`: `peserta.pkl1@example.com`, `peserta.pkl2@example.com`, `peserta.pkl3@example.com`
- `staff_presensi`: `staff.presensi1@example.com`, `staff.presensi2@example.com`, `staff.presensi3@example.com`

---

## Test, Build, & Keamanan Repository

```powershell
npm run build   # Compile TS server (tsconfig.json) + build Vite client (views/)
npm test        # Vitest
# Health check: npm run dev:server ; Invoke-RestMethod http://127.0.0.1:4000/api/health
```

- Jangan commit `.env`, kredensial DB/SMTP, session secret, token reset, backup `.sql`, atau isi `storage/`. `.env.example` hanya template.
- Semua query memakai Drizzle ORM + parameter binding; otorisasi 2 role & kepemilikan objek ditegakkan di server.
- Cookie production wajib `HttpOnly`, `Secure`, `SameSite`; mutasi dilindungi `requireSameOrigin`, `helmet`, rate limit `/api/auth/login`, `/api/auth/forgot-password`, & `/api/auth/reset-password`, dan CORS origin eksplisit tanpa wildcard bersama credentials.
