# Aturan struktur proyek

## Pembagian utama

- `apps/` menyimpan source aplikasi dan konfigurasi yang khusus dimiliki setiap aplikasi.
- `database/` menyimpan skema, migrasi, kebijakan akses data, dan pengujian database.
- `devsecops/` menyimpan otomatisasi, konfigurasi pemeriksaan, kebijakan keamanan, infrastruktur, dan observabilitas.
- `docs/` menyimpan penjelasan desain, panduan, SOP, serta laporan.
- Root repository menyimpan titik masuk lintas proyek dan konfigurasi repository.
- Struktur ini menjadi acuan target. File lama dipindahkan melalui migrasi terencana dengan seluruh referensinya diperbarui, bukan otomatis saat membaca aturan ini.

## Penulisan kode tanpa komentar

- Semua kode baru dan perubahan kode ditulis tanpa komentar, sesuai `AGENTS.md`.
- Ketentuan berlaku pada aplikasi, tes, skrip, SQL, konfigurasi, Dockerfile,
  infrastruktur, dan pipeline CI/CD, dalam semua bahasa yang digunakan proyek.
- Jangan menambahkan komentar satu baris, komentar di akhir baris, komentar blok,
  komentar dokumentasi, atau kode yang dinonaktifkan melalui komentar.
- Kode contoh, template, serta output generator dan otomatisasi proyek mengikuti
  ketentuan yang sama. Jangan menghasilkan komentar melalui string atau template.
- Jangan menggunakan komentar untuk melewati lint, scanner, pemeriksaan tipe,
  atau gate keamanan. Nyatakan perubahan aturan dalam konfigurasi yang ditinjau
  dan jelaskan alasannya dalam Markdown.
- Gunakan nama variabel, fungsi, modul, dan struktur kode yang menjelaskan maksudnya.
  Simpan penjelasan desain, alasan teknis, dan panduan penggunaan di Markdown.
- Periksa kode yang ditambahkan atau diubah sebelum menyerahkan pekerjaan.
  Keberadaan aturan ini tidak membuktikan komentar lama sudah dibersihkan.

## Struktur target

```text
app/
├── apps/
│   ├── frontend/
│   │   ├── src/
│   │   ├── nginx/
│   │   ├── index.html
│   │   ├── package.json
│   │   ├── vite.config.ts
│   │   ├── Dockerfile
│   │   └── start-policy.sh
│   └── backend/
│       ├── src/
│       ├── test/
│       ├── package.json
│       └── Dockerfile.distroless
├── database/
│   └── supabase/
│       ├── migrations/
│       ├── inspection/
│       └── tests/
├── devsecops/
│   ├── scripts/
│   ├── config/
│   ├── security/
│   ├── infra/
│   │   └── compose/
│   └── observability/
├── docs/
├── .githooks/
├── .tools/
├── .runtime/
├── reports/
├── AGENTS.md
├── README.md
├── package.json
├── Jenkinsfile.dev
├── .gitignore
├── .dockerignore
└── .env.example
```

## Source aplikasi

- Kode React ditempatkan di `apps/frontend/src/`.
- HTML awal, konfigurasi Vite, TypeScript, Tailwind, dan PostCSS frontend ditempatkan di `apps/frontend/`.
- Konfigurasi Nginx untuk frontend dan gateway ditempatkan di `apps/frontend/nginx/`.
- Modul API Express, aturan bisnis, konfigurasi koneksi database, dan guard backend ditempatkan di `apps/backend/src/`.
- Tes backend ditempatkan di `apps/backend/test/`. Tes frontend boleh berdampingan dengan fitur, dengan nama yang jelas sebagai tes.
- Dockerfile dan guard frontend tetap dekat dengan aplikasi pemiliknya. Guard backend termasuk source runtime backend.
- Manifest dependency runtime ditempatkan pada aplikasi masing-masing. Root `package.json` mengatur perintah lintas proyek dan tooling bersama.
- Lokasi lockfile mengikuti model pengelolaan paket yang ditetapkan. Lockfile harus konsisten dengan manifest; jangan menduplikasi manifest root sebagai manifest frontend tanpa memisahkan perannya.
- Frontend dan gateway tetap dua container dari satu image. Pemisahan folder tidak menambah service atau mengganti pilihan image.

## Database

- SQL PostgreSQL aktif dan dokumentasi pengelolaannya ditempatkan di `database/supabase/`.
- Migrasi, kueri inspeksi, serta tes dipisahkan sesuai subfoldernya.
- Definisi skema awal diberi identitas jelas dan tidak dianggap migrasi yang boleh diterapkan ulang pada database yang sudah ada.
- SQL legacy MySQL diklasifikasikan sebagai arsip dan didokumentasikan di `docs/archive/`; jangan dicampur dengan migrasi PostgreSQL aktif.
- Pemindahan SQL tidak boleh menjalankan migrasi, mengubah role, atau menulis ke database remote.
- Database yang berjalan tetap berada di Supabase; folder database menyimpan source pengelolaannya.

## DevSecOps

