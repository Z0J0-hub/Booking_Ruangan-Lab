# Jenkins: hanya PR menuju development

Job aktif: http://localhost:8080/job/reservasi-pipeline/ dengan Jenkinsfile.dev.
Tidak ada pilihan build branch, contoh OWASP, DAST, deployment atau latihan operasi
pada job ini. File panduan/bukti lama tetap merupakan riwayat, bukan alur aktif.

## Cara menjalankan

Pilih **Build with Parameters**, isi **NOMOR_PR** dengan nomor PR terbuka yang
tujuannya development, lalu Build. Branch asal boleh branch mana pun dalam repo
tim yang sama. Jika nomor kosong Jenkins mencari otomatis. PERIKSA_ULANG_PR
memaksa pemeriksaan manual ulang. Biarkan pengaturan publik Supabase tersimpan.

Jadwal sekitar 5 menit memeriksa PR baru/berubah selama laptop dan Jenkins menyala.
Jika tidak ada PR baru, proses selesai dengan NOT_BUILT setelah pencarian; tidak
membuat tahap pemeriksaan kosong. Tidak ada webhook atau layanan 24 jam.

## Tahap yang benar-benar dijalankan

| Tahap | Yang dilakukan |
|---|---|
| Ambil kode PR | Membaca gabungan PR dengan development dari Git, memeriksa head/base merge sesuai API dan menyalin file sebenarnya tanpa menjalankan Jenkinsfile atau hook PR. |
| Secret Detection | Gitleaks memindai seluruh file snapshot merge PR dengan konfigurasi terpercaya dari pin pipeline. API key/token/private key dan path file sensitif memblokir; error scanner juga gagal. Konfigurasi atau komentar allowlist PR tidak bisa mematikan gate. Laporan hanya rule, file dan baris; tidak menyimpan nilai atau cuplikan secret. |
| Infrastructure Configuration | Trivy membaca Dockerfile PR; aturan proyek membaca Compose dan dockerignore PR. Memeriksa non-root, filesystem read-only, pembatasan privilege, port localhost, jaringan, resource, dan log. Ini pemeriksaan konfigurasi, bukan menjalankan/memindai image container. |
| Dependency Audit | npm audit membaca package.json/package-lock.json PR, termasuk paket development. Tidak memasang paket atau menjalankan skrip lifecycle PR. Tinggi/kritis memblokir; sedang/rendah dilaporkan. Error dan lockfile tidak cocok gagal. |
| SAST OWASP Top 10 | Semgrep dan ESLint memeriksa kode PR sebenarnya. Aturan dipetakan ke OWASP Top 10:2025; semua kategori masih cakupan sebagian. Tidak menyisipkan contoh kerentanan. Nol temuan bukan jaminan aplikasi bebas semua risiko. |
| Build development | Membuat dist frontend dari salinan PR dengan mode development dan tool/dependency yang telah direview. Tidak mempublikasikan aplikasi, menjalankan server produksi, atau melakukan deployment. |
| Build and Scan Docker Image | Memasukkan dist dari build PR yang sama ke image Nginx. Dockerfile runtime dan konfigurasi Nginx berasal dari versi pipeline yang dipin, bukan Dockerfile executable dari PR. Image diekspor dan dipindai dengan Trivy; HIGH/CRITICAL/UNKNOWN serta error scanner memblokir. Tidak menjalankan container, push registry, atau deployment. |
| STRIDE Database | Penguji SQL terpercaya memeriksa RLS, role, trigger/constraint dan bukti audit pada database development yang disetujui. Memakai data uji sementara di transaksi dan selalu rollback. Tidak mengeksekusi SQL/migrasi dari PR. |
| Simpan hasil PR | Memastikan seluruh tahap wajib lolos dan PR belum berubah, lalu mencatat satu hasil akhir. |

Kesalahan pada tahap mana pun menghentikan proses. Laporan dan cleanup tetap
dijalankan. Tahap berikutnya tidak dieksekusi. Ini berbeda dari kondisi lama yang
mematikan tahap berdasarkan mode pilihan. Build tidak boleh hijau jika tahap
wajib belum selesai. Database yang tidak tersedia juga menghasilkan gagal.

## Batas build pada laptop sekarang

