# Plan : section 1

> [!IMPORTANT]
> **Gerbang Eksekusi (Execution Gate):**
> **`Plan : section 1` HANYA boleh dieksekusi JIKA seluruh pengerjaan back-end dan front-end untuk role `peserta` serta role `staff_presensi` pada ruang lingkup MVP sudah selesai seluruhnya (tidak termasuk fitur yang tercantum di dalam `Plan : section 1`).**
>
> Selama item MVP inti (presensi, izin, jadwal & lokasi, manajemen peserta, profil, notifikasi, keamanan sesi, dan stabilisasi build/test) belum dinyatakan selesai, dokumen ini berstatus **terjadwal / belum dieksekusi**.

---

## Ringkasan Tujuan

`Plan : section 1` mencakup dua inisiatif pasca-MVP untuk role `staff_presensi`:

1. **Merge UI Halaman Operasional `staff_presensi`** — menyederhanakan navigasi sidebar dari 6–7 menu menjadi 5 menu berbasis domain dengan menggabungkan halaman terkait menggunakan pola tab yang sudah diterapkan pada halaman **Jadwal dan Lokasi**, sambil tetap menjaga pemisahan folder di `views/src/pages/Staff/`.
2. **Fitur Penilaian Peserta PKL & Magang** — mendukung monitoring berkala, evaluasi akhir penempatan, dan identifikasi potensi rekrutmen pegawai baru berdasarkan referensi tabel Excel pembimbing lapangan.

---

## Keputusan Ruang Lingkup (Disepakati)

| Aspek | Keputusan |
| --- | --- |
| Skala penilaian | `1` sampai `5` (integer `SMALLINT`) pada 9 kriteria penilaian |
| Jenis periode evaluasi | **Keduanya**: Penilaian **Berkala** (bulanan, `periodic`) dan Penilaian **Akhir** (`final`, 1 kali per penempatan) |
| Ekspor Excel (`.xlsx`) | **Belum termasuk** pada `Plan : section 1` (disiapkan agar struktur data mudah diekspor pada fase berikutnya) |
| Visibilitas role `peserta` | **Peserta tidak boleh melihat** data penilaian maupun catatan potensi rekrutmen (100% internal `staff_presensi`) |
| Struktur folder front-end | Folder setiap halaman di bawah `views/src/pages/Staff/` tetap terpisah per domain |

---

## Bagian 1 — Rencana Merge UI Halaman `staff_presensi`

### 1.1 Pola Referensi Desain

Merge UI wajib mengikuti pola yang sudah terbukti pada **Jadwal dan Lokasi** (`views/src/pages/Staff/jadwal-lokasi/jadwalLokasiPage.tsx` dan `LokasiPresensiSection.tsx`):

- Hero card di bagian atas dengan judul domain dan tombol aksi primer dinamis sesuai tab aktif.
- 3 metric card ringkasan yang menyesuaikan tab aktif.
- Tab bar reusable (`extStyles.tabBar`, `extStyles.tabButton`, `extStyles.tabButtonActive`, `extStyles.tabBadge` dari `views/src/styles/ShiftScheduleExtension.module.css`).
- Komponen section anak dirender tanpa membungkus ulang `UsersPageShell`.

### 1.2 Pemetaan Penggabungan Halaman

1. **Data Institut Pendidikan -> Peserta dan Penempatan (`/staff/peserta`)**
   - Folder `views/src/pages/Staff/institut-pendidikan/` tetap terpisah; ekspor komponen section (misalnya `InstitutPendidikanSection.tsx` atau mode `embedded`) tanpa `UsersPageShell`.
   - `views/src/pages/Staff/peserta/pesertaPenempatanPage.tsx` menyediakan 2 tab:
     - Tab 1: **Peserta & Penempatan** (dengan badge jumlah peserta).
     - Tab 2: **Institut Pendidikan** (dengan badge jumlah institut).
   - Sinkronisasi lintas tab: perubahan data di tab `Institut Pendidikan` (tambah/edit/hapus/status) memicu callback penyegaran opsi institusi pada modal Tambah/Edit Peserta secara langsung.
   - Route lama `/staff/institut-pendidikan` dipertahankan di `views/src/App.tsx` sebagai alias yang langsung membuka `StaffParticipantsPage` pada tab `Institut Pendidikan` (`initialTab="institusi"`).

