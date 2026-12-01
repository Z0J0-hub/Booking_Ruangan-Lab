# Reservasi Ruangan Perpustakaan

**Alur Jenkins aktif sekarang hanya PR menuju development.** Ikuti
[PR_ONLY.md](PR_ONLY.md) untuk tahap, parameter, batas build yang direview, dan
tes STRIDE rollback-only. Pilihan branch, percobaan OWASP dan DAST sudah dihapus
dari job aktif; catatan mode sebelumnya di bawah adalah riwayat konfigurasi.

Pembaruan PR development + SAST OWASP 2025: [PR_OWASP_2025.md](PR_OWASP_2025.md).
Mode PR memakai polling metadata GitHub dan memindai source PR sebagai data.
PR menuju development juga diaudit paket frontend-nya dari lockfile merge yang sama,
tanpa memasang dependency atau menjalankan skrip PR; temuan tinggi/kritis memblokir.
Jenkinsfile dan toolchain PR dipin ke commit yang direview; pembaruan pin dilakukan admin.
Pilihan branch mengambil kode terbaru ilyas secara terpisah pada setiap build.
Laporan SAST HTML, mapping kategori, dan identitas merge tersedia di Artifacts Jenkins.

Pipeline aktif juga memiliki gate Secret Detection sebelum pemeriksaan lain dan
scan image setelah build. Untuk mencegah secret masuk commit/push lokal, jalankan
`npm.cmd run ci:secrets:setup` lalu `npm.cmd run secrets:hooks` pada setiap clone.
Pengelolaan credential dan cakupan deteksi dijelaskan di [PR_ONLY.md](PR_ONLY.md).
Secret backend disimpan di Jenkins Credentials; `.env` lokal tetap ignored.

Jenkins sehari-hari cukup **reservasi-pipeline** dengan `Jenkinsfile.dev` dari
branch asal `ilyas`. **PILIH_PEMERIKSAAN**
menawarkan pemeriksaan PR dari branch mana pun dalam repo tim menuju development,
kode branch ilyas terbaru dari GitHub (tanpa perlu PR),
atau percobaan alat memakai contoh OWASP (bukan aplikasi). Percobaan hijau berarti
contoh bermasalah berhasil ditolak. Job percobaan lama berada dalam
folder arsip-reservasi dan nonaktif. Anggota kelompok dapat mengajukan PR dari
branch masing-masing menuju development.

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

Kelola Sesi menyediakan Setujui dan Tolak untuk reservasi menunggu. Tolak wajib
disertai alasan; sesi yang telah disetujui dapat dibatalkan sebelum mulai.
Keterangan reservasi, alasan, dan keterangan ruangan dibatasi 300 karakter dengan
penghitung pada form. Batas akun: nama lengkap 100, username 50, email 254,
telepon 20, NIM 32, dan password 128 karakter. Nama ruangan maksimal 100,
lokasi 160, dan kapasitas bilangan bulat 1–500.

Komponen `BoundedField` menangani batas form. `inputPolicy` memvalidasi input
sebelum request; modul `features/reservations` menyimpan aturan jadwal WIB,
keputusan admin, penulisan database, dan penolakan submit yang masih diproses.
Batas panjang dan submit bersamaan ini belum merupakan rate limiter server.

Jalankan `npm.cmd run test:app` untuk tes auth, validasi, reservasi, dan SQL pada
PostgreSQL WASM lokal. Tes SQL ini juga menjalankan 14 skenario STRIDE asli,
tetapi tidak membuktikan konfigurasi Supabase remote. Instalasi baru memakai
schema lengkap; project lama memerlukan `supabase/input_limits_migration.sql`
agar batas baru ikut dipaksakan database. CI tidak menerapkan migrasi otomatis.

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
container. Gunakan alur build dan scan berikut bila Docker Desktop sudah berjalan:

```powershell
# Install Docker Desktop untuk user Windows ini (download dapat dilanjutkan)
npm.cmd run docker:install
# Setup scanner jika belum tersedia
npm.cmd run ci:infra:setup
# Build, export, audit dependency, dan scan image (tanpa menjalankan container)
npm.cmd run docker:scan
# Ulangi build/scan, lalu jalankan hanya jika seluruh gate lolos
npm.cmd run docker:up
```

`docker:scan` tetap memindai image jika audit dependency diblokir, lalu mengembalikan
status gagal jika salah satu gate tidak lolos. Image scan memeriksa kerentanan paket,
bukan secret atau DAST. Laporan ada di `reports/infra/summary.json`,
`reports/audit/summary.json`, dan `reports/image/summary.json`. Identitas image serta
SHA-256 arsip yang dipindai disimpan di `reports/image/identity.json`.
Arsip `.runtime/images/frontend.tar` disimpan lokal agar bisa diperiksa ulang.
`docker:up` menunggu healthcheck, memverifikasi image, dan menguji `/health`.
Kontrol runtime dicatat di `reports/image/runtime.json` setelah container berjalan.
Frontend tersedia di `http://127.0.0.1:8081`; hentikan dengan `docker compose down`.
Perintah ini tidak memasang dependency otomatis: gunakan `npm.cmd ci` pada checkout baru.
Installer Docker Desktop 4.101.0 diunduh dari Docker, diperiksa SHA-256 sesuai
manifest winget dan tanda tangan digitalnya sebelum dijalankan. Mode per-user
memakai WSL 2 dan menyimpan data Docker di `D:\DockerData`. Instalasi menerima
lisensi Docker Desktop dan menjalankan aplikasinya; restart Windows mungkin diperlukan.

Konfigurasi publik disisipkan saat build; rebuild setelah menggantinya. Compose staging dan
production berdiri sendiri. Docker belum diuji pada lingkungan Windows latihan.

`Jenkinsfile` utama dan panduan deployment lama masih merupakan referensi
arsitektur Express/MySQL; gunakan `Jenkinsfile.dev` untuk pipeline aktif ini.
