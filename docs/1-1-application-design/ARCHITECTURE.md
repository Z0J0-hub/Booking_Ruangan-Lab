# Arsitektur aplikasi dan batas kepercayaan

Versi aktif lokal: React/TypeScript + Express + Supabase Auth/PostgreSQL.
Login dan profil sesi menggunakan Supabase langsung; dashboard, ruangan,
dan reservasi melewati Express dengan Bearer token pengguna.
Jenkinsfile utama masih template lama. Alur Git yang disepakati: **ilyas -> PR ke
development** dalam repository Z0J0-hub/Booking_Ruangan-Lab. Tidak diperlukan branch baru.

```mermaid
flowchart LR
  subgraph client[Perangkat pengguna]
    Browser[React di browser]
  end
  subgraph local[Windows lokal]
    Static[Frontend statis / server staging]
    Gateway[Gateway Nginx lokal]
    Backend[Express API lokal]
    Collector[Collector log loopback]
    Monitor[Monitor health]
    Releases[Pengelola rilis dan rollback]
    Jenkins[Jenkins gate CI]
  end
  subgraph cloud[Project Supabase]
    Auth[Auth dan sesi]
    API[Data API]
    DB[(PostgreSQL: RLS, constraint, trigger audit)]
  end
  Browser -->|HTTP localhost:8081| Gateway
  Gateway -->|halaman dan asset| Static
  Gateway -->|API dan Bearer token| Backend
  Browser -->|HTTPS + public key| Auth
  Browser -->|HTTPS + JWT profil sesi sendiri| API
  API --> DB
  Backend -->|verifikasi token HTTPS| Auth
  Backend -->|SQL TLS dan RLS authenticated| DB
  Static -->|status dan durasi, tanpa query/token| Collector
  Monitor -->|probe lokal| Static
  Monitor -->|event gangguan| Collector
  Releases --> Static
  Releases -->|hasil deployment dan rollback| Collector
  Jenkins -->|build, scan, drill| Releases
```

Browser mengakses Supabase untuk autentikasi/profil sesi. Data dashboard,
ruangan, dan reservasi memakai API Express melalui gateway. Backend memvalidasi
token dan menjalankan SQL dalam transaksi dengan role authenticated serta
identitas pengguna; identitas/role dari body request tidak dipercaya.
Public key frontend bukan secret admin. Credential DB tidak dibutuhkan
untuk build, DAST pasif, scan konfigurasi, atau drill operasi. Credential hanya
diberikan saat menjalankan backend. Konfigurasi lokal sudah disambungkan;
staging/produksi belum menyediakan backend. Egress backend belum dibatasi
oleh nftables, dan flow Docker/cloud baru belum diuji runtime.

| Batas | Risiko | Mitigasi dan bukti |
|---|---|---|
| Browser -> Auth/Data API | Identitas palsu, kebocoran data, kenaikan role | Auth/JWT, RLS, trigger role student; STRIDE SQL 14 skenario pernah lolos di project tes terpisah, bukan bukti project utama identik |
| GitHub -> Jenkins | PR mengubah scanner/Jenkinsfile | PR tidak membawa credential DB; Multibranch masih disabled sampai agent terisolasi; required checks perlu admin |
| HTTP frontend lokal | Metode tulis, path traversal, dotfile | Loopback, GET/HEAD, validasi path dan symlink; tes staging lolos |
| Frontend/monitor -> collector | Injeksi log, PII/token masuk log | Bearer acak per proses, allowlist field, batas payload, tidak mencatat URL/query/body/IP pengguna |
| Artefak -> rilis | Asset rusak atau rilis lama dimodifikasi | Manifest SHA-256, rilis tidak ditimpa, smoke test HTTP asset, rollback otomatis; tes juga menolak rollback ke rilis yang dimodifikasi |

Log lokal hanya mencakup frontend, deployment, dan monitor. Audit database tetap
berada di Supabase; ekspor log Supabase ke SIEM belum diterapkan. Diagram bukan
bukti firewall cloud, backup, TLS hosting, atau kebijakan project sudah diverifikasi.

Alur Jenkinsfile.dev: ambil PR -> secret/IaC/dependency/SAST -> build frontend
-> scan image frontend Slim -> STRIDE database -> archive. DAST dan drill operasi
tersedia sebagai alat terpisah, bukan tahap PR aktif. Deployment produksi belum
diotomatisasi. Policy IaC dan jaringan bersifat statis dan tidak membuktikan
konfigurasi firewall host, setting Supabase live, atau kepatuhan CIS penuh.

Detail ancaman aplikasi: [STRIDE_MATRIX.md](../1-2-threat-modeling/STRIDE_MATRIX.md). Status bukti:
[RUBRIK_STATUS.md](../../RUBRIK_STATUS.md).