Jenkins masih memakai akun SYSTEM. Karena belum ada agent terpisah, build hanya
diizinkan jika file src/public, konfigurasi build, manifest dan lockfile PR sama
persis dengan baseline pipeline yang telah direview. Build memakai kode PR,
bukan mengganti kode PR dengan salinan baseline. Kode/config/dependency yang belum
direview menghasilkan BUILD_SOURCE_REVIEW_REQUIRED, bukan dilewati atau dianggap
lolos. Untuk perubahan aplikasi baru, admin harus mereview dan memperbarui pin
pipeline terlebih dahulu. Build otomatis seluruh kode anggota tanpa batas ini
memerlukan agent yang terpisah dengan hak terbatas.

Password database disimpan di Jenkins Credentials, hanya diberikan pada penguji
STRIDE terpercaya. Password tidak diberikan ke proses build, tidak ditampilkan
di form, dan tidak disimpan ke Git/artifact. CA publik berada pada
security/certificates/prod-ca-2021.crt; verifikasi TLS tetap aktif.

Tes database membuktikan perilaku skema development yang sudah terpasang, bukan
membuktikan migrasi SQL baru pada PR benar. Migrasi tidak diterapkan otomatis.

## Tempat memeriksa hasil

**Console Output** pada tahap Dependency Audit dan SAST sekarang menampilkan
ringkasan bahasa Indonesia: sumber PR/versi merge, cakupan yang diperiksa, jumlah
paket/file, jumlah temuan, batas pemblokiran, serta alasan lolos/ditolak/error.
Audit menampilkan paket dan tingkat masalah; SAST menampilkan pola setiap kategori
OWASP dan lokasi file/baris jika ditemukan masalah. Ringkasan membatasi daftar
temuan pertama agar log tetap terbaca; laporan lengkap tetap tersedia.

Ringkasan yang sama disimpan sebagai `reports/audit/ringkasan.txt` dan
`reports/sast/ringkasan.txt`. Tidak mencetak cuplikan kode, kecocokan rahasia,
credential, atau output mentah scanner. Entri paket pada lockfile mencakup paket
opsional/tidak langsung dan bukan jumlah paket yang dipasang.

