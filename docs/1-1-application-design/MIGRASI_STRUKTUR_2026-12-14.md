# Migrasi struktur proyek — 14 Desember 2026

## Titik pemulihan

Keadaan sebelum migrasi disimpan pada commit lokal `eb142ea` di branch `ilyas`.
Commit mencakup perubahan tracked dan source baru yang sebelumnya untracked.
Scan secret index mencakup 199 file dengan nol temuan. Commit tidak di-push.

File privat `.env`, dependency terpasang, `.tools/`, `.runtime/`, dan `reports/`
diabaikan Git dan tidak termasuk titik pemulihan. Konfigurasi privat tetap di
lokasi semula. Hasil SAST sebelum migrasi juga disalin ke
`.runtime/structure-migration/sast-before/`. Pemulihan source dari commit perlu
mempertahankan hasil kerja setelahnya; jangan memakai reset atau clean massal.

## Struktur dan dependency

| Tanggung jawab | Lokasi sekarang |
|---|---|
| React, Vite, TypeScript, Tailwind/PostCSS, HTML | `apps/frontend/` |
| Nginx frontend dan gateway | `apps/frontend/nginx/` |
| Guard Nginx dan Dockerfile frontend | `apps/frontend/` |
| Express, koneksi PostgreSQL, guard Node | `apps/backend/src/` |
| Tes API dan konfigurasi backend | `apps/backend/test/` |
| Skema awal PostgreSQL untuk database baru | `database/supabase/baseline/` |
| Migrasi PostgreSQL | `database/supabase/migrations/` |
| Inspeksi SQL read-only | `database/supabase/inspection/` |
| Tes SQL | `database/supabase/tests/` |
| Arsip MySQL | `docs/archive/mysql/` |
| Otomatisasi dan tes tooling | `devsecops/scripts/` |
| Konfigurasi ESLint, Gitleaks, dan target SAST | `devsecops/config/` |
| Aturan deteksi, fixture, policy, CA publik | `devsecops/security/` |
| Compose lokal/staging/produksi | `devsecops/infra/compose/` |
| Monitoring dan alert | `devsecops/observability/` |

Tiga manifest memakai tiga lockfile independen. `apps/frontend/package.json`
memiliki dependency browser dan alat build frontend. `apps/backend/package.json`
memiliki dependency API dan tes backend. Manifest root memiliki tooling bersama,
termasuk ESLint, parser YAML, PGlite, dan pg untuk program pemeriksaan database.
Tidak digunakan npm workspaces. Dependency runtime dipertahankan. Frontend
menambahkan `@types/node` untuk Node 24 sebagai dependency development agar
konfigurasi Vite juga dapat diperiksa TypeScript; tipe tersebut membawa
`undici-types`. Perintah typecheck mencakup aplikasi dan konfigurasi Vite.

Dari root jalankan `npm.cmd run setup` untuk memasang ketiganya. Perintah `dev`,
`build`, `typecheck`, dan `preview` root meneruskan pekerjaan ke frontend.
`npm.cmd run test:backend` menjalankan tes backend. Output Vite berada di
`apps/frontend/dist/`. Vite tetap membaca konfigurasi publik dari `.env` root.
Backend development tetap membaca `.env` root; credential tidak disalin ke image.

Dockerfile frontend memakai build context root dan menyalin input frontend
secara eksplisit. Compose memperbarui context relatif terhadap folder barunya.
Distroless backend tetap memakai context `apps/backend`, dengan command
`src/start-policy.mjs`. UID, read-only, capabilities, TLS, dan kontrak firewall
dipertahankan. Helper firewall tetap container sementara.

`Jenkinsfile.dev` tetap titik pengembangan pipeline. Instalasi alat, baseline
input build PR, kemasan image tepercaya, path CA, dan publikasi laporan mengikuti
lokasi baru. `Jenkinsfile` tetap template historis yang belum menjadi pipeline
resmi; pembaruan path tidak mengaktifkan job atau menjadikan template tersebut
bukti gate keamanan. Job/pin Jenkins live tidak diperbarui oleh migrasi ini.

## Cakupan pemeriksaan

Target JS/TS ditentukan oleh `devsecops/config/sast-targets.mjs` dari scanner
tepercaya. Lima kelompok wajib adalah frontend, backend, DevSecOps, tes, dan
konfigurasi. Satu file masuk satu kelompok; kelompok wajib kosong menghasilkan
error. Kecocokan inventaris target dengan hasil ESLint/Semgrep diperiksa.
Aturan khusus browser mengikuti `apps/frontend/src/**` dan fixture detektornya
menguji lokasi baru, termasuk snapshot di bawah checkout Git.

