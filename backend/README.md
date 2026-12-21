# Legacy Express / MySQL

Folder ini menyimpan implementasi lama untuk referensi. Aplikasi aktif pada
branch Supabase menggunakan Supabase Auth, Data API, dan PostgreSQL; bukan
server ini. Compose dan Jenkinsfile.dev tidak menjalankannya atau memasang
dependency backend. Riwayat implementasi tetap tersedia di Git.

Jangan menjalankan schema.sql MySQL pada Supabase. Gunakan panduan supabase/README.md.

## Endpoint monitoring tambahan

`GET /api/v1/monitoring` (alias `GET /api/v1/metrics/network`) mengembalikan
metrik server/jaringan, event HTTP yang tersimpan di memori proses, dan
riwayat build Jenkins opsional. Endpoint memverifikasi access token Supabase dan
role `admin` dari `profiles`; `SUPABASE_URL` dan `SUPABASE_ANON_KEY` dikonfigurasi
hanya di backend. Integrasi Jenkins opsional memakai `JENKINS_URL`, `JENKINS_JOB`,
`JENKINS_USER`, dan `JENKINS_TOKEN`; jangan menaruh credential Jenkins di `VITE_*`.

Endpoint ini berada di server warisan yang tetap mensyaratkan konfigurasi database
MySQL dan `JWT_SECRET` untuk startup. Frontend Supabase yang aktif tidak menjalankan
server ini secara otomatis; deploy endpoint secara terpisah atau hubungkan melalui
reverse proxy, lalu set `VITE_API_BASE_URL` dan allowlist CORS/CSP sesuai origin.
Fallback Windows menghitung byte payload HTTP aplikasi; Linux membaca counter
interface dari `/proc/net/dev`. Data log aplikasi disimpan sementara di memori proses,
bukan retensi SIEM.
