> Catatan lokasi: path implementasi dalam snapshot ini mengikuti struktur saat laporan dibuat. Lihat [migrasi struktur](1-1-application-design/MIGRASI_STRUKTUR_2026-12-14.md) untuk lokasi baru dan validasi terpisah.

# Serah terima pekerjaan — 14 Desember 2026

Tanggal dan zona waktu laporan: **14 Desember 2026, Asia/Jakarta**.
Pemeriksaan penutup laporan ini bersifat read-only; aplikasi tidak dijalankan.

**Lanjutan pada tanggal yang sama:** source firewall backend dan guard telah
dikembangkan, dependency HIGH/CRITICAL ditangani, serta build/scan diperbarui.
Baca [laporan lanjutan blocker](./3-3-network-cloud/LANJUTAN_BLOCKER_2026-12-14.md)
untuk status terbaru. Isi snapshot di bawah dipertahankan sebagai riwayat;
container aplikasi belum dijalankan pada lanjutan tersebut.

## 1. Ringkasan untuk chat baru

- Workspace: `D:\study\komputer\7.1. devsecops\tugas\app`.
- Stack: React, TypeScript, Vite, Express, Supabase Auth/PostgreSQL, Docker Compose.
- Branch saat diperiksa: `ilyas`; HEAD: `a5d6397` **ditambah working tree yang
  berubah dan file untracked**. Pekerjaan sesi ini belum di-commit/push.
- Acuan desain: [DESAIN_DAN_KETENTUAN.md](./3-3-network-cloud/DESAIN_DAN_KETENTUAN.md).
- Acuan status sebelumnya: [STATUS_DAN_RENCANA.md versi 1.3](./3-3-network-cloud/STATUS_DAN_RENCANA.md).
- **Tiga container aplikasi berstatus Created, belum berjalan.**
- **Backend Distroless belum lolos gate image karena tiga UNKNOWN pada libc6.**
- **Firewall egress backend belum diterapkan.**

Tujuan berikutnya adalah menyelesaikan penghalang scan dan desain firewall
backend, kemudian menguji runtime arsitektur tiga service. Jangan mengulang
network policy gateway/frontend dari nol.

## 2. Keinginan pengguna dan alur yang sudah disambungkan

Pengguna menginginkan login melalui Supabase, kemudian dashboard menggunakan
logic backend. Backend tetap membaca/menulis database yang berada di Supabase.
Pengguna memilih **Distroless hasil optimasi sebagai varian backend final lokal**.

```mermaid
flowchart LR
    Browser[React di browser] -->|login dan profil sesi| Auth[Supabase Auth / profil sesi]
    Browser -->|halaman dan API dengan Bearer token| Gateway[Gateway Nginx]
    Gateway -->|halaman dan asset TCP 8080| Frontend[Frontend Nginx]
    Gateway -->|API TCP 3000| Backend[Express pada Distroless]
    Backend -->|verifikasi token HTTPS| Auth
    Backend -->|SQL TLS dan RLS| Database[(PostgreSQL Supabase)]
```

Hasil implementasi pada kode:

- Frontend memakai `/api/dashboard`, `/api/rooms`, serta `/api/bookings` untuk
  data bisnis. Tidak ada fallback query ruangan/reservasi langsung ke Supabase.
- Auth dan profil sesi sendiri tetap melalui SDK Supabase pada browser.
- Client API mengambil access token sesi, mengirim Bearer token, menolak
  redirect, dan memeriksa respons JSON agar halaman HTML tidak dianggap sukses.
- Gateway meneruskan token pada `/api/`; permintaan halaman/asset mengikuti
  konfigurasi frontend. Batas GET/HEAD hanya berlaku pada rute statis.
- Backend memverifikasi token lewat Supabase Auth, lalu menjalankan transaksi
  dengan `SET LOCAL ROLE authenticated` dan identitas pengguna. RLS tetap aktif.
- Statistik dashboard dihitung backend, termasuk jumlah booking mendatang,
  pending, dan ruangan. Data mengikuti hak akses pengguna.
- Mahasiswa mengajukan reservasi pending. Admin menyetujui/menolak pending serta
  menambah/menghapus ruangan tanpa riwayat. Edit ruangan, membuat reservasi
  sebagai admin, dan mengubah keputusan yang sudah diproses tidak disediakan.
- Tes backend sekarang memakai skema **dan migrasi least privilege** lokal.

## 3. Image dan container saat serah terima

Pembersihan dilakukan pada **Images lokal Docker Desktop**. Docker Hub remote
tidak diubah. Istilah final di sini berarti varian yang dipilih, bukan jaminan
seluruh gate keamanan/runtime sudah selesai.

