# Status DevSecOps

Ringkasan gabungan laporan CI/DAST, audit legacy, checklist demo, dan status rubrik. Angka historis tidak dianggap hasil pengujian terbaru.

Pembaruan 14 Desember 2026: backend Express masuk ke Compose lokal dan alur
dashboard/ruangan/reservasi melalui gateway `/api`; login/profil sesi tetap
Supabase. Build, lint, typecheck, 61 tes aplikasi, 7 tes API/PGlite, serta 57
pemeriksaan konfigurasi lulus. Gate startup lokal kini memindai kedua image.
Image backend aktif memakai `apps/backend/Dockerfile.distroless` yang dipin digest
sesuai pilihan pengguna; hasil distroless historis di bawah bukan scan build baru. Docker/cloud belum diuji;
firewall egress backend belum dibuat. Detail di [rencana versi 1.3](./docs/3-3-network-cloud/STATUS_DAN_RENCANA.md).

Pembersihan Docker Desktop berikutnya menyisakan tiga image terpilih: frontend
31,5 MB, backend Distroless 222 MB, dan helper nftables 26,7 MB. Frontend/helper
lolos scan; backend memiliki 0 HIGH/CRITICAL tetapi gate tetap **blocked** untuk
tiga temuan UNKNOWN libc6. Konfigurasi infra 178 pemeriksaan/0 temuan, dan
47 tes policy terkait lulus. Tiga container baru berstatus Created, belum
menjadi bukti runtime. Inventaris serta scan ada di `reports/image-cleanup/`.

| Bagian | Bukti/status | Batas berikutnya |
|---|---|---|
| Arsitektur dan threat model | ARCHITECTURE.md dan STRIDE_MATRIX.md | Verifikasi kontrol cloud dan format penilaian |
| Secret, SCA, SAST | Gate dan artifact tersedia; SAST OWASP parsial | Required checks GitHub belum diklaim aktif |
| Image frontend | Slim 29,9 MB; 3 HIGH, 0 CRITICAL pada scan tersimpan | Masih diblokir; login/reservasi kandidat belum dikonfirmasi |
| Image backend | Distroless 222 MB; 0 HIGH/CRITICAL pada scan tersimpan | Belum terhubung ke scan Jenkins; scan bukan jaminan bebas kerentanan |
| Health kandidat | Frontend HTTP 200; backend HTTP 200 dan healthy menurut pengujian sebelumnya | Tidak membuktikan seluruh fungsi aplikasi |
| Database | 14 skenario SQL lolos manual pada project tes terpisah dengan rollback | Bukan bukti project utama sama; CI tidak menerapkan migrasi |
| DAST | Baseline pasif pernah diuji pada snapshot lokal | Tidak ada DAST pada alur PR sekarang; bukan authenticated/API scan |
| Operasi | Collector, health probe, SOP dan drill rollback lokal | Belum SIEM eksternal/notifikasi operator/produksi |
| Network policy | Daftar izin dan nftables per namespace diterapkan lokal; akses container ke Jenkins serta DNS runtime diblokir; startup menunggu policy | [Status dan bukti](./docs/3-3-network-cloud/STATUS_DAN_RENCANA.md#10-implementasi-network-policy-versi-12); aktivasi job Jenkins live, firewall host, cloud, dan uji browser remote masih terpisah |
| Paper | PAPER_DRAFT.md tersedia | Belum final atau bukti pengumpulan |

## Bukti historis penting

- Jenkins arsip reservasi-local-proof #1 dan #2: FAILURE yang diharapkan untuk secret dan SAST sintetis; tahap berikut dilewati.
- reservasi-local-dast #3: SUCCESS, 115,013 detik pada snapshot lokal; 34 tes modul, 7 auth, 1 integrasi Gitleaks dilaporkan lolos.
- reservasi-local-ops #2: SUCCESS, 86,540 detik pada snapshot lokal; 38 tes CI/ops, 7 auth, 1 integrasi Gitleaks dilaporkan lolos.
- Konfigurasi infrastruktur historis: baseline 25 temuan/57 kontrol; setelah hardening 0/62 kontrol. Lingkup kontrol bertambah sehingga perbandingan tidak identik.
- Perubahan integrasi Slim pada sesi ini: 5 tes helper image/infra lulus. Docker dan build Jenkins tidak dijalankan pada sesi tersebut.

Bukti Jenkins historis berada di folder arsip-reservasi pada controller lokal dan belum diverifikasi ulang saat kurasi. Simpan nomor build, commit/snapshot, Console dan Artifacts untuk demo. Bedakan hasil lokal, hasil Jenkins, dan rencana.

Total scan container disimpan di [RINGKASAN_SCAN.md](./docs/3-1-container-image/RINGKASAN_SCAN.md). Panduan CI ada di [CI_DEVELOPMENT.md](./docs/4-1-quality-gates/CI_DEVELOPMENT.md); prosedur operasi ada di [OPERATIONS.md](./docs/5-3-incident-response/OPERATIONS.md).
