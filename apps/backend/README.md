# Express + Supabase PostgreSQL

Backend API reservasi menggunakan PostgreSQL (`pg`) dan tabel Supabase yang
sudah ada: `public.profiles`, `public.rooms`, dan `public.bookings`.
Login, pendaftaran, logout, dan pemulihan password tetap melalui Supabase Auth.
Backend tidak lagi memerlukan JWT_SECRET, MySQL, bcrypt, atau SMTP.

## Status integrasi

Frontend memanggil `/api/dashboard`, `/api/rooms`, dan `/api/bookings` melalui
gateway untuk data dashboard, ruangan, dan reservasi. Browser tetap memakai
Supabase Auth untuk login serta memuat profil sesi sendiri. Setiap permintaan
API membawa Bearer token dari sesi Supabase; backend memverifikasinya sebelum
menjalankan SQL dengan `SET LOCAL ROLE authenticated` dan identitas pengguna.
Konfigurasi lokal sudah disambungkan. Guard dan firewall backend versi 3 tersedia
di source, tetapi belum diterapkan pada container aplikasi. Image Distroless
tetap blocked oleh tiga UNKNOWN libc6; runtime Docker/cloud dan Jenkins live
belum diverifikasi pada perubahan ini. Lihat
[lanjutan blocker](../../docs/3-3-network-cloud/LANJUTAN_BLOCKER_2026-12-14.md).

## Konfigurasi runtime

Gunakan satu .env di root proyek, mengikuti .env.example di root.
Jika .env sudah ada, tambahkan variabel backend tanpa menimpa konfigurasi frontend.
Isi secara lokal, jangan kirim kredensial ke chat atau commit ke Git:

- SUPABASE_URL: URL proyek Supabase yang sama dengan frontend.
- SUPABASE_ANON_KEY: publishable atau legacy anon key proyek tersebut.
- DATABASE_URL: PostgreSQL URI dari menu Connect Supabase. Ini bukan URL Data API.
  Gunakan pooler jika koneksi direct IPv6 tidak tersedia. Salin host, port, dan
  username dari dashboard; jangan menebaknya. Encode karakter khusus password.
- CORS_ORIGIN: origin frontend yang diizinkan, dipisahkan koma jika lebih dari satu.
- DB_SSL_CA_FILE (opsional): lokasi CA database Supabase, jika dibutuhkan untuk
  verifikasi sertifikat. Untuk Docker, mount sertifikat read-only dan gunakan
  path di dalam container. Jangan mematikan verifikasi TLS.

Parameter query pada `DATABASE_URL` diabaikan agar tidak menimpa host, port,
atau verifikasi TLS di konfigurasi `pg`. Gunakan authority/path URI untuk tujuan
database dan `DB_SSL_CA_FILE` untuk CA khusus; opsi pool ditetapkan backend.

Backend Node membaca .env root baik dijalankan dari root maupun folder backend.
Environment yang sudah ada tidak ditimpa. Docker tidak otomatis membaca file ini;
dari root, berikan dengan --env-file .env. File .env tidak disalin ke image.
Jangan memasukkan DATABASE_URL, password, atau token sebagai build argument.

Gunakan role koneksi database yang dapat SET ROLE authenticated (role koneksi
Supabase yang sesuai, atau role khusus dengan keanggotaan authenticated).
Setiap operasi API menjalankan transaksi dengan SET LOCAL ROLE authenticated dan
identitas pengguna yang sudah diverifikasi. RLS serta audit auth.uid() tetap aktif;
identitas tidak tertinggal di koneksi pool setelah commit atau rollback.

Backend memverifikasi Bearer token lewat Supabase Auth /auth/v1/user, bukan sekadar
membaca isi JWT. Peran admin dibaca dari profiles, tidak dari metadata kiriman client.

## Skema

Startup hanya memeriksa keberadaan tabel, tanpa membuat tabel atau akun admin.
docs/archive/mysql/schema.sql adalah arsip MySQL, bukan migrasi PostgreSQL, dan tidak disalin
ke image. Jangan jalankan file tersebut pada Supabase.
Gunakan panduan database/supabase/README.md untuk pemeriksaan/migrasi skema, terutama RLS,
constraint jadwal/bentrok, trigger profil, dan audit. Jangan menerapkan ulang
initial_schema.sql pada proyek yang sudah memiliki tabel.
Backend mengikuti alur pending -> approved / rejected (cancelled dengan awalan
Ditolak:). Keputusan yang sudah diproses tidak dapat diubah. Check-in QR dan
pembatalan otomatis dari backend MySQL lama tidak diaktifkan karena tidak sesuai
skema Supabase sekarang.

## Endpoint