| Image tersimpan | ID singkat | Ukuran Docker | Isi/peran | Scan tersimpan |
|---|---|---|---|---|
| `reservasi-frontend:local` | `d12dcf0c32a0` | 31,5 MB | Nginx Alpine Slim, hasil build React, konfigurasi frontend/gateway, startup guard | Lolos; satu MEDIUM; 0 HIGH/CRITICAL/UNKNOWN |
| `reservasi-backend:local` | `b4107caf76d3` | 222 MB | Distroless Node.js, dependency produksi, kode API | **Blocked**; 3 UNKNOWN, 26 MEDIUM, 12 LOW; 0 HIGH/CRITICAL |
| `reservasi-network-policy-tools:local` | `7efdb3b27dc0` | 26,7 MB | Alpine dan nftables | Lolos; satu MEDIUM; 0 HIGH/CRITICAL/UNKNOWN |

Identitas lengkap:

```text
frontend: sha256:d12dcf0c32a0e96508e3c276d5f11a9c4420c659852ac58010439bbd9ce2e034
backend:  sha256:b4107caf76d3d6eefd2603805d93969747d68e7a401c86dd79774851f6c069c4
helper:   sha256:7efdb3b27dc01506f5935d883facfa7441d5cd4ddec65548801a9160b20e1933
```

| Container aplikasi | Image | Status terakhir |
|---|---|---|
| `library-booking-local-frontend-1` | `reservasi-frontend:local` | Created |
| `library-booking-local-gateway-1` | `reservasi-frontend:local` | Created |
| `library-booking-local-backend-1` | `reservasi-backend:local` | Created |

Helper tidak dipertahankan sebagai container layanan. Controller menjalankannya
sementara memakai `--rm`, `--network container:<ID>`, dan capability NET_ADMIN
untuk memasang/memeriksa rules pada namespace target. Trafik aplikasi tidak
melewati helper. Image helper tetap disimpan agar bisa dipakai lagi.

Frontend/backend dibangun ulang dari kode terbaru. Helper yang sama dipindai
ulang. File konfigurasi gateway dan `backend/app.mjs` disalin dari container
Created tanpa mengeksekusinya; hash cocok dengan file workspace.

Sembilan container uji lama dan 11 referensi image lama dihapus. Tidak ada
volume yang dihapus. Tiga container baru menggantikan topologi lama dan belum
dijalankan. Base image/varian eksperimen yang hilang dari daftar Images masih
mempunyai resepnya di repository bila perlu dibangun ulang.

## 4. Penghalang scan backend

Scan lokal mencatat tiga temuan berikut pada `libc6` versi `2.41-12+deb13u6`:

| Temuan | Severity scanner | FixedVersion dalam laporan |
|---|---|---|
| CVE-2026-146837 | UNKNOWN | Tidak tercantum |
| CVE-2026-146838 | UNKNOWN | Tidak tercantum |
| CVE-2026-148716 | UNKNOWN | Tidak tercantum |

Ini adalah isi laporan scanner lokal, bukan penilaian bahwa ketiganya tidak
berbahaya atau bahwa perbaikan mustahil tersedia. Telusuri advisory/sumber
vendor dan metadata scanner sebelum menentukan remediasi.

Gate di `scripts/shared/trivy.mjs` menolak HIGH, CRITICAL, **dan UNKNOWN**.
Tidak ada temuan yang diabaikan dan tidak ada penurunan gate pada sesi ini.
`npm.cmd run docker:up` masih dapat berhenti di scan backend. Jangan memakai
startup policy saja untuk menganggap gate tersebut sudah lulus.

## 5. Kondisi network policy dan firewall

- Compose lokal mempunyai jaringan `edge`, `frontend` internal, dan `backend`.
- Gateway bergabung ke ketiganya. Frontend hanya ke `frontend`; backend hanya
  ke `backend`. Jaringan backend mempunyai akses keluar normal.
- Policy JSON **versi 2** mencantumkan `managedServices: [gateway, frontend]`.
- Aturan nftables ditujukan hanya untuk namespace gateway/frontend. Gateway
  mendapat izin baru ke IP backend TCP 3000 yang ditemukan melalui inspect.
- Frontend tetap hanya menerima gateway TCP 8080, melakukan health check lokal,
  dan membalas koneksi sah. DNS runtime gateway/frontend tetap diblokir.
- Backend belum mempunyai rules default deny, pembatasan DNS, atau larangan
  koneksi ke Jenkins/host/LAN. Bridge terpisah tidak membuktikan pembatasan itu.
- Nginx masih memakai startup guard. Controller memasang rules, menulis
  upstream berdasarkan IP container, lalu melepaskan guard.
- Setelah restart Docker/container, policy perlu diterapkan ulang; belum ada
  reapply otomatis. Penanda lama tidak boleh dipakai untuk melewati guard.
