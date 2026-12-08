# Demo CI/CD terpisah

Skenario 3: read_only sengaja false pada Compose demo. Gate Infrastructure
Configuration harus menolak rule READ_ONLY sebelum audit, SAST, build dan image scan.
Jangan merge atau menjalankan Compose dari branch ini.

Branch demo berasal dari ilyas dan PR menuju development. Main tidak diubah.
Jenkinsfile.demo dipin ke commit terpercaya pada job terpisah, tanpa cron.
Dashboard dan Jenkinsfile.dev yang ada tetap utuh.
Pemicu dapat mengirim metadata publik PR melalui DEMO_PR_METADATA untuk
menghindari limit API anonim. Head PR, base dan source branch diverifikasi
terhadap refs Git sebelum scan dan saat finalisasi. Token tetap di pemicu lokal.

Urutan gate: snapshot merge PR yang tepat, secret seluruh snapshot, konfigurasi
container demo, audit semua dependency demo termasuk development, SAST source
demo, build Vite, scan arsip image hasil build dengan Trivy, verifikasi artifact.
Error dan temuan HIGH/CRITICAL/UNKNOWN menghentikan tahap berikutnya.
Jenkinsfile, skrip, dan dependency executable dari PR tidak dijalankan: build
memerlukan input yang sama dengan baseline demo terpercaya.

Skenario: versi aman harus SUCCESS; eval() harus FAILURE di SAST; read_only false
harus FAILURE di Infrastructure Configuration. Dua PR negatif hanya contoh
untuk ditinjau dan tidak boleh di-merge. Tidak ada credential sungguhan di fixture.

Hasil berada di artifact reports/demo-ci/summary.json dan dist/. Status Jenkins
merupakan bukti run demo; GitHub required checks belum dipasang. Cakupan ini tidak
mengklaim dashboard utama lolos, tidak menjalankan DAST/STRIDE atau migrasi DB,
dan tidak push registry maupun deploy staging/produksi.

Image demo memakai Nginx Slim dengan digest tetap, lalu memperbarui BusyBox ke
1.37.0-r32 dan zlib ke 1.4-r0 untuk menutup temuan scan pada base image. Langkah
apk berasal dari template demo terpercaya, tidak pernah dari Dockerfile PR.
Runtime kembali ke user 101:101. Arsip image final tetap dipindai tanpa
pengecualian CVE atau ignore-unfixed; HIGH/CRITICAL/UNKNOWN tetap memblokir.
