> Catatan lokasi: path implementasi dalam snapshot ini mengikuti struktur saat laporan dibuat. Lihat [migrasi struktur](../1-1-application-design/MIGRASI_STRUKTUR_2026-12-14.md) untuk lokasi baru dan validasi terpisah.

# Lanjutan blocker — 14 Desember 2026

Zona waktu: **Asia/Jakarta**. Ini melanjutkan
[snapshot serah terima](../SERAH_TERIMA_2026-12-14.md). Perubahan belum di-commit
atau push. Login tetap Supabase dari browser; data bisnis tetap melalui
gateway dan Express ke PostgreSQL Supabase. Varian backend tetap Distroless.

**Gate keseluruhan masih blocked oleh tiga UNKNOWN libc6. Ketiga container
aplikasi masih Created. Firewall backend baru tersedia di source dan belum
diterapkan pada aplikasi.** Build/scan tidak dijadikan alasan melewati gate.

## Hasil penelusuran libc6

Scan ulang arsip backend sebelum perubahan dan scan hasil build baru tetap
menemukan libc6 `2.41-12+deb13u6` dengan tiga UNKNOWN berikut. Pada pemeriksaan
14 Desember, tracker Debian mencantumkan paket trixie/security tersebut sebagai
rentan dan belum mencantumkan versi paket perbaikan:

