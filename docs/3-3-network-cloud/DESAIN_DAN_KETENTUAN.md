# Desain, prasyarat, dan ketentuan implementasi

Tanggal: **14 Desember 2026, Asia/Jakarta**. Dokumen ini mencatat keputusan
pengguna, batas implementasi, dan syarat validasi. Inventaris/status hasil uji
awal disimpan pada [serah terima](../SERAH_TERIMA_2026-12-14.md); perkembangan
source dan penghalang terbaru ada di [lanjutan blocker](./LANJUTAN_BLOCKER_2026-12-14.md).
Sejarah pekerjaan ada di [status versi 1.4](./STATUS_DAN_RENCANA.md).

## 1. Keputusan arsitektur pengguna

1. React berjalan di browser dan menampilkan halaman login/dashboard.
2. Login, signup, pemulihan sesi/password, dan profil sesi sendiri tetap memakai
   Supabase Auth/profil dari browser.
3. Logic/data dashboard, ruangan, dan reservasi berada di API Express. React
   memanggil `/api` dengan access token Supabase pengguna.
4. Backend memverifikasi token melalui Supabase Auth dan membaca/menulis
   PostgreSQL yang dihosting Supabase. Database tetap menyediakan RLS,
   constraint, dan audit; tidak ditambahkan container database lokal untuk
   deployment ini.
5. Gateway Nginx menjadi pintu aplikasi: halaman/asset ke frontend, `/api/` ke
   backend. Permintaan API tidak dikembalikan diam-diam ke Data API langsung.
6. Backend terpilih memakai **Distroless**; frontend/gateway memakai **Nginx
   Alpine Slim**. Resep baseline tetap disimpan sebagai referensi.

Ini menggantikan desain sebelum integrasi Express, ketika query bisnis React
masih langsung menuju Data API Supabase.

## 2. Pembagian container, image, dan helper

| Service/peran | Image terpilih | Isi utama | Cara hidup |
|---|---|---|---|
| `frontend` | `reservasi-frontend:local` | Nginx, HTML/JS/CSS React, konfigurasi dan guard | Container layanan |
| `gateway` | `reservasi-frontend:local` | Image yang sama; perintah memilih konfigurasi reverse proxy | Container layanan berbeda |
| `backend` | `reservasi-backend:local` | Runtime Node Distroless, dependency produksi, kode Express | Container layanan |
| Helper firewall | `reservasi-network-policy-tools:local` | Alpine dan executable nftables | Container sementara `--rm` |

Network Docker adalah jaringan virtual, dan network policy adalah spesifikasi
komunikasi. Keduanya bukan container aplikasi. Satu image bisa dipakai beberapa
container. Menghentikan container tidak mengubahnya menjadi image.

Node pada stage builder frontend hanya membangun React. Runtime akhir
frontend/gateway menggunakan Nginx. Backend Distroless tidak menyediakan shell
atau npm; health check dan pemeriksaan internalnya harus menggunakan Node.

Image helper tetap disimpan setelah container helper selesai. Helper tidak
mem-proxy trafik, tidak memuat gateway, dan tidak menjadi layanan jaringan
permanen. Controller di host merender rules dari policy lalu mengirimkannya ke
`nft`; kernel Linux menegakkan rules setelah helper berhenti.

## 3. Orkestrasi, jaringan, dan port

Compose lokal: `devsecops/infra/compose/docker-compose.yml`, project `library-booking-local`.

| Network | Anggota lokal | Sifat |
|---|---|---|
| `edge` | Gateway | Bridge non-internal |
| `frontend` | Gateway dan frontend | Bridge internal |
| `backend` | Gateway dan backend | Bridge non-internal; renderer firewall backend tersedia, belum diterapkan pada aplikasi |

| Port | Kebutuhan |
|---|---|
| `127.0.0.1:8081` | Pintu HTTP aplikasi lokal melalui gateway |
| Gateway container TCP `8080` | Mendengarkan trafik yang dipublikasikan dari host |
| Frontend container TCP `8080` | Tujuan gateway; tidak dipublikasikan ke host |
| Backend container TCP `3000` | Tujuan rute `/api` gateway |
| `127.0.0.1:3001` | Akses API langsung untuk pengembangan lokal |
| `127.0.0.1:8082` / `8083` | Gateway staging/produksi yang masih tanpa backend |

Pertahankan bind loopback dan pemisahan project. Nama file produksi bukan bukti
hosting publik atau cloud aktif. Network internal saja tidak menegakkan aturan
per-port/satu arah, dan network backend terpisah bukan firewall egress.

