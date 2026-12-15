# Pemeriksaan tahap network — 14 Desember 2026

Zona waktu: Asia/Jakarta. Kesimpulan: **tahap network aplikasi terbaru belum selesai**.

Pemeriksaan mencakup source, policy, Compose, dokumen desain/serah terima,
inventaris Docker, tes konfigurasi/mutasi, scan infrastruktur, dan scan ulang
image hasil migrasi struktur. Container aplikasi tidak dimulai; firewall,
credential, database remote, dan Jenkins live tidak diubah.

## Hasil pemeriksaan yang dijalankan

| Pemeriksaan | Hasil | Batas bukti |
|---|---|---|
| `ci:segmentation` | 60/60 lulus | Konfigurasi tiga lingkungan. |
| `ci:network-policy` | 67/67 lulus | Kontrak policy dan startup, bukan rules aktif. |
| `test:segmentation` | 52/52 lulus | Unit, mutasi, dan mock; mencakup source firewall backend. |
| `ci:infra` | 186 pemeriksaan, 0 temuan | Dockerfile/Compose/policy proyek. |
| Image frontend `structure-check` | Lolos; 1 MEDIUM | 0 HIGH/CRITICAL/UNKNOWN. |
| Image backend `structure-check` | Blocked; 3 UNKNOWN, 26 MEDIUM, 12 LOW | 0 HIGH/CRITICAL tidak cukup untuk meloloskan gate. |
| Image helper `local` | Lolos; 1 MEDIUM | 0 HIGH/CRITICAL/UNKNOWN. |
| Container aplikasi aktual | Ketiganya Created | Tidak ada bukti runtime aplikasi terbaru aktif. |

Image yang dipindai ulang: frontend `2786f0705e73`, backend `e2fc937957a0`,
dan helper `7efdb3b27dc0`. Dua tag `structure-check` adalah hasil build setelah
migrasi struktur, bukan image yang sedang digunakan container Created.
Container Created masih menunjuk frontend/gateway `d12dcf0c32a0` dan backend
`b4107caf76d3`. Tag `local` frontend/backend juga berbeda dari build pemeriksaan.

Tiga temuan pemblokir backend pada libc6 `2.41-12+deb13u6` adalah
`CVE-2026-146837`, `CVE-2026-146838`, dan `CVE-2026-148716`.
Scanner memberi severity UNKNOWN dan tidak mencantumkan fixed version.
Ini hasil scanner, bukan pernyataan bahwa temuan aman atau perbaikan vendor
mustahil tersedia. Gate HIGH/CRITICAL/UNKNOWN dipertahankan.

## Status kontrol network

| Kontrol | Status |
|---|---|
| Least privilege container | Konfigurasi tersedia dan lolos pemeriksaan; backend Distroless memakai 65532:65532. |
| Segmentation | Topologi lokal edge/frontend/backend tersedia dan lolos pemeriksaan statis. |
| Network policy | Source versi 3 mencakup gateway, frontend, dan backend. |
| Firewall backend | Renderer default drop, pin IP/port Supabase, dan guard tersedia; belum diterapkan/dibuktikan pada aplikasi. |
| Koneksi Auth/SQL yang sah | Belum diuji dari runtime backend terbaru, termasuk TLS/CA. |
| Pemblokiran Jenkins/host/LAN | Belum dibuktikan kembali pada arsitektur tiga service. |
| Restart/reapply | Guard tersedia; runtime baru belum diuji dan reapply otomatis belum tersedia. |
| Staging/produksi | Masih topologi dua service; belum setara dengan alur API lokal. |
| Jenkins live/firewall host/cloud | Belum selesai; pemeriksaan ini tidak mengaktifkan atau mengubahnya. |

Runner `test:segmentation:runtime` masih membuat pasangan gateway/frontend.
Hasil 192/192 dari topologi lama tidak membuktikan firewall backend atau alur
browser → gateway → Express → Supabase pada aplikasi sekarang.

## Urutan penyelesaian

1. Selesaikan penghalang image backend dengan remediasi yang ditinjau, lalu
   rebuild/scan tanpa menurunkan gate atau mengganti pilihan Distroless sembarangan.
2. Lengkapi runner runtime tiga service dan prasyarat endpoint/CA yang benar.
3. Setelah gate lulus, buat ulang container memakai image dan policy yang sama
   dengan yang diuji. Buktikan koneksi yang diizinkan serta penolakan DNS,
   Jenkins/host/LAN/lintas lingkungan dengan kontrol positif.
4. Uji restart/reapply, API, dan browser login/dashboard/reservasi; pisahkan
   bukti lokal, cloud, dan Jenkins live.
5. Lanjutkan aktivasi gate Jenkins live dan lapisan firewall host sesuai otorisasi.
   Load balancing dan Suricata/Snort tetap pekerjaan pengayaan tersendiri.

Bukti scan baru: `reports/network-review-2026-12-14/image-summary.json` dan
subfolder `frontend/`, `backend/`, `helper/`. Hasil konfigurasi network terbaru
ada di `reports/network-cloud/summary.json`; scan konfigurasi di
`reports/infra/summary.json`. Folder reports tidak dilacak Git.
