# Logging terpusat dan SIEM

Express menulis event JSON ke spool privat. Alloy mengekori file dan
mengirimkannya ke Loki. Grafana menampilkan log dan hasil kueri deteksi.
Compose ini adalah layanan observabilitas lokal yang berdiri sendiri.
Gateway, frontend, dan backend aplikasi mengikuti alur deployment terpisah.

## Menjalankan lokal

Jalankan dari root Git dengan Docker Desktop atau Docker Engine aktif.

```text
npm run siem:up
npm run dev:monitoring-api
```

Buka [dashboard Grafana](http://127.0.0.1:3301/d/booking-siem) dengan akun
`admin`. Password awal dibuat acak di `.runtime/siem/grafana-admin-password`.
Anggap file ini sebagai kredensial privat. Loki dan Alloy hanya berada di
jaringan internal Compose. Grafana dipublikasikan ke loopback, dan akses
anonim dimatikan. Untuk menghentikan stack gunakan `npm run siem:down`.
Spool dan posisi pembacaan Alloy tetap tersimpan di `.runtime/siem/`.
Data Grafana dan indeks Loki disimpan pada volume Docker yang terpisah.
Jika mengganti `CENTRAL_LOG_DIR`, gunakan direktori absolut yang sama untuk
script Compose, backend, dan kolektor audit.

Log Express memuat waktu, kategori event, status HTTP, template rute,
metode, dan durasi. Password, token, identitas pengguna, IP, URL mentah,
query string, dan isi request tidak ikut dikirim. Panel aplikasi memberi
status penulisan spool. Grafana menunjukkan log yang sudah diterima Loki.

## Mengirim audit PostgreSQL

Terapkan [migrasi ekspor audit](../../database/supabase/migrations/siem_audit_export.sql)
pada proyek Supabase yang diotorisasi, setelah skema aplikasi dan least
privilege. Untuk event perubahan role, terapkan juga
[migrasi agregat monitoring](../../database/supabase/migrations/monitoring_activity_summary.sql).
Ekspor berjalan untuk event audit baru setelah trigger dipasang. Saat pertama
diterapkan, migrasi juga mengantrekan ringkasan audit tujuh hari terakhir.

Buat login PostgreSQL khusus untuk kolektor. Berikan hanya keanggotaan
`booking_siem_reader`. Login ini memanggil fungsi baca dan acknowledgment
antrian; tabel audit asli tetap tertutup. Simpan URI login tersebut hanya di
`.env` privat pada `SIEM_AUDIT_DATABASE_URL`. Gunakan
`SIEM_AUDIT_CA_FILE` dengan path absolut jika sertifikat membutuhkan CA
khusus. Lalu jalankan satu proses kolektor per proyek.

```text
npm run siem:audit
```

Jika konfigurasi privat kolektor disimpan terpisah di
`.runtime/siem/audit-collector.env`, jalankan:

```text
node --env-file=.runtime/siem/audit-collector.env apps/backend/src/siem-audit-collector.mjs
```

Panel **Kolektor audit PostgreSQL** di Grafana menampilkan heartbeat
pembacaan sumber dalam tiga menit terakhir.

Untuk uji alur secara menyeluruh, administrator database dapat menerapkan
[dukungan event uji SIEM](../../database/supabase/migrations/siem_audit_test_event.sql)
setelah migrasi ekspor. Hanya operator yang memang punya akses tulis ke
tabel audit yang dapat membuat event ini. Contoh berikut menambah satu
entri audit berlabel uji dan tidak mengubah reservasi atau role.

```sql
INSERT INTO public.audit_logs (action, resource_type, changes)
VALUES ('SIEM_TEST', 'siem', '{"test": true}'::jsonb);
```

Cari `event="siem_test"` pada log audit PostgreSQL di Grafana.

Kolektor menulis event ke disk sebelum acknowledgment ke PostgreSQL.
Jika acknowledgment gagal, pengiriman ulang bisa menghasilkan duplikat.
Gunakan `audit_id` untuk mengenali duplikat dari proyek yang sama. Jejak
ekspor berisi kategori dan waktu event. Isi audit mentah dan identitas
tetap berada di database.

## Deteksi dan cakupan

Aturan Loki memeriksa setidaknya lima penolakan akses API atau tiga error
5xx dalam lima menit, lima respons 429, serta perubahan role. Status aturan dapat diperiksa
di Grafana. Pengiriman notifikasi ke SOC atau Alertmanager memerlukan tujuan
terpisah. Audit login Supabase Auth tetap tersedia melalui sumber Auth dan
panel agregat monitoring yang sudah ada.

Gunakan `npm run siem:drill` untuk menguji tiga sinyal secara terisolasi.
Drill menjalankan Express pada port loopback acak dan perubahan role pada
PGlite sementara. Hasilnya masuk ke panel **Uji deteksi** dan aturan berlabel
`scope=drill`. Penghitung operasional tetap memakai event aplikasi aktif.

Loki memiliki retensi tujuh hari untuk log terkumpul. Spool adalah cadangan
lokal operasional. Pantau ukurannya dan arsipkan atau bersihkan file lama
setelah memastikan Alloy sudah membacanya.