Vite development meneruskan `/api` ke `127.0.0.1:3001`. Compose menetapkan CORS
untuk `localhost:5173`, `localhost:8081`, dan `127.0.0.1:8081`; perlu ditinjau
kembali jika origin deployment berubah.

## 4. Matriks policy dan batas penegakannya

Policy source saat ini: `devsecops/security/3-3-network-cloud/network-policy.json`, versi 3.
`managedServices` mencakup `gateway`, `frontend`, dan `backend`. Versi ini belum
dipasang pada container aplikasi karena gate image Distroless masih blocked.
Kolom penegakan di bawah membedakan renderer source dari bukti runtime.

| Jalur | Kebijakan | Penegakan/batas saat ini |
|---|---|---|
| Browser host -> gateway | HTTP aplikasi lokal | Port host loopback; rules ingress gateway ke alamat edge TCP 8080 |
| Gateway -> frontend | Koneksi baru TCP 8080 | nftables, IP frontend hasil inspect |
| Gateway -> backend | Koneksi baru TCP 3000 | nftables gateway hanya ke IP backend hasil inspect, bila backend tersedia |
| Frontend -> gateway/backend/host/internet | Tidak boleh memulai koneksi baru | Default drop frontend; balasan koneksi sah tetap diizinkan |
| Gateway -> tujuan selain daftar izin | Tolak koneksi baru | Default drop gateway |
| Health gateway/frontend | Loopback TCP 8080 | Pengecualian spesifik |
| DNS gateway/frontend | Tolak DNS runtime | Resolver Docker 127.0.0.11 dan TCP/UDP 53 diblokir |
| Browser -> Supabase Auth/profil sesi | HTTPS/WSS | Berada di luar firewall container; hak data melalui Auth/RLS |
| Backend -> Supabase Auth/PostgreSQL | IP publik hasil resolusi host, TCP 443 dan port SQL konfigurasi | Renderer default drop + izin IP/port tersedia; **belum diterapkan/diuji pada aplikasi** |
| DNS backend | Tolak TCP/UDP 53 dan resolver Docker | Nama Supabase dipatok di `/etc/hosts` saat create; **belum diuji pada runtime aplikasi** |
| Backend -> Jenkins/host/LAN/lingkungan lain | Tolak koneksi baru di luar izin endpoint | Renderer tersedia; **belum ditegakkan/diuji pada aplikasi** |

`egress: []` pada frontend melarang koneksi baru, bukan paket respons. Rules
memakai connection tracking `established,related`. Hook input/output/forward
memiliki default drop; chain penjagaan DNS bekerja lebih awal.

Kebutuhan registry/npm saat build dipisahkan dari kebutuhan runtime. Jangan
membuka DNS/internet runtime frontend/gateway demi memperbaiki proses build.

## 5. Letak dan cara kerja firewall

- `network-contract.mjs`: kontrak trusted dan validasi policy.
- `firewall/namespace.mjs`, fungsi `compileRules`: template tabel
  `inet reservasi_policy`, chain, serta izin IP/port.
- `firewall/namespace.mjs`, fungsi `activatePair`: pemeriksaan container,
  pengecekan/pemasangan nftables, penulisan upstream, dan marker kesiapan.
- `network-policy.mjs`: controller Compose/startup, pemeriksaan, dan evidence.
- `backend-endpoints.mjs`: validasi URL runtime, resolusi IPv4 publik di host,
  dan override `extra_hosts` tanpa credential. Override dipakai hanya saat create.

Semua path di atas relatif terhadap `devsecops/scripts/3-3-network-cloud/`. Tidak ada
satu file `.nft` statis dengan alamat container permanen. IP ditentukan ulang
dari Docker inspect, lalu rules dipasang di namespace yang tepat.

Ketentuan:

1. Gateway/frontend berjalan sebagai `101:101`; backend sebagai `65532:65532`.
   Root filesystem read-only, capabilities dihapus, dan no-new-privileges aktif.
2. Helper saja memperoleh NET_ADMIN sementara, pada namespace jaringan target.
   Helper tidak memakai host networking, Docker socket, atau mount host.
3. Jangan memakai privileged container atau memblokir seluruh proses backend
   Docker Desktop sebagai pengganti aturan yang mempunyai cakupan tepat.
4. Firewall Windows dan firewall di VM/host/cloud merupakan lapisan berbeda;
   implementasi namespace ini tidak membuktikan lapisan tersebut sudah diatur.
5. Validasi ketat policy, IP, port, UID, mount, dan topologi harus tetap berlaku.
   Perubahan arsitektur perlu diikuti perubahan kontrak/renderer/tests yang
   konsisten; edit JSON saja tidak cukup.
6. Admin host/pemegang kendali Docker berada di luar batas perlindungan ini
   karena dapat mengganti namespace dan rules.

