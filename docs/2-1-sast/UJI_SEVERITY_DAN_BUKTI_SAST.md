# Uji SAST: 10 kategori OWASP dan lima target skenario

## Tujuan dan batas bukti

Suite ini menyiapkan lima target: **Critical, High, Medium, Low, dan Aman**,
untuk seluruh pola yang dipetakan pada
[OWASP Top 10:2025](https://top10.owasp.org/2025/). Ada 27 aturan, sehingga
tersedia **135 file contoh** dan **270 observasi scanner**. Ringkasan laporan
memuat 50 sel kategori × target, dengan kolom ESLint dan Semgrep terpisah.

Critical/High/Medium/Low adalah label **target konteks sintetis yang masih
provisional**, bukan severity resmi dari OWASP dan bukan penilaian risiko
aplikasi yang sudah divalidasi. Aman adalah kontrol negatif, bukan tingkat
severity kerentanan. Penilaian risiko memerlukan konteks kemungkinan serangan
dan dampak, sebagaimana dibahas dalam
[OWASP Risk Rating Methodology](https://community.owasp.org/OWASP_Risk_Rating_Methodology).

Setiap contoh menyimpan asumsi akses dan dampak. Variasi empat target rentan
menggunakan pola detektor yang sama dengan variasi nama/konteks. Ini merupakan
pengulangan pola dalam konteks asumsi berbeda, bukan empat eksploitasi dengan
nilai severity yang sudah diukur. Khusus indikator API legacy dan pemetaan
kontekstual, bukti kelemahan pada runtime juga belum tersedia.

Suite membuktikan apakah aturan menemukan pola yang diharapkan dan menerima
kontrol negatif. **Suite tidak membuktikan bahwa scanner mampu menentukan
severity Low–Critical.** Scanner saat ini menghasilkan level aturan seperti
`error`, bukan estimasi risiko Low–Critical. Laporan mempertahankan perbedaan ini
melalui `targetSeverity`, `scannerSeverity`, `riskSeverityFromScanner: null`,
`severityClassificationSupported: false`, dan `severityValidated: false`.

Untuk membuktikan akurasi severity di masa berikutnya, diperlukan skenario
yang dapat dieksploitasi pada lingkungan uji, penilaian independen yang ditinjau,
dan mekanisme klasifikasi severity scanner yang dapat dibandingkan dengan
penilaian tersebut. Pekerjaan ini belum menyediakan bukti-bukti tersebut.

## File contoh dan ekspektasi

[Laporan alasan pemilihan kode](../../devsecops/security/2-1-sast/fixtures/LAPORAN_ALASAN_PEMILIHAN_KODE.md)
menjelaskan sasaran setiap baris, alasan memilih pola rentan/pembanding,
ekspektasi masing-masing scanner, dan hubungan lima target severity untuk
seluruh 135 file.

- [Manifest skenario](../../devsecops/security/2-1-sast/fixtures/severity-scenarios.json)
  berisi kategori, target severity, tujuan tes, asumsi, batas, aturan yang
  diharapkan per scanner, isi contoh pada kolom `code`, serta hash SHA256.
  Suite menulis file `.tsx` sementara saat matriks dijalankan. Nama file tetap
  dibagi menurut kategori, aturan, dan target, misalnya `A05/eslint-no-eval/critical.tsx`.
- [Pemetaan aturan](PEMETAAN_OWASP_2025.md) tetap menjadi acuan 12 aturan ESLint
  dan 15 aturan Semgrep. Aturan atau gate aplikasi tidak diturunkan oleh suite.

Masing-masing aturan mempunyai empat contoh berpola rentan dan satu kontrol
negatif. Contoh bukan program untuk dijalankan. Tidak ada credential asli,
akses database, server, atau deployment dalam suite ini.

Kedua scanner membaca semua 135 file yang sama. Untuk aturan yang memang
tumpang tindih, manifest mencantumkan ekspektasi kedua scanner. Jika suatu
scanner tidak mempunyai aturan untuk pola yang diuji, hasilnya **Belum tercakup**.
Kategori yang sama tidak otomatis berarti kedua scanner mendeteksi semua pola
di dalam kategori tersebut.

Contoh: `eval` diuji dengan ESLint `no-eval` dan Semgrep
`owasp2025-a05-dynamic-eval`. Aturan shell ESLint memerlukan pemanggilan API
`child_process` yang dikenali, sedangkan aturan shell Semgrep memerlukan
aliran input request. Karena bentuk pola berbeda, keduanya tidak otomatis
dianggap mencakup contoh shell yang sama.

## Meninjau rencana tanpa menjalankan scanner

Dari root repository:

```powershell
npm.cmd run test:sast:matrix:plan
```

Perintah ini membaca manifest, memeriksa struktur serta hash file, lalu menulis
laporan dengan status **NOT_RUN**. Perintah tidak menjalankan ESLint, Semgrep,
atau contoh kode. Ini juga tidak menjalankan berkas `.test.mjs`.

Laporan rencana tersedia di:

- `reports/sast-validation/plan/summary.html`: tampilan 50 sel beserta detail.
- `reports/sast-validation/plan/summary.md`: tabel Markdown.
- `reports/sast-validation/plan/summary.json`: seluruh rincian.
- `reports/sast-validation/plan/matrix.json`: ringkasan kategori/target.
- `reports/sast-validation/plan/details.csv`: 270 baris observasi untuk spreadsheet.
- `reports/sast-validation/plan/summary.txt`: ringkasan status dan batas bukti.

Status NOT_RUN tidak boleh disebut hasil tes lulus. Folder `reports/` diabaikan
Git; file contoh dan manifest tetap menjadi source yang dapat dilacak Git.

## Menjalankan sendiri

Untuk menguji perangkat SAST beserta penilaian laporannya:

```powershell
npm.cmd run test:sast
```

Tes unit baru `severity-report.test.mjs` memeriksa struktur 135 contoh/50 sel,
penilaian deteksi/miss/false positive/error, gap cakupan, dan larangan klaim
akurasi severity. Sebagian tes ini menggunakan hasil simulasi; hasilnya bukan
bukti bahwa 135 contoh sudah dipindai scanner sungguhan.

Untuk memindai 135 contoh dengan **dua scanner sungguhan** dan menyimpan bukti:

```powershell
npm.cmd run test:sast:matrix
```

Alurnya:

1. Validasi manifest, pemetaan aturan, dan hash source contoh.
2. Salin contoh ke `.runtime/sast-matrix-<acak>/apps/frontend/src/`.
3. Jalankan ESLint atas daftar file tersebut, lalu simpan hasil tersanitasi.
4. Jalankan Semgrep atas daftar file yang sama, lalu simpan hasil tersanitasi.
5. Cocokkan temuan menurut scanner, file, dan ID aturan yang diharapkan.
6. Simpan ringkasan kategori/target dan rincian setiap observasi.
7. Hapus hanya folder sementara milik eksekusi ini; laporan tetap disimpan.

Kode fixture tidak diimpor atau dieksekusi. Semua contoh berada pada path
frontend sementara agar aturan khusus browser Semgrep tetap diuji. Ini adalah
tata letak pengujian detektor, bukan klaim bahwa seluruh contoh termasuk kode
browser yang layak dipakai aplikasi.

## Laporan hasil aktual

Setiap eksekusi mempunyai folder `reports/sast-validation/run-<acak>/` sendiri.
File `latest.json` menunjuk eksekusi terbaru. Rencana mempunyai pointer terpisah
`latest-plan.json`, sehingga tidak menggantikan pointer hasil aktual.

| Output | Isi |
|---|---|
| `summary.html` | Test apa yang dilakukan di setiap kategori dan target; hasil kedua scanner, ekspektasi, asumsi, dan file contoh. |
| `summary.json` | Seluruh metadata, versi scanner, hash manifest, 50 sel matriks, 270 observasi, temuan per aturan dan status. |
| `matrix.json` | Ringkasan kategori × target × scanner. |
| `details.csv` | Baris kategori, target, scanner, ID skenario, test, ekspektasi, aturan terdeteksi, level aturan, hasil, dan file. |
| `summary.md` / `summary.txt` | Ringkasan yang mudah dibaca atau disalin ke dokumentasi. |
| `scanners/eslint.json` / `scanners/semgrep.json` | Hasil scanner tersanitasi untuk file sintetis pada eksekusi tersebut. |

Laporan suite terpisah dari `reports/sast/` milik scan aplikasi. Log mentah
diagnostik Semgrep lokal dapat diperbarui di `.tools/semgrep/`, seperti pada
penggunaan adapter Semgrep sebelumnya. Isi source atau credential tidak
disalin ke tabel temuan; manifest hanya memuat contoh sintetis.

## Arti hasil dan exit code

| Hasil observasi | Arti |
|---|---|
| Terdeteksi | Aturan yang diharapkan muncul pada file yang sesuai. |
| Kontrol aman diterima | Tidak ada temuan, dan scanner mempunyai aturan yang relevan untuk kontrol ini. |
| Temuan terlewat | Aturan yang seharusnya mendeteksi contoh tidak muncul. |
| Kontrol aman ditandai | Scanner menandai contoh negatif; perlu review false positive atau kontrol. |
| Temuan di luar ekspektasi | Scanner menemukan aturan lain yang belum tercantum dalam ekspektasi; tidak otomatis diabaikan. |
| Belum tercakup | Tidak ada aturan terpetakan untuk pola ini pada scanner tersebut. |
| Error scanner | Proses atau hasil scanner tidak valid; tidak dianggap bersih. |
| Belum dijalankan | Belum ada hasil scanner. |

Nilai `detectionStatus: PASSED` berarti seluruh ekspektasi detektor yang
terpetakan terpenuhi. Bila ada gap, `coverageStatus` dan status gabungan tetap
**PARTIAL**. Kondisi itu tidak boleh disebut kedua scanner lulus seluruh
OWASP atau lulus klasifikasi severity.

Exit code suite: `0` jika seluruh observasi terpetakan berhasil tanpa gap;
`1` jika ada miss, false positive, temuan tak terduga, atau gap cakupan;
`2` untuk error. Karena konfigurasi saat ini mempunyai gap, hasil PARTIAL/exit 1
tetap mungkin terjadi meskipun deteksi pola yang didukung semuanya benar.
Perintah rencana mengembalikan 0 jika rencana berhasil ditulis, dengan status
laporan tetap NOT_RUN. Gate SAST aplikasi tetap berjalan secara terpisah dan
tidak berubah oleh aturan penilaian suite ini.

## Status validasi perubahan

File contoh, manifest, runner, tes penilaian, dan laporan rencana sudah
disiapkan. Pemeriksaan pada sesi ini terbatas pada sintaks serta validasi
struktur/hash saat menyusun rencana. **Tes dan scanner belum dijalankan**,
sesuai arahan pengguna untuk menjalankan pengujian sendiri.
