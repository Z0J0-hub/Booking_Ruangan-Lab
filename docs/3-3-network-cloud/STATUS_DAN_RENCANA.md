> Catatan lokasi: path implementasi dalam snapshot ini mengikuti struktur saat laporan dibuat. Lihat [migrasi struktur](../1-1-application-design/MIGRASI_STRUKTUR_2026-12-14.md) untuk lokasi baru dan validasi terpisah.

# Network & Cloud Security — Status dan Rencana Implementasi

Tanggal revisi konfigurasi: **14 Desember 2026 (Asia/Jakarta)**. Versi rencana: **1.4**. Hasil runtime versi 1.2 tetap merupakan bukti historis 13 Desember.

Untuk melanjutkan di chat baru, baca [laporan serah terima](../SERAH_TERIMA_2026-12-14.md)
dan [desain/prasyarat/ketentuan](./DESAIN_DAN_KETENTUAN.md). Laporan tersebut
merangkum snapshot akhir; dokumen ini tetap menyimpan sejarah implementasi.

**Pembaruan implementasi:** bagian pembaruan 14 Desember di bawah menjelaskan integrasi backend lokal yang belum diuji di Docker/cloud. [Bagian 10](#10-implementasi-network-policy-versi-12) menyimpan implementasi serta bukti runtime gateway/frontend versi 1.2. Tabel bagian 4 merupakan baseline yang lebih lama.

Dokumen ini menjadi acuan untuk melanjutkan poin 3.3. Status berasal dari pemeriksaan repositori, artifact lokal yang tersimpan, dan tes yang disebutkan secara eksplisit. Bagian rencana belum berarti sudah diterapkan.

## Lanjutan blocker 14 Desember 2026 — versi 1.4

Source kini mempunyai policy JSON versi 3 untuk ketiga namespace, guard Node
Distroless, dan pin endpoint Supabase dari konfigurasi aktual. DNS runtime
backend ditutup; host menyelesaikan satu IPv4 publik per hostname sebelum create.
Controller memasang ketiga rules sebelum marker startup dan menghentikan semua
service jika `up` gagal. Belum ada penerapan policy baru pada container aplikasi.

Audit lokal diperluas kembali ke backend Express aktif. Temuan npm HIGH/CRITICAL
yang ditemukan saat melanjutkan pekerjaan ditangani melalui patch React Router
dan cross-spawn. Tiga UNKNOWN libc6 tetap blocked; tracker Debian masih menyebut
paket terpasang rentan tanpa paket perbaikan. Build/scan tidak menjalankan aplikasi.
Hasil lengkap, identitas image, batas bukti, dan pekerjaan berikutnya tercatat di
[laporan lanjutan](./LANJUTAN_BLOCKER_2026-12-14.md). Snapshot di bawah dipertahankan
sebagai riwayat versi 1.3, bukan status source/runtime terbaru.

## Pembaruan konfigurasi lokal 14 Desember 2026 — snapshot versi 1.3

Service Express `backend` ditambahkan ke `docker-compose.yml`, image
`reservasi-backend:local`, build context `./backend`, dan port host
`127.0.0.1:3001`. Service ini memakai bridge `backend` bersama gateway,
user Distroless `65532:65532`, filesystem read-only, tanpa capabilities, serta batas resource
dan log. Credential hanya diteruskan ke backend melalui environment yang
tercantum; gateway/frontend tetap tanpa credential runtime.

Login dan profil sesi tetap menggunakan Supabase dari browser. Data ruangan,
reservasi, serta statistik dashboard dipindahkan ke API Express `/api/`, yang
menerima token pengguna melalui gateway dan membaca/menulis PostgreSQL
Supabase dalam transaksi dengan RLS. Backend mengikuti hak versi 1.2: mahasiswa
mengajukan reservasi, admin memutus pending serta menambah/menghapus ruangan
tanpa riwayat; edit ruangan dan mengubah keputusan lama tidak disediakan.

`npm.cmd run docker:up` kini membangun dan memindai kedua image aplikasi,
kemudian menjalankan tiga service lokal. Controller memasang aturan
gateway/frontend sebelum Nginx berjalan dan memeriksa health API/database.
Policy JSON versi 2 menambahkan izin gateway ke IP backend TCP `3000`.
Staging/produksi belum ditambah backend: `/api` gagal tanpa fallback Data API.

**Batas cakupan:** nftables dipasang pada gateway/frontend; backend sendiri
masih mempunyai akses keluar normal. Pembatasan egress, DNS, serta akses
backend ke Jenkins/host/LAN belum ditegakkan. Hasil runtime 13 Desember tidak
mencakup topologi/flow baru. Build dan scan image terbaru sudah tersedia pada
catatan pembersihan di bawah; startup aplikasi Docker, browser, dan cloud live
belum diverifikasi. Validasi konfigurasi
dan tes aplikasi/API lokal harus dibedakan dari bukti runtime tersebut.
Lihat [panduan backend](../../apps/backend/README.md#docker).

Pilihan image final lokal mengikuti pengguna: frontend/gateway memakai Nginx
Alpine Slim, backend memakai `apps/backend/Dockerfile.distroless`, dan helper tetap
Alpine + nftables. Stage dependency Node dan base runtime Distroless dipin
digest. Varian Node Alpine backend dipertahankan hanya sebagai resep baseline.
Status build/scan serta pembersihan image dicatat terpisah pada
`reports/image-cleanup/`; pemilihan ini tidak membuktikan runtime/cloud.

Pembersihan Docker Desktop lokal selesai pada 14 Desember: hanya tiga image
berikut yang tersimpan. Frontend/backend dibangun ulang dari kode integrasi API;
helper dipindai ulang. Sembilan container uji lama serta 11 referensi image lama
dihapus secara eksplisit, tanpa menghapus volume atau menjalankan aplikasi.

| Image terpilih | ID singkat | Ukuran Docker | Hasil scan saat pembersihan |
|---|---|---|---|
| `reservasi-frontend:local` | `d12dcf0c32a0` | 31,5 MB | Lolos; satu MEDIUM, 0 HIGH/CRITICAL. |
| `reservasi-backend:local` (Distroless) | `b4107caf76d3` | 222 MB | **Blocked**: 0 HIGH/CRITICAL, tetapi tiga UNKNOWN libc6, 26 MEDIUM, dan 12 LOW. |
| `reservasi-network-policy-tools:local` | `7efdb3b27dc0` | 26,7 MB | Lolos; satu MEDIUM, 0 HIGH/CRITICAL. |

Gate tetap memblokir UNKNOWN. Tidak ada pengecualian atau penurunan batas gate
untuk backend. Tiga container lokal baru berstatus **Created** dan belum berjalan;
hash konfigurasi gateway serta kode API di dalam image cocok dengan workspace.
Konfigurasi infrastruktur terakhir: 178 pemeriksaan, 0 temuan; tes jaringan/
policy/hardening terkait: 47/47 lulus. Inventaris sebelum/sesudah, identitas
image, hash arsip, serta hasil scan ada di `reports/image-cleanup/summary.json`.

Validasi lokal perubahan 14 Desember: konfigurasi segmentation/hardening
57/57 lulus; tes aplikasi 61/61 lulus; tes backend 7/7 lulus dengan skema serta
migrasi least privilege PGlite; build frontend, lint, typecheck, parser Compose,
dan sintaks PowerShell lulus. Suite CI menjalankan 123 tes: 122 lulus dalam
sandbox, satu fixture Semgrep gagal mengakses Windows Certificate Store lalu
lulus saat dijalankan ulang di luar sandbox. Setelah perubahan validasi viewer,
18 tes client/reservasi juga dijalankan ulang dan lulus. Ini bukan pengujian
Nginx/Docker atau Supabase live.

## 1. Rubrik dan cakupan

| Aspek | Kriteria | Bobot | Angka pada rubrik | Angka pada rubrik | Teknologi yang disebut |
|---|---|---|---|---|---|
| Network & Cloud Security | Penerapan Least Privilege, Segmentation, Network Policies, dan Firewall Configuration | 10% | 5 | 0.50 | Load balancing, Suricata, Snort |

Angka di atas disalin dari rubrik pengguna, bukan penilaian bahwa implementasi saat ini sudah mendapatkan nilai tersebut. Arti dua kolom angka mengikuti lembar penilaian asli.

Empat kontrol utama yang dikerjakan adalah least privilege, segmentation, network policies, dan konfigurasi firewall. Load balancing serta IDS dicatat terpisah karena disebut pada kolom teknologi. Rencana pengayaan ada di bagian 8; keduanya tidak menggantikan empat kontrol utama.

## 2. Penjelasan sederhana

| Kontrol | Artinya dalam aplikasi ini |
|---|---|
| Least privilege | Mahasiswa, admin, dan proses container hanya mendapat hak yang diperlukan. |
| Segmentation | Jaringan gateway, frontend, dan masing-masing lingkungan dipisahkan. |
| Network policy | Menetapkan sumber, tujuan, port, dan arah koneksi yang boleh digunakan. Koneksi lain ditolak. |
| Firewall configuration | Menerapkan aturan tersebut pada jalur jaringan yang benar, termasuk akses container ke host Windows. |
| Load balancing | Membagi permintaan ke lebih dari satu instance frontend. |
| IDS, misalnya Suricata/Snort | Memantau trafik dan mengeluarkan peringatan saat aturan deteksi cocok. |

Pada proyek Docker Compose ini, istilah network policy berarti kebijakan komunikasi jaringan beserta penegakannya. Rencana ini tidak mengharuskan migrasi ke Kubernetes.

## 3. Arsitektur dasar yang dipertahankan

```text
Browser lokal
    |
    | HTTP 127.0.0.1:8081
    v
Gateway Nginx:8080  [edge + frontend + backend]
    |
    | TCP 8080, jaringan frontend internal
    v
Frontend Nginx:8080 [frontend saja]

Gateway -------- HTTP TCP 3000 -------> Backend Express [backend]
Backend -------- SQL TLS ------------> PostgreSQL Supabase
Backend -------- HTTPS 443 ----------> Supabase Auth (verifikasi token)
Browser -------- HTTPS/WSS 443 ------> Supabase Auth/profil sesi

Jenkins Windows: zona pengelolaan terpisah secara kebutuhan akses
                isolasi dari gateway belum selesai dibuktikan
```

React memanggil Supabase untuk login dan profil sesi; dashboard, ruangan,
serta reservasi menggunakan `/api` melalui gateway ke Express. Backend adalah
penulis data PostgreSQL Supabase setelah verifikasi token dan pemeriksaan hak.
Diagram ini adalah konfigurasi lokal versi 1.3, belum bukti runtime.

| Lingkungan | Nama project Compose | Port host gateway | Status yang dapat diklaim |
|---|---|---|---|
| Lokal | `library-booking-local` | `127.0.0.1:8081` | Konfigurasi tersedia; laporan sebelumnya menyebut sudah dijalankan. Runtime belum diverifikasi ulang pada pemeriksaan ini. |
| Staging | `library-booking-staging` | `127.0.0.1:8082` | Konfigurasi tersedia; pengujian sebelumnya memakai lingkungan sementara. |
| Produksi | `library-booking-prod` | `127.0.0.1:8083` | Konfigurasi tersedia; bukan bukti deployment produksi aktif. |

Pemetaan port saat ini hanya untuk akses lokal. Nama file produksi tidak membuktikan hosting publik, HTTPS aplikasi, atau firewall cloud sudah tersedia.

## 4. Hasil pemeriksaan awal sebelum implementasi versi 1.2

| Komponen | Status | Implementasi dan bukti | Batas verifikasi |
|---|---|---|---|
| Least privilege database | Implementasi tersedia; ada bukti penerapan terdahulu | [Migrasi](../../database/supabase/migrations/least_privilege_migration.sql), [schema](../../database/supabase/baseline/initial_schema.sql), dan [tes](../../devsecops/scripts/supabase/least-privilege.test.mjs). Artifact lokal `reports/least-privilege/deployment.json` mencatat penerapan berhasil dan 25 skenario lulus. | Database Supabase live tidak diakses ulang pada pemeriksaan ini. Artifact tersimpan bukan jaminan keadaan remote masih sama. |
| Least privilege container | Konfigurasi tersedia dan diperiksa tes lokal | UID/GID `101:101`, read-only, `cap_drop: ALL`, `no-new-privileges`, pembatasan resource, tanpa mount host/Docker socket. Berlaku untuk frontend dan gateway pada tiga Compose. | Artifact container terdahulu memeriksa frontend; runtime kedua container perlu dibuktikan lagi pada image yang akan dipakai. |
| Segmentation | Konfigurasi dan runner tersedia | Tiga [Compose](../../devsecops/infra/compose/docker-compose.yml), [policy jaringan](../../devsecops/scripts/3-3-network-cloud/policy.mjs), [pemeriksa konfigurasi](../../devsecops/scripts/3-3-network-cloud/segmentation.mjs), dan [runner runtime](../../devsecops/scripts/3-3-network-cloud/verify-runtime.mjs). | Pemeriksaan runtime tidak dijalankan ulang karena Docker Engine tidak dapat dihubungi. |
| Pembatasan HTTP gateway | Sudah dikonfigurasi | [Nginx gateway](../../apps/frontend/nginx/nginx-gateway.conf) meneruskan ke `frontend:8080`; hanya `GET`/`HEAD`, metode lain `405`. | Ini kontrol HTTP; tidak membatasi seluruh koneksi keluar dari proses di dalam container. |
| Network policy tingkat konfigurasi | Sebagian tersedia | Policy mendeteksi port frontend terbuka, network bersama, host networking, Docker socket, penambahan privilege, dan penyimpangan topologi. | Pemeriksa file tidak otomatis menjadi firewall. Gateway masih terhubung ke `edge` dengan `internal: false`; belum ada penegakan egress berbasis daftar izin yang lengkap. |
| Firewall host dan zona pengelolaan | Belum ditemukan implementasinya di repositori | Belum ditemukan skrip/rules firewall host khusus proyek. Laporan pengguna sebelumnya menyatakan gateway masih bisa mengakses Jenkins melalui `host.docker.internal`. | Firewall Windows aktual belum diinventarisasi; tidak adanya file di repo bukan bukti host sama sekali tidak memiliki firewall. |
| Integrasi Jenkins | Kode tersedia; aktivasi live perlu dilanjutkan | [Jenkinsfile.dev](../../Jenkinsfile.dev) menjalankan tes aplikasi/segmentation sebelum credential database. [Helper image](../../devsecops/scripts/3-1-container-image/image.mjs) memanggil tes runtime setelah scan berhasil. [Tes alur](../../devsecops/scripts/jenkins/pipeline-flow.test.groovy) memeriksa penghentian saat segmentation gagal. | Laporan sebelumnya menyebut job live masih memakai pin lama. Pin dan build live tidak diperiksa ulang pada pemeriksaan ini. |
| Pemeriksaan cloud | Inventory read-only tersedia | [inspect-cloud.sql](../../database/supabase/inspection/inspect-cloud.sql) memeriksa RLS, grants, dan TLS koneksi SQL yang digunakan. | Bukan konfigurasi firewall cloud dan bukan audit menyeluruh jaringan Supabase. |
| Load balancing | Belum dibuat | Gateway saat ini menuju satu frontend. | Reverse proxy satu tujuan belum membuktikan pembagian beban. |
| Suricata/Snort | Belum ditemukan | Belum ada konfigurasi sensor, rules, runner, atau bukti alert dalam repositori yang diperiksa. | Log akses Nginx bukan bukti IDS aktif. |

Rincian hak database: mahasiswa membaca profil/reservasi sendiri dan membuat reservasi pending. Admin membaca reservasi, menyetujui/menolak permintaan pending, serta menambah atau menghapus ruangan tanpa riwayat. Admin tidak memperoleh hak bebas untuk mengubah profil, role, isi reservasi, atau log audit. Metadata signup tidak boleh menaikkan role menjadi admin.

### Hasil yang dijalankan ulang pada 13 Desember 2026

| Perintah/pemeriksaan | Hasil | Yang dibuktikan |
|---|---|---|
| `npm.cmd run ci:segmentation` | **51/51 pemeriksaan lulus** | Konfigurasi tiga Compose memenuhi policy proyek. |
| `npm.cmd run test:segmentation` | **21/21 tes lulus** | Tes konfigurasi, mutasi berbahaya, dan penanganan kegagalan runner; bukan eksekusi jaringan Docker nyata. |
| `npm.cmd run test:app` | **59/59 tes lulus**, termasuk **25 skenario least privilege SQL** | Perilaku aplikasi dan database PGlite lokal, tanpa mengakses Supabase live. Angka 25 merupakan bagian dari suite, bukan tambahan terhadap 59. |
| Membaca daftar container Docker | **Tidak berhasil: endpoint Docker Engine tidak tersedia dari sesi ini** | Runtime saat ini belum dapat dinilai; hasil ini bukan bukti isolasi berhasil. |

Laporan pengguna sebelumnya menyebut 66/66 pemeriksaan runtime, 100/100 tes CI, 5 pemeriksaan alur Jenkins, build, lint, dan typecheck lulus. Angka tersebut tetap menjadi catatan historis, bukan hasil baru pemeriksaan ini. Pemeriksaan kali ini juga tidak mengulang tes login/reservasi melalui browser.

Artifact lokal dapat berasal dari eksekusi yang berbeda. Contohnya, `reports/image/summary.json` yang ditemukan berstatus `error` dengan `TRIVY_EXECUTION_ERROR`, sedangkan `reports/infra/summary.json` mencatat 74 pemeriksaan konfigurasi lulus. Jangan menggabungkannya menjadi klaim bahwa scan image terbaru berhasil. Folder `reports/` diabaikan Git, sehingga bukti penting perlu diarsipkan di Jenkins atau disertakan sebagai ringkasan tersanitasi.

Baseline kode yang diperiksa: HEAD `a5d6397` **ditambah perubahan working tree yang sudah ada**. Perubahan lokal tersebut belum tentu menjadi bagian commit HEAD atau job Jenkins live.

### Evaluasi rencana versi 1.0

Kelebihan yang dipertahankan: daftar koneksi jelas, fokus pada celah gateway ke Jenkins, akses browser ke Supabase dibedakan dari trafik container, tes memakai kontrol positif, dan ada prosedur pemulihan serta integrasi Jenkins. Rencana juga sudah membedakan hasil lokal, bukti historis, dan deployment live.

| Kekurangan/ketidaksesuaian | Mengapa perlu diperbaiki | Perbaikan pada versi 1.1 |
|---|---|---|
| Titik penegakan belum terbukti, tetapi desain file policy sudah didahulukan | Spesifikasi dapat terlihat lengkap tanpa mekanisme yang mampu menegakkannya. | Tahap 1 harus membuktikan kelayakan jalur penegakan di lingkungan uji sebelum membangun pengelola policy lengkap. |
| Satu network internal dianggap cukup mendukung pembatasan arah/port | Gateway dan frontend pada bridge yang sama pada dasarnya dapat saling menjangkau semua port yang mendengarkan. `internal: true` bukan aturan satu arah. | Uji trafik satu bridge dan koneksi baru frontend ke gateway secara khusus. Jika tidak dapat ditegakkan, catat kekurangan atau pilih lingkungan alternatif yang mendukung. |
| Izin DNS terlalu luas | Resolver internal dapat meneruskan permintaan nama eksternal; IP resolver loopback tidak berarti trafik DNS hanya internal. | Tetapkan kebutuhan nama layanan dan uji forwarding dari kedua container. Pengecualian DNS membuat klaim egress bersifat terbatas sampai ditutup. |
| Firewall Windows dan firewall Linux belum dibedakan cukup operasional | Windows dapat melihat trafik backend bersama, bukan identitas tiap container. Blokir proses Docker secara menyeluruh dapat memutus layanan/build lain. | Tentukan sumber yang terlihat, arah koneksi, program/interface/profile yang relevan, dan konflik aturan. Jangan membuat blokir global lalu mengandalkan allow yang lebih spesifik. |
| Cakupan pengujian belum menyebut IPv6, layanan LAN, dan port alternatif secara tegas | Blokir IPv4 atau satu port belum menutup jalur lain. | Inventory kedua keluarga alamat, jalur host/LAN, DNS UDP/TCP, dan port selain yang diizinkan. Klaim mengikuti cakupan yang benar-benar diuji. |
| Kriteria selesai terlalu menyatu | Jenkins terblokir tidak membuktikan default deny menyeluruh; tes lab tidak membuktikan host Windows. | Gunakan capaian C0–C4 dengan bukti terpisah. |
| Batas hak agent CI dan policy dari PR belum tegas | PR dapat mencoba melonggarkan daftar izin atau memanfaatkan skrip firewall dengan hak host. | Pisahkan validasi tanpa privilege dari penerapan pada runner tepercaya; baseline batas izin tidak dapat dilonggarkan oleh PR biasa. |
| Implementasi yang dihasilkan dan perilaku saat restart belum cukup terikat | Tes dapat memakai konfigurasi berbeda atau aturan terlambat dipasang setelah aplikasi terbuka. | Catat hash konfigurasi/rules, verifikasi runtime yang sama, dan tahan startup ketika aturan belum siap. |

Dasar teknis: [Docker bridge](https://docs.docker.com/engine/network/drivers/bridge/) menjelaskan akses antarcontainer satu bridge; [DNS Docker](https://docs.docker.com/engine/network/#dns-services) menjelaskan resolver internal dan forwarding. [Dokumentasi Windows Firewall](https://learn.microsoft.com/en-us/windows/security/operating-system-security/network-security/windows-firewall/rules) menjelaskan bahwa explicit block mengalahkan allow yang bertentangan. Revisi ini memperbaiki rencana; tidak menerapkan firewall atau mengulang hasil tes pada tabel sebelumnya.

## 5. Target network policy

Prinsip: **tolak koneksi baru secara default pada container aplikasi, izinkan kebutuhan yang tercantum, dan izinkan trafik balasan untuk koneksi yang sah**. Ini target yang harus dibuktikan, bukan kemampuan bawaan Compose. Health check melalui loopback tetap diperbolehkan. Pembatasan runtime tidak diterapkan mentah-mentah ke proses build yang membutuhkan unduhan dependency/image.

| ID | Sumber → Tujuan | Port/protokol | Target aturan |
|---|---|---|---|
| NP-ALLOW-01 | Browser host lokal → gateway lingkungan yang dituju | TCP `8081`/`8082`/`8083` pada `127.0.0.1` | Izinkan sesuai lingkungan; tidak membuka bind publik. |
| NP-ALLOW-02 | Gateway → frontend dalam lingkungan yang sama | TCP `8080` | Izinkan koneksi baru dan balasannya. |
| NP-ALLOW-API | Gateway lokal → backend lokal | TCP `3000` | Revisi 1.3: IP backend diperiksa melalui Docker inspect lalu dimasukkan ke aturan output gateway. Belum diuji runtime. |
| NP-ALLOW-03 | Resolusi alamat frontend oleh controller sebelum startup | Inspect jaringan Docker melalui host | Revisi 1.2 menonaktifkan DNS runtime. Controller menulis IP frontend yang diizinkan ke konfigurasi upstream sementara; gateway tidak lagi membutuhkan resolver. |
| NP-ALLOW-04 | Administrator → Jenkins | Port aktual hasil inventory; helper saat ini mengacu ke `localhost:8080` | Izinkan hanya jalur pengelolaan yang ditentukan. |
| NP-DENY-01 | Gateway/frontend → Jenkins dan layanan host selain pengecualian eksplisit | Semua port di luar daftar izin | Tolak melalui hostname, IP host langsung, serta alamat gateway jaringan yang relevan; mencakup `host.docker.internal` dan IPv6 jika tersedia. |
| NP-DENY-02 | Gateway/frontend → internet dan LAN | Koneksi baru di luar pengecualian yang terdokumentasi | Tolak; runtime statis tidak perlu menghubungi Supabase, registry, package manager, atau perangkat LAN. |
| NP-DENY-03 | Container aplikasi → lingkungan aplikasi lain | Semua koneksi baru | Tolak melalui IP container maupun jalur port host; uji kedua jalur. |
| NP-DENY-04 | Frontend → gateway, layanan lain, atau DNS eksternal | Koneksi baru di luar kebutuhan yang disetujui | Tolak; respons frontend atas permintaan gateway tetap diizinkan. |
| NP-BROWSER-01 | Browser → Supabase | HTTPS/WSS `443` | Tetap berfungsi. Berada di luar egress container; hak data tetap ditegakkan lewat Auth/RLS. |

Browser juga dapat mengambil font dari layanan yang diizinkan CSP saat ini. Kebijakan egress container bukan kebijakan untuk seluruh jaringan browser pengguna.

Aturan NP-ALLOW-01/04 dan NP-BROWSER-01 adalah kebutuhan kompatibilitas pada batas host/browser; tidak semuanya ditegakkan oleh firewall container yang sama. Policy harus memetakan setiap aturan ke titik penegakan dan tesnya. `EXPOSE`, tidak adanya publikasi port, `internal: true`, dan `proxy_pass` tidak cukup untuk membuktikan pembatasan per-port atau satu arah dalam bridge yang sama.

Ancaman yang ditangani adalah proses aplikasi yang mencoba membuat koneksi tidak sah setelah container disusupi. Administrator host dan pihak dengan kendali Docker berada di luar batas perlindungan ini karena dapat mengubah jaringan/rules. Klaim utama membatasi koneksi baru; penanganan sesi terlarang yang sudah terbuka sebelum perubahan aturan harus ditentukan, bukan diasumsikan langsung terputus. IPv6 yang tidak tersedia dicatat sebagai tidak berlaku berdasarkan inventory; jika diaktifkan kemudian, penerapan wajib divalidasi ulang.

## 6. Keputusan dasar agar rencana konsisten

1. Revisi 1.3 mengikuti permintaan pengguna: login tetap React → Supabase Auth,
   sedangkan dashboard/reservasi menjadi React → gateway `/api` → Express →
   PostgreSQL Supabase. Docker Compose, gateway, serta pemisahan lingkungan
   dipertahankan. Perubahan ini menggantikan keputusan versi 1.2 yang belum
   menggunakan Express; staging/produksi belum menyediakan backend.
2. Pekerjaan berikutnya berfokus pada network policy dan firewall. Jangan mengulang least privilege/segmentation dari nol; lanjutkan kontrol dan tes yang sudah tersedia.
3. Prioritas celah adalah **gateway → Jenkins Windows**. Canary pengelolaan di Docker tidak boleh dianggap sebagai pengganti pengujian Jenkins sebenarnya.
4. Penegakan firewall dijalankan pada host/lingkungan jaringan yang tepat. Gateway/frontend tetap non-root, tanpa `NET_ADMIN`, tanpa Docker socket, dan tanpa mode privileged.
5. Titik penegakan yang lolos uji C0 pada revisi 1.2 adalah nftables di namespace jaringan masing-masing container, dipasang helper sementara melalui `--network container:<ID>`. Helper hanya memiliki `NET_ADMIN` dalam namespace target, tanpa host networking, mount host, Docker socket, atau mode privileged. Aplikasi tetap UID/GID `101:101` tanpa capabilities. Firewall Windows dan rules internal VM Docker tidak diubah.
6. Jika jalur Docker Desktop tidak dapat menegakkan batas yang diperlukan secara terdukung dan dapat dipulihkan, tandai capaian terkait masih parsial. Alternatif terencana adalah **VM Linux runtime terpisah dari zona Jenkins**, dengan firewall Linux yang mencakup trafik bridge, host, dan egress. VM saja tidak memblokir koneksi. Catat desain, kebutuhan resource, jalur browser/agent, dan dampak pemetaan port sebelum pemindahan; ini bukan pergantian lingkungan otomatis.
7. Dokumentasikan akses build/agent/deploy yang benar-benar diperlukan secara terpisah. Jangan memberi semua container aplikasi akses ke Jenkins hanya karena pipeline memerlukannya.
8. Job Jenkins live baru memakai kontrol baru setelah revisi pipeline tepercaya diperbarui dan hasil build diverifikasi. File lokal berubah tidak berarti job live ikut berubah.
9. Dilarang menganggap explicit block Windows dapat dikecualikan oleh allow biasa. Susun cakupan aturan tanpa konflik; jangan memblokir seluruh `com.docker.backend.exe` untuk menyelesaikan akses satu aplikasi ke Jenkins.
10. Policy/rules berlaku sebelum container siap menerima trafik. Jika verifikasi gagal, startup/restart dihentikan atau layanan belum dipublikasikan. Reapply setelah aplikasi telanjur terbuka belum memenuhi target.
11. Pada jalur Linux, pilih backend firewall setelah inventory. Petakan trafik ke jalur input/output/forward/bridge yang benar; `DOCKER-USER` khusus backend iptables bukan jaminan semua jalur sudah tercakup. Tetap pertahankan rules Docker yang dibutuhkan.

Docker Desktop memproksikan trafik melalui komponen backend; alamat container belum tentu terlihat di firewall Windows sebagaimana pada Docker Engine Linux. Titik penegakan harus dibuktikan, bukan diasumsikan. Lihat [jaringan Docker Desktop](https://docs.docker.com/desktop/features/networking/) dan [firewall Docker Engine](https://docs.docker.com/engine/network/packet-filtering-firewalls/).

### Capaian dan batas klaim

| Capaian | Bukti yang diperlukan | Status rencana 1.1 |
|---|---|---|
| C0 — Lingkungan dan mekanisme layak | Inventory, baseline koneksi, titik penegakan, serta percobaan aturan pada layanan uji dengan akses sah tetap bekerja. | Lulus pada Docker Desktop Linux lokal: gateway dapat menjangkau Jenkins sebelum policy; helper namespace berhasil menutup koneksi tanpa hak administrator Windows. |
| C1 — Jenkins terisolasi dari aplikasi | Kedua container tidak dapat membuka koneksi ke Jenkins aktual lewat jalur yang diuji; administrator dan jalur CI sah tetap bekerja. | Lulus lokal untuk IP `host.docker.internal` yang ditemukan (`192.168.65.254:8080`); kedua container ditolak, Jenkins tetap merespons dari host. Belum menguji seluruh agent/job CI live. |
| C2 — Daftar izin runtime ditegakkan | Jalur gateway → frontend:8080 bekerja, port/arah lain ditolak, egress serta DNS eksternal dibatasi, isolasi lingkungan dan perlindungan restart terbukti. | Ditegakkan melalui input/output/forward default drop pada tabel inet. Uji lokal/lab meliputi DNS, arah, port alternatif, canary edge, mutasi, restart, dan port host lintas lingkungan. IPv6 routed tidak tersedia; bukan klaim pengujian semua tujuan LAN/internet nyata. |
| C3 — Gate Jenkins live aktif | C1/C2 teruji pada lingkungan target, kegagalan memblokir pipeline sebelum credential database, dan nomor build/revisi/artifact tersimpan. | Kode gate/pengarsipan dan tes alur diperbarui; pin serta job Jenkins live belum diaktifkan. |
| C4 — Pengayaan teknologi | Bukti distribusi ke dua frontend dan bukti sensor IDS live, masing-masing dengan batas cakupannya. | Belum dibuat; mengikuti bagian 8. |

C1 dapat dilaporkan selesai sebelum C2; status itu tidak boleh disebut default deny menyeluruh. Empat kontrol utama dinyatakan lengkap hanya setelah C0–C3 terpenuhi pada cakupan yang dinyatakan. Kebijakan cloud live tetap membutuhkan bukti terpisah dan tidak otomatis terbukti oleh hasil lokal.

## 7. Urutan implementasi utama

Checklist berikut berasal dari rencana awal dan belum semuanya selesai. Status capaian terbaru ada di bagian 6 dan 10. Pekerjaan Jenkins live, firewall host, serta cloud tetap terpisah dari implementasi network policy lokal.

### Tahap 1 — Inventarisasi runtime dan tetapkan aturan

- [ ] Pastikan Docker Engine tersedia, lalu catat container, image ID, network, route, resolver, port host, dan mode Docker Desktop/WSL/VM.
- [ ] Catat port/listen address Jenkins, firewall yang sudah berlaku, jalur administrator, serta jalur build/agent yang diperlukan.
- [ ] Periksa status pin job Jenkins secara read-only; catat commit yang benar-benar digunakan.
- [ ] Uji baseline akses gateway/frontend ke Jenkins melalui hostname dan IP host langsung tanpa mengubah layanan.
- [ ] Isi parameter nyata pada tabel kebijakan bagian 5. Catat akses DNS atau layanan lokal yang benar-benar diperlukan.
- [ ] Catat IPv4/IPv6, alamat gateway/host/LAN, profile/interface firewall, proxy Docker, serta sumber koneksi yang terlihat pada host.
- [ ] Pada lingkungan uji yang terpisah, coba aturan sempit terhadap layanan pembanding host dan jalur bridge. Buktikan bahwa aturan mengenai trafik yang dimaksud tanpa memutus akses sah; pulihkan setelah percobaan. Canary ini hanya membuktikan kelayakan mekanisme, bukan isolasi Jenkins aktual.
- [ ] Petakan setiap ID aturan ke titik penegakan dan tes. Pilih jalur Docker Desktop yang dapat dipertahankan atau tulis keputusan alternatif VM sebelum membangun pengelola policy lengkap.

**Hasil tahap (C0):** inventory tersanitasi, matriks koneksi final, daftar pengecualian, dan bukti kelayakan titik penegakan. Port Jenkins tidak ditebak dari port frontend yang sama-sama `8080`. Jika engine tidak tersedia atau mekanisme gagal, tahap ini belum selesai; lanjutkan dokumentasi/desain yang independen tanpa mengklaim runtime aman.

### Tahap 2 — Buat spesifikasi policy yang dapat diperiksa

- [ ] Setelah C0, tambahkan `security/3-3-network-cloud/network-policy.json` berisi identitas layanan/lingkungan, sumber, tujuan, keluarga IP, port/protokol, arah koneksi baru/balasan, titik penegakan, alasan, dan pengecualian.
- [x] Lanjutkan `scripts/3-3-network-cloud/policy.mjs`; bedakan pemeriksaan topologi dengan pemeriksaan daftar izin koneksi.
- [x] Tambahkan tes yang menolak wildcard/aturan terlalu luas, akses Jenkins dari aplikasi, pembukaan port frontend, dan koneksi lintas lingkungan.
- [x] Tentukan bagaimana perubahan IP container dan restart Docker ditangani agar aturan tidak hanya bekerja pada IP lama.
- [ ] Pemeriksa dan generator membaca spesifikasi yang sama, menolak field tak dikenal serta aturan ambigu, dan memeriksa konfigurasi Compose efektif yang sudah divalidasi terhadap batas tepercaya. Jangan hanya menguji salinan konfigurasi baseline jika perubahan PR yang akan dijalankan berbeda.
- [x] Daftar izin tidak menerima perintah shell bebas. Perubahan policy dari PR diperiksa terhadap batas keamanan tepercaya; PR tidak dapat melonggarkan batas lalu menyatakan dirinya lulus.
- [ ] Tambahkan pemetaan pengecualian: alasan, pemilik, cakupan, tes, dan kondisi penghapusan. Bedakan pengecualian kompatibilitas dari kontrol yang belum selesai.

**Hasil tahap:** policy dan tes konfigurasi. File JSON atau pemeriksa konfigurasi saja belum menegakkan pembatasan jaringan.

### Tahap 3 — Terapkan firewall dan pembatasan egress

- [ ] Siapkan aturan, skrip penerapan/pemeriksaan/pemulihan, dan prasyarat administrator sesuai hasil Tahap 1.
- [ ] Gunakan nama/tag aturan khusus proyek; catat keadaan sebelumnya dan sediakan pemulihan yang hanya mengubah aturan milik proyek.
- [ ] Blokir akses aplikasi ke Jenkins/layanan host tanpa memutus akses administrator dan kebutuhan pipeline yang telah didaftarkan.
- [x] Buktikan C1 terlebih dahulu melalui Jenkins aktual. Respons HTTP `401`/`403` tetap berarti koneksi mencapai layanan, sehingga tidak dihitung sebagai pemblokiran jaringan.
- [x] Tegakkan egress runtime: gateway hanya ke frontend:8080; DNS runtime ditolak dan frontend hanya membalas koneksi yang sah.
- [x] Terapkan pembatasan arah/port dalam bridge yang sama. Frontend hanya mengirim balasan koneksi gateway, bukan membuat koneksi baru ke gateway. Izin IP frontend saja tidak cukup jika semua portnya ikut terbuka.
- [x] Cegah akses lintas lingkungan melalui jalur host maupun jaringan container. Pertahankan balasan koneksi yang sah.
- [x] Verifikasi aturan tetap berlaku setelah restart/recreate dan pergantian alamat. Terapkan/verifikasi aturan sebelum publikasi/kesiapan layanan; jika gagal, tahan startup. Tentukan penutupan sesi terlarang lama secara terarah, tanpa membersihkan seluruh state koneksi host.
- [ ] Aktifkan log penolakan secukupnya tanpa menyimpan credential/token atau isi data pribadi.
- [ ] Jika mekanisme Docker Desktop tidak memenuhi target, tandai capaian belum lengkap dan gunakan keputusan alternatif VM pada bagian 6 sebelum memindahkan runtime. Ulangi C0–C2 pada jalur baru; jangan mengubah topologi diam-diam.
- [ ] Siapkan penerapan yang aman dijalankan ulang, pemeriksaan konflik rules, dan uji pemulihan pada lingkungan uji. Simpan versi serta hash rules aktif.

**Hasil tahap:** aturan yang benar-benar aktif, bukti pembatasan, prosedur penerapan ulang, serta prosedur pemulihan. Jangan menonaktifkan firewall global sebagai cara mengatasi gangguan.

### Tahap 4 — Buktikan koneksi yang diizinkan dan ditolak

- [x] Gateway dapat menghubungi frontend; halaman, asset, health endpoint, serta metode HTTP yang diizinkan tetap bekerja.
- [ ] Login dan alur mahasiswa/admin melalui browser tetap bekerja ke Supabase.
- [x] Gateway dan frontend tidak dapat menghubungi Jenkins melalui hostname maupun IP host, sementara administrator tetap dapat mengaksesnya.
- [ ] Container tidak dapat menjangkau tujuan internet terkontrol yang tidak diizinkan, termasuk pengujian IP langsung agar kegagalan DNS tidak dianggap pemblokiran egress.
- [ ] Utamakan tujuan uji deterministik yang dikelola sendiri pada host/segmen uji; jangan bergantung pada website acak. Pengujian internet nyata membutuhkan endpoint terkendali dan kontrol konektivitas dari sumber yang diizinkan.
- [x] Revisi 1.2: alamat frontend ditentukan controller; DNS runtime UDP/TCP dan forwarding resolver loopback ditolak. Paket uji benar-benar mengenai deny rule berdasarkan counter nftables.
- [x] Lingkungan tidak dapat mengakses frontend maupun gateway lingkungan lain melalui jalur yang tersedia.
- [ ] Uji IPv4 dan IPv6 jika tersedia, port frontend selain `8080`, koneksi baru frontend → gateway, serta akses host/LAN. Listener port alternatif dibuat hanya pada lingkungan uji, tanpa membuka layanan produksi.
- [x] Setiap tes penolakan memakai kontrol positif: tujuan hidup sebelum/sesudah tes, alat probe bekerja, dan sumber masih hidup.
- [x] Bedakan hasil `passed`, pelanggaran `failed`, serta `error`/prasyarat tidak tersedia. Error engine, DNS, atau layanan mati tidak dihitung sebagai keberhasilan policy.
- [x] Dalam lingkungan sementara, longgarkan satu aturan secara terkontrol dan buktikan tes mendeteksinya; kemudian pulihkan dan bersihkan resource milik tes.
- [ ] Uji recreate, perubahan IP, restart, serta kegagalan penerapan rules. Aplikasi tidak dinyatakan siap pada keadaan tanpa perlindungan. Kegagalan pemulihan/pembersihan juga membuat verifikasi gagal.

**Hasil tahap (C1/C2):** laporan bertanggal dengan revisi/snapshot kandidat, revisi runner tepercaya, image ID, hash spesifikasi/Compose efektif/rules aktif, platform/backend firewall, target, hasil tiap ID aturan, kontrol positif/negatif, dan pengecualian. Simpan di `reports/network-cloud/`; arsipkan karena folder `reports/` tidak masuk Git. Bukti lab dan host Windows aktual diberi label berbeda.

### Tahap 5 — Integrasikan ke Jenkins dan tutup dokumentasi

- [x] Tambahkan pemeriksaan policy ke pipeline tepercaya sebelum credential database digunakan.
- [ ] Pisahkan jalur PR tanpa privilege (pemeriksaan konfigurasi dan tes) dari penerapan/tes integrasi pada runner jaringan khusus yang tepercaya. Jangan memberi kode PR hak mengubah firewall host Jenkins; jangan menjalankan pengujian pelonggaran rules pada controller bersama.
- [ ] Jalankan tes runtime pada agent yang memiliki penegakan jaringan sesuai target. Agent tanpa prasyarat tidak boleh memberi hasil sukses palsu.
- [x] Uji kegagalan konfigurasi dan runtime: proses berhenti sebelum credential database; artifact tetap diarsipkan.
- [x] Arsipkan `reports/network-cloud/` dan metadata versi aturan melalui Jenkins.
- [ ] Pastikan hasil tes menunjuk ke snapshot kandidat dan aturan yang benar-benar dijalankan. Tetapkan keluaran `0 = lulus`, `1 = pelanggaran`, `2 = error/prasyarat tidak tersedia`; hasil skipped tidak memenuhi capaian wajib dan tidak boleh melanjutkan ke credential database.
- [ ] Setelah revisi siap, perbarui pin job live mengikuti [panduan Jenkins](../4-1-quality-gates/CI_DEVELOPMENT.md), lalu simpan nomor build, commit, console, dan artifact.
- [ ] Perbarui tabel status dokumen ini dan [RUBRIK_STATUS.md](../../RUBRIK_STATUS.md) berdasarkan bukti baru.

**Selesai untuk empat kontrol utama jika:** C0–C3 pada bagian 6 terpenuhi, aplikasi berfungsi, dan seluruh ID aturan wajib memiliki bukti. Jika hanya C1 selesai, laporkan Jenkins sudah terisolasi dan pembatasan lain masih parsial. Jangan menyebut kontrol cloud live lengkap tanpa inventory dan bukti provider terkait.

### Berkas yang direncanakan

| Lokasi | Fungsi |
|---|---|
| `security/3-3-network-cloud/network-policy.json` | Sudah dibuat: spesifikasi daftar izin, DNS dinonaktifkan, tanpa pengecualian. |
| `scripts/3-3-network-cloud/policy.mjs` dan tes terkait | Lanjutkan validator konfigurasi/topologi yang sudah ada. |
| `scripts/3-3-network-cloud/verify-runtime.mjs` dan tes terkait | Lanjutkan probe dan kontrol positif; pisahkan pengujian canary dari Jenkins aktual. |
| `scripts/3-3-network-cloud/firewall/` | Sudah dibuat: Dockerfile helper, runner dengan environment terbatas, renderer dan penerapan nftables per namespace. Pemulihan aman melalui penghentian layanan; tidak membuka jaringan aplikasi tanpa policy. |
| `reports/network-cloud/` | Rencana artifact JSON/ringkasan per aturan, capaian, platform, dan snapshot; diarsipkan oleh CI. |
| `Jenkinsfile.dev`, helper pemeriksaan PR, dan tes alur | Integrasi gate tepercaya serta pengarsipan; pembaruan pin live terpisah dari perubahan file lokal. |

Dokumen spesifikasi, adapter, dan laporan adalah tiga hal berbeda: spesifikasi menjelaskan aturan, adapter menerapkannya, laporan membuktikan perilakunya. Lokasi di tabel yang belum ada adalah rencana pembuatan, bukan klaim implementasi.

## 8. Pengayaan dari kolom teknologi

Urutan default setelah Tahap 1–5: **load balancing → Suricata IDS**. Pengayaan dikerjakan sebagai perubahan tersendiri; tidak menjadi alasan menunda penutupan akses gateway ke Jenkins. Snort dicatat sebagai alternatif Suricata, bukan rencana memasang dua sensor sekaligus. Jika dosen mewajibkan teknologi tertentu, catat perubahan keputusan sebelum implementasi.

### Load balancing dengan Nginx

- [ ] Siapkan demo terpisah dengan dua instance frontend di belakang gateway Nginx menggunakan image yang sama.
- [ ] Tetap tanpa port host untuk frontend; izinkan gateway ke kedua tujuan secara eksplisit.
- [ ] Sesuaikan pemeriksa policy dan tes untuk topologi demo; policy saat ini hanya menerima dua service (`gateway` dan `frontend`), sehingga tidak boleh dimatikan agar demo lolos.
- [ ] Buktikan request mencapai kedua instance melalui log/identitas instance, lalu uji layanan tetap tersedia ketika satu instance dihentikan.
- [ ] Catat batasnya: ini distribusi trafik frontend, bukan replikasi database Supabase dan bukan high availability seluruh sistem.

Acuan: [NGINX HTTP load balancing](https://nginx.org/en/docs/http/load_balancing.html).

### Suricata sebagai IDS

- [ ] Tentukan titik capture yang benar-benar melihat trafik aplikasi. Gunakan sensor pada lingkungan jaringan/lab terpisah; hak capture tidak diberikan ke container aplikasi.
- [ ] Mulai dalam mode IDS pasif. Siapkan rules uji sederhana, trafik uji terkontrol, dan bukti alert dari trafik yang benar-benar melewati jalur aplikasi.
- [ ] Simpan versi engine/rules dan ringkasan alert, lalu hubungkan ke collector yang sudah ada jika format dan jalurnya sesuai.
- [ ] Buktikan trafik normal tetap berfungsi; jelaskan trafik terenkripsi yang tidak terlihat isinya oleh sensor.
- [ ] Nyatakan mode dan cakupan secara tepat: alert IDS tidak membuktikan pemblokiran IPS, dan replay PCAP saja tidak membuktikan sensor live terpasang pada jalur aplikasi.

Acuan: [Suricata](https://docs.suricata.io/en/latest/what-is-suricata.html) dan [perbedaan mode IPS](https://docs.suricata.io/en/latest/ips/ips-concept.html).

## 9. Cara melanjutkan agar rencananya tidak berubah

Instruksi untuk sesi berikutnya:

> Baca versi 1.4 dan laporan lanjutan blocker 14 Desember. Login tetap Supabase; dashboard/reservasi melalui gateway/backend. Source policy versi 3 mencakup backend, tetapi belum diterapkan pada aplikasi. Tiga UNKNOWN libc6 tetap memblokir gate. Selesaikan remediasi dan cakupan runner backend sebelum startup resmi; jangan memakai bukti 1.2 untuk topologi baru. C3/Jenkins live, firewall host, dan cloud belum selesai.

Jangan menandai pekerjaan selesai hanya karena skrip dibuat atau tes mock lulus. Jangan menaikkan hasil lokal menjadi klaim Jenkins live, produksi, atau cloud tanpa bukti masing-masing. Sebelum mengubah topologi atau alat, tulis alasan dan dampaknya pada log keputusan di bawah.

| Tanggal | Versi | Keputusan | Alasan/bukti |
|---|---|---|---|
| 2026-12-13 | 1.0 | Tetapkan baseline least privilege/segmentation; lanjutkan policy → firewall → tes → Jenkins. Docker Compose dan akses browser ke Supabase dipertahankan. | Pemeriksaan kode dan tes lokal pada bagian 4; Docker runtime belum dapat diverifikasi ulang. |
| 2026-12-13 | 1.0 | Load balancing dan Suricata menjadi pengayaan setelah kontrol utama; Snort alternatif. | Teknologi tercantum pada rubrik, tetapi implementasinya belum ditemukan. |
| 2026-12-13 | 1.1 | Buktikan kelayakan penegakan sebelum membangun pengelola policy; pisahkan capaian Jenkins, egress penuh, dan gate live. | Review rencana menemukan batas bridge satu jaringan, forwarding DNS, granularitas firewall Windows, serta risiko hasil tes terlalu luas. |
| 2026-12-13 | 1.1 | Tambahkan IPv6/LAN/port alternatif, startup terlindungi, validasi snapshot kandidat, serta pemisahan hak runner CI. VM menjadi alternatif yang dirancang dan diuji, bukan migrasi otomatis. | Aturan dan bukti harus mencakup jalur nyata tanpa memperluas privilege aplikasi/PR. Revisi hanya dokumentasi; hasil tes implementasi tidak diperbarui. |
| 2026-12-13 | 1.2 | Gunakan helper sementara dengan `NET_ADMIN` hanya di namespace target; DNS runtime ditutup dan upstream dipatok ke IP hasil inspect untuk setiap startup. | C0 berhasil pada Docker Desktop tanpa mengubah firewall Windows/VM atau privilege aplikasi. Renderer, gate startup, dan pengujian runtime sudah diterapkan. |
| 2026-12-13 | 1.2 | Patch runtime Nginx dan BusyBox sebelum penerapan lokal; tetap gunakan gate HIGH/CRITICAL. | Image awal terkena tiga HIGH. Runtime Nginx 1.30.9 yang dipin digest ditambah BusyBox 1.37.0-r32 lolos scan; satu MEDIUM zlib masih tercatat. |
| 2026-12-14 | 1.3 | Integrasikan backend lokal atas permintaan pengguna: login tetap Supabase, dashboard/reservasi melalui gateway/API Express ke PostgreSQL Supabase. Policy versi 2 mengizinkan IP backend TCP 3000 dari gateway. | Konfigurasi dan tes lokal lulus; scan image baru, runtime Docker/browser/cloud, serta firewall egress backend belum diverifikasi/diterapkan. |
| 2026-12-14 | 1.4 | Perluas source policy ke backend; pin endpoint IPv4 publik dari konfigurasi melalui `/etc/hosts` dan tutup DNS runtime. Tambahkan guard Node sebelum impor API; pertahankan Distroless dan gate UNKNOWN. | Kebutuhan Auth/SQL tetap memakai hostname TLS asli, tanpa izin seluruh internet atau privilege tambahan aplikasi. Sintaks nftables ketiga peran diperiksa di helper terisolasi; belum diterapkan pada aplikasi karena image blocked. |

## 10. Implementasi network policy versi 1.2

Bagian ini adalah catatan historis 13 Desember. Konfigurasi baru, startup tiga
service, serta batas cakupan versi 1.4 dijelaskan di awal dokumen.

### Yang sudah diterapkan

- Daftar izin ada di [network-policy.json](../../devsecops/security/3-3-network-cloud/network-policy.json). Validator tepercaya menolak pelebaran akses, field tak dikenal, wildcard, dan perintah bebas dari kandidat PR.
- [Controller](../../devsecops/scripts/3-3-network-cloud/network-policy.mjs) membuat ulang hanya pasangan frontend/gateway pada lingkungan yang dipilih; defaultnya lokal. Tidak ada deployment staging/produksi live pada pekerjaan ini.
- [Adapter namespace](../../devsecops/scripts/3-3-network-cloud/firewall/namespace.mjs) memasang tabel nftables `inet reservasi_policy` secara atomik pada masing-masing container. Input, output, dan forwarding default drop. Aturan tidak menyentuh namespace host maupun container lain.
- Gateway menerima trafik pada alamat edge TCP `8080` yang dipublikasikan di loopback host; koneksi baru keluar hanya ke IP frontend lingkungan yang sama pada TCP `8080`. Frontend menerima koneksi baru tersebut dan hanya boleh membalas. Health check `127.0.0.1:8080` tetap bekerja.
- DNS UDP/TCP `53`, termasuk resolver Docker `127.0.0.11` sebelum translasi alamat, ditolak. Controller membaca IP frontend dan menulis upstream Nginx sebelum startup. DNS internal tidak lagi menjadi pengecualian egress.
- [Startup guard](../../apps/frontend/start-policy.sh) menunggu penanda yang cocok dengan boot, awal proses PID 1, dan namespace jaringan. Controller baru melepas kedua layanan setelah rules kedua namespace terpasang. Kegagalan penerapan menghentikan kedua container.
- UID/GID aplikasi tetap `101:101`, filesystem read-only, capabilities kosong, dan tanpa mount host/socket. Helper root memiliki hanya `NET_ADMIN`, berjalan sementara dengan image ID tetap, lalu dihapus; privilege ini tidak diberikan ke Nginx.
- Revisi `Jenkinsfile.dev` memeriksa policy sebelum credential database digunakan. Gate infrastruktur memeriksa snapshot kandidat; gate image mengarsipkan hasil runtime dan metadata policy. Tidak ada perubahan pin/job Jenkins live.

### Bukti pengujian terbaru

| Pemeriksaan | Hasil | Batas cakupan |
|---|---|---|
| Validasi spesifikasi dan konfigurasi | 56/56 lulus | File konfigurasi, bukan pengganti tes runtime. |
| Tes modul CI | 107/107 lulus | Termasuk enam tes khusus network policy dan tes keamanan konteks build runtime. |
| Tes aplikasi | 59/59 lulus | Database PGlite lokal; bukan pengujian browser atau Supabase live baru. |
| Runtime tiga lingkungan sementara | 192/192 lulus | Termasuk port alternatif, canary hidup di edge yang sama, DNS drop counter, pelonggaran/pemulihan rules, restart/reapply, serta penolakan lintas lingkungan melalui IP dan port host. Semua resource tes dibersihkan. |
| Penerapan dan verifikasi aplikasi lokal | 78/78 lulus | Memeriksa rules aktif, identitas image, hash konfigurasi efektif, halaman/asset/health, serta Jenkins aktual. |
| Jenkins aktual | Diblokir dari kedua container; tetap dapat diakses host | TCP `192.168.65.254:8080`, yaitu IP hasil resolusi `host.docker.internal` sebelum policy. Respons HTTP 401/403 tidak dianggap sebagai pemblokiran jaringan. |
| Scan konfigurasi infrastruktur | 139 pemeriksaan, 0 temuan | Dockerfile dan policy proyek; bukan audit firewall host/cloud. |
| Scan image aplikasi dan helper | 0 HIGH/CRITICAL pada keduanya | Masing-masing masih memiliki satu temuan MEDIUM pada scan tersimpan; bukan klaim bebas kerentanan. |
| Tes alur pipeline Groovy | 6 pemeriksaan lulus | Simulasi alur, termasuk kegagalan policy menghentikan build sebelum credential database; bukan build Jenkins live. |
| Build frontend, lint, typecheck | Lulus | Dijalankan pada working tree saat implementasi. |

Image aplikasi lokal yang diverifikasi: `sha256:b93f13fb65a096318ba86bdc2b8eea45308961fc31c6eab6a849034e33490538`. Alamat aplikasi tetap `http://localhost:8081`.

Bukti lokal disimpan di `reports/network-cloud/summary.json`, `runtime.json`, `ci-tests.log`, `runtime.log`, dan `tools-image-scan.json`; scan aplikasi di `reports/image/summary.json`. Laporan memuat policy hash, rules hash, image ID, serta endpoint yang diuji. `summary.json` penerapan lokal juga memuat hash Compose efektif dan versi engine. Bukti ini perlu diarsipkan karena `reports/` tidak dilacak Git.

### Cara menjalankan dan memulihkan layanan

Untuk build, scan, dan startup melalui gate yang sudah ada:

```powershell
npm.cmd run docker:up
```

Jika image yang sesuai sudah dibangun dan dipindai, siapkan helper sekali lalu pasang ulang policy lokal:

```powershell
npm.cmd run network:policy:setup
npm.cmd run network:policy:up
npm.cmd run network:policy:verify
```

`network:policy:up` adalah pengelola startup/policy, bukan pengganti audit dependency atau scan image. Ia membuat ulang frontend/gateway lokal sehingga ada gangguan singkat. Untuk melihat bukti gunakan `npm.cmd run network:policy:inspect`. Untuk menghentikan layanan secara aman gunakan `npm.cmd run network:policy:stop`; perintah ini tidak membuka akses keluar sebagai cara rollback.

Setelah restart Docker atau container, Nginx **menunggu pemasangan policy ulang**. Jalankan `npm.cmd run network:policy:up` agar IP dan rules diperbarui sebelum startup. Belum ada pengelola otomatis yang menerapkan ulang policy setelah restart. `docker compose up --wait` saja tidak dapat melewati startup guard.

Jika setup/helper/rules tidak tersedia, perintah mengembalikan error dan layanan tidak dianggap siap. Kode keluar: `0` lulus pada cakupan perintah, `1` pelanggaran policy, `2` error/prasyarat tidak tersedia. `up` dapat memasang policy tanpa Jenkins aktif tetapi akan mencatat `jenkinsVerified: false`; `verify` mensyaratkan kontrol positif Jenkins agar C1 tidak lolos palsu.

### Yang masih dilanjutkan

1. Review revisi tepercaya, perbarui pin Jenkins live, jalankan job, lalu arsipkan bukti bertanda commit/build. Tes alur lokal tidak menyelesaikan C3.
2. Kerjakan firewall host/zona pengelolaan sebagai lapisan terpisah jika diminta. Pemblokiran sekarang ditegakkan dari namespace aplikasi, bukan melalui perubahan rules Windows.
3. Jika perlu pemulihan otomatis setelah restart, tambahkan pengelola host tepercaya yang menjalankan controller sebelum kesiapan layanan. Tetap pertahankan startup yang tertutup saat penerapan gagal.
4. Validasi ulang jika IPv6 routed diaktifkan, topologi berubah, atau ada kebutuhan baru seperti backend/telemetri. Aturan inet sudah default drop, tetapi konektivitas IPv6 routed belum diuji pada lingkungan ini.
5. Uji alur login/reservasi melalui browser dan konfigurasi cloud pada lingkungan tujuan. Konektivitas browser ke Supabase berada di luar egress container dan tidak diubah oleh implementasi ini.
6. Lanjutkan load balancing dan Suricata sesuai bagian 8 setelah pekerjaan utama yang diminta selesai.
