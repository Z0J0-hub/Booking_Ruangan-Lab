# Reservasi Ruangan

React, TypeScript, Vite, dan Supabase Auth/PostgreSQL. Frontend masih mengakses Supabase langsung. Backend Express/PostgreSQL tersedia tetapi belum menjadi jalur reservasi frontend.

## Menjalankan lokal

Prasyarat Node.js 24 dan npm. Jalankan `npm.cmd ci`. Gunakan satu `.env` di root; jika belum ada, salin `.env.example` dan isi konfigurasi lokal. Jangan menimpa konfigurasi yang sudah bekerja.

Jalankan `npm.cmd run supabase:check`, lalu `npm.cmd run dev`. Alamat mengikuti output Vite. Variabel VITE_* hanya boleh berisi konfigurasi publik, bukan service-role key, password, atau secret database.

## Validasi

- `npm.cmd run lint` dan `npm.cmd run typecheck`: kualitas kode.
- `npm.cmd run test:app`: auth, reservasi, validasi, dan SQL lokal.
- `npm.cmd run test:ci`: modul pipeline.
- `npm.cmd run build`: build frontend.

Tes lokal tidak membuktikan login, RLS, dan database remote sudah benar. CI tidak menerapkan migrasi otomatis.

## Dokumentasi utama

| Dokumen | Isi |
|---|---|
| [CI_DEVELOPMENT.md](./docs/4-1-quality-gates/CI_DEVELOPMENT.md) | Alur Jenkins, parameter, gate, credentials, dan artifact |
| [RINGKASAN_SCAN.md](./docs/3-1-container-image/RINGKASAN_SCAN.md) | Total scan image dan hasil minimalisasi |
| [RUBRIK_STATUS.md](./RUBRIK_STATUS.md) | Status pekerjaan dan bukti pengujian ringkas |
| [ARCHITECTURE.md](./docs/1-1-application-design/ARCHITECTURE.md) | Arsitektur dan batas kepercayaan |
| [STRIDE_MATRIX.md](./docs/1-2-threat-modeling/STRIDE_MATRIX.md) | Ancaman, mitigasi, dan batas verifikasi |
| [OPERATIONS.md](./docs/5-3-incident-response/OPERATIONS.md) | Operasi lokal, monitoring, rollback, dan SOP |
| [backend/README.md](./backend/README.md) | Konfigurasi dan endpoint Express/PostgreSQL |
| [supabase/README.md](./supabase/README.md) | Setup dan migrasi database |
| [supabase/STRIDE_TESTS.md](./supabase/STRIDE_TESTS.md) | Pengujian RLS dengan rollback |
| [src/features/auth/README.md](./src/features/auth/README.md) | Struktur modul auth |
| [PAPER_DRAFT.md](./docs/6-3-paper/PAPER_DRAFT.md) | Bahan paper historis, belum final |

Pengembangan pipeline hanya di `Jenkinsfile.dev`. `Jenkinsfile` masih template lama dan menjadi tujuan pemindahan setelah pengembangan teruji.

## Peta folder sesuai rubrik

Nomor folder mengikuti bagian dan poin rubrik, misalnya `3-1` berarti bagian 3, poin 1. Folder menunjukkan letak implementasi, bukan tanda bahwa seluruh kriteria sudah terpenuhi.

| Poin | Aspek | Lokasi |
|---|---|---|
| 1.1 | Application design | `docs/1-1-application-design/` |
| 1.2 | Threat modeling | `docs/1-2-threat-modeling/`, `scripts/1-2-threat-modeling/` |
| 2.1 | SAST | `scripts/2-1-sast/`, `security/2-1-sast/` |
| 2.2 | SCA | `scripts/2-2-sca/` |
| 2.3 | Secrets management dan detection | `scripts/2-3-secrets/`; penyimpanan Jenkins: `scripts/jenkins/credentials.mjs` |
| 3.1 | Container image scanning | `scripts/3-1-container-image/`, `docs/3-1-container-image/`; Dockerfile di `frontend/` dan `backend/` |
| 3.2 | IaC security dan hardening | `scripts/3-2-iac-hardening/`; scanner bersama di `scripts/shared/trivy.mjs`; Compose di root |
| 3.3 | Network dan cloud security | `scripts/3-3-network-cloud/`: policy jaringan dan inventory SQL read-only; kontrol Compose di root dan RLS di `supabase/`; cloud live belum diverifikasi |
| 4.1 | Quality gates dan fail-fast | `scripts/4-1-quality-gates/`, `docs/4-1-quality-gates/`, `Jenkinsfile.dev` |
| 4.2 | DAST | `scripts/4-2-dast/`; tersedia terpisah, tidak aktif pada alur PR |
| 4.3 | Pipeline efficiency | Cache/timeout di helper pipeline; belum ada modul benchmark khusus |
| 5.1 | Centralized logging dan SIEM | `scripts/5-1-logging/`; collector lokal, belum SIEM eksternal |
| 5.2 | Monitoring dan alerting | `scripts/5-2-monitoring/`, `observability/5-2-monitoring/` |
| 5.3 | Incident response dan rollback | `scripts/5-3-incident-response/`, `docs/5-3-incident-response/` |
| 6.1 | Dokumen perancangan | Menggunakan dokumen bagian 1; bukti pengumpulan LMS belum disimpan |
| 6.2 | Demo aplikasi | Bukti ringkas di `RUBRIK_STATUS.md`; belum ada berkas presentasi |
| 6.3 | Paper publikasi | `docs/6-3-paper/`; masih draf |

`scripts/pr/` mengatur pengambilan PR, build, dan penggabungan hasil. `scripts/jenkins/` mengelola integrasi Jenkins. `scripts/shared/` berisi Trivy yang dipakai poin 3.1 dan 3.2. `scripts/supabase/` menangani validasi konfigurasi aplikasi. Laporan otomatis tetap di `reports/` agar artifact Jenkins konsisten; file sementara dan cache tetap di `.runtime/` dan `.tools/`.
