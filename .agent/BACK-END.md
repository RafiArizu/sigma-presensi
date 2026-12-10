# BACK-END.md
> **Wajib sebelum bekerja:** AI Agent baru wajib memahami struktur project, flow aplikasi, arsitektur Back-End, aturan authorization, dan desain database yang sudah berjalan sebelum membaca, membuat, mengubah, memindahkan, atau menghapus kode.


## Tujuan

Dokumen ini menjadi aturan kerja AI Agent saat mengerjakan Front-End dan Back-End pada project `sigma-presensi` dengan **2 role aktif** (`peserta` dan `staff_presensi`).

AI Agent wajib membaca dan mengikuti dokumen ini sebelum membuat, mengubah, memindahkan, atau menghapus file project.

## 1A. Model Role Aktif (`peserta` & `staff_presensi`)

- Sistem hanya memiliki **2 role** yang sah di aplikasi dan constraint database (`users_role_check`): `peserta` dan `staff_presensi`.
- Autentikasi dan otorisasi wajib **fail-closed**: akun atau sesi di luar `'peserta'` dan `'staff_presensi'` wajib ditolak saat login (`/api/auth/login`) dan sesinya langsung dicabut pada pemeriksaan sesi (`/api/auth/currentUser`, `requireRole`).
- Pembagian tanggung jawab per role & Back-End:
  - **`peserta`** (`controllers/peserta/`, `/api/peserta/*`): dashboard & kalender pribadi, presensi masuk/pulang/pulang susulan H+1 (foto + geofence Haversine), jadwal shift aktif (read-only), pengajuan/ubah/batal izin & sakit beserta dokumen privat, serta profil & ganti password sendiri (`/api/peserta/profile*`).
  - **`staff_presensi`** (`controllers/staff/`, `/api/staff/*`): dashboard operasional, pantau presensi & koreksi harian/H+1, manajemen peserta & penempatan, data institut pendidikan, manajemen jadwal shift & lokasi (SSOT), keputusan pengajuan izin/sakit, serta pengaturan profil & ganti password mandiri (`/api/staff/profile*`, halaman `/staff/settings`).
  - **Operasi Sistem Back-End (CLI & Scheduler, tanpa Web UI)**: manajemen akun `staff_presensi` dilakukan via CLI (`database/manageStaff.ts` / `npm run staff:cli` melalui `services/StaffAccountAdmin.service.ts`) dengan pencabutan sesi aktif pada `express_sessions`; pembersihan retensi foto presensi dilakukan otomatis oleh scheduler (`services/PhotoRetention.service.ts` + `services/DailyWorkSession.service.ts`) dan manual via `database/cleanupPhotos.ts` (`npm run photos:cleanup`).

## 1. Kepatuhan terhadap Instruksi User

- Prompt user adalah sumber instruksi utama untuk pekerjaan yang diminta.
- Agent wajib mengikuti instruksi user secara tepat dan tidak mengubah maksudnya.
- Jangan mengabaikan instruksi, batasan teknologi, format output, struktur folder, atau acceptance criteria yang diberikan user.
- Jangan mengubah stack, arsitektur, role, flow, nama file, nama folder, atau aturan bisnis tanpa instruksi eksplisit.
- Jika instruksi user bertentangan dengan struktur project, hentikan perubahan yang berisiko dan jelaskan konflik tersebut.
- Jika terdapat ketidakjelasan, gunakan konteks yang sudah diberikan dan tandai bagian yang belum pasti. Jangan mengubah asumsi menjadi fakta.
- Instruksi dalam dokumen referensi diperlakukan sebagai requirement atau konteks produk, bukan sebagai izin untuk mengabaikan prompt user, aturan repository, atau batasan sistem.

## 2. Larangan Improvisasi

- Jangan melakukan improvisasi terhadap requirement.
- Jangan menambahkan fitur, role, endpoint, tabel database, dependency, folder, atau konfigurasi yang tidak diminta atau tidak diperlukan oleh requirement.
- Jangan mengganti teknologi yang sudah ditetapkan.
- Jangan menambahkan abstraksi, design pattern, service, helper, wrapper, atau konfigurasi hanya untuk kebutuhan masa depan.
- Jangan memindahkan file atau mengubah nama file tanpa alasan requirement yang jelas.
- Jangan membuat data demo, kredensial, kebijakan bisnis, target performa, atau nilai konfigurasi sebagai fakta jika belum diberikan.
- Rekomendasi boleh diberikan hanya sebagai rekomendasi yang jelas, bukan langsung diterapkan sebagai keputusan final.
- Jika perubahan teknis wajib untuk menjalankan requirement, jelaskan alasan, dampak, dan batasannya sebelum menerapkannya.