- Program otomatisasi scanner, pengelola PR/Jenkins, build, pengujian keamanan, firewall, dan operasi ditempatkan di `devsecops/scripts/`.
- Tes milik program otomatisasi tetap dekat dengan programnya dan memakai penamaan tes yang konsisten.
- Konfigurasi pemanggilan alat, termasuk ESLint security dan Gitleaks, ditempatkan di `devsecops/config/`. Path konfigurasi diberikan secara eksplisit kepada alat yang memerlukannya.
- Aturan deteksi, kontrak/policy keamanan, fixture scanner, dan CA publik ditempatkan di `devsecops/security/`.
- Fixture sengaja rentan hanya dipakai oleh tes detektor; tidak dijalankan atau dikemas sebagai aplikasi.
- Compose dan definisi infrastruktur ditempatkan di `devsecops/infra/` sesuai jenisnya.
- Konfigurasi logging, monitoring, dan alert ditempatkan di `devsecops/observability/`.
- Jenkinsfile tetap di root sebagai titik masuk pipeline dan memanggil program otomatisasi melalui path yang sesuai.
- Setiap definisi Jenkinsfile tambahan harus mempunyai tujuan yang terdokumentasi; keberadaan file tidak berarti job live menggunakannya.
- Hook Git tetap di `.githooks/` dan memanggil perintah pemeriksaan yang terdokumentasi.

## Batas pemeriksaan SAST

- Kelompokkan hasil pemeriksaan menjadi source frontend, source backend, source otomatisasi DevSecOps, tes, dan konfigurasi JS/TS yang dipilih secara eksplisit.
- Source runtime frontend/backend tetap dipindai meskipun lokasinya berubah.
- Source otomatisasi DevSecOps dan tes tetap menjadi target pemeriksaan; pemisahan folder tidak boleh menghilangkannya dari gate gabungan.
- Aturan khusus browser dibatasi ke source frontend yang sesuai. Aturan umum diterapkan pada seluruh target yang relevan.
- Klasifikasi tes mencakup nama `.test.*`, `.spec.*`, dan folder `test/` atau `tests/` yang disepakati. Setiap file dihitung sekali dalam kelompok utamanya.
- Tetapkan daftar target serta pengecualian secara eksplisit dalam konfigurasi yang ditinjau. PR tidak boleh mengurangi cakupan pemeriksaan tanpa review kebijakan.
- Kecualikan dependency terpasang, output build, laporan, cache alat, dan fixture sengaja rentan dari scan source biasa. Fixture tetap diperiksa melalui tes detektor tersendiri.
- Laporkan file yang diperiksa, dikecualikan beserta alasan, dan gagal diperiksa. Kelompok wajib yang kehilangan target menghasilkan error.
- Jangan menganggap scan JS/TS otomatis mencakup SQL, shell, PowerShell, YAML, Dockerfile, Nginx, atau Jenkinsfile Groovy. Setiap format memerlukan pemeriksaan yang dinyatakan cakupannya.
- Gate gabungan harus mempertahankan kegagalan kelompok wajib; hasil satu kelompok yang lolos tidak menutupi kelompok lain yang blocked atau error.

## Hasil proses dan konfigurasi privat

- Laporan pemeriksaan ditempatkan di `reports/`, dengan pemisahan alat/kelompok dan ringkasan gabungan bila diperlukan.
- Alat lokal serta cache ditempatkan di `.tools/`; metadata kerja sementara dan arsip image ditempatkan di `.runtime/`.
- Dependency terpasang dan hasil build dipisahkan dari source dan dikecualikan dari scan source biasa.
- Credential tetap pada konfigurasi privat lokal atau penyimpanan credential yang sesuai. Jangan menaruh rahasia di `devsecops/security/` hanya karena folder itu bernama security.
- `.env.example` berisi contoh konfigurasi tanpa nilai rahasia. Jangan menyalin credential ke Markdown, laporan, build argument, image, atau frontend.
- Konfigurasi publik Supabase tetap dibedakan dari credential rahasia server.
- Pemindahan lokasi file privat harus ditangani secara khusus tanpa mencetak isi atau memasukkannya ke Git.

## Konsistensi perubahan struktur

- Perbarui import, penentuan root, working directory, perintah npm, pola scanner, fixture, dan tes sesuai path baru.
- Perbarui Docker build context, COPY, entrypoint/CMD, Compose, dan path CA sesuai lokasi file yang sebenarnya.
- Perbarui pemilihan input build PR, baseline tepercaya, validator hardening/network, dan publikasi artifact tanpa melemahkan batas kepercayaan.
- Perbarui README, tautan dokumentasi, dan panduan agen ketika acuan path berubah.
- Pertahankan perubahan tracked/untracked yang sudah ada. Jangan memakai reset, clean, atau penghapusan massal saat merapikan struktur.
- Pertahankan arsitektur, privilege container, verifikasi TLS, serta gate keamanan yang ditetapkan di AGENTS.md.
- Semua kode baru dan perubahan kode mengikuti aturan tanpa komentar. Penjelasan disimpan di Markdown.
