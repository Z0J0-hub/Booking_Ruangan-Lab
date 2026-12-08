# Demo: filter riwayat Jenkins

Endpoint dashboard mendukung parameter opsional status dan limit:

- /api/v1/admin/jenkins/builds?status=FAILURE&limit=3
- /api/v1/admin/jenkins/builds?status=RUNNING

Status yang didukung: SUCCESS, FAILURE, UNSTABLE, NOT_BUILT, RUNNING.
Limit 1-10. Filter diterapkan pada sepuluh build yang sudah dimuat, bukan seluruh
history Jenkins. Tanpa parameter, respons tetap sama. Parameter tidak valid
menghasilkan HTTP 400 sebelum menghubungi Jenkins. Gate admin yang ada tetap
dijalankan oleh route. Tanpa konfigurasi Jenkins, source tetap demo.

Tes: node --test scripts/jenkins/build-query.test.mjs; npm run typecheck.
Ini fitur API; belum ada kontrol filter baru di tampilan dashboard.
