# Dashboard development dan pipeline pada branch ilyas

Branch ilyas menyatukan dashboard dari development 94812a67 dengan pipeline
Jenkinsfile.dev terbaru. Halaman dashboard berada di /admin/monitoring.
Source dashboard, public assets, server, dan konfigurasi Vite dipertahankan.

## Pengujian PR

Build with Parameters pada job reservasi-pipeline: isi NOMOR_PR dengan nomor PR
branch ilyas ke development. Build manual selalu memeriksa ulang dari awal;
jadwal otomatis melewati versi yang sudah diperiksa. Konflik menghasilkan pesan
yang jelas sebelum scan. Hasil pemindaian mencatat head, base, dan calon gabungan
lokal; tidak ada merge otomatis ke development.

## Sumber data dashboard

Dashboard sudah memiliki pembaca API Jenkins pada
src/lib/monitoring/jenkins.server.ts. Atur variabel berikut pada proses server
dashboard, bukan VITE_* dan bukan repository:

- JENKINS_URL: alamat controller yang dapat dijangkau dari server dashboard.
- JENKINS_JOB: reservasi-pipeline.
- JENKINS_USER dan JENKINS_TOKEN: akun/API token dengan akses baca job.

Jika variabel tersebut belum lengkap, dashboard menampilkan data demo; keberadaan
dashboard tidak membuktikan koneksi Jenkins live. Jika dashboard di-host di cloud,
localhost merujuk server cloud, bukan laptop tempat Jenkins berjalan. Tidak ada
credential Jenkins yang ditambahkan ke repository atau bundle browser.

## Status validasi dan batas integrasi

Pipeline dan dashboard tersedia bersama, tetapi pemeriksaan keamanan belum hijau.
Pengujian sebelumnya pada kode yang sama berhenti di secrets gate untuk
src/lib/auth/preview.ts:20. SAST lokal juga melaporkan temuan. Ini perlu ditinjau,
bukan diabaikan agar demo lolos.

Dashboard memakai TanStack Start/Nitro. Helper build/image lama mengharapkan dist
frontend statis untuk Nginx, sedangkan script build produksi dashboard juga
memanggil migrasi database. Tahap build/image dan tes database perlu penyesuaian
lanjutan sebelum dapat diklaim sebagai pipeline penuh untuk dashboard ini.
Jangan menjalankan migrasi produksi sebagai bagian dari pemeriksaan PR.

PR dibuka untuk review; branch development tidak diubah oleh pekerjaan ini.