- Windows Firewall, rules host/VM Docker, dan firewall cloud tidak diubah.
- Staging/produksi masih hanya frontend/gateway. Alur API penuh belum tersedia
  di sana; permintaan API gagal tanpa fallback langsung ke Data API.

**Tidak ada bukti rules aktif pada tiga container baru.** Container masih
Created. Bukti runtime 13 Desember merupakan topologi dua service versi 1.2.
File evidence lama, khususnya `.runtime/network-policy-local.json`, dapat stale
karena ID container, image, hash Compose, dan policy berubah.

## 6. Validasi yang sudah dilakukan

Angka berikut berasal dari eksekusi yang disebut, bukan pengulangan semua tes
pada saat menulis laporan ini.

| Pemeriksaan | Hasil dan cakupan |
|---|---|
| Build frontend Vite, lint, typecheck | Lulus pada perubahan integrasi API |
| Tes aplikasi | 61/61; termasuk 25 skenario SQL least privilege PGlite |
| Tes backend | 7/7; API HTTP lokal dan PGlite, tanpa Supabase live |
| Tes client/reservasi setelah perbaikan validasi | 18/18 dijalankan ulang |
| Validasi segmentation/hardening Compose | 57/57 |
| Tes network policy/hardening terkait setelah pemilihan Distroless | 47/47; tes konfigurasi/mutasi dan mock, bukan jaringan Docker nyata |
| Scan konfigurasi infrastruktur terakhir | 178 pemeriksaan, 0 temuan; mencakup Dockerfile frontend dan backend Distroless |
| Parser Compose dan sintaks PowerShell | Lulus |
| Build Docker frontend/backend | Lulus; kedua image baru tersedia |
| Scan image frontend/helper | Lulus pada cakupan gate yang diterapkan |
| Scan image backend | **Blocked** untuk UNKNOWN, walaupun 0 HIGH/CRITICAL |
| Pemeriksaan isi image | Hash konfigurasi gateway dan kode API cocok; container tidak dijalankan |
| Inventaris penutup | Tiga image terpilih dan tiga container Created terkonfirmasi lagi |

Suite CI sebelumnya menjalankan 123 tes: 122 lulus di sandbox; satu tes fixture
Semgrep gagal mengakses Windows Certificate Store (`CertOpenSystemStore`). Tes
Semgrep tersebut lulus saat dijalankan ulang di luar sandbox. Jangan mengklaim
ada satu eksekusi penuh suite 123/123 setelah seluruh perubahan terakhir.

Belum dilakukan pada arsitektur baru: startup tiga service, sintaks/route Nginx
di runtime Docker, login/reservasi browser, koneksi Supabase live, pengujian
firewall backend, atau build Jenkins live. Pengujian SQL lokal tidak menerapkan
migrasi ke database remote.

## 7. File implementasi utama

| Kebutuhan | File |
|---|---|
| Orkestrasi lokal | `docker-compose.yml` |
| Image frontend/gateway | `frontend/Dockerfile`, `frontend/Dockerfile.slim` |
| Image backend terpilih | `backend/Dockerfile.distroless` |
| Resep backend baseline yang tidak dipilih | `backend/Dockerfile` |
| Proxy API dan asset | `frontend/nginx-gateway.conf`, `frontend/nginx.conf` |
| Penahan startup | `frontend/start-policy.sh` |
| Spesifikasi policy | `security/3-3-network-cloud/network-policy.json` |
| Kontrak trusted dan validasi | `scripts/3-3-network-cloud/network-contract.mjs` |
| Renderer/pemasang nftables | `scripts/3-3-network-cloud/firewall/namespace.mjs` |
| Controller startup/policy | `scripts/3-3-network-cloud/network-policy.mjs` |
| Helper image | `scripts/3-3-network-cloud/firewall/Dockerfile` |
| Pemeriksa Compose/hardening | `scripts/3-3-network-cloud/policy.mjs`, `scripts/3-2-iac-hardening/policy.mjs` |
| Scan/gate dan build/start lokal | `scripts/shared/trivy.mjs`, `scripts/3-1-container-image/container.ps1` |
| Client API frontend | `src/lib/apiClient.ts`, `src/features/reservations/service.ts`, `index.ts` |
| Halaman yang dialihkan ke API | `src/pages/LibraryDashboardPage.tsx`, `src/pages/RoomsPage.tsx` |
| API dan startup PostgreSQL | `backend/app.mjs`, `backend/server.mjs` |
| Proxy Vite | `vite.config.ts` (`/api` ke `127.0.0.1:3001`) |

## 8. Bukti lokal dan prasyarat

- `reports/image-cleanup/summary.json`: inventaris akhir, identitas/hash arsip,
  hasil scan, jumlah penghapusan, serta penanda runtime/cloud tidak dijalankan.
