# Reservasi Ruangan Perpustakaan

Pembaruan PR development + SAST OWASP 2025: [PR_OWASP_2025.md](PR_OWASP_2025.md).
Mode PR memakai polling metadata GitHub dan memindai source PR sebagai data.
Toolchain/Jenkinsfile dipin ke commit yang direview; pembaruan pin dilakukan admin.
Laporan SAST HTML, mapping kategori, dan identitas merge tersedia di Artifacts Jenkins.

Jenkins sehari-hari cukup **reservasi-pipeline** dengan `Jenkinsfile.dev` dari
branch `ilyas`. `PROOF_GATE=none` menjalankan CI lengkap; `secret`/`sast` untuk uji
fail-fast yang sengaja menghasilkan FAILURE. Job percobaan lama berada dalam
folder arsip-reservasi dan nonaktif. Alur Git tetap ilyas -> PR development.

Dokumen aktif: [arsitektur](ARCHITECTURE.md), [operasi dan demo rollback Windows](OPERATIONS.md),
[status seluruh rubrik](RUBRIK_STATUS.md), serta [CI/PR/DAST](CI_PR_DAST.md).
Untuk demo lokal terpantau: `npm.cmd run build` lalu `npm.cmd run ops:serve`.
Drill terisolasi: `npm.cmd run ops:drill`.
Panduan presentasi: [DEMO_CHECKLIST.md](DEMO_CHECKLIST.md); bahan paper:
[PAPER_DRAFT.md](PAPER_DRAFT.md) (belum final).

React + TypeScript + Vite dengan Supabase Auth dan PostgreSQL. Versi ini
memulihkan aplikasi dari branch lokal `kirim-supabase`, sambil mempertahankan
pipeline CI. Browser mengakses Supabase langsung; Express/MySQL di `backend/`
adalah legacy dan tidak dipakai aplikasi aktif.

## Menjalankan lokal

Prasyarat: Node.js 24 dan npm. Tidak perlu Docker, WSL, atau database lokal.

```bat
npm.cmd ci
copy .env.example .env
```

Jika `.env` sudah ada dan benar, jangan ditimpa. Isi URL project serta public
anon/publishable key dari Supabase, lalu:

```bat
npm.cmd run supabase:check
npm.cmd run supabase:check -- --remote
npm.cmd run dev
```

Buka alamat yang ditampilkan Vite, biasanya `http://localhost:5173`.
Konfigurasi `.env` lama yang sudah dipakai tidak diubah oleh pemulihan kode.
Secret/service_role key tidak boleh digunakan sebagai nilai `VITE_*`.

### Monitoring administrator