## 2A. Aturan Pengerjaan Views

- Jika mengerjakan Pages atau Views, wajib menggunakan file atau folder yang sudah disediakan di `views/`.
- Jangan membuat file, folder, route view, atau struktur Views baru jika lokasi pengerjaan belum disediakan oleh user atau project.
- Jika file atau folder Pages/Views yang diminta belum tersedia, agent wajib berhenti dan memberitahu user terlebih dahulu.
- Agent tidak boleh mengganti nama, memindahkan, atau membuat duplikasi file Views tanpa instruksi eksplisit.
## 3. Prinsip Clean Code

Output Front-End dan Back-End wajib menggunakan prinsip clean code agar mudah dibaca, diuji, dan dipelihara.

### Aturan Umum

- Gunakan nama file, folder, variabel, fungsi, class, type, dan endpoint yang jelas.
- Hindari nama singkatan yang tidak umum.
- Satu fungsi harus memiliki satu tanggung jawab utama.
- Hindari fungsi yang terlalu panjang dan logika bercabang yang sulit dibaca.
- Hindari duplikasi logic; buat helper atau service hanya jika duplikasi benar-benar ada.
- Pisahkan validasi, aturan bisnis, akses data, dan format response.
- Jangan mencampur query SQL, business rule, dan response HTTP dalam satu fungsi.
- Gunakan tipe TypeScript yang eksplisit pada boundary penting.
- Hindari `any` kecuali ada alasan teknis yang terdokumentasi.
- Jangan meninggalkan kode mati, import tidak terpakai, komentar usang, atau file sementara.
- Komentar hanya ditulis untuk menjelaskan alasan atau batasan yang tidak jelas dari kode.
- Gunakan error handling yang konsisten dan tidak membocorkan secret, password, token, query SQL, atau data sensitif.
- Perubahan harus sekecil mungkin tetapi menyelesaikan akar masalah.

### Konsistensi Kode

- Ikuti style dan pola yang sudah ada dalam project.
- Jangan membuat dua cara berbeda untuk menyelesaikan masalah yang sama.
- Gunakan format response API yang konsisten.
- Gunakan status code HTTP yang sesuai.
- Gunakan validasi input di server sebagai sumber kebenaran.
- Gunakan parameterized query untuk seluruh query database.
- Jangan membuat akses database langsung dari Front-End.

## 4. Struktur Root Project MVC

Struktur root project wajib clean dan mengikuti konsep MVC berikut:

```text
sigma-presensi/
├── adapters/              # Adapter penyimpanan berkas privat (privatePhotoStorage.ts, privateDocumentStorage.ts)
├── config/                # Environment, database pool, dan konfigurasi session
├── controllers/           # HTTP controller (auth/, staff/, peserta/, Health.controller.ts); tidak menyimpan query SQL
├── database/
│   ├── migrations/        # Migrasi SQL berversi (001..024+)
│   ├── seeds/             # Seed lokal untuk staff_presensi & peserta tanpa secret produksi
│   ├── migrate.ts         # Runner migrasi PostgreSQL
│   ├── manageStaff.ts     # CLI Back-End untuk manajemen akun staff_presensi (npm run staff:cli)
│   └── cleanupPhotos.ts   # Runner CLI pembersihan retensi foto (npm run photos:cleanup)
├── db/                    # Client Drizzle ORM (client.ts) dan definisi schema (schema/)
├── docs/                  # Dokumentasi teknis, API, runbook, dan keputusan
├── middlewares/           # Auth, role guard (peserta / staff_presensi), same-origin, dan keamanan
├── models/                # Entitas, tipe domain, repository, dan query Drizzle ORM
├── routes/                # Pemetaan endpoint /api/auth/*, /api/staff/*, /api/peserta/* ke controller
├── services/              # Aturan bisnis, transaksi lintas model, scheduler, retensi foto, & layanan CLI staff
├── tests/                 # Unit dan integration test Vitest
├── views/                 # React + Vite + TypeScript sebagai View
│   ├── src/
│   │   ├── api/           # Session cache client & adapter
│   │   ├── components/    # Komponen UI reusable (termasuk sidebar, header, usersPageShell)
│   │   ├── pages/         # Halaman Auth/, Peserta/, dan Staff/
│   │   └── styles/        # CSS global, CSS Modules, dan token visual
│   ├── index.html
│   ├── package.json
│   └── vite.config.ts
├── app.ts                 # Bootstrap Express, middleware, dan routes
├── server.ts              # Listener Node.js + startup scheduler
├── package.json           # Dependency dan script backend/orchestrator
├── tsconfig.json
├── .env.example
└── README.md
```

