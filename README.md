# Reservasi Ruangan

React, TypeScript, Vite, Express, dan Supabase Auth/PostgreSQL. Login dan profil sesi menggunakan Supabase; data dashboard, ruangan, dan reservasi melewati API Express, yang membaca/menulis PostgreSQL Supabase dengan identitas pengguna dan RLS.

## Menjalankan lokal

Prasyarat Node.js 24 dan npm. Jalankan `npm.cmd run setup` untuk memasang dependency root, frontend, dan backend dari tiga lockfile. Gunakan satu `.env` di root; jika belum ada, salin `.env.example` dan isi konfigurasi lokal. Jangan menimpa konfigurasi yang sudah bekerja.

Jalankan `npm.cmd run supabase:check`. Untuk pengembangan tanpa Docker, jalankan API dengan `npm.cmd --prefix apps/backend start` dan `PORT=3001` pada environment proses API, lalu `npm.cmd run dev` pada terminal lain. Vite meneruskan `/api` ke `127.0.0.1:3001`. Variabel VITE_* hanya boleh berisi konfigurasi publik, bukan service-role key, password, atau secret database.

## Validasi

Pemetaan aturan dan tes kedua scanner ke OWASP Top 10:2025 dijelaskan dalam
[panduan SAST](docs/2-1-sast/PEMETAAN_OWASP_2025.md).
Jalankan `npm.cmd run test:sast` untuk menguji alat dengan contoh sintetis,
dan `npm.cmd run ci:sast` untuk memindai source proyek.

[Uji kategori dan lima target severity](docs/2-1-sast/UJI_SEVERITY_DAN_BUKTI_SAST.md)
menyediakan 135 file contoh dan laporan permanen. Gunakan
`npm.cmd run test:sast:matrix:plan` untuk melihat rencana tanpa scan, dan
`npm.cmd run test:sast:matrix` untuk menjalankan kedua scanner pada contoh.

- `npm.cmd run lint` dan `npm.cmd run typecheck`: kualitas kode.
- `npm.cmd run test:app`: auth, reservasi, validasi, dan SQL lokal.
- `npm.cmd run test:ci`: modul pipeline.
- `npm.cmd run build`: build frontend.
- `npm.cmd run ci:network-policy`: validasi daftar izin jaringan dan startup yang menunggu policy.