Siapkan `.env` di root untuk Supabase Auth dan API Express. Isi
`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `SUPABASE_URL`,
`SUPABASE_ANON_KEY`, dan `DATABASE_URL` dari proyek Supabase yang sama.
Simpan URI PostgreSQL hanya di konfigurasi backend. Jika proyek membutuhkan
CA khusus, gunakan path absolut di `DB_SSL_CA_FILE` atau path relatif dari
`apps/backend`.

Pasang dependensi dengan `npm ci` dan `npm --prefix apps/backend ci`. Gunakan
dua terminal dari root proyek:

```text
npm run dev:monitoring-api
npm run dev -- --host 127.0.0.1 --port 5174 --strictPort
```

Buka [dashboard lokal](http://127.0.0.1:5174/admin/monitoring) dengan akun admin.
Vite meneruskan permintaan monitoring ke Express di `127.0.0.1:3002`.
Grafik jaringan mengukur laju request dan estimasi ukuran payload masuk ke
API. Log sistem berasal dari respons HTTP dan tersimpan sementara di memori.

Pada proyek Supabase terpisah, terapkan
[migrasi ringkasan audit](database/supabase/migrations/monitoring_audit_summary.sql)
setelah skema dan migrasi least privilege tersedia. Ringkasan mengembalikan
maksimal delapan aksi terbaru untuk admin. Akses langsung tabel audit tetap
dibatasi. Lihat [panduan backend](apps/backend/README.md#monitoring-administrator)
untuk konfigurasi Jenkins opsional.

Panel aktivitas 24 jam memakai
[migrasi agregat monitoring](database/supabase/migrations/monitoring_activity_summary.sql).
Terapkan setelah least privilege pada proyek Supabase yang diizinkan. Pencatatan
perubahan role dimulai setelah migrasi. Agregat tidak menampilkan identitas
akun, email, IP, token, atau isi request.

Untuk statistik login password dan konflik HTTP 409 dari Data API, isi
`SUPABASE_MONITORING_LOGS_TOKEN` di backend dengan token Management API yang
khusus untuk proyek ini dan hanya berizin `analytics_logs_read`. API membaca
agregat dari log Supabase dan menyimpan hasilnya selama satu menit.
Tanpa token, panel menampilkan status sumber. Query mengamati respons 2xx/4xx
endpoint login password dan HTTP 409 untuk pembuatan booking lewat Data API.
Trafik Express dan pengguna aktif pada proses Express ditampilkan terpisah
dari trafik Data API. Express menyimpan maksimal 10.000 sampel request dan
10.000 pengguna terakhir di memori per proses. Setelah restart, pengumpulan
metrik HTTP dimulai ulang.

Startup lokal mencatat waktu mulai API di `.runtime/monitoring/api-starts.log`.
Gunakan `MONITORING_STATE_DIR` untuk direktori privat yang dapat ditulis bila
menjalankan backend di luar perintah lokal. Panel image membaca
`frontend-summary.json` dan `backend-summary.json` dari `MONITORING_REPORT_DIR`.
Perintah lokal memakai `reports/image` secara bawaan. Laporan tersebut
menggambarkan image yang terakhir dipindai. Kaitkan direktori laporan
dengan image yang digunakan saat deployment.

### Centralized logging dan SIEM

Jalankan `npm run siem:up` dan `npm run dev:monitoring-api` untuk mengirim
log Express ke Alloy, menyimpannya di Loki, dan melihatnya di
[Grafana SIEM](http://127.0.0.1:3301/d/booking-siem). Panduan pengumpulan
audit PostgreSQL, izin konektor, aturan deteksi, dan lokasi data lokal
tersedia di [runbook logging dan SIEM](docs/5-3-incident-response/SIEM.md).

## Supabase

[Setup dan pemeriksaan database](supabase/README.md) menjelaskan project baru
serta pemeriksaan read-only untuk project yang sudah berisi data. Jangan
menjalankan ulang schema instalasi pada project yang sudah bekerja.

Di Authentication, aktifkan email/password. Atur Site URL dan Redirect URLs
sesuai origin frontend, termasuk port Vite yang benar. Signup, login, refresh
session, reset password, dan logout disediakan Supabase Auth. Profil aplikasi
tersimpan di `profiles` dan dibuat oleh trigger pada `auth.users`.

Role aplikasi pada versi yang dipulihkan adalah `student` dan `admin`. Role
privileged tidak diambil dari metadata signup. Booking baru berstatus `pending`
untuk diproses admin; QR check-in dan auto-approval dari versi MySQL belum
termasuk versi Supabase ini. Pengguna biasa hanya melihat booking sendiri;
constraint database tetap menolak bentrok lintas pengguna.

## Validasi dan CI

[Rencana CI dan keamanan](CI_SECURITY_PLAN.md) memetakan kebutuhan proposal ke gate,
tes, bukti, batas cakupan, dan setup PR menuju development.

[Modul auth](src/features/auth/README.md) mengelompokkan halaman, service Supabase,
dan store sesi. Fitur lain memakai interface `@/features/auth`.

```bat
npm.cmd run lint
npm.cmd run typecheck
npm.cmd run test:auth
npm.cmd run test:ci
npm.cmd run test:secret-gate
npm.cmd run ci:sast
npm.cmd run test:stride-runner
npm.cmd run build
npm.cmd run ci:audit
npm.cmd run ci:secrets
node --test scripts/ci/audit.test.mjs scripts/supabase/check.test.mjs
```

[CI_DEVELOPMENT.md](CI_DEVELOPMENT.md) menjelaskan Jenkins Windows. Audit memeriksa
paket frontend aktif; dependency server legacy tidak ikut dianggap backend aktif.
Scan secret memeriksa source kerja menggunakan Gitleaks portable, dengan laporan
tanpa nilai credential. Pengembangan CI dilakukan di `ilyas`, lalu PR ke `development`.
[Matriks STRIDE](STRIDE_MATRIX.md) membedakan kontrol sumber dan bukti yang belum diuji.
Build/lint bukan bukti login, database, atau RLS sudah berjalan pada project remote.
Runner [STRIDE database](supabase/STRIDE_TESTS.md) tersedia sebagai tahap opt-in;
tes lokal runner tidak mengakses database dan tidak membuktikan policy remote.

## Docker opsional

Compose hanya menjalankan frontend Nginx, dengan Supabase terkelola di luar
container. Gunakan `docker compose up -d --build` bila Docker tersedia. Konfigurasi
publik disisipkan saat build; rebuild setelah menggantinya. Compose staging dan
production berdiri sendiri. Docker belum diuji pada lingkungan Windows latihan.

`Jenkinsfile` utama dan panduan deployment lama masih merupakan referensi
arsitektur Express/MySQL; gunakan `Jenkinsfile.dev` untuk pipeline aktif ini.