2. **Pengajuan Izin -> Pantau Presensi (`/staff/pantau-presensi`)**
   - Folder `views/src/pages/Staff/pengajuan-izin/` tetap terpisah; ekspor komponen section tanpa `UsersPageShell`.
   - `views/src/pages/Staff/pantau-presensi/pantauPresensiPage.tsx` menyediakan 2 tab:
     - Tab 1: **Pantau Presensi** (rekap harian & kalender kehadiran).
     - Tab 2: **Pengajuan Izin** (dengan badge jumlah pengajuan berstatus `pending`).
   - Sinkronisasi lintas tab: keputusan setujui/tolak izin di tab `Pengajuan Izin` memicu penyegaran data kehadiran pada tab `Pantau Presensi`.
   - Route lama `/staff/izin-kehadiran` dipertahankan di `views/src/App.tsx` sebagai alias yang langsung membuka `StaffAttendanceMonitorPage` pada tab `Pengajuan Izin` (`initialTab="izin"`).

### 1.3 Struktur Sidebar `staff_presensi` Setelah Merge + Penilaian

Navigasi pada `views/src/components/sidebar.tsx` menjadi 5 menu utama:

1. **Dashboard** (`/staff/dashboard`)
2. **Pantau Presensi** (`/staff/pantau-presensi`, alias `/staff/izin-kehadiran`)
3. **Peserta dan Penempatan** (`/staff/peserta`, alias `/staff/institut-pendidikan`)
4. **Jadwal dan Lokasi** (`/staff/jadwal-lokasi`)
5. **Penilaian Peserta** (`/staff/penilaian`)

### 1.4 Dampak Back-end pada Merge UI

- **Tidak ada perubahan endpoint back-end** untuk proses merge UI; seluruh endpoint existing (`/api/staff/institutions`, `/api/staff/leave-requests`, `/api/staff/participants`, `/api/staff/attendance/*`) tetap modular.

---

## Bagian 2 — Rencana Database Fitur Penilaian Peserta

### 2.1 Migrasi SQL

- File migrasi baru: `database/migrations/027_participant_evaluations_and_profile_fields.sql`
- Jalankan melalui `npm run db:migrate` dan sinkronkan definisi Drizzle pada `db/schema/schema.ts`.

### 2.2 Perubahan Tabel `sigma_presensi.peserta`

Menambahkan 2 kolom baru bersifat `NULL` agar seluruh data peserta lama tetap valid tanpa memecah migrasi:

- `jurusan VARCHAR(150) NULL` — jurusan/program studi peserta dari sekolah atau perguruan tinggi.
- `divisi VARCHAR(150) NULL` — divisi penempatan kerja peserta di perusahaan.

### 2.3 Tabel Baru `sigma_presensi.participant_evaluations`

Menyimpan hasil monitoring berkala dan evaluasi akhir secara terpisah dari tabel `peserta` agar mendukung riwayat per penempatan dan tidak membebani query presensi harian.

**Kolom Utama:**

- `id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY`
- `placement_id BIGINT NOT NULL` — FK ke `sigma_presensi.placements(id)`
- `participant_user_id BIGINT NOT NULL` — FK ke `sigma_presensi.users(id)`
- `evaluator_user_id BIGINT NOT NULL` — FK ke `sigma_presensi.users(id)` (Staff Presensi penilai)
- `evaluation_type VARCHAR(24) NOT NULL` — `CHECK (evaluation_type IN ('periodic', 'final'))`
- `period_month CHAR(7) NULL` — format `YYYY-MM`; wajib diisi saat `evaluation_type = 'periodic'` dan wajib `NULL` saat `evaluation_type = 'final'` (`CHECK ((evaluation_type = 'periodic' AND period_month ~ '^[0-9]{4}-(0[1-9]|1[0-2])$') OR (evaluation_type = 'final' AND period_month IS NULL))`)
- 9 kolom kriteria nilai (`SMALLINT NOT NULL`, masing-masing dengan `CHECK (col BETWEEN 1 AND 5)`):
  - `kehadiran`
  - `disiplin`
  - `skill_teknis`
  - `komunikasi`
  - `inisiatif`
  - `kerjasama`
  - `problem_solving`
  - `sikap_kerja`
  - `hasil_kerja`
- `average_score NUMERIC(3, 2) NOT NULL` — rata-rata 9 kriteria (`1.00` – `5.00`) untuk kebutuhan sortir dan screening potensi rekrutmen
- `posisi_sesuai VARCHAR(150) NULL` — rekomendasi posisi/role yang sesuai dengan peserta
- `catatan TEXT NULL` — catatan kualitatif pembimbing lapangan
- `created_at TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6)`
- `updated_at TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6)`
- `deleted_at TIMESTAMPTZ(6) NULL`