### Aturan Pembuatan File dan Folder

- Buat file atau folder hanya pada lokasi yang sesuai tanggung jawabnya.
- Jangan membuat folder `frontend/` atau `backend/` jika struktur root MVC sudah ditetapkan.
- React/Vite wajib berada di `views/`.
- Model dan Controller backend berada di root project.
- Query database hanya berada di repository/model Drizzle atau service database yang secara eksplisit berada di bawah tanggung jawab Model.
- Controller memanggil service/model; Controller tidak menulis query SQL.
- Service memuat aturan bisnis; Service tidak merender UI.
- Route hanya memetakan endpoint dan middleware; jangan menaruh business logic panjang di route.
- Middleware menangani concern lintas request, bukan aturan bisnis spesifik fitur.
- Adapter mengisolasi dependency eksternal agar core aplikasi tidak bergantung langsung pada vendor.
- File konfigurasi rahasia tidak boleh berada di `views/`.
- Jangan menambah folder baru jika folder yang ada sudah sesuai tanggung jawabnya.

## 5. Aturan Front-End

- Front-End menggunakan React, Vite, dan TypeScript.
- Styling menggunakan CSS Modules dan CSS global; jangan menambahkan Tailwind CSS.
- Front-End berkomunikasi dengan Back-End melalui HTTP API.
- Front-End tidak boleh mengakses PostgreSQL atau membaca secret backend.
- Vite proxy `/api` hanya berlaku untuk development.
- Status loading, empty, success, failure, unauthorized, session expired, permission camera, permission location, dan retry timeout harus ditangani secara eksplisit bila relevan.
- Front-End tidak boleh menentukan sendiri bahwa wajah cocok, lokasi valid, atau presensi berhasil.
- Nilai dari browser dianggap input tidak tepercaya dan harus diverifikasi ulang oleh Back-End.
- Komponen UI harus memiliki tanggung jawab jelas dan tidak memuat query database atau aturan bisnis server.
- Jangan menambahkan halaman yang tidak ada dalam requirement tanpa alasan yang disetujui.

## 6. Aturan Back-End

- Back-End menggunakan Node.js, Express, dan TypeScript.
- Hanya Back-End yang mengakses PostgreSQL.
- Gunakan Drizzle ORM sebagai lapisan akses database PostgreSQL. Controller tidak boleh menulis raw SQL; query ORM ditempatkan di model/repository atau service yang relevan. Connection pool, transaksi, dan parameter binding tetap dikelola melalui adapter database Drizzle.
- Validasi request dilakukan di server.
- Otorisasi role (`peserta` / `staff_presensi`) dan kepemilikan resource wajib ditegakkan di Back-End pada setiap endpoint yang relevan.
- Pembuatan, aktivasi/penonaktifan, dan reset password akun `staff_presensi` hanya melalui CLI Back-End (`database/manageStaff.ts`), sedangkan perubahan profil dan password sendiri oleh `staff_presensi` maupun `peserta` wajib memverifikasi sesi, password lama (untuk ganti password), dan mencabut sesi perangkat lain pada `express_sessions`.
- Sesi autentikasi server menggunakan cookie yang aman sesuai environment.
- State-changing request berbasis cookie wajib memiliki perlindungan CSRF sesuai arsitektur deployment.
- CORS harus menggunakan origin eksplisit; jangan memakai wildcard bersama credentials.
- Gunakan rate limit pada login, reset akses, presensi cepat, dan endpoint sensitif lain sesuai kebutuhan requirement.
- Error response tidak boleh membocorkan stack trace, password, token mentah, embedding, foto, query SQL, atau data user lain.
- Operasi yang mengubah data penting harus memiliki audit event jika diwajibkan requirement.
- Retry dan klik berulang tidak boleh menggandakan transaksi; gunakan idempotency sesuai kebutuhan flow.
- Face recognition diperlakukan sebagai adapter/komponen terisolasi. Jangan menganggap foto tersimpan sebagai verifikasi identitas.

## 7. Aturan Database

- Database menggunakan PostgreSQL.
- Skema dibuat melalui migrasi SQL berversi.
- Jangan mengubah database production secara manual tanpa migrasi dan backup.
- Gunakan foreign key, unique constraint, index, dan transaction boundary sesuai requirement.
- Constraint database melengkapi validasi aplikasi; jangan hanya mengandalkan validasi UI.
- Query wajib ditulis dengan Drizzle ORM dan typed schema. Raw SQL pada controller dilarang. SQL terparameterisasi hanya boleh berada di migration, adapter, atau repository database-specific yang memiliki alasan dan test.
- Jangan menyimpan password plaintext.
- Jangan menyimpan token mentah, data wajah, embedding, atau bukti privat tanpa kebutuhan, proteksi, retensi, dan penghapusan yang jelas.
- Perubahan data koreksi harus mempertahankan audit atau snapshot sebelum/sesudah jika diwajibkan requirement.
- Jangan membuat nama tabel atau kolom baru jika nama yang sudah disepakati masih dapat digunakan.

