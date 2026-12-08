# Pemeriksaan PR sebelum merge

Build with Parameters: isi NOMOR_PR. Setiap build manual selalu memindai ulang
dari awal meskipun hasil sebelumnya sudah passed/blocked. Tidak perlu checkbox
periksa ulang. Jadwal otomatis tetap melewati versi yang sudah diperiksa.
Fail-fast tetap aktif: temuan yang memblokir menghentikan tahap berikutnya.

Pipeline menghitung kemungkinan penggabungan head PR dengan SHA branch tujuan
di repository Git terpisah, tanpa mengeksekusi kode PR atau mengubah branch tujuan.
Jika konflik, build FAILURE menampilkan PR_MERGE_CONFLICT dan daftar file ada di
reports/pr/mergeability.json. Scanner belum dijalankan. Error jaringan/Git berbeda
dari konflik dan tidak boleh dianggap lolos.

Jika tidak konflik, pipeline membuat calon commit gabungan lokal dari SHA head
dan base yang tepat serta memverifikasi kedua parent-nya. Kandidat tersebut tidak
di-push dan tidak bergantung pada referensi merge GitHub yang bisa kedaluwarsa.
Hasil scan adalah
hasil sebelum merge; pipeline tidak melakukan merge otomatis. Perubahan head atau
base setelah pemeriksaan memerlukan pemeriksaan ulang.

Bukti konflik sebelum perbaikan: Jenkins reservasi-pipeline #2540, PR #14,
head 0f621a582676449bf9d06126ec8b6f67f7d24489, base
94812a678e75b809f530a6d52285fd6ac5b0d89d. Konflik pada 65 file,
alat scan tidak dipasang dan database tidak diakses.

Resolusi PR mempertahankan source aplikasi development, konfigurasi Vite,
server, public assets, dependency aplikasi dan script deployment-nya. Script CI
ditambahkan kembali dengan dependency scanner. Aplikasi development sekarang
menggunakan TanStack Start/Nitro; hasil scan dan kompatibilitas build/image harus
dibuktikan lagi. Runtime Nginx lama hanya cocok untuk keluaran frontend statis;
jangan menganggapnya sebagai deployment server TanStack. Jangan menjalankan
script build produksi yang juga menjalankan migrasi untuk pemeriksaan PR.