## 6. Startup guard dan pemulihan

Controller source versi 3 menyelesaikan hostname Auth/database dari environment
Compose di host, memilih satu IPv4 publik per hostname, lalu membuat tiga service.
Backend menerima pin melalui `/etc/hosts` Docker tanpa membuka DNS runtime.
Controller memulai container yang tertahan guard, menemukan endpoint bridge,
memasang rules pada ketiga namespace, menulis upstream, lalu melepaskan guard.
Script `apps/frontend/start-policy.sh` hanya memulai Nginx ketika marker sesuai boot,
start time PID 1, serta namespace jaringan saat itu.
`apps/backend/src/start-policy.mjs` memakai token yang sama dan menunda impor server,
termasuk koneksi database, sampai marker sah. Kegagalan startup/penerapan/verifikasi
pada perintah `up` menghentikan ketiga service. Implementasi baru belum diaktifkan.

Kontrak hanya menerima Auth HTTPS `*.supabase.co:443`, database direct
`db.*.supabase.co:5432`, atau pooler `*.pooler.supabase.com:5432/6543`.
DNS yang menghasilkan alamat privat, reserved, atau hanya IPv6 gagal sebelum
create. Pergantian IP membutuhkan create/reapply. Tidak ada izin TCP 443 umum.
IP endpoint bersama dapat melayani tenant/domain lain pada port yang sama;
pin IP tidak menyediakan pemeriksaan hostname lapisan aplikasi. Nama URL asli
serta verifikasi TLS tetap digunakan oleh backend.

Ingress API renderer menerima IP gateway pada bridge backend dan IP gateway
bridge untuk publikasi loopback development, selain health lokal. Translasi
alamat sumber Docker Desktop pada port development harus dibuktikan saat
runtime; jangan menambah rentang host/LAN untuk membuat probe lulus.

Jangan melepas guard dengan marker manual. Restart Docker/container memerlukan
penerapan ulang policy; belum ada pengelola reapply otomatis. Perubahan rules
dilakukan melalui pembuatan ulang terkontrol, bukan mengganti policy di bawah
Nginx yang sedang berjalan.

File evidence menyimpan image/container ID, endpoint, dan hash konfigurasi.
Evidence yang berbeda dari container/Compose/policy sekarang harus dianggap
stale. Pemeriksaan tidak boleh lulus berdasarkan laporan lama.

## 7. Auth, least privilege, dan operasi database

- API menerima Bearer token sesi. Token diverifikasi pada layanan Auth; user ID
  dan role dari body request atau metadata signup tidak dipercaya.
- Operasi data memakai transaksi, `SET LOCAL ROLE authenticated`, dan klaim
  pengguna yang terverifikasi. Identitas tidak boleh tertinggal pada pool.
- Koneksi database harus dapat menjalankan role yang diperlukan; pilih credential
  runtime yang sesuai, bukan menyisipkan password/service-role ke frontend.
- Mahasiswa hanya mengajukan reservasi sendiri yang pending dan membaca data
  yang diizinkan RLS. Admin hanya memutus pending dan menambah/menghapus ruangan
  tanpa riwayat. Constraint database tetap menjadi perlindungan bentrok jadwal.
- Validasi UI berguna untuk pengalaman pengguna; API dan database tetap wajib
  menegakkan batas. Pertahankan guard terhadap pengiriman ganda/status stale.
- Rute health API memeriksa koneksi database. HTTP 200 pada `/health` gateway
  hanya membuktikan frontend statis, bukan login/API/database sehat.

Startup backend hanya melakukan pemeriksaan database read-only. Jangan
menambahkan migrasi, pengisian akun, perubahan role, atau penghapusan data
otomatis saat container menyala.

## 8. Konfigurasi dan sertifikat

Gunakan `.env` lokal root sebagai sumber konfigurasi. Compose meneruskan hanya
key runtime yang tercantum pada backend, bukan seluruh `.env` ke setiap service.

| Variabel | Pemakaian |
|---|---|
| `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` | Konfigurasi publik saat build React |
| `SUPABASE_URL`, `SUPABASE_ANON_KEY` | Verifikasi token pada backend |
| `DATABASE_URL` | Koneksi PostgreSQL backend; jangan dicetak atau masuk build arg |
| `PORT` | Dalam backend Compose ditetapkan 3000 |
| `CORS_ORIGIN` | Standalone Node; Compose lokal menetapkan origin-nya sendiri |
| `DB_SSL_CA_FILE` | Didukung startup Node, tetapi belum diteruskan/mounted oleh Compose |

Jangan menimpa `.env` yang sudah bekerja. Semua VITE_* masuk ke hasil frontend
publik dan tidak boleh memuat credential server. Jangan menyalin nilai secret
ke dokumen, log, atau contoh perintah.