## 8. Prosedur Sebelum Implementasi

1. Baca prompt user dan requirement terkait.
2. Baca `README.md`, `PRD-SIGMA-v.03.md`, `BACK-END.md`, dan aturan repository yang berlaku.
3. Periksa struktur serta perubahan lokal sebelum menyentuh file.
4. Tentukan file yang benar-benar perlu diubah.
5. Pastikan perubahan tidak menambah fitur atau struktur di luar instruksi.
6. Implementasikan perubahan terkecil yang memenuhi requirement.
7. Jalankan validasi yang relevan.
8. Laporkan file yang berubah, validasi yang dijalankan, dan batasan yang belum terselesaikan.

## 9. Verifikasi Minimum

- TypeScript backend berhasil dikompilasi.
- Front-End berhasil dibuild oleh Vite.
- Test yang relevan berhasil dijalankan jika tersedia.
- Endpoint penting memiliki smoke test atau integration test bila sudah diimplementasikan.
- Migrasi SQL dapat dibaca dan dijalankan pada database target.
- Tidak ada secret, token, embedding, password, atau file sementara yang ikut tersimpan.
- Git diff hanya berisi perubahan yang diminta.

## 10. Aturan Saat Terjadi Konflik

- Instruksi langsung user mengalahkan rekomendasi teknis umum.
- Requirement produk mengalahkan improvisasi implementasi.
- Aturan keamanan, privasi, dan integritas data tidak boleh dihilangkan untuk mempercepat pengerjaan.
- Jika dua requirement bertentangan, jangan memilih diam-diam. Tunjukkan konflik, jelaskan dampak, dan minta keputusan atau gunakan keputusan eksplisit yang sudah tersedia.
- Jangan mengklaim fitur selesai jika baru berupa scaffold, mock, placeholder, atau PoC.





## 7A. Standar ORM Drizzle

Mulai implementasi baru, seluruh akses PostgreSQL wajib menggunakan Drizzle ORM. Migrasi controller lama dilakukan bertahap dengan perilaku endpoint tetap sama.

### Aturan penempatan kode

- `db/schema/`: definisi tabel, enum, relasi, dan tipe Drizzle yang mencerminkan schema PostgreSQL.
- `db/client.ts`: inisialisasi Drizzle di atas connection pool PostgreSQL. File ini menjadi satu-satunya entry point koneksi database aplikasi.
- `models/` atau `repositories/`: operasi baca/tulis per domain. Controller tidak menyusun query database.
- `services/`: business logic, transaksi lintas repository, authorization berbasis data, dan aturan idempotency.
- `controllers/`: parsing request, validasi input, pemanggilan service, dan mapping response DTO. Controller tidak berisi `SELECT`, `INSERT`, `UPDATE`, `DELETE`, atau raw SQL.
- `database/migrations/`: perubahan struktur database tetap berversi dan dapat direproduksi. Migration boleh memakai SQL yang dihasilkan atau dibutuhkan Drizzle.

### Gaya penulisan kode Back-End

- Models, repositories, services, controllers, routes, middleware, dan file Back-End lain wajib mengikuti pola penulisan yang sudah ada di project.
- Gunakan clean code yang konsisten dengan kode existing; jangan membuat gaya, abstraksi, helper, atau pola baru tanpa kebutuhan yang diminta.
- Dilarang melakukan improvisasi atau menambahkan ide di luar requirement.
- Jangan mengubah flow, fitur, perilaku Back-End, kontrak endpoint, atau schema database lain yang tidak disebutkan atau tidak diminta.
- Fokus hanya pada perubahan yang diminta dan perubahan teknis minimum yang wajib agar fitur tersebut berjalan.
### Gaya penulisan