| Temuan | Hasil scanner | Sumber distro |
|---|---|---|
| CVE-2026-146837 | UNKNOWN, affected, FixedVersion kosong | [Debian](https://security-tracker.debian.org/tracker/CVE-2026-146837) |
| CVE-2026-146838 | UNKNOWN, affected, FixedVersion kosong | [Debian](https://security-tracker.debian.org/tracker/CVE-2026-146838) |
| CVE-2026-148716 | UNKNOWN, affected, FixedVersion kosong | [Debian](https://security-tracker.debian.org/tracker/CVE-2026-148716) |

Tracker CVE-2026-146838 sudah menautkan commit perbaikan upstream; itu belum
berarti paket Debian yang terpasang telah diperbaiki. Status Debian `no-dsa`
tidak menjadi pengecualian gate proyek. Base/digest Distroless dipertahankan;
tidak ada penghapusan metadata paket, ignore CVE, atau penurunan severity/gate.
Remediasi image masih menunggu paket vendor yang sesuai atau solusi lain yang
ditinjau dan diuji, kemudian rebuild/scan baru.

## Perubahan yang siap ditinjau

- [Policy](../../devsecops/security/3-3-network-cloud/network-policy.json) dan kontrak
  trusted menjadi versi 3, mencakup ketiga service. Kandidat PR tetap tidak
  dapat menambah tujuan, port, exception, atau field executable.
- [Resolver endpoint](../../devsecops/scripts/3-3-network-cloud/backend-endpoints.mjs)
  membaca URL dari environment Compose tanpa mencetaknya, memvalidasi domain
  Supabase dan port, lalu menyelesaikan IPv4 publik di host sebelum create.
  Nama Auth dan SQL tetap berasal dari konfigurasi aktual, bukan tebakan.
- Controller memberi satu pin per hostname melalui override `extra_hosts`
  sementara. Override berisi hostname/IP saja dan dihapus setelah create.
  Parser Compose aktual menerima pin tersebut. Normalisasi Compose memakai
  `hostname=IP`, sedangkan Docker inspect memakai `hostname:IP`; format Docker
  telah diperiksa menggunakan container helper Created yang lalu dihapus.
- [Renderer](../../devsecops/scripts/3-3-network-cloud/firewall/namespace.mjs) menyediakan
  default drop input/output/forward backend. Egress baru terbatas ke IP Auth
  TCP 443 dan IP database pada port konfigurasi. Konfigurasi lokal saat
  preflight memakai SQL TCP 5432. Resolver Docker serta DNS TCP/UDP ditutup.
- Ingress backend menerima IP gateway pada bridge backend dan IP gateway bridge
  untuk publikasi loopback development, ditambah health lokal TCP 3000 dan
  balasan koneksi sah. Arah backend ke frontend/gateway/Jenkins tidak diberi
  izin koneksi baru. Sumber hasil translasi port development Docker Desktop
  masih harus dibuktikan saat runtime.
- [Guard Node](../../apps/backend/src/start-policy.mjs) menunda impor server, koneksi
  database, dan socket API sampai marker cocok dengan boot, start time PID 1,
  serta namespace saat ini. Distroless tetap tanpa shell/npm. Controller
  memeriksa guard, environment endpoint, dan pin aktual sebelum melepas marker.
  Ketiga namespace dipasang lebih dahulu; kegagalan `up` menghentikan semua
  service. Restart tetap membutuhkan create/reapply dari controller.
- HTTPS Auth menolak redirect. TLS PostgreSQL tetap memakai
  `rejectUnauthorized: true`; nama URL asli tetap dipakai bersama `/etc/hosts`.
  Pemeriksaan parser `pg` menemukan `ssl=0`/`ssl=no-verify` di query URI dapat
  menimpa opsi TLS eksplisit. Backend kini menghapus seluruh query URI sebelum
  meneruskannya ke `pg`, sehingga host/port dan TLS tidak dapat ditimpa melalui
  parameter query. Tes memakai hasil konfigurasi efektif `pg.Client`, tanpa
  membuka koneksi; CA eksplisit juga diperiksa tetap dipertahankan.
  CA khusus belum dipasang oleh Compose dan masih perlu ditangani bila endpoint
  membutuhkannya. Tidak ada perubahan credential atau database remote.

Pin ini membatasi IP/port, bukan nama domain pada lapisan aplikasi. IP publik
bersama dapat melayani tenant/domain lain pada port yang sama. DNS yang memberi
alamat privat/reserved ditolak, dan endpoint yang hanya mempunyai IPv6 gagal
sebelum create. Pergantian IP memerlukan create/reapply. Endpoint custom di luar
kontrak Supabase memerlukan perubahan yang ditinjau. Tidak ada izin TCP 443
seluruh internet atau pengecualian DNS runtime.

## Perbaikan gate dependency lokal

`ci:audit` sebelumnya masih hanya memeriksa frontend karena asumsi backend
MySQL lama tidak aktif. Default audit sekarang memeriksa frontend dan backend
Express yang aktif; temuan backend dapat memblokir gate. Perubahan ini tidak
mengubah job/pin Jenkins live atau mengklaim cakupan PR/Jenkins sudah lengkap.

Audit awal timeout. Percobaan berikutnya berhasil dan menemukan dua HIGH pada
paket React Router serta satu CRITICAL pada cross-spawn. Perbaikan terbatas:

| Paket | Sebelum | Sesudah | Dasar |
|---|---|---|---|
| react-router-dom / react-router | 7.18.4 | 7.18.5 | [Advisory deserializer](https://github.com/advisories/GHSA-qhgm-jj2j-75wj), [advisory SSR](https://github.com/advisories/GHSA-2rq8-3rm6-2w8f) mencantumkan patch 7.18.5 |
| cross-spawn, dependency tooling | 7.0.6 | 7.1.2 | [Advisory Windows](https://github.com/advisories/GHSA-w3gc-668g-rf8f) mensyaratkan minimal 7.1.1 |

Update memakai `--ignore-scripts`, tanpa `npm audit fix --force` atau major
upgrade. Lockfile juga memperbarui set-cookie-parser 2.7.2 ke 2.7.3 saat resolusi
dependency React Router. Audit akhir frontend lolos dengan 0 HIGH/CRITICAL,
tetapi masih **9 moderate dan 2 low**. Backend npm mencatat nol temuan.

## Validasi yang benar-benar dijalankan

| Pemeriksaan | Hasil | Cakupan |
|---|---|---|
| Tes CI akhir | 132/132 | Unit, mutasi, fixture scanner, dan mock; bukan Jenkins live |
| Tes aplikasi akhir | 61/61 | Client dan SQL PGlite lokal; bukan browser/Supabase live |
| Tes backend | 12/12 | HTTP/PGlite lokal, guard startup, dan konfigurasi efektif TLS; bukan cloud |
| Build Vite, lint, typecheck, sintaks backend | Lulus | Source lokal, termasuk patch dependency |
| Policy check | 64/64 | Kontrak, Compose, dan konfigurasi startup |
| Scan konfigurasi | 180 pemeriksaan, 0 temuan | Dockerfile/Compose/policy proyek |
| DNS endpoint + Compose override | Lulus | Pembacaan konfigurasi dan resolusi host; tanpa koneksi Auth/SQL |
| `nft --check` ketiga peran | Lulus | Helper sementara, `--network none`, hanya NET_ADMIN; rules tidak diterapkan pada aplikasi |
| Build frontend/backend | Lulus | Tidak menjalankan container aplikasi |
| Scan image frontend | Lolos | 1 MEDIUM; 0 HIGH/CRITICAL/UNKNOWN |
| Scan image backend | **Blocked** | 3 UNKNOWN, 26 MEDIUM, 12 LOW; 0 HIGH/CRITICAL |
| `docker:scan` akhir | **Exit 1** | Audit npm lolos; gate berhenti pada UNKNOWN backend |
| Inspeksi isi image tanpa menjalankan | Lulus | Hash guard, server, package backend, dan asset JS frontend cocok dengan workspace |

Belum dilakukan: startup aplikasi tiga service, penegakan firewall backend pada
aplikasi, kontrol positif/negatif Jenkins/host/LAN/lintas lingkungan, uji
restart/reapply baru, browser login/reservasi, TLS/CA Supabase live, atau Jenkins
live. Runner `test:segmentation:runtime` lama masih berfokus pada pasangan
gateway/frontend; perlu cakupan backend sebelum dipakai untuk klaim tiga service.

## Identitas dan keadaan Docker akhir

| Tag terpilih | ID image hasil build/scan |
|---|---|
| reservasi-frontend:local | `sha256:8d3c14b912d009d05cd1b72403292d32481bf7806322e7026337cde236200c80` |
| reservasi-backend:local | `sha256:6a0308b652f4b5829cf1fab249af9ec1ca0a552dbdcf98b4836e9639062afb3f` |
| reservasi-network-policy-tools:local | `sha256:7efdb3b27dc01506f5935d883facfa7441d5cd4ddec65548801a9160b20e1933` |

Ketiga container aplikasi lama tetap Created: gateway/frontend memakai image
`d12dcf0c32a0`, backend `b4107caf76d3`. Mereka **belum memakai image hasil build
baru atau policy versi 3**. Tag mutable dan container/image lama tidak boleh
dipertukarkan dalam bukti. Tidak ada penghapusan image/container aplikasi,
volume, reset, clean, commit, push, aktivasi Jenkins, atau perubahan cloud.
Container sementara untuk preflight/inspeksi telah dihapus.

Bukti rinci tersanitasi ada di `reports/backend-blockers/summary.json`, log tes
akhir, `preflight.json`, dan `image-inspection/`; gate resmi ada di
`reports/image/`, `reports/audit/`, dan `reports/infra/`. Semuanya diabaikan Git;
arsipkan bila workspace dipindahkan. Arsip image ada di `.runtime/images/`.

## Langkah berikutnya

1. Pantau paket vendor untuk ketiga libc6 dan tinjau remediasi yang mempertahankan
   Distroless. Rebuild/scan; gate HIGH/CRITICAL/UNKNOWN harus lulus.
2. Pastikan endpoint/CA sesuai lingkungan uji; perluas runner runtime ke backend
   dengan canary hidup untuk tujuan/port terlarang dan kontrol positif Jenkins.
3. Setelah gate siap, gunakan startup resmi agar container dibuat ulang dengan
   pin aktual, guard baru, dan ketiga rules. Buktikan DNS TCP/UDP, arah koneksi,
   host/LAN, lintas lingkungan, restart/reapply, API, serta kebutuhan port host.
4. Uji browser dan Supabase menggunakan data/proyek uji yang sah. Laporkan hasil
   runtime lokal, browser, Jenkins live, dan cloud secara terpisah.
