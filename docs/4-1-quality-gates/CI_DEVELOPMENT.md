# Panduan Jenkins

Panduan ini menggantikan dokumen CI/PR/OWASP dan penjelasan log yang terpisah. Acuan alur adalah isi `Jenkinsfile.dev`; konfigurasi controller live tidak diperiksa ulang saat kurasi ini.

## Parameter dan alur

Job yang didokumentasikan: reservasi-pipeline pada Jenkins lokal, menggunakan pipeline terpercaya yang dipin ke commit hasil review. Agent Windows memerlukan Node.js 24, npm, Git, Docker Desktop Linux Engine, dan Trivy.

- NOMOR_PR: nomor PR terbuka; kosong berarti mencari otomatis.
- Build manual selalu memindai ulang PR dari awal, meskipun kodenya belum berubah; tidak memerlukan checkbox periksa ulang. Jadwal otomatis hanya memeriksa versi baru.
- SUPABASE_URL dan SUPABASE_PUBLIC_KEY: konfigurasi publik frontend.
- Pipeline menerima target development atau main dari repository tim.
- Polling sekitar lima menit; tidak ada PR baru menghasilkan NOT_BUILT.

Urutan: siapkan pipeline → cari PR → siapkan scanner → ambil snapshot merge PR → Secret Detection → Infrastructure Configuration → Dependency Audit → SAST → Build development → Container Image Scanning - Trivy → STRIDE Database → simpan hasil.

## Gate dan hasil

| Pemeriksaan | Kebijakan |
|---|---|
| Secret | Gitleaks; temuan atau error memblokir |
| Infrastruktur | Trivy Dockerfile dan policy Compose/dockerignore; bukan bukti runtime |
| Dependency | npm audit termasuk dependency development; HIGH/CRITICAL memblokir |
| SAST | Semgrep dan ESLint; cakupan OWASP parsial, bukan sertifikasi |
| Build | Hanya source/config/dependency sesuai baseline yang direview; perubahan lain memerlukan review |
| Image | Runtime frontend Nginx Alpine Slim dan backend Distroless dari resep tepercaya; scan kedua arsip image hasil build dengan Trivy 0.76.2 |
| Gate image | HIGH/CRITICAL atau error memblokir. UNKNOWN, MEDIUM, dan LOW tetap dilaporkan. Tidak memakai ignore-unfixed |
| Database | Runner terpercaya menguji RLS/constraint/audit pada database yang disetujui, transaksi selalu rollback |

Tahap image mencatat tag, Image ID, SHA-256 arsip, dan revisi merge/scanner. Konteks hanya memuat dist serta runtime terpercaya; Dockerfile executable PR tidak dijalankan. Arsip sementara dan image pemeriksaan dibersihkan. Backend distroless belum terhubung ke tahap ini. Tidak ada push registry atau deployment.

Status passed berarti pemeriksaan terkait lolos; blocked berarti gate menolak temuan; error berarti alat/config/layanan gagal. Tahap yang dilewati bukan hasil lolos. Laporan tetap diarsipkan ketika gagal.

## Hasil dan credentials

Buka Console Output dan Artifacts. Laporan berada di reports/pr, secrets, infra, audit, sast, build, image, dan stride. summary.json menyimpan hasil teknis; ringkasan teks/HTML tersedia pada modul terkait.

Gunakan Jenkins Credentials untuk secret. Credential `supabase-stride-database-url` hanya diikat pada tahap STRIDE; tidak diberikan ke build atau scanner. Jangan memasukkan secret ke parameter publik, VITE_*, build args, log, image, atau artifact. Lokal tetap memakai satu .env root yang ignored.

Jenkins masih didokumentasikan memakai SYSTEM dan baseline build terbatas. Pin pipeline membatasi kode yang dieksekusi; agent terpisah dengan hak terbatas tetap diperlukan. Required checks GitHub belum diklaim aktif.

## Pemeliharaan

### Lokasi Jenkins lokal

Data Jenkins lokal dipindahkan ke `D:\Jenkins\.jenkins` pada 11 Desember 2026. Workspace mengikuti `${JENKINS_HOME}/workspace/${ITEM_FULL_NAME}`. Program dan konfigurasi service tetap di `D:\Program Files\jenkins.xml`; `JENKINS_HOME`, webroot, dan pidfile service menunjuk ke `D:\Jenkins`. Direktori sementara Java dikonfigurasi ke `D:\Jenkins\tmp`.