- GET /health atau /api/health: 200 dengan {"status":"ok"} jika database merespons;
  503 jika database tidak tersedia. Tidak membutuhkan token.
- GET /api/rooms: daftar ruangan.
- GET /api/dashboard: statistik dan jadwal mendatang sesuai hak akses pengguna.
- POST /api/rooms dan DELETE /api/rooms/:id: tambah/hapus ruangan, hanya admin;
  ruangan dengan riwayat tidak boleh dihapus. Edit ruangan tidak disediakan.
- GET /api/bookings: reservasi sesuai hak akses RLS.
- POST /api/bookings: body room_id, start_time, end_time (ISO dengan timezone),
  purpose. user_id berasal dari token dan status selalu pending.
- PATCH /api/bookings/:id: body action (approve/reject), reason untuk
  reject. Hanya admin; keputusan pending diperiksa dengan row lock dalam transaksi.

Semua endpoint /api selain health memerlukan Authorization: Bearer <access_token>
yang diperoleh frontend dari Supabase Auth. Endpoint login/password lama dihapus.
Database tetap menjadi perlindungan terakhir untuk jadwal bentrok dan izin akses.

## Verifikasi pengembangan

Dari backend: npm ci, npm test, dan npm run build.
Tes API menggunakan PostgreSQL sementara PGlite dan skema Supabase di repository;
tidak menghubungi atau mengubah proyek Supabase asli. Mencakup token invalid,
pemisahan data pengguna, RLS, bentrok jadwal, role admin, transisi status, audit,
serta validasi jadwal/input. Koneksi live dan image Docker harus diuji terpisah.

## Docker

`devsecops/infra/compose/docker-compose.yml` root menyediakan service `backend` bersama gateway dan
frontend. Gateway mem-proxy `/api/` ke Express TCP `3000` dengan Bearer token;
permintaan halaman/asset diteruskan ke frontend TCP `8080`. Image backend
adalah `reservasi-backend:local`, dibangun dari `Dockerfile.distroless`.
Stage dependency Node dan runtime Distroless dipin digest. Image akhir berisi
runtime Node, dependency produksi, serta kode API; shell dan npm tidak disertakan.

Isi `DATABASE_URL`, `SUPABASE_URL`, dan `SUPABASE_ANON_KEY` pada `.env` root.
Compose meneruskan hanya variabel runtime yang tercantum pada service, bukan
seluruh isi `.env`. Nilai kosong dibiarkan agar validasi konfigurasi frontend
tetap dapat berjalan tanpa credential backend; startup API menolak konfigurasi
backend yang belum lengkap. `PORT` di dalam container ditetapkan `3000`.

Untuk build, scan kedua image, dan startup tiga service melalui controller:

```powershell
npm.cmd run docker:up
```

Compose biasa atau menjalankan image Distroless langsung tidak melepas guard
backend. Guard Node menunggu marker untuk boot, PID 1, dan namespace saat ini
sebelum mengimpor server atau membuka koneksi database. Gunakan alur resmi di
atas setelah gate lulus; jangan membuat marker manual. Untuk development Node
tanpa container gunakan `npm run dev` dari backend.

Akses API utama setelah startup resmi
melalui `http://localhost:8081/api/rooms`, atau langsung pada `http://localhost:3001/api/rooms`
(memerlukan Bearer token), dan health pada `http://localhost:3001/health`.
Healthcheck bawaan image memeriksa HTTP serta koneksi database.

Compose menetapkan CORS untuk Vite `localhost:5173` dan gateway
`localhost:8081`/`127.0.0.1:8081`. Standalone Node memakai `CORS_ORIGIN` dari
`.env`. `DB_SSL_CA_FILE` tidak diteruskan
oleh Compose ini karena path sertifikat host tidak tersedia di container;
konfigurasi ini memakai trust store Node bawaan. Jika endpoint memerlukan CA
khusus, sediakan konfigurasi sertifikat read-only yang ditinjau terpisah sebelum
menjalankan API. Verifikasi TLS tetap wajib.

Container berjalan sebagai `65532:65532`, filesystem read-only, semua capabilities
dihapus, `no-new-privileges` aktif, serta resource/log dibatasi. Port host hanya
bind `127.0.0.1:3001`, dan bridge `backend` hanya dibagikan dengan gateway.
Bridge menyediakan routing, sedangkan controller versi 3 menyediakan rules
nftables backend default drop. Kode ini belum dipasang pada container aplikasi;
isolasi Jenkins/host/LAN masih membutuhkan bukti runtime baru.