PostgreSQL harus memakai TLS dengan verifikasi sertifikat. Bila CA khusus
diperlukan, sertifikat host harus tersedia di path container yang benar melalui
konfigurasi read-only yang diperiksa. Menetapkan path Windows dalam environment
tidak membuat file tersebut tersedia di container. File CA historis yang ada
bukan bukti cloud sudah terhubung dengan konfigurasi baru.

## 9. Gate dan perintah operasional

| Perintah | Cakupan |
|---|---|
| `docker image ls`, `docker ps -a` | Inventaris tanpa menyalakan aplikasi |
| `npm.cmd run ci:segmentation` | Validasi Compose/hardening statis |
| `npm.cmd run test:app` | Tes client/auth/reservasi dan SQL PGlite lokal |
| `npm.cmd --prefix apps/backend test` | Tes API/logic dengan database lokal |
| `npm.cmd run ci:infra` | Scan konfigurasi Dockerfile/Compose |
| `npm.cmd run docker:scan` | Gate lokal dan build/scan image tanpa startup aplikasi |
| `npm.cmd run docker:up` | Gate lokal, build/scan, lalu startup controller jika gate lulus |
| `npm.cmd run network:policy:setup` | Build helper; bukan scan kerentanan image aplikasi |
| `npm.cmd run network:policy:up` | Membuat ulang/start service dan memasang policy; bukan pengganti gate image |
| `npm.cmd run network:policy:verify` | Verifikasi runtime; memerlukan kontrol positif Jenkins aktual |
| `npm.cmd run network:policy:stop` | Menghentikan service project tanpa membuka firewall |

Gate image menolak HIGH dan CRITICAL. Temuan UNKNOWN, MEDIUM, dan LOW tetap dilaporkan. Status blocked/error tidak
boleh ditulis sebagai passed, sekalipun jumlah HIGH/CRITICAL nol.

`docker compose up` biasa tidak melepaskan guard Nginx. Perintah langsung untuk
menjalankan backend tersedia untuk development, tetapi tidak membuktikan gate
atau firewall lengkap dan tidak menjadi cara melewati blocker deployment.

## 10. Syarat sebelum mengklaim runtime network/cloud selesai

1. Scan image/konfigurasi untuk image yang benar-benar dipakai sudah lulus pada
   gate yang berlaku; identitas dan hash arsip cocok.
2. Backend mempunyai desain egress yang sesuai endpoint Auth/PostgreSQL, DNS,
   TLS/CA, dan jalur host yang sebenarnya. Izin port 443 untuk seluruh internet
   bukan pengganti pembatasan endpoint yang dimaksud.
3. Uji koneksi sah dan terlarang dengan kontrol positif. Koneksi ke layanan
   yang sedang mati atau kegagalan resolver tidak membuktikan firewall bekerja.
4. Uji Jenkins aktual dari setiap container yang diklaim terisolasi. Respons
   HTTP 401/403 berarti layanan tetap terjangkau dan bukan pemblokiran jaringan.
5. Buktikan route API gateway, token, RLS, perubahan data, dan kegagalan aman
   dalam alur browser. Gunakan data/proyek uji yang sesuai untuk operasi tulis.
6. Uji restart/reapply, DNS TCP/UDP, port alternatif, arah koneksi, dan lintas
   lingkungan. Laporkan IPv6 hanya sesuai ketersediaan serta pengujian nyata.
7. Arsipkan hasil bertanggal dengan snapshot kode, image ID, hash policy/rules,
   environment dan batas cakupan. `reports/` tidak dilacak Git.
8. Bukti Jenkins live, firewall host, cloud, load balancing, dan IDS dilaporkan
   terpisah sesuai implementasi yang benar-benar ada.

Runner runtime lama yang hanya membuat gateway/frontend tidak memenuhi
pembuktian backend. Staging/produksi juga belum dapat disebut mendukung alur
dashboard penuh sampai backend serta konfigurasi lingkungannya disediakan.

## 11. Ketentuan pemeliharaan repository

Pertahankan working tree yang sudah ada; jangan membuang file untracked atau
mengganti seluruh perubahan dengan HEAD lama. Simpan laporan tanpa credential.
Commit/push dan aktivasi job Jenkins live mengikuti cakupan tugas pengguna.

Base image terpilih dipin digest. Tag lokal bersifat mutable, sehingga label
`local` atau sebutan final tidak menggantikan pemeriksaan ID dan scan. Perubahan
resep, dependency, konfigurasi yang dibundel, atau source API/frontend memerlukan
build/scan ulang sebelum image baru dipakai sebagai bukti.