`C:\ProgramData\Jenkins` merupakan junction ke `D:\Jenkins` untuk mempertahankan akses path lama dari job, cache, dan riwayat. Jangan menghapus isi melalui path lama karena itu mengakses data aktif di D:. Backup sebelum migrasi disimpan terpisah di `D:\Jenkins-migration-backups\Jenkins.before-migration-20261211-150953`. URL Jenkins tetap `http://localhost:8080`; credential aplikasi tidak perlu diubah karena perpindahan direktori.

Perubahan lokal tidak otomatis mengubah pipeline live yang dipin. Setelah review, commit/push, dan workspace bersih, admin dapat memperbarui pin:

```powershell
node devsecops/scripts/jenkins/control.mjs activate-pr reservasi-pipeline <SHA-commit-disetujui>
node devsecops/scripts/jenkins/control.mjs update-build-form reservasi-pipeline
```

Pencegahan secret lokal: `npm.cmd run ci:secrets:setup`, `npm.cmd run secrets:hooks`, dan `npm.cmd run ci:secrets`. Pemeriksaan history tersedia lewat `npm.cmd run ci:secrets:history`. Hook bukan pengganti enforcement server. Secret yang bocor harus dicabut/dirotasi.

Minimalisasi dan total scan: [RINGKASAN_SCAN.md](../3-1-container-image/RINGKASAN_SCAN.md). Status bukti: [RUBRIK_STATUS.md](../../RUBRIK_STATUS.md).
## Gate DAST untuk rilis

Job PR yang memakai `Jenkinsfile.dev` menjalankan stage **Staging PR dan DAST
pasif** setelah build dan scan image. Stage ini menjalankan hasil build gabungan
PR pada server frontend sementara yang hanya dapat diakses dari loopback agent.
ZAP memeriksa halaman utama, health frontend, dan asset build. Stage menjadi
syarat lulus PR. Laporan tersedia sebagai artefak `reports/dast/summary.json`
dan `reports/dast/summary.txt`. Jalan ini memakai Java di agent Windows dan
mempersiapkan ZAP melalui `ci:dast:setup`. Untuk demo, jalankan build manual
dan isi `NOMOR_PR` dengan PR terbuka yang memenuhi syarat.

Staging PR mencakup frontend. Tes akses gateway, API, dan akun Supabase staging
berjalan pada job rilis di bawah ini.

Gunakan `Jenkinsfile.release` sebagai Script Path job rilis khusus `main` pada
agent Windows berlabel `windows-release`. Agent memerlukan Node.js, npm,
PowerShell, Java, Git, dan Docker Engine dalam mode Linux. Sediakan checkout
tepercaya dengan ref `origin/main` dan gunakan Docker Engine khusus untuk job
rilis tersebut. `Jenkinsfile.dev` menjalankan pemeriksaan PR.

Jenkins menjalankan gate source, membangun dan memindai kedua image, lalu
menjalankan staging melalui controller network policy. OWASP ZAP menggunakan
baseline pasif pada gateway loopback `127.0.0.1:8082` untuk halaman frontend,
asset, dan health API. Tes akses memakai dua akun mahasiswa Supabase staging
untuk mengecek HTTP 401 tanpa sesi, kontrol positif untuk reservasi masing-masing,
dan isolasi daftar reservasi. Tes backend lokal juga mencakup penolakan perubahan
status oleh mahasiswa. Scan gagal pada temuan High atau error. Gate image tetap
menolak High dan Critical.

Konfigurasikan kredensial Jenkins jenis Secret text dengan ID berikut.

| Lingkungan | ID kredensial |
| --- | --- |
| Staging | `release-staging-database-url`, `release-staging-supabase-url`, `release-staging-supabase-public-key`, `release-staging-dast-accounts` |
| Produksi | `release-prod-database-url`, `release-prod-supabase-url`, `release-prod-supabase-public-key` |