**Constraint & Index:**

- Partial unique index `uq_participant_eval_final_active` pada `(placement_id)` dengan syarat `WHERE evaluation_type = 'final' AND deleted_at IS NULL` (maksimal 1 penilaian akhir aktif per penempatan).
- Partial unique index `uq_participant_eval_periodic_active` pada `(placement_id, period_month)` dengan syarat `WHERE evaluation_type = 'periodic' AND deleted_at IS NULL` (maksimal 1 penilaian berkala aktif per bulan per penempatan).
- Index `idx_participant_eval_participant` pada `(participant_user_id, deleted_at)`.
- Index `idx_participant_eval_evaluator_type` pada `(evaluator_user_id, evaluation_type, period_month)` dengan syarat `WHERE deleted_at IS NULL`.

---

## Bagian 3 — Rencana Back-end, Keamanan, & Logika Otomatis

### 3.1 Struktur File MVC

Mengikuti arsitektur root MVC yang sudah ada:

- `models/StaffEvaluationModel.ts` — query Drizzle untuk daftar penilaian, detail, cek duplikasi, dan agregasi data presensi per rentang tanggal.
- `services/StaffEvaluation.service.ts` — validasi bisnis, verifikasi kepemilikan `placement`, perhitungan `average_score`, perhitungan saran otomatis skor `kehadiran` & `disiplin`, dan pencatatan `audit_events`.
- `controllers/staff/StaffEvaluation.controller.ts` — validasi request dengan `zod` dan pemetaan domain error ke HTTP status.
- Pembaruan `services/StaffParticipant.service.ts`, `controllers/staff/StaffParticipants.controller.ts`, dan `models/PesertaModel.ts` untuk mendukung input/output kolom `jurusan` dan `divisi`.
- Registrasi route baru pada `routes/health.routes.ts`.

### 3.2 Kontrak API (`staff_presensi` Only)

Seluruh endpoint dilindungi `requireAuth` + `requireRole('staff_presensi')`:

- `GET /api/staff/evaluations`
  - Query filter opsional: `type` (`all` | `periodic` | `final`), `month` (`YYYY-MM`), `divisi`, `institution`, `search`, `sort` (`average_desc` | `name_asc` | `updated_desc`).
  - Mengembalikan daftar penilaian yang di-join dengan data peserta (Nama Peserta, Sekolah/Institusi, Jurusan, Divisi, Periode `mulai_prakerin`–`selesai_prakerin`, 9 nilai, `average_score`, `posisi_sesuai`, `catatan`).
- `GET /api/staff/evaluations/suggest?placementId=<id>&type=<periodic|final>&month=<YYYY-MM>`
  - Menghitung saran skor `1–5` secara objektif dari `work_sessions` + `attendance_records` pada rentang bulan (`periodic`) atau seluruh periode penempatan (`final`), beserta ringkasan faktual (total sesi, hadir, tepat waktu, terlambat, izin/sakit, tidak hadir).
  - Rumus saran default (dapat di-override manual oleh staff sebelum disimpan):
    - **Kehadiran** (rasio hadir / total sesi kerja): `>= 95%` -> `5`, `>= 85%` -> `4`, `>= 75%` -> `3`, `>= 60%` -> `2`, `< 60%` -> `1`.
    - **Disiplin** (rasio tepat waktu / total hadir): `>= 95%` -> `5`, `>= 85%` -> `4`, `>= 70%` -> `3`, `>= 50%` -> `2`, `< 50%` -> `1`.
- `POST /api/staff/evaluations` — buat penilaian baru (validasi 9 skor integer `1..5`, cek uniqueness `periodic`/`final`, simpan `average_score`).
- `PUT /api/staff/evaluations/:id` — perbarui penilaian yang sudah ada.
- `DELETE /api/staff/evaluations/:id` — soft delete (`deleted_at`) untuk penilaian.

### 3.3 Otorisasi, Privasi, & Audit

- **Isolasi Role Ketat**: tidak ada endpoint penilaian pada prefix `/api/peserta/*`, tidak ada data penilaian pada payload profil/dashboard/notifikasi peserta.
- **Ownership Check Server-side**: setiap operasi wajib memverifikasi bahwa `placements.staff_user_id === session.userId` dan penempatan tidak terhapus.
- **Audit Trail**: setiap create, update, dan delete dicatat pada `sigma_presensi.audit_events` (`staff_evaluation_created`, `staff_evaluation_updated`, `staff_evaluation_deleted`).
- **Performa**: query penilaian tidak pernah menyentuh jalur presensi harian (`check-in`/`check-out`), sehingga latensi presensi peserta tetap nol dampak.

