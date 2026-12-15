> Catatan lokasi: path implementasi dalam snapshot ini mengikuti struktur saat laporan dibuat. Lihat [migrasi struktur](../1-1-application-design/MIGRASI_STRUKTUR_2026-12-14.md) untuk lokasi baru dan validasi terpisah.

# Ringkasan Scan Container

Sumber: sembilan laporan test-scan*.txt lokal yang dikurasi pada 8 Desember 2026. Ini hasil tersimpan, bukan scan baru. Trivy 0.76.2; total menjumlahkan semua bagian OS dan Node.js dalam tiap laporan. Angka merupakan temuan paket, bukan jumlah CVE unik. UNKNOWN seluruhnya 0.

## Image aplikasi

| Image | LOW | MEDIUM | HIGH | CRITICAL | Total | Gate HIGH/CRITICAL |
|---|---:|---:|---:|---:|---:|---|
| Backend baseline lama | 45 | 41 | 47 | 2 | 135 | DIBLOKIR |
| Backend Supabase baseline | 11 | 27 | 33 | 0 | 71 | DIBLOKIR |
| Backend distroless | 14 | 30 | 0 | 0 | 44 | LOLOS pada scan tersimpan |
| Frontend baseline/local | 57 | 24 | 28 | 5 | 114 | DIBLOKIR |
| Frontend Slim | 0 | 1 | 3 | 0 | 4 | DIBLOKIR |

Frontend baseline, frontend, dan frontend-ulang memiliki total sama dan dicatat sebagai satu baris, bukan dijumlahkan tiga kali. Backend baseline lama berbeda dari baseline Supabase.

## Base image saja

| Base image | LOW | MEDIUM | HIGH | CRITICAL | Total |
|---|---:|---:|---:|---:|---:|
| Nginx unprivileged stable-alpine | 57 | 24 | 28 | 5 | 114 |
| Nginx unprivileged 1.30.8 alpine-slim | 0 | 1 | 3 | 0 | 4 |

Scan base image tidak menggantikan scan image aplikasi.

## Minimalisasi

| Ukuran/temuan | Baseline | Kandidat | Penurunan |
|---|---:|---:|---:|
| Frontend, ukuran image | 90,8 MB | 29,9 MB | 67,1% |
| Frontend, total temuan | 114 | 4 | 96,5% |
| Backend Supabase, disk usage | 254 MB | 222 MB | 12,6% |
| Backend Supabase, content size | 63,9 MB | 56,5 MB | 11,6% |
| Backend Supabase, total temuan | 71 | 44 | 38,0% |

Ukuran berasal dari hasil pengujian sebelumnya yang diberikan pengguna. Frontend memakai Slim, multi-stage dan non-root; backend memakai distroless, dependensi produksi dan non-root. Perubahan versi paket juga berpengaruh pada penurunan temuan.

Tiga HIGH frontend Slim berasal dari satu CVE yang dilaporkan pada tiga paket. Frontend belum lolos gate. Tidak ada HIGH/CRITICAL yang dilaporkan pada backend distroless bukan jaminan semua dependency aman.

Laporan mentah lokal dihapus setelah totalnya diringkas. Detail CVE lengkap tidak dipertahankan di file ini; bila kandidat berubah, scan kandidat baru dan simpan artifact Jenkins untuk bukti run tersebut. Jangan memakai ringkasan historis untuk meloloskan build baru.