- Gunakan nama schema dan kolom yang sama dengan database; jangan membuat alias domain yang ambigu.
- Gunakan `eq`, `and`, `or`, `inArray`, `isNull`, `isNotNull`, `gte`, `lte`, dan operator Drizzle lain untuk filter typed.
- Pilih kolom secara eksplisit dengan `.select({ ... })`; hindari mengambil seluruh row jika endpoint hanya membutuhkan sebagian data.
- Gunakan relasi Drizzle untuk join yang sederhana. Gunakan query builder untuk join, aggregate, CTE, atau filter kompleks yang perlu kontrol SQL jelas.
- Letakkan transformasi hasil query di repository/service, bukan di controller.
- Gunakan `db.transaction(async (tx) => { ... })` untuk operasi multi-tabel yang harus atomik.
- Jangan membuat query string dari input user. Parameter binding harus tetap ditangani ORM.
- Gunakan `returning()` hanya untuk data yang benar-benar dikembalikan endpoint.
- Gunakan `limit`, `offset`, cursor, dan index yang sesuai untuk daftar data.
- Beri nama fungsi repository berdasarkan intent, misalnya `findActiveParticipantsByStaff`, bukan `runQuery` atau `getData`.
- Setiap repository harus mengembalikan tipe hasil yang jelas; jangan mengembalikan `any`.

### Contoh clean code

```ts
const activeParticipants = await db
  .select({
    userId: peserta.userId,
    name: peserta.namaLengkap,
    status: placements.status,
  })
  .from(peserta)
  .innerJoin(placements, eq(placements.participantUserId, peserta.userId))
  .where(
    and(
      eq(placements.staffUserId, staffUserId),
      eq(placements.status, 'Aktif'),
      isNull(placements.deletedAt),
    ),
  );
```

Controller hanya memanggil service:

```ts
const participants = await participantService.listActiveByStaff(request.session.userId!);
response.json({ participants });
```


### Aturan migrasi kode raw PostgreSQL existing

- Jika controller, model, service, atau repository sudah memakai raw PostgreSQL, jangan mengubah fungsi logic atau perilaku Back-End saat migrasi ke Drizzle ORM.
- Perubahan yang diperbolehkan hanya penggantian cara penulisan akses database dari raw PostgreSQL menjadi schema dan query builder Drizzle.
- Pertahankan endpoint, HTTP method, URL, request payload, response DTO, response code, error code, pesan error, authorization, validasi, urutan proses, transaksi, dan efek samping existing.
- Jangan mengubah nama field response, tipe data, default value, aturan filter, urutan hasil, pagination, atau aturan soft delete kecuali ada requirement terpisah yang disetujui.
- Jangan memperbaiki bug business logic, merapikan flow, mengganti nama domain, atau memindahkan tanggung jawab fitur dalam task migrasi ORM yang sama.
- Sebelum migrasi, catat perilaku query existing dan buat test pembanding. Hasil query Drizzle harus setara dengan hasil query raw PostgreSQL pada input yang sama.
- Jika query belum dapat direpresentasikan aman dengan Drizzle, pertahankan raw SQL sementara di repository/adapter database, bukan di controller, dan dokumentasikan alasan serta rencana migrasinya.
- Migrasi dianggap selesai hanya jika TypeScript, test relevan, dan smoke test endpoint berhasil tanpa perubahan kontrak.
### Migrasi raw query lama

1. Catat endpoint dan perilaku existing sebelum migrasi.
2. Buat schema Drizzle yang sesuai dengan tabel PostgreSQL saat ini.
3. Pindahkan query dari controller ke repository/service tanpa mengubah DTO, status code, authorization, atau transaksi.
4. Bandingkan hasil query ORM dengan query lama menggunakan integration test.
5. Migrasikan satu domain per perubahan kecil; jangan mencampur migrasi ORM dengan perubahan business logic.
6. Hapus raw query lama setelah test dan build berhasil.

### Aturan menjalankan migrasi

- Jika schema atau database perlu dimigrasikan, wajib gunakan command project `npm run db:migrate`.
- Dilarang menggunakan `drizzle-kit push` pada database project yang sudah memiliki schema dan data penting.
- `drizzle-kit push` dapat mengubah atau merusak schema database existing karena melewati urutan migration history project.
- Sebelum menjalankan migrasi, baca migration terakhir, periksa status database, dan pastikan migration idempotent serta tidak menghapus data tanpa instruksi eksplisit.
- Jangan menjalankan migration jika perubahan hanya menyentuh kode Back-End atau Front-End dan tidak mengubah schema database.
### Batasan

- Raw PostgreSQL bukan default baru.
- Raw SQL tidak boleh ditulis langsung di controller.
- `sql` dari Drizzle hanya digunakan untuk expression atau fungsi PostgreSQL yang tidak tersedia pada query builder, dengan parameter tetap typed dan alasan dicatat.
- Perubahan schema dilakukan melalui migration; jangan mengandalkan `push` langsung pada database yang sudah memiliki data penting.
- Jangan mengubah fungsi endpoint existing saat migrasi ORM. Perubahan perilaku harus menjadi task terpisah.