- `reports/image-cleanup/inventory-before.json` dan `cleanup-plan.json`:
  inventaris awal yang disanitasi dan target pembersihan eksplisit.
- `reports/image/frontend-summary.json`, `backend-summary.json`,
  `helper-summary.json`: hasil scan masing-masing image.
- `reports/image/identity.json`, `backend-identity.json`, `helper-identity.json`:
  identitas image/arsip; pada pembersihan ini audit dependency terpisah tidak
  diklaim lulus (`dependencyAuditExitCode: null`).
- `reports/infra/summary.json`: scan konfigurasi terakhir.
- `.runtime/images/`: arsip ekspor. Arsip lama di folder ini bukan image aktif
  tambahan dalam Docker Desktop. Jangan mengimpor arsip lama tanpa cek identitas.

Folder `reports/` dan `.runtime/` diabaikan Git. Ringkasan penting sudah ditulis
di Markdown; bukti rinci perlu diarsipkan jika workspace dipindahkan/dibersihkan.

Gunakan `.env` lokal tanpa menyalin credential ke laporan. Backend membutuhkan
`DATABASE_URL`, `SUPABASE_URL`, dan `SUPABASE_ANON_KEY`. Build frontend memakai
variabel publik `VITE_SUPABASE_URL` dan `VITE_SUPABASE_ANON_KEY`.

Compose belum meneruskan `DB_SSL_CA_FILE` atau memasang CA khusus. File publik
`security/certificates/prod-ca-2021.crt` tersedia; beberapa container historis
memakainya sebagai bind read-only. Kebutuhan CA endpoint saat ini belum diuji.
Jika diperlukan, desain konfigurasi sertifikat read-only dengan validasi
hardening yang sesuai; jangan mematikan verifikasi TLS.

## 9. Urutan pekerjaan berikutnya

1. Baca `AGENTS.md`, dokumen desain, dan laporan ini; periksa snapshot Docker
   terbaru tanpa memulai aplikasi atau mengasumsikan gate sudah lulus.
2. Telusuri/remediasi tiga UNKNOWN libc6 pada backend Distroless, kemudian
   rebuild/scan dan catat identitas image pengganti. Pertahankan pilihan
   Distroless dan gate; jangan menghapus temuan hanya untuk mendapat hijau.
3. Rancang dan terapkan firewall backend untuk kebutuhan nyata Supabase Auth,
   PostgreSQL, DNS/CA, serta larangan Jenkins/host/LAN dan lintas lingkungan.
   Tentukan endpoint/port dari konfigurasi yang sah, bukan tebakan atau izin
   seluruh internet. Perluas kontrak, renderer, startup, dan pengujiannya.
4. Setelah gate serta prasyarat siap, jalankan alur startup resmi, terapkan
   policy untuk snapshot baru, dan buktikan koneksi sah/terlarang dengan kontrol
   positif. Uji kembali Jenkins aktual dan alur API/backend.
5. Uji browser login, dashboard, pengajuan, keputusan admin, dan kegagalan API
   menggunakan data uji yang sesuai; periksa audit/RLS serta koneksi TLS cloud.
6. Lanjutkan pin/job Jenkins live, firewall host/zona pengelolaan, reapply
   otomatis, serta staging/produksi sesuai kebutuhan. Load balancing dan
   Suricata/Snort belum dibuat; IPv6 routed belum mempunyai bukti baru.

Runner `test:segmentation:runtime` masih menyiapkan pasangan gateway/frontend
sementara. Kelulusan runner itu tidak membuktikan runtime backend tiga service.

## 10. Teks untuk disalin ke chat baru

```text
Lanjutkan proyek di D:\study\komputer\7.1. devsecops\tugas\app.
Baca AGENTS.md, docs/SERAH_TERIMA_2026-12-14.md,
docs/3-3-network-cloud/DESAIN_DAN_KETENTUAN.md, dan STATUS_DAN_RENCANA.md versi 1.3.
Login/profil sesi tetap Supabase; dashboard/ruangan/reservasi sekarang lewat
gateway /api ke Express, lalu PostgreSQL Supabase dengan RLS.
Backend final yang dipilih pengguna adalah Distroless; frontend/gateway Nginx Slim.
Docker Desktop sudah dibersihkan: tinggal tiga image, dan tiga container aplikasi
berstatus Created. Helper nftables hanya container sementara; image-nya disimpan.
Backend masih blocked oleh tiga UNKNOWN libc6, dan firewall egress backend belum
dibuat. Jangan melewati gate atau menganggap bukti runtime dua service versi 1.2
berlaku untuk topologi baru. Pertahankan working tree; belum ada commit/push.
Mulai dari pemeriksaan blocker scan dan desain firewall backend sebelum uji
runtime network/cloud arsitektur baru.
```