`reports/sast/groups.json` menyimpan status kelompok. `inventory.json` memuat
target, file yang diperiksa, file yang dikecualikan beserta alasan, aturan
pengecualian output/dependency/cache, serta file yang gagal diperiksa. Format
selain JS/TS tidak otomatis tercakup SAST ini. Tes detektor tetap memeriksa
fixture sengaja rentan di luar scan source biasa.

Audit dependency lokal dan gabungan PR mencakup ketiga manifest. Audit PR hanya
membaca manifest/lockfile; tidak memasang paket atau menjalankan skrip kandidat.
Satu kelompok blocked/error menggagalkan gate gabungan. Gate image tetap menolak
HIGH, CRITICAL, dan UNKNOWN.

## Validasi lokal

| Pemeriksaan | Hasil | Batas bukti |
|---|---|---|
| Instalasi tiga manifest/lockfile | Lulus | Dependency lokal; bukan deployment |
| Build Vite, typecheck, lint | Lulus | Source lokal |
| Tes aplikasi | 61/61 | Client dan SQL PGlite; bukan browser/cloud |
| Tes backend | 12/12 | HTTP/PGlite dan konfigurasi TLS lokal |
| Tes tooling | 135/135 | Unit, mutasi, mock, dan fixture scanner; bukan Jenkins live |
| Tes integrasi Gitleaks | 1/1 | Fixture sintetis, bukan credential asli |
| Pemeriksaan network policy | 67/67 | Konfigurasi statis; bukan rules runtime |
| Scan infrastruktur | 186 pemeriksaan, nol temuan | Dockerfile/Compose/kontrak |
| SAST setelah pemindahan | Blocked, 122 file, 10 temuan | Sama dengan 10 temuan awal setelah penyesuaian path |

SAST menempatkan satu temuan pada guard backend dan sembilan pada DevSecOps.
Frontend, tes, dan konfigurasi tidak mempunyai temuan pada aturan terpilih.
Pemindahan struktur tidak meremediasi temuan tersebut. Hasil ini tidak berarti
aplikasi bebas kerentanan; cakupan aturan tetap sebagian.

Perbandingan inventaris membuktikan seluruh 121 target lama tetap diperiksa di
lokasi baru. Tambahan satu target adalah konfigurasi target SAST. Perbandingan
aturan dan lokasi temuan setelah pemetaan path menunjukkan 10 temuan awal
tetap terdeteksi. Dependency runtime frontend/backend dan isi seluruh file SQL
juga dibandingkan dengan checkpoint dan tetap sama. Pemeriksaan import,
tautan Markdown, dan 205 input snapshot Jenkins tidak menemukan path hilang.

Build image frontend/backend dari Compose baru lulus dengan tag terpisah
`reservasi-frontend:structure-check` dan `reservasi-backend:structure-check`.
Scan frontend lulus dengan satu MEDIUM. Backend tetap blocked: tiga UNKNOWN,
26 MEDIUM, 12 LOW, dan nol HIGH/CRITICAL. UID dan command image sesuai rancangan,
termasuk `src/start-policy.mjs` pada Distroless. Identitas dan hash arsip hasil
pemeriksaan berada di `reports/structure-migration/images.json`.

Audit npm ketiga manifest lulus batas HIGH/CRITICAL. Frontend masih mempunyai
tiga moderate; tooling root tujuh moderate dan dua low; backend nol temuan.
Ini adalah hasil audit dependency, terpisah dari gate image dan SAST yang blocked.

Container aplikasi tetap Created saat inspeksi read-only, dan belum dijalankan.
Tag aplikasi terpilih tidak diganti dengan tag pemeriksaan. Tidak ada migrasi
SQL remote, perubahan cloud, aktivasi Jenkins, atau push.

Pada penataan lanjutan, folder dependency backend lama (`backend/`), output
build root (`dist/`), dan direktori kosong peninggalan Semgrep (`security/`)
dipindahkan ke `.runtime/structure-migration/legacy-root/`. Lokasi ini diabaikan
Git dan menyimpan salinan yang dapat dipulihkan. Source backend aktif berada di
`apps/backend/` dan output build frontend berada di `apps/frontend/dist/`.

## Bukti dan laporan lama

Ringkasan hasil baru disimpan di `reports/structure-migration/`; log pemeriksaan
lokal berada di `.runtime/structure-migration/`. Kedua folder diabaikan Git.
Laporan bertanggal sebelumnya tetap menjadi riwayat dengan catatan perubahan
lokasi; identitas image, hasil scan, dan bukti runtime historis tidak diubah
menjadi bukti runtime baru. Blocker Distroless serta firewall backend tetap
harus diselesaikan dan dibuktikan melalui pekerjaan terpisah.