Cache metadata npm disimpan di `.tools/npm-audit-cache-v1` antar-build agar tidak
mengunduh semuanya dari awal. Opsi `--prefer-online` tetap memeriksa data terbaru;
hasil audit sebelumnya tidak dipakai untuk meloloskan PR. Pengisian awal bisa lebih lama.
Audit membatasi setiap permintaan jaringan npm hingga 60 detik dan setiap proses
audit hingga 240 detik. Timeout, gangguan koneksi/DNS sementara, HTTP 429 dan 5xx
dicoba ulang satu kali setelah 2 detik (maksimal 2 percobaan keseluruhan).
Retry internal npm dimatikan agar tidak menumpuk waktu tunggu tersembunyi.
Console/laporan mencatat percobaan dan alasan dalam bahasa Indonesia.
Jika kedua percobaan gagal, build tetap gagal dan tidak mengklaim nol kerentanan.
Temuan tinggi/kritis, error TLS, proses yang dihentikan, dan laporan tidak valid
tidak dicoba ulang agar masalah keamanan/data tidak disembunyikan.
Konfigurasi ini mengikuti opsi [fetch-timeout dan fetch-retries npm](https://docs.npmjs.com/cli/v11/using-npm/config/#fetch-timeout).

Pada nomor build, buka **Artifacts**:

- reports/pr/summary.json: nomor PR, branch asal/tujuan, head/base/merge, versi alat,
  serta status setiap tahap wajib.
- reports/secrets/summary.json, summary.txt dan findings.json: hasil deteksi secret yang telah disanitasi.
- reports/infra/summary.json: temuan konfigurasi container.
- reports/audit/summary.html: laporan paket dalam bahasa Indonesia.
- reports/sast/summary.html: laporan kode dan pemetaan OWASP.
- reports/build/summary.txt dan dist: hasil build development PR.
- reports/image/summary.json dan summary.txt: status scan image, merge/scanner revision, image ID, SHA-256 arsip, paket/CVE, serta cakupan. Arsip sementara dan tag image milik pemeriksaan dibersihkan setelah scan.
- reports/stride/summary.txt dan junit.xml: setiap tes SQL dan konfirmasi rollback.

Jenkins menghentikan proses jika gagal. GitHub required checks/branch protection
belum diaktifkan, sehingga hasil Jenkins belum mengunci tombol merge GitHub.

Tahap image wajib memiliki hasil build passed dengan merge dan scanner revision
yang cocok. Konteks Docker hanya berisi dist dan konfigurasi runtime terpercaya;
source PR, .env, dependency lokal dan credential database tidak dikirim ke build.
Docker Desktop Linux Engine harus sudah berjalan dan dapat diakses akun service
Jenkins. Trivy membutuhkan koneksi registry untuk database kerentanannya; kegagalan
unduhan menghasilkan error, bukan laporan bersih. Pipeline dibatasi 45 menit.

## Pengelolaan secret dan pencegahan lokal

Credential database `supabase-stride-database-url` disimpan sebagai Secret Text
di Jenkins Credentials. Pipeline hanya mengikatnya di `withCredentials` pada
tahap STRIDE terpercaya, setelah tahap source/build/image; credential tidak
diberikan ke source PR, build image atau scanner. Nilai secret tidak boleh
menjadi parameter string build, nilai VITE_*, build ARG, file Git, atau artifact.
URL dan anon/publishable key Supabase merupakan konfigurasi publik frontend;
service_role/sb_secret_ tetap credential privat dan dilarang masuk browser.

Untuk menyimpan API token baru sebagai Jenkins Secret Text, simpan nilainya saja
di file lokal `.secrets/<nama>`, lalu jalankan:

```powershell
npm.cmd run secrets:store -- --id nama-api-token --from-file .secrets/nama-api-token
```

Sumber harus berada dalam repo lokal tetapi ignored dan untracked. CLI tidak
menerima secret lewat argument, tidak menampilkannya, dan menolak menimpa
credential lama tanpa `--replace`. Untuk rotasi, buat/ganti credential di provider
terlebih dahulu, simpan nilai baru dengan `--replace`, lalu cabut nilai lama di
provider. File credential biner gunakan tipe Secret File di Jenkins UI, dengan
binding hanya di tahap pemakainya dan di luar direktori artifact/build context.
Jenkins masking bukan perlindungan dari Jenkinsfile atau proses agent yang jahat;
hak admin/job dan akses controller harus tetap dibatasi.

Pasang Gitleaks lalu aktifkan hook pada setiap clone pengembang:

```powershell
npm.cmd run ci:secrets:setup
npm.cmd run secrets:hooks
npm.cmd run ci:secrets
npm.cmd run ci:secrets:history
```

Pre-commit memeriksa seluruh blob Git index, sehingga file kerja bersih tidak
menyembunyikan secret yang sudah di-stage. Pre-push memeriksa semua riwayat/ref
yang tersedia di clone lokal, termasuk secret yang dihapus pada commit berikutnya.
Jenkins memeriksa snapshot merge PR, bukan seluruh history remote. Hook lokal
dapat dilewati; gate CI dan branch protection diperlukan untuk enforcement di
server. Required checks GitHub masih belum dikonfigurasi, sehingga gate tidak
mencegah push langsung ke repo atau menjamin semua secret dapat dideteksi.

`.gitignore`, `.dockerignore`, dan kebijakan path melindungi .env privat, file
credential lokal, private key, file akun layanan, serta state Terraform. `.env.example`
hanya berisi placeholder; sertifikat CA publik `.crt` tetap diperbolehkan. Jangan
menulis credential asli ke fixture tes. Laporan scan redacted; file mentah dan
snapshot sementara dibersihkan. Jika secret ditemukan di riwayat, cabut/rotasi
di provider; menghapus file pada commit baru tidak mencabut credential lama.

Pengecekan akses GitHub pada sesi implementasi ini menunjukkan akun yang terhubung
bukan admin repository tim, sehingga secret scanning/push protection repository
belum dapat dikonfigurasi atau diverifikasi. Pemilik/admin repo dapat mengaktifkan
Secret scanning dan Push protection di Settings > Code security. Hook lokal dan
Jenkins bukan pengganti perlindungan push di server, dan tidak menjamin deteksi
semua format secret. Tidak ada riwayat Git yang ditulis ulang otomatis.