Controller `network:policy:up` lokal mengelola ketiga service. Aturan nftables
dipasang pada ketiga namespace sebelum guard dilepas. Host controller membaca
endpoint Auth/database dari environment Compose, memvalidasi domain Supabase
dan port, lalu menyelesaikan IPv4 publik. Satu IP dipatok untuk setiap hostname
melalui override `extra_hosts` sementara saat create. Override tidak memuat
credential dan dihapus setelah create. Nama asli tetap dipakai oleh HTTPS dan
PostgreSQL, sehingga verifikasi TLS/SNI tetap mengikuti hostname asli.

Backend hanya mendapat egress TCP ke IP Auth pada `443` dan IP PostgreSQL pada
port konfigurasi (`5432`, atau `6543` untuk pooler). DNS TCP/UDP, resolver Docker,
dan koneksi baru lain ditolak. Ingress API dibatasi ke IP gateway pada bridge
backend serta IP bridge untuk port host loopback development; health lokal
tetap diizinkan. Alamat privat/reserved dari DNS ditolak. IPv6 egress tidak dibuka;
endpoint direct yang hanya menyediakan IPv6 ditolak sebelum create. Endpoint
custom di luar domain Supabase memerlukan perubahan kontrak yang ditinjau.

Perubahan IP memerlukan create/reapply melalui controller. Pin IP bukan filter
nama domain lapisan aplikasi: IP publik bersama dapat melayani tenant lain
pada port yang sama. TLS aplikasi tetap wajib. Gate
`docker:up` memindai kedua image; laporan backend terpisah di
`reports/image/backend-summary.json` dan `backend-identity.json`.
Staging/produksi belum menyediakan backend. Saat backend tidak tersedia,
rute API gagal tanpa fallback langsung ke Data API Supabase. Bukti runtime
terdahulu tidak mencakup alur baru ini.

Untuk menghentikan backend:

```powershell
docker compose -f devsecops/infra/compose/docker-compose.yml stop backend
```

Resep standalone baseline berikut disimpan untuk referensi di luar Compose.
Resep ini tidak menerapkan policy versi 3 dan tidak menjadi cara melewati gate
Distroless yang blocked.

Build context adalah `apps/backend/`. Jalankan perintah berikut dari root proyek.

    docker build -f apps/backend/Dockerfile -t reservasi-backend:supabase-baseline apps/backend

Jalankan dengan konfigurasi runtime lokal (bukan nilai contoh):

    docker run -d --name reservasi-supabase -p 127.0.0.1:3001:3000 --env-file .env reservasi-backend:supabase-baseline

Healthcheck menyesuaikan PORT dan memeriksa respons HTTP serta koneksi database.
Proses berjalan sebagai user node, bukan root. Dockerfile memakai Node 24 yang
dipin ke digest yang sama dengan builder frontend dalam repository.

Tag baseline MySQL lama tidak ditimpa. Hasil scan lama bukan hasil scan image baru.
Setelah /health dan alur reservasi terbukti, simpan ukuran dan scan baseline baru.
Barulah lakukan satu perubahan optimasi untuk perbandingan yang adil.
Jangan menganggap image lolos keamanan sebelum Trivy memindai hasil build baru.


## Monitoring administrator

Buka **Monitoring** pada menu administrator atau gunakan `/admin/monitoring`.
Frontend mengirim token sesi Supabase ke `GET /api/admin/monitoring` melalui
gateway. Express memverifikasi token dan role administrator di PostgreSQL.
Ringkasan reservasi memakai RLS. Health yang ditampilkan mencakup koneksi
PostgreSQL, uptime API, dan RSS proses API.

Migrasi opsional [monitoring_audit_summary.sql](../../database/supabase/migrations/monitoring_audit_summary.sql)
menambahkan fungsi baca khusus admin yang hanya mengembalikan aksi dan waktu
untuk delapan audit terkini. Terapkan secara terpisah setelah migrasi least
privilege. Dashboard tetap menampilkan reservasi dan health jika fungsi itu
belum tersedia. API tidak menjalankan migrasi saat startup.

Untuk backend Node yang berjalan langsung pada mesin dengan akses Jenkins,
atur `JENKINS_URL`, `JENKINS_JOB`, `JENKINS_USER`, dan `JENKINS_TOKEN` di
environment privat backend atau .env root. Gunakan akun/token dengan izin baca
pada job tersebut. HTTP hanya untuk localhost; alamat lain menggunakan HTTPS.
Nama folder job dapat dipisahkan dengan garis miring. API hanya mengembalikan
nomor, status, waktu, dan durasi build. Browser tidak menerima kredensial.

Deploy Docker tiga service tetap memakai kebijakan egress yang ada. Koneksi
Jenkins tidak dikonfigurasi di Compose, sehingga panel Jenkins menampilkan
status belum dikonfigurasi pada topologi itu. Dashboard mengandalkan data
aktual dan membedakan sumber yang belum dikonfigurasi dari sumber yang gagal.
