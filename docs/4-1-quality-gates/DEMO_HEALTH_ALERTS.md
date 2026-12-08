# Demo: peringatan kesehatan server

GET /api/v1/health?alerts=1 menambahkan alerts dan alertStatus pada respons
kesehatan. Endpoint tanpa parameter tetap menghasilkan respons seperti semula.

Ambang persen sesuai dashboard:

| Metrik | Warning | Critical |
|---|---|---|
| CPU | 70 | 90 |
| RAM | 70 | 90 |
| Storage | 60 | 85 |

Setiap pembacaan berstatus ok, warning, critical, atau unknown. Total nol/data
tidak valid menjadi unknown. alertStatus memprioritaskan critical, warning,
unknown, kemudian ok. Ambang tidak bisa diganti melalui query.

Ini ringkasan metrik proses/server yang menjalankan dashboard, bukan selalu
host Jenkins. Tidak mengirim notifikasi eksternal dan tidak menggantikan alert
manager. HTTP 200 berarti pengambilan metrik berhasil, bukan seluruh metrik sehat.
Tidak ada perubahan UI, firewall, atau konfigurasi cloud.

Tes: node --test scripts/jenkins/health-alerts.test.mjs; npm run typecheck.