Container sekarang menunggu network policy sebelum menjalankan Nginx. Untuk build, scan, dan menjalankan lokal gunakan `npm.cmd run docker:up`. Setelah image yang benar tersedia, `npm.cmd run network:policy:setup` menyiapkan helper dan `npm.cmd run network:policy:up` menerapkan ulang policy lokal; `npm.cmd run network:policy:verify` memeriksa aturan aktif dan isolasi Jenkins. Setelah restart Docker/container, jalankan kembali `network:policy:up`; `docker compose up` saja tidak melepaskan startup guard. Detail ada di [status network security](./docs/3-3-network-cloud/STATUS_DAN_RENCANA.md#10-implementasi-network-policy-versi-12).

`devsecops/infra/compose/docker-compose.yml` menyediakan tiga service lokal: gateway, frontend, dan backend. Gateway meneruskan halaman/asset ke frontend dan `/api/` ke backend, termasuk Bearer token Supabase. Isi `DATABASE_URL`, `SUPABASE_URL`, dan `SUPABASE_ANON_KEY` di `.env` sebelum startup. `npm.cmd run docker:up` membangun dan memindai image frontend serta backend, lalu controller menjalankan ketiga service dan memasang policy pada namespace yang dikelola setelah gate lulus. Alamat aplikasi tetap `http://localhost:8081`; health API melalui `/api/health`. Backend juga tersedia pada loopback `http://localhost:3001` untuk pengembangan.

Backend memakai `apps/backend/Dockerfile.distroless` dengan base image yang dipin digest dan user `65532:65532`. Bridge `backend` dibagikan hanya dengan gateway; root filesystem read-only, capabilities dihapus, serta resource/log dibatasi. Policy gateway mengizinkan hanya frontend TCP `8080` dan IP backend TCP `3000` bila backend tersedia. Source policy backend sudah menyediakan pembatasan endpoint Supabase, tetapi belum dibuktikan pada runtime aplikasi; klaim isolasi Jenkins/host/LAN belum mencakup backend. Staging/produksi belum menyediakan API; `/api` gagal tanpa backend dan tidak kembali ke Data API langsung. Rincian dan batas cakupan ada di [apps/backend/README.md](./apps/backend/README.md#docker).

Tes lokal tidak membuktikan login, RLS, dan database remote sudah benar. CI tidak menerapkan migrasi otomatis.

## Dokumentasi utama

[Laporan migrasi struktur](docs/1-1-application-design/MIGRASI_STRUKTUR_2026-12-14.md)
menjelaskan pembagian folder, tiga manifest/lockfile, titik pemulihan Git,
cakupan SAST, dan hasil validasi. Source aplikasi berada di `apps/`, source
database di `database/`, dan tooling di `devsecops/`.

| Dokumen | Isi |
|---|---|
| [SERAH_TERIMA_2026-12-14.md](./docs/SERAH_TERIMA_2026-12-14.md) | Laporan untuk chat berikutnya: keputusan pengguna, image/container terakhir, blocker, bukti, dan urutan lanjutan |
| [DESAIN_DAN_KETENTUAN.md](./docs/3-3-network-cloud/DESAIN_DAN_KETENTUAN.md) | Desain frontend/gateway/backend/helper, prasyarat, batas firewall, gate, TLS, dan ketentuan implementasi |
| [AGENTS.md](./AGENTS.md) | Urutan baca dan panduan kerja agen agar keputusan serta perubahan lokal terjaga |
| [CI_DEVELOPMENT.md](./docs/4-1-quality-gates/CI_DEVELOPMENT.md) | Alur Jenkins, parameter, gate, credentials, dan artifact |
| [RINGKASAN_SCAN.md](./docs/3-1-container-image/RINGKASAN_SCAN.md) | Total scan image dan hasil minimalisasi |
| [RUBRIK_STATUS.md](./RUBRIK_STATUS.md) | Status pekerjaan dan bukti pengujian ringkas |
| [STATUS_DAN_RENCANA.md](./docs/3-3-network-cloud/STATUS_DAN_RENCANA.md) | Status least privilege/segmentation dan acuan lanjutan network policy, firewall, serta pengayaan jaringan |
| [ARCHITECTURE.md](./docs/1-1-application-design/ARCHITECTURE.md) | Arsitektur dan batas kepercayaan |
| [STRIDE_MATRIX.md](./docs/1-2-threat-modeling/STRIDE_MATRIX.md) | Ancaman, mitigasi, dan batas verifikasi |
| [OPERATIONS.md](./docs/5-3-incident-response/OPERATIONS.md) | Operasi lokal, monitoring, rollback, dan SOP |
| [apps/backend/README.md](./apps/backend/README.md) | Konfigurasi dan endpoint Express/PostgreSQL |
| [database/supabase/README.md](./database/supabase/README.md) | Setup dan migrasi database |
| [database/supabase/STRIDE_TESTS.md](./database/supabase/STRIDE_TESTS.md) | Pengujian RLS dengan rollback |
| [apps/frontend/src/features/auth/README.md](./apps/frontend/src/features/auth/README.md) | Struktur modul auth |
| [PAPER_DRAFT.md](./docs/6-3-paper/PAPER_DRAFT.md) | Bahan paper historis, belum final |

Pengembangan pipeline hanya di `Jenkinsfile.dev`. `Jenkinsfile` masih template lama dan menjadi tujuan pemindahan setelah pengembangan teruji.

## Peta folder sesuai rubrik

Nomor folder mengikuti bagian dan poin rubrik, misalnya `3-1` berarti bagian 3, poin 1. Folder menunjukkan letak implementasi, bukan tanda bahwa seluruh kriteria sudah terpenuhi.

| Poin | Aspek | Lokasi |
|---|---|---|
| 1.1 | Application design | `docs/1-1-application-design/` |
| 1.2 | Threat modeling | `docs/1-2-threat-modeling/`, `devsecops/scripts/1-2-threat-modeling/` |
| 2.1 | SAST | `devsecops/scripts/2-1-sast/`, `devsecops/security/2-1-sast/` |
| 2.2 | SCA | `devsecops/scripts/2-2-sca/` |
| 2.3 | Secrets management dan detection | `devsecops/scripts/2-3-secrets/`; penyimpanan Jenkins: `devsecops/scripts/jenkins/credentials.mjs` |
| 3.1 | Container image scanning | `devsecops/scripts/3-1-container-image/`, `docs/3-1-container-image/`; Dockerfile di `apps/frontend/` dan `apps/backend/` |
| 3.2 | IaC security dan hardening | `devsecops/scripts/3-2-iac-hardening/`; scanner bersama di `devsecops/scripts/shared/trivy.mjs`; Compose di `devsecops/infra/compose/` |
| 3.3 | Network dan cloud security | `devsecops/scripts/3-3-network-cloud/`: policy jaringan dan inventory SQL read-only; kontrol Compose di `devsecops/infra/compose/` dan RLS di `database/supabase/`; cloud live belum diverifikasi |
| 4.1 | Quality gates dan fail-fast | `devsecops/scripts/4-1-quality-gates/`, `docs/4-1-quality-gates/`, `Jenkinsfile.dev` |
| 4.2 | DAST | `devsecops/scripts/4-2-dast/`; tersedia terpisah, tidak aktif pada alur PR |
| 4.3 | Pipeline efficiency | Cache/timeout di helper pipeline; belum ada modul benchmark khusus |
| 5.1 | Centralized logging dan SIEM | `devsecops/scripts/5-1-logging/`; collector lokal, belum SIEM eksternal |
| 5.2 | Monitoring dan alerting | `devsecops/scripts/5-2-monitoring/`, `devsecops/observability/5-2-monitoring/` |
| 5.3 | Incident response dan rollback | `devsecops/scripts/5-3-incident-response/`, `docs/5-3-incident-response/` |
| 6.1 | Dokumen perancangan | Menggunakan dokumen bagian 1; bukti pengumpulan LMS belum disimpan |
| 6.2 | Demo aplikasi | Bukti ringkas di `RUBRIK_STATUS.md`; belum ada berkas presentasi |
| 6.3 | Paper publikasi | `docs/6-3-paper/`; masih draf |

`devsecops/scripts/pr/` mengatur pengambilan PR, build, dan penggabungan hasil. `devsecops/scripts/jenkins/` mengelola integrasi Jenkins. `devsecops/scripts/shared/` berisi Trivy yang dipakai poin 3.1 dan 3.2. `devsecops/scripts/supabase/` menangani validasi konfigurasi aplikasi. Laporan otomatis tetap di `reports/` agar artifact Jenkins konsisten; file sementara dan cache tetap di `.runtime/` dan `.tools/`.
