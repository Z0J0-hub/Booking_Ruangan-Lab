# Panduan melanjutkan pekerjaan

## Baca sebelum mengubah aplikasi atau infrastruktur

1. [Serah terima 14 Desember 2026](./docs/SERAH_TERIMA_2026-12-14.md).
2. [Desain, prasyarat, dan ketentuan](./docs/3-3-network-cloud/DESAIN_DAN_KETENTUAN.md).
3. [Status dan rencana network/cloud versi 1.4](./docs/3-3-network-cloud/STATUS_DAN_RENCANA.md).
4. [Panduan backend](./apps/backend/README.md) untuk konfigurasi API/PostgreSQL/TLS.
5. [Migrasi struktur dan validasi](docs/1-1-application-design/MIGRASI_STRUKTUR_2026-12-14.md).

Dokumen serah terima adalah snapshot. Periksa kembali kondisi Docker dan hasil
scan sebelum membuat klaim keadaan terbaru. Hasil runtime versi 1.2 hanya
mencakup topologi lama gateway/frontend.

## Keputusan pengguna yang harus dipertahankan

- Login, pemulihan sesi, dan profil sesi menggunakan Supabase dari browser.
- Dashboard, ruangan, dan reservasi menggunakan API Express melalui `/api` di
  gateway. Backend membaca/menulis PostgreSQL Supabase setelah memverifikasi
  token dan memakai identitas pengguna/RLS.
- Varian backend terpilih adalah **Distroless**, melalui
  `apps/backend/Dockerfile.distroless`; frontend/gateway memakai Nginx Alpine Slim.
- Gateway dan frontend adalah dua container dari satu image. Helper nftables
  merupakan container sementara dengan image tersendiri; network/policy bukan
  container aplikasi tambahan.

## Aturan penulisan kode

Acuan penempatan file dan struktur target:
[Aturan struktur proyek](./docs/1-1-application-design/ATURAN_STRUKTUR_PROYEK.md).
Struktur target diterapkan melalui migrasi terencana; jangan memindahkan file
otomatis hanya karena membaca panduan ini.

- Semua kode baru dan perubahan kode harus ditulis tanpa komentar. Aturan ini
  berlaku untuk seluruh bahasa dan jenis kode dalam proyek, termasuk aplikasi,
  pengujian, skrip, SQL, konfigurasi, Dockerfile, infrastruktur, dan pipeline CI/CD.
- Jangan menambahkan komentar satu baris, komentar di akhir baris, komentar blok,
  komentar dokumentasi, atau kode yang dinonaktifkan melalui komentar.
- Larangan ini juga berlaku pada kode contoh, template, dan kode yang dihasilkan
  generator atau otomatisasi milik proyek. Jangan menyisipkan komentar melalui
  string atau template untuk menghasilkan file kode.
- Jangan memakai komentar untuk menonaktifkan lint, scanner, pemeriksaan tipe,
  atau gate keamanan. Perubahan aturan pemeriksaan harus dinyatakan dalam
  konfigurasi dan didokumentasikan agar dapat ditinjau.
- Gunakan nama dan struktur kode yang jelas. Letakkan penjelasan, alasan desain,
  serta panduan penggunaan di dokumentasi Markdown yang sesuai.
- Sebelum menyerahkan perubahan, periksa kode yang ditambahkan atau diubah
  terhadap aturan tanpa komentar. Dokumentasi aturan ini tidak berarti seluruh
  komentar lama di repository sudah dibersihkan.

## Ketentuan kerja dan batas keamanan

- Laporan progres, hasil pekerjaan, pemeriksaan, dan serah terima percakapan
  disampaikan di chat. Jangan membuat file laporan chat atau salinan percakapan.
  Dokumentasi teknis yang diperlukan untuk implementasi serta artifact otomatis
  pengujian/scanner tetap dibedakan dari laporan chat; jangan membuat laporan
  Markdown baru hanya untuk merangkum jawaban kepada pengguna.

- Pertahankan perubahan tracked/untracked yang sudah ada. Jangan memakai reset,
  clean, atau penghapusan massal untuk merapikan working tree.
- Jangan menganggap penyusunan laporan atau perubahan lokal sebagai instruksi
  commit, push, aktivasi Jenkins live, atau perubahan cloud.
- Gate image memblokir **HIGH/CRITICAL**. Temuan UNKNOWN tetap masuk laporan dan perlu ditinjau.
  Jangan mengganti base image, mengabaikan temuan, atau menurunkan gate hanya
  untuk membuat hasil lulus tanpa dasar yang ditinjau.
- Gateway/frontend tetap non-root, read-only, tanpa capabilities. Helper hanya
  memperoleh NET_ADMIN sementara pada namespace target; tanpa host networking,
  Docker socket, atau mount host. Backend memakai UID/GID Distroless 65532:65532.
- Firewall backend belum selesai. Jangan mengklaim seluruh aplikasi default
  deny atau seluruh container terisolasi dari Jenkins/host/LAN.
- `network:policy:up` bukan gate kerentanan image. Jangan menggunakannya sebagai
  pengganti gate lengkap yang masih blocked. Restart guard dan rules Docker/
  Windows tidak boleh dibuka secara global untuk mengatasi kegagalan startup.
- Jangan menampilkan atau menyalin credential `.env`, DATABASE_URL lengkap,
  token, password, atau service-role key ke laporan/log/frontend.
- Pertahankan verifikasi TLS PostgreSQL. CA khusus perlu konfigurasi container
  yang sesuai; jangan memakai `rejectUnauthorized: false`.
- Bedakan build/scan, tes lokal PGlite, pemeriksaan container tanpa menjalankannya,
  runtime Docker, browser, Jenkins live, dan Supabase live dalam setiap laporan.