---

## Bagian 4 — Rencana Front-end Fitur Penilaian & Profil Peserta

### 4.1 Pembaruan `/staff/peserta`

- Tambah field opsional `Jurusan` dan `Divisi` pada modal Tambah Peserta, Edit Peserta, dan kartu Detail Peserta di `views/src/pages/Staff/peserta/pesertaPenempatanPage.tsx`.

### 4.2 Halaman Baru `/staff/penilaian`

- Folder baru: `views/src/pages/Staff/penilaian/` (`penilaianPage.tsx` dan CSS Module modular sesuai `DESIGN.md`).
- Komponen UI utama:
  - Hero card + tombol `+ Tambah Penilaian`.
  - 3 metric card ringkasan (Total Penilaian, Rata-rata Skor Keseluruhan, Potensi Rekrutmen / Skor >= 4.0).
  - Bar filter konsisten dengan gaya `staff-recap-filters`: cari nama peserta, filter divisi, filter jenis evaluasi (`Semua`, `Berkala`, `Akhir`), filter bulan (`YYYY-MM`), dan pengurutan (`Rata-rata Tertinggi`, `Nama A–Z`, `Terbaru`).
  - Tabel evaluasi mengikuti urutan kolom referensi Excel pembimbing:
    - Nama Peserta, Sekolah/Institusi, Jurusan, Divisi, Periode & Jenis (`Berkala YYYY-MM` / `Akhir`), 9 Kolom Nilai (`1–5`) + Rata-rata, Posisi yang Sesuai, Catatan, dan Aksi (Detail / Edit / Hapus).
  - Modal Tambah & Edit Penilaian:
    - Pilih peserta (menampilkan sekolah, jurusan, divisi, periode otomatis), pilih tipe (`Berkala` + bulan / `Akhir`).
    - Panel bantu saran otomatis Kehadiran & Disiplin dari data presensi SIGMA dengan tombol terapkan ke input skor `1–5`.
    - Input 9 aspek skala `1–5`, input `Posisi yang sesuai`, textarea `Catatan`, dan pratinjau nilai rata-rata secara langsung.
    - Notifikasi feedback menggunakan komponen reusable yang sudah ada (`LocationFeedback`).

---

## Bagian 5 — Urutan Eksekusi (Setelah MVP Selesai)

1. **Verifikasi Gerbang MVP**: pastikan seluruh fitur MVP role `peserta` dan `staff_presensi` selesai, lulus `npm run build`, dan lulus seluruh `npm run test`.
2. **Tahap 1 — Merge UI `staff_presensi`**:
   - Ekstrak & integrasikan `InstitutPendidikanSection` ke `/staff/peserta` (+ alias `/staff/institut-pendidikan`).
   - Ekstrak & integrasikan `PengajuanIzinSection` ke `/staff/pantau-presensi` (+ alias `/staff/izin-kehadiran`).
   - Rapikan sidebar `staff_presensi` dan uji semua navigasi, modal, serta sinkronisasi antar tab.
3. **Tahap 2 — Migrasi Database & Skema Drizzle**:
   - Buat `database/migrations/027_participant_evaluations_and_profile_fields.sql`.
   - Jalankan `npm run db:migrate` dan perbarui `db/schema/schema.ts`.
4. **Tahap 3 — Back-end Penilaian & Update Peserta**:
   - Tambahkan dukungan `jurusan` & `divisi` pada service/controller peserta.
   - Implementasikan `StaffEvaluationModel`, `StaffEvaluation.service`, `StaffEvaluation.controller`, dan routes.
   - Tambahkan unit/integration test `tests/staff-evaluation.test.ts` (validasi skala `1–5`, unique `periodic`/`final`, rumus saran presensi, dan penolakan akses `peserta`).
5. **Tahap 4 — Front-end Penilaian & Verifikasi Akhir**:
   - Perbarui form/detail `/staff/peserta` (`jurusan`, `divisi`).
   - Bangun halaman `views/src/pages/Staff/penilaian/` dan daftarkan route `/staff/penilaian` di `App.tsx` + menu sidebar.
   - Jalankan `npm run build` dan `npm run test` hingga seluruh test suite lulus tanpa error.
