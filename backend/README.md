# Express + Supabase PostgreSQL

Backend API reservasi menggunakan PostgreSQL (`pg`) dan tabel Supabase yang
sudah ada: `public.profiles`, `public.rooms`, dan `public.bookings`.
Login, pendaftaran, logout, dan pemulihan password tetap melalui Supabase Auth.
Backend tidak lagi memerlukan JWT_SECRET, MySQL, bcrypt, atau SMTP.

## Status integrasi

Backend sudah menyediakan endpoint PostgreSQL, tetapi frontend saat ini masih
mengakses Data API Supabase langsung melalui src/features/reservations/service.ts.
Perubahan frontend agar mengirim reservasi ke Express adalah langkah integrasi
berikutnya. Mengganti backend saja tidak mengalihkan permintaan frontend.
Jenkins dan konfigurasi deployment frontend belum diubah.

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
backend/schema.sql adalah arsip MySQL, bukan migrasi PostgreSQL, dan tidak disalin
ke image. Jangan jalankan file tersebut pada Supabase.
Gunakan panduan supabase/README.md untuk pemeriksaan/migrasi skema, terutama RLS,
constraint jadwal/bentrok, trigger profil, dan audit. Jangan menerapkan ulang
initial_schema.sql pada proyek yang sudah memiliki tabel.
Backend mengikuti alur pending -> approved / rejected (cancelled dengan awalan
Ditolak:), dan pembatalan reservasi approved sebelum waktu mulai. Check-in QR dan
pembatalan otomatis dari backend MySQL lama tidak diaktifkan karena tidak sesuai
skema Supabase sekarang.

## Endpoint

- GET /health atau /api/health: 200 dengan {"status":"ok"} jika database merespons;
  503 jika database tidak tersedia. Tidak membutuhkan token.
- GET /api/rooms: daftar ruangan.
- POST /api/rooms dan PUT /api/rooms/:id: kelola ruangan, hanya admin.
- GET /api/bookings: reservasi sesuai hak akses RLS.
- POST /api/bookings: body room_id, start_time, end_time (ISO dengan timezone),
  purpose. user_id berasal dari token dan status selalu pending.
- PATCH /api/bookings/:id: body action (approve/reject/cancel), reason untuk
  reject/cancel. Hanya admin; transisi diperiksa dengan row lock dalam transaksi.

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

Build context adalah folder backend. Dari root proyek, resep build-nya:

    docker build -f backend/Dockerfile -t reservasi-backend:supabase-baseline backend

Jalankan dengan konfigurasi runtime lokal (bukan nilai contoh):

    docker run -d --name reservasi-supabase -p 127.0.0.1:3001:3000 --env-file .env reservasi-backend:supabase-baseline

Healthcheck menyesuaikan PORT dan memeriksa respons HTTP serta koneksi database.
Proses berjalan sebagai user node, bukan root. Dockerfile memakai Node 24 yang
dipin ke digest yang sama dengan builder frontend dalam repository.

Tag baseline MySQL lama tidak ditimpa. Hasil scan lama bukan hasil scan image baru.
Setelah /health dan alur reservasi terbukti, simpan ukuran dan scan baseline baru.
Barulah lakukan satu perubahan optimasi untuk perbandingan yang adil.
Jangan menganggap image lolos keamanan sebelum Trivy memindai hasil build baru.
