# SIGMA

Sistem Identifikasi dan Pengelolaan Magang serta Absensi. SIGMA adalah aplikasi web presensi peserta PKL dan magang PT. Vaiotech Lintas Nusantara dengan bukti foto, validasi lokasi geofence, pengelolaan penempatan, pengajuan izin/sakit, pantau/koreksi presensi harian, rekap kalender, serta pembersihan retensi foto otomatis di Back-End.

Status proyek: **Draft / MVP**. Sistem dioperasikan dengan **2 role aktif**: `peserta` dan `staff_presensi`.

## Tech Stack

- **Backend**: Node.js 24, Express 5, TypeScript.
- **Frontend**: React 19, TypeScript, Vite (`views/`).
- **Styling**: CSS Modules dan CSS global.
- **Database**: PostgreSQL 14+ dengan Drizzle ORM dan migrasi SQL berversi.
- **Authentication**: Sesi server cookie `HttpOnly` menggunakan `express-session` dan `connect-pg-simple` (`public.express_sessions`), serta hashing password Argon2id (`argon2`).
- **Attendance evidence**: Bukti foto privat pada storage lokal (`storage/private-attendance-photos/`) dan validasi lokasi di server; tidak memakai pencocokan wajah atau template biometrik.
- **Maps & Location**: Leaflet + OpenStreetMap tiles dan Browser Geolocation API, divalidasi di server menggunakan formula Haversine terhadap lokasi aktif.
- **Scheduler & CLI**: Penjadwal sesi kerja harian + pembersihan retensi foto otomatis (`services/DailyWorkSession.service.ts`, `services/PhotoRetention.service.ts`), serta CLI manajemen akun `staff_presensi` (`database/manageStaff.ts`).
- **Testing**: Vitest (`tests/`).

## Arsitektur MVC dan Struktur Project

Root project mengikuti konsep MVC. `views/` adalah aplikasi React/Vite; Model, Service, dan Controller berjalan pada server Express.

- `models/`: query dan repository Drizzle ORM (`UserModel`, `PesertaModel`, `PesertaPortalModel`, `StaffDashboardModel`, `StaffLeaveModel`, `StaffScheduleModel`, `StaffAttendanceCalendarModel`, `StaffEvaluationModel`, `InstitutPendidikanModel`, `LocationModel`); tidak mengimpor View atau Controller.
- `controllers/`: parsing HTTP request, validasi input Zod, pemanggilan service/model, dan DTO response (`auth/`, `staff/`, `peserta/`, `Health.controller.ts`).
- `views/`: root React + Vite (`src/pages/Auth`, `src/pages/Peserta`, `src/pages/Staff`, `src/components`, `src/api`, `src/styles`).
- `routes/`: pemetaan endpoint `/api/*` dan middleware RBAC (`routes/health.routes.ts`).
- `middlewares/`: autentikasi sesi, otorisasi role `peserta` dan `staff_presensi` (`auth.middleware.ts`), serta proteksi same-origin (`security.middleware.ts`).
- `services/`: aturan bisnis, transaksi lintas model, idempotency presensi, presensi cepat, pulang susulan H+1, kebijakan shift/radius, penjadwalan harian, retensi foto, notifikasi, penilaian peserta, profil staff, dan manajemen akun CLI.
- `adapters/`: penyimpanan berkas privat (`privatePhotoStorage.ts`, `privateDocumentStorage.ts`).
- `config/`: konfigurasi pool PostgreSQL (`database.ts`) dan sesi (`session.ts`).
- `db/`: client Drizzle (`client.ts`) dan definisi schema (`schema/`).
- `database/`: migrasi SQL berversi (`migrations/`), runner migrasi (`migrate.ts`), CLI operasional (`manageStaff.ts`, `cleanupPhotos.ts`), dan seed (`seeds/`).
- `tests/`: unit dan integration test Vitest.
- `app.ts` dan `server.ts`: bootstrap Express dan listener HTTP beserta startup scheduler.

Alur dependensi: View mengirim HTTP ke route; middleware memeriksa sesi & role (`peserta` / `staff_presensi`); Controller memanggil service/model; service menggunakan Model dan adapter; Model mengakses PostgreSQL melalui Drizzle ORM. Browser tidak pernah mengakses PostgreSQL atau berkas privat secara langsung.

## Prasyarat

- Node.js 24.x dan npm.
- PostgreSQL 14+ (mis. melalui Laragon atau instalasi PostgreSQL lokal).
- Git.
- Browser modern dengan izin kamera dan lokasi (Geolocation) untuk presensi peserta.

## Setup Native

```powershell
npm install
npm install --prefix views
Copy-Item .env.example .env
```

Atur konfigurasi PostgreSQL dan session secret pada `.env` (jangan commit `.env`):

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
```

Jalankan migrasi dan seed awal:

```powershell
npm run db:migrate
npm run db:seed
```

Jalankan server dan client development:

```powershell
npm run dev
```

Atau di terminal terpisah:

```powershell
npm run dev:server
npm run dev:client
```

Buka `http://localhost:5173`. Health API tersedia di `http://127.0.0.1:4000/api/health`.  
Vite meneruskan request `/api` ke Express (`127.0.0.1:4000`) hanya saat development.

## Setup Database & Migrasi

- PostgreSQL berjalan sebagai service lokal terpisah.
- Query aplikasi ditulis melalui Drizzle ORM (`db/schema/` dan `models/`).
- Perubahan struktur database menggunakan migrasi SQL berversi di `database/migrations/` dan dijalankan melalui:

```powershell
npm run db:migrate
```

- Database menegakkan constraint `users_role_check` hanya untuk `'peserta'` dan `'staff_presensi'`.

