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
| Image | Runtime frontend Nginx Alpine Slim terpercaya; scan arsip image hasil build dengan Trivy 0.76.2 |
| Gate image | HIGH/CRITICAL/UNKNOWN atau error memblokir; tidak memakai ignore-unfixed |
| Database | Runner terpercaya menguji RLS/constraint/audit pada database yang disetujui, transaksi selalu rollback |

Tahap image mencatat tag, Image ID, SHA-256 arsip, dan revisi merge/scanner. Untuk TanStack SSR, build menggunakan CI_RUNTIME_PRESET=node-server dan menghasilkan .output/server/index.mjs. Runtime memakai Node 24 dengan digest tetap, user 101:101, serta tanpa npm/Yarn saat runtime. Frontend statis lama tetap didukung. Konteks hanya memuat hasil build serta runtime terpercaya; Dockerfile executable PR tidak dijalankan. Arsip sementara dan image pemeriksaan dibersihkan. Backend distroless belum terhubung ke tahap ini. Tidak ada push registry atau deployment.

Status passed berarti pemeriksaan terkait lolos; blocked berarti gate menolak temuan; error berarti alat/config/layanan gagal. Tahap yang dilewati bukan hasil lolos. Laporan tetap diarsipkan ketika gagal.

## Hasil dan credentials

Buka Console Output dan Artifacts. Laporan berada di reports/pr, secrets, infra, audit, sast, build, image, dan stride. summary.json menyimpan hasil teknis; ringkasan teks/HTML tersedia pada modul terkait.

Gunakan Jenkins Credentials untuk secret. Credential `supabase-stride-database-url` hanya diikat pada tahap STRIDE; tidak diberikan ke build atau scanner. Jangan memasukkan secret ke parameter publik, VITE_*, build args, log, image, atau artifact. Lokal tetap memakai satu .env root yang ignored.

Jenkins masih didokumentasikan memakai SYSTEM dan baseline build terbatas. Pin pipeline membatasi kode yang dieksekusi; agent terpisah dengan hak terbatas tetap diperlukan. Required checks GitHub belum diklaim aktif.

## Pemeliharaan

Perubahan lokal tidak otomatis mengubah pipeline live yang dipin. Setelah review, commit/push, dan workspace bersih, admin dapat memperbarui pin:

```powershell
node scripts/jenkins/control.mjs activate-pr reservasi-pipeline <SHA-commit-disetujui>
node scripts/jenkins/control.mjs update-build-form reservasi-pipeline
```

Pencegahan secret lokal: `npm.cmd run ci:secrets:setup`, `npm.cmd run secrets:hooks`, dan `npm.cmd run ci:secrets`. Pemeriksaan history tersedia lewat `npm.cmd run ci:secrets:history`. Hook bukan pengganti enforcement server. Secret yang bocor harus dicabut/dirotasi.

Minimalisasi dan total scan: [RINGKASAN_SCAN.md](../3-1-container-image/RINGKASAN_SCAN.md). Status bukti: [RUBRIK_STATUS.md](../../RUBRIK_STATUS.md).

## Audit manifest dan build terpercaya

Override dependency datar dengan versi tepat didukung jika seluruh entri lockfile terkait cocok. Override bertingkat, alias, URL atau path lokal tetap ditolak. Manifest audit mempertahankan override yang telah divalidasi dan tidak menjalankan lifecycle script.

Baseline build mencakup src, public, server, scripts, migrations, konfigurasi root dan .grok/app-env.json. Perubahan pada plugin build atau helper server juga memerlukan review dan pembaruan pin. Build tidak menjalankan db:migrate dan tidak menerima credential database. Profil Vercel tetap menjadi default di luar build image CI.

Untuk memeriksa pipeline asli, gunakan job reservasi-pipeline dan Jenkinsfile.dev. Status job demo terpisah bukan bukti keberhasilan job ini. FAILURE dengan status blocked berarti gate menemukan masalah; status error berarti pemeriksaan tidak selesai. Periksa reports/pr/summary.json dan laporan tahap terkait.
