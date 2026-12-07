# Arsitektur SIGMA Presensi

## Ringkasan Sistem

```text
Pengguna (Super Admin / Staff Presensi / Peserta)
  ↓
Front-End React + Vite + TypeScript (views/, CSS Modules)
  ↓  HTTP /api (credentials: 'include', Vite proxy -> 127.0.0.1:4000 saat dev)
Back-End Express + TypeScript (app.ts & server.ts)
  ├── Security & Session: Helmet, CORS eksplisit, requireSameOrigin, express-rate-limit, express-session
  ├── Routing & RBAC: routes/health.routes.ts, requireAuthentication, requireRole(...)
  ├── Controllers: Parsing request & validasi Zod
  ├── Services & Adapters: Aturan bisnis, scheduler harian, penyimpanan foto privat
  └── Models (Drizzle ORM): db/client.ts & db/schema/
        ↓                                  ↓
PostgreSQL (pg.Pool + express_sessions)    Storage Lokal (storage/private-attendance-photos/)
```

Komponen dan Layanan Inti:
- **Front-End**: React 19 + Vite + TypeScript (`views/`) dengan CSS Modules, Leaflet (peta lokasi), dan Chart.js.
- **Autentikasi & Sesi**: Hashing password dengan Argon2 (`argon2`), manajemen sesi cookie HTTP-only melalui `express-session` dan `connect-pg-simple` pada tabel PostgreSQL `express_sessions`.
- **Database & ORM**: PostgreSQL diakses melalui Drizzle ORM (`db/client.ts` & `db/schema/`) dengan migrasi SQL berversi di `database/migrations/` dan runner `npm run db:migrate`.
- **Validasi & Keamanan API**: Validasi payload menggunakan Zod, pembatasan percobaan login dengan `express-rate-limit`, header keamanan `helmet`, CORS origin eksplisit, dan pemeriksaan same-origin (`requireSameOrigin`) untuk request mutasi.
- **Media & Scheduler**: Penyimpanan foto bukti presensi privat di disk melalui `adapters/privatePhotoStorage.ts`, serta penjadwal sesi kerja harian `startDailyWorkSessionScheduler()` yang dijalankan dari `server.ts`.

## Struktur Proyek

```text
sigma-presensi/
├── adapters/      # Adapter eksternal dan penyimpanan file privat (privatePhotoStorage.ts)
├── config/        # Konfigurasi koneksi PostgreSQL pool dan express-session
├── controllers/   # HTTP controller per domain (auth/, admin/, staff/, peserta/, Health.controller.ts)
├── database/      # Migrasi SQL berversi (migrations/), metadata Drizzle (drizzle/), migrate.ts, dan seeds/
├── db/            # Entry point Drizzle ORM (client.ts) dan definisi schema tabel (schema/)
├── docs/          # Dokumentasi teknis dan referensi proyek
├── middlewares/   # Middleware autentikasi, otorisasi role (auth.middleware.ts), dan keamanan origin
├── models/        # Repository dan query Drizzle ORM per entitas/domain
├── routes/        # Pemetaan endpoint API dan middleware RBAC (health.routes.ts)
├── services/      # Aturan bisnis, transaksi lintas model, dan scheduler harian
├── storage/       # Penyimpanan file lokal privat untuk bukti foto presensi
├── tests/         # Pengujian unit dan integrasi menggunakan Vitest
├── types/         # Augmentasi tipe TypeScript (express-session.d.ts)
├── views/         # Aplikasi Front-End React + Vite + TypeScript (api/, assets/, components/, pages/, styles/)
├── app.ts         # Bootstrap aplikasi Express, middleware keamanan, session, dan router /api
└── server.ts      # Listener HTTP (127.0.0.1:4000) dan startup scheduler harian
```

## Alur Data

1. Pengguna berinteraksi dengan antarmuka React di `views/src/pages/` sesuai role (`Super Admin`, `Staff Presensi`, atau `Peserta`).
2. Front-End mengirim request HTTP ke `/api/*` dengan menyertakan cookie sesi (`credentials: 'include'`).
3. Server Express memvalidasi keamanan request (`helmet`, `cors`, `requireSameOrigin`, rate limiter pada `/api/auth/login`), lalu `requireAuthentication` dan `requireRole(...)` memeriksa sesi aktif di PostgreSQL serta hak akses role.
4. Controller memvalidasi input request menggunakan Zod dan memanggil Service atau Model terkait.
5. Service menjalankan aturan bisnis (seperti pengecekan shift, radius lokasi, keterlambatan, dan idempotency presensi), mengelola file foto privat melalui adapter penyimpanan bila diperlukan, serta membaca/menulis data ke PostgreSQL lewat Model Drizzle ORM.
6. Server mengembalikan response JSON terstruktur (atau berkas gambar privat terotorisasi) ke Front-End, lalu UI menampilkan kondisi loading, berhasil, kosong, error, atau sesi berakhir (`SessionExpiredState`).