Gunakan project Supabase terpisah untuk staging dan produksi, serta credential
database sesuai lingkungan dengan verifikasi TLS. `release-staging-dast-accounts`
berisi array JSON berisi dua objek dengan field `email`, `password`, dan
`bookingId`. Seed satu reservasi milik masing-masing akun di staging sebelum job
dijalankan. Tes membaca data uji tersebut melalui gateway. Build frontend tetap
menggunakan public key dan URL Supabase produksi karena konfigurasi Vite tertanam
di bundle yang dipromosikan. Tes login staging memakai Supabase Auth API staging
secara langsung. Pengujian login browser staging memerlukan konfigurasi publik
yang bisa dipilih saat runtime.

Job menyimpan laporan sanitasi dan identitas image di `reports/dast-release/`.
Setelah pemeriksaan lulus, persetujuan produksi diperlukan. Promosi menggunakan
kedua ID image yang sama, tanpa rebuild atau pull. Aktivasi dan verifikasi job
live dilakukan pada lingkungan yang telah menyediakan kredensial dan data uji.


## Runtime PR dan publikasi image

Pada job `Jenkinsfile.dev`, tes backend kandidat menggunakan PGlite dan
dependency dari checkout tepercaya. File backend yang dieksekusi, lockfile, dan
SQL fixture harus cocok dengan baseline yang sudah di-review. Perubahan di luar
baseline menghasilkan `BUILD_SOURCE_REVIEW_REQUIRED` dan memerlukan pembaruan
revisi pipeline tepercaya setelah review.

Sediakan Jenkins Credentials `pr-supabase-url`, `pr-supabase-public-key`, dan
`pr-supabase-database-url` untuk project uji khusus PR. URL dan public key harus
sesuai dengan parameter publik build frontend. URI PostgreSQL harus menunjuk
project yang sama, melalui host direct project atau username pooler yang
memuat referensi project. Job memakai Docker Engine Linux dan port loopback
18082 untuk stack Compose sementara. Kedua image harus lulus gate
HIGH/CRITICAL sebelum layanan dibuat. Runner memeriksa ID image,
kesehatan gateway/API, dan aturan jaringan, lalu menurunkan stack uji.
Bukti ada di `reports/image/`, termasuk subdirektori `network/` saat tahap
runtime dicapai. DAST pasif frontend dan STRIDE tetap berjalan pada tahap terpisah.

Job `Jenkinsfile` menerima checkout `origin/main` pada agent
`windows-release`. Isi `DOCKER_REPOSITORY` dengan namespace Docker Hub yang
diotorisasi. Gunakan `docker-hub-credentials` untuk login registry dan
credential publik Supabase production yang juga dipakai pipeline release.
Jalur publikasi memasang dependency root, frontend, dan backend, menjalankan
gate source dan tes, lalu memindai kedua image hasil build. Keduanya harus
lulus sebelum push. Tag registry mencantumkan commit dan nomor build.
Promosi staging/produksi tetap berada di `Jenkinsfile.release`.


## Branch demo berbasis refactor

Gunakan `Jenkinsfile.demo` pada job demonstrasi khusus yang melakukan checkout
branch demo. Agent memakai label `windows-release`. Parameter URL dan key
menerima konfigurasi publik Supabase untuk build. Tidak ada deployment,
publikasi image, atau koneksi database Supabase dalam job demonstrasi.
Tes aplikasi dan backend yang memakai PostgreSQL dijalankan dengan PGlite.

- `demo/source-verified` menjalankan secret detection, SAST, SCA, hardening
  IaC, lint, typecheck, tes, dan build frontend. Cakupan job berhenti pada
  pemeriksaan source dan build frontend. Gate image release berada di pipeline
  terpisah.
- `demo/image-gate` menjalankan tiga tahap yang sama, lalu menambah build dan
  scan kedua image sebagai tahap keempat. Hasil scanner menentukan hasil job.
  Dengan aturan lama pada branch demo, jika Trivy menemukan tiga UNKNOWN pada libc6 di backend Distroless,
  job berhenti di tahap keempat setelah tiga tahap selesai. Angka 75% dihitung
  dari tahapan demo yang selesai, bukan waktu eksekusi atau persentase pipeline PR.

Kedua branch memakai aturan scanner proyek tanpa pengecualian tambahan.
`Jenkinsfile.dev`, `Jenkinsfile.release`, dan `Jenkinsfile` tetap menjadi
pipeline PR, release, dan publikasi image.