## Manajemen Akun Staff & Retensi Foto (Back-End)

Tugas administrasi sistem dijalankan langsung melalui Back-End untuk mendukung 2 role aktif (`peserta` dan `staff_presensi`):

1. **CLI Manajemen Akun `staff_presensi`** (`database/manageStaff.ts`):
   ```powershell
   npm run staff:cli -- list
   npm run staff:cli -- create --name "<Nama>" --email "<email>" [--phone "<08...>"]
   npm run staff:cli -- activate --user "<id|email|username>"
   npm run staff:cli -- deactivate --user "<id|email|username>"
   npm run staff:cli -- reset-password --user "<id|email|username>"
   ```
   - Pembuatan akun mewajibkan password eksplisit (minimal 8 karakter, tanpa default password) dan di-hash dengan Argon2id.
   - Penonaktifan akun dan reset password otomatis mencabut sesi aktif akun tersebut di `public.express_sessions`.

2. **Pembersihan Retensi Foto Otomatis** (`services/PhotoRetention.service.ts`):
   - Durasi retensi diatur lewat `PHOTO_RETENTION_DAYS` pada `.env` (default `60` hari bila env tidak diset; `.env.example` mencantumkan `30` hari, dibatasi `1..3650` hari).
   - Scheduler di `server.ts` menjalankan `cleanupExpiredAttendancePhotos()` secara berkala untuk menghapus file fisik foto kedaluwarsa di `storage/private-attendance-photos/`, menandai metadata `attendance_photos.status = 'deleted'` dan `deleted_at`, serta mencatat audit event.
   - Pembersihan manual on-demand dapat dijalankan dengan:
     ```powershell
     npm run photos:cleanup
     ```

3. **Pengaturan Profil & Ganti Password Mandiri**:
   - **Staff Presensi** mengelola nama akun, nomor telepon, dan password sendiri pada `/staff/settings` (`/api/staff/profile`, `/api/staff/profile/password`). Penggantian password otomatis mencabut sesi di perangkat lain.
   - **Peserta** mengelola nama akun, email, nomor telepon aktif, dan password sendiri pada `/peserta/profile` (`/api/peserta/profile`, `/api/peserta/profile/password`).

## Bukti Foto & Lokasi Presensi

- Kamera mengambil foto baru untuk presensi masuk, presensi pulang, maupun presensi pulang susulan H+1; browser tidak menentukan keberhasilan presensi.
- Server memvalidasi signature/MIME/ukuran foto, akurasi lokasi, jarak Haversine terhadap lokasi shift aktif (Single Source of Truth), jam kerja shift, keterlambatan, dan idempotency transaksi.
- File foto dan dokumen izin disimpan di luar folder publik (`storage/private-attendance-photos/` dan `storage/private-attendance-documents/`) dan hanya dapat diakses melalui endpoint terotorisasi.

## Role Aktif (2 Role)

| Role | Tanggung Jawab |
| --- | --- |
| `peserta` (Peserta) | Login, presensi cepat dari halaman login, lihat jadwal shift aktif, presensi masuk/pulang/pulang susulan H+1 dengan foto & GPS, ajukan/ubah/batalkan izin/sakit beserta lampiran, pantau kalender bulanan, rekap seluruh presensi masa penempatan aktif, & riwayat kehadiran pribadi, baca notifikasi (`/peserta/notifikasi`), serta kelola profil & password sendiri (`/peserta/profile`). |
| `staff_presensi` (Staff Presensi) | Dashboard ringkasan harian, pantau & kelola presensi peserta hari ini/H+1 beserta tab pengajuan izin (`/staff/pantau-presensi`), kelola peserta & penempatan beserta tab institut pendidikan (`/staff/peserta`), kelola jadwal shift & lokasi geofence SSOT (`/staff/jadwal-lokasi`), penilaian berkala & akhir peserta (`/staff/penilaian`), baca notifikasi (`/staff/notifikasi`), serta kelola profil & password sendiri (`/staff/settings`). |

Tidak ada pendaftaran publik bebas, SSO, ataupun role tambahan di luar `peserta` dan `staff_presensi`.

## Akun Demo Seed

Password akun seed: `password` (hanya untuk development lokal).

| Role | Email |
| --- | --- |
| Peserta Magang / PKL (`peserta`) | `peserta.pkl1@example.com` / `peserta.pkl2@example.com` / `peserta.pkl3@example.com` |
| Staff Presensi (`staff_presensi`) | `staff.presensi1@example.com` / `staff.presensi2@example.com` / `staff.presensi3@example.com` |

## Test dan Build

```powershell
npm run build
npm test
```

Build mencakup kompilasi TypeScript server (`tsconfig.json`) dan build client Vite (`views/`). Health check manual:

```powershell
npm run dev:server
Invoke-RestMethod http://127.0.0.1:4000/api/health
```

## Keamanan Repository

- Jangan commit `.env`, password database, session secret, token reset, file backup `.sql`, atau foto/dokumen privat di `storage/`.
- Gunakan `.env.example` hanya sebagai template tanpa nilai rahasia.
- Seluruh akses data aplikasi memakai Drizzle ORM dan parameter binding; otorisasi role (`peserta` / `staff_presensi`) dan kepemilikan resource ditegakkan di server pada setiap endpoint.
- Cookie sesi production wajib `HttpOnly`, `Secure`, dan `SameSite` sesuai konfigurasi deployment.
- Request mutasi dilindungi pemeriksaan same-origin (`requireSameOrigin`), `helmet`, rate limiting pada `/api/auth/login`, dan CORS origin eksplisit tanpa wildcard bersama credentials.
