# Pemetaan dan tes SAST terhadap OWASP Top 10:2025

Tanggal: **14 Desember 2026, Asia/Jakarta**.

OWASP Top 10 adalah sepuluh kategori risiko, bukan sepuluh payload atau sepuluh
tes yang otomatis membuktikan aplikasi aman. Proyek menggunakan
[edisi resmi 2025](https://top10.owasp.org/2025/). Pemetaan berikut milik proyek;
OWASP tidak mensertifikasi scanner maupun kelengkapan pemeriksaannya.

## Status pekerjaan

Pemetaan, pengayaan laporan, dan tes per aturan sudah disiapkan. **Tes dan scan
belum dijalankan pada perubahan ini**, mengikuti permintaan pengguna untuk
menjalankannya sendiri. Hasil scan lama tidak membuktikan pemetaan baru lulus.
Tidak ada perubahan dependency, gate keamanan, image, container, Jenkins live,
atau database remote dalam pekerjaan pemetaan ini.

## Matriks per scanner

Semua sel yang berisi aturan mempunyai cakupan **sebagian**. Sel kosong ditulis
belum ada aturan, bukan aman. Pemetaan kontekstual adalah hubungan yang
ditinjau proyek dan dijelaskan batasnya; bukan klaim pemetaan CWE langsung OWASP.

| OWASP 2025 | ESLint security | Semgrep CE |
|---|---|---|
| [A01 — Broken Access Control](https://top10.owasp.org/2025/A01_2025-Broken_Access_Control/) | **Belum ada aturan** | API admin Supabase dipanggil dari browser. |
| [A02 — Security Misconfiguration](https://top10.owasp.org/2025/A02_2025-Security_Misconfiguration/) | **Belum ada aturan** | CORS mencerminkan origin bebas bersama credentials. |
| [A03 — Software Supply Chain Failures](https://top10.owasp.org/2025/A03_2025-Software_Supply_Chain_Failures/) | Konstruktor Buffer usang dengan argumen nonliteral. | Konstruktor Buffer usang. |
| [A04 — Cryptographic Failures](https://top10.owasp.org/2025/A04_2025-Cryptographic_Failures/) | Penggunaan nama API crypto.pseudoRandomBytes. **(kontekstual)** | Verifikasi sertifikat TLS dimatikan.<br>Hash MD5/SHA1. |
| [A05 — Injection](https://top10.owasp.org/2025/A05_2025-Injection/) | Evaluasi teks sebagai kode.<br>Teks sebagai program pada timer.<br>Pembuatan fungsi dari teks.<br>URL yang menjalankan JavaScript.<br>Perintah shell dinamis dari API child_process.exec.<br>Penonaktifan escapeMarkup pada template.<br>Penyisipan HTML mentah pada JSX React. | Evaluasi teks dengan eval.<br>Aliran input request ke shell dalam satu file.<br>Penugasan innerHTML dinamis. |
| [A06 — Insecure Design](https://top10.owasp.org/2025/A06_2025-Insecure_Design/) | **Belum ada aturan** | Mempercayai role dari body request atau metadata client. |
| [A07 — Authentication Failures](https://top10.owasp.org/2025/A07_2025-Authentication_Failures/) | **Belum ada aturan** | JWT decode atau verifikasi yang mengabaikan kedaluwarsa. |
| [A08 — Software or Data Integrity Failures](https://top10.owasp.org/2025/A08_2025-Software_or_Data_Integrity_Failures/) | Karakter bidi yang dapat menyamarkan tampilan kode. **(kontekstual)** | Memuat modul yang dipilih input request.<br>Input request masuk ke unserialize. |
| [A09 — Security Logging and Alerting Failures](https://top10.owasp.org/2025/A09_2025-Security_Logging_and_Alerting_Failures/) | **Belum ada aturan** | Password/token/header autentikasi dicatat ke log. |
| [A10 — Mishandling of Exceptional Conditions](https://top10.owasp.org/2025/A10_2025-Mishandling_of_Exceptional_Conditions/) | Flag noAssert pada API Buffer lama. **(kontekstual)**<br>Regex dengan potensi pemborosan waktu pemrosesan. **(kontekstual)** | Catch kosong menelan error.<br>Catch mengembalikan true setelah gagal. |

ESLint memiliki 12 aturan. Semgrep memiliki 15 aturan. Aturan yang sudah aktif
tetap dipertahankan; kategori yang belum tercakup oleh ESLint tidak diisi
dengan klaim tambahan. Cakupan Semgrep pada sepuluh kategori tetap sebatas
pola yang tercantum, bukan keseluruhan risiko setiap kategori.

## Daftar lengkap aturan dan tesnya

Setiap baris mempunyai satu contoh positif yang seharusnya terdeteksi dan
satu contoh negatif yang seharusnya diterima. Contoh adalah teks untuk dibaca
scanner, tidak diimpor, dijalankan, atau dikemas sebagai aplikasi.

| Scanner | Aturan | OWASP | CWE | Dasar | Yang diperiksa dan batasnya |
|---|---|---|---|---|---|
| ESLint | `no-eval` | A05 | CWE-95 | CWE/kategori | Evaluasi teks sebagai kode. Pencocokan pola kode; konteks dan risiko nyata tetap perlu ditinjau. |
| ESLint | `no-implied-eval` | A05 | CWE-95 | CWE/kategori | Teks sebagai program pada timer. Pencocokan pola kode; konteks dan risiko nyata tetap perlu ditinjau. |
| ESLint | `no-new-func` | A05 | CWE-95 | CWE/kategori | Pembuatan fungsi dari teks. Pencocokan pola kode; konteks dan risiko nyata tetap perlu ditinjau. |
| ESLint | `no-script-url` | A05 | CWE-79 | CWE/kategori | URL yang menjalankan JavaScript. Pencocokan pola kode; konteks dan risiko nyata tetap perlu ditinjau. |
| ESLint | `security/detect-child-process` | A05 | CWE-78 | CWE/kategori | Perintah shell dinamis dari API child_process.exec. Pencocokan pola kode; konteks dan risiko nyata tetap perlu ditinjau. |
| ESLint | `security/detect-disable-mustache-escape` | A05 | CWE-79 | CWE/kategori | Penonaktifan escapeMarkup pada template. Pencocokan pola kode; konteks dan risiko nyata tetap perlu ditinjau. |
| ESLint | `security/detect-new-buffer` | A03 | CWE-477 | CWE/kategori | Konstruktor Buffer usang dengan argumen nonliteral. Pencocokan pola kode; konteks dan risiko nyata tetap perlu ditinjau. |
| ESLint | `security/detect-buffer-noassert` | A10 | CWE-754 | Kontekstual | Flag noAssert pada API Buffer lama. Pemeriksaan API legacy; flag ini tidak membuktikan bypass batas pada Node modern. |
| ESLint | `security/detect-pseudoRandomBytes` | A04 | CWE-338 | Kontekstual | Penggunaan nama API crypto.pseudoRandomBytes. Indikator API legacy untuk ditinjau; tidak membuktikan kelemahan generator pada runtime Node yang dipakai. |
| ESLint | `security/detect-unsafe-regex` | A10 | CWE-1333 | Kontekstual | Regex dengan potensi pemborosan waktu pemrosesan. Pemetaan konteks exhaustion akibat input abnormal ke A10; CWE-1333 bukan entri langsung daftar CWE A10. Perlu review, bukan bukti eksploitasi. |
| ESLint | `security/detect-bidi-characters` | A08 | CWE-506 | Kontekstual | Karakter bidi yang dapat menyamarkan tampilan kode. Mendukung review integritas kode; karakter bidi saja belum membuktikan kode berbahaya atau kegagalan integritas artifact. |
| ESLint | `no-restricted-syntax` | A05 | CWE-79 | CWE/kategori | Penyisipan HTML mentah pada JSX React. Pencocokan pola kode; konteks dan risiko nyata tetap perlu ditinjau. |
| Semgrep | `owasp2025-a01-browser-admin-api` | A01 | CWE-862 | CWE/kategori | API admin Supabase dipanggil dari browser. API admin browser, bukan bukti izin API/RLS keseluruhan. |
| Semgrep | `owasp2025-a04-disabled-tls` | A04 | CWE-295 | CWE/kategori | Verifikasi sertifikat TLS dimatikan. Pola penonaktifan verifikasi sertifikat; tidak menguji handshake TLS aktual. |
| Semgrep | `owasp2025-a08-untrusted-module` | A08 | CWE-829 | CWE/kategori | Memuat modul yang dipilih input request. Pemuatan modul dari bentuk input request tertentu. |
| Semgrep | `owasp2025-a04-weak-hash` | A04 | CWE-328 | CWE/kategori | Hash MD5/SHA1. Kebutuhan keamanan hash ditentukan melalui review penggunaan. |
| Semgrep | `owasp2025-a05-dynamic-eval` | A05 | CWE-95 | CWE/kategori | Evaluasi teks dengan eval. Evaluasi dinamis, bukan seluruh jenis injection. |
| Semgrep | `owasp2025-a05-request-to-shell` | A05 | CWE-78 | CWE/kategori | Aliran input request ke shell dalam satu file. Aliran input ke exec/execSync dalam satu file; tidak mencakup seluruh API proses. |
| Semgrep | `owasp2025-a05-raw-html` | A05 | CWE-79 | CWE/kategori | Penugasan innerHTML dinamis. Penugasan innerHTML dinamis; tidak membuktikan ada atau tidaknya sanitasi lintas fungsi. |
| Semgrep | `owasp2025-a06-client-role-trust` | A06 | CWE-807 | CWE/kategori | Mempercayai role dari body request atau metadata client. Indikator keputusan keamanan dari data client; bukan validasi keseluruhan desain. |
| Semgrep | `owasp2025-a07-jwt-without-verification` | A07 | CWE-304, CWE-613 | CWE/kategori | JWT decode atau verifikasi yang mengabaikan kedaluwarsa. Decode bisa dipakai untuk inspeksi; keberadaan verifikasi lain perlu ditinjau. |
| Semgrep | `owasp2025-a08-untrusted-deserialization` | A08 | CWE-502 | CWE/kategori | Input request masuk ke unserialize. Aliran dalam satu file ke API unserialize tertentu. |
| Semgrep | `owasp2025-a09-credential-logging` | A09 | CWE-532 | CWE/kategori | Password/token/header autentikasi dicatat ke log. Pola langsung logging credential; tidak menguji kelengkapan log maupun alert. |
| Semgrep | `owasp2025-a10-empty-catch` | A10 | CWE-390 | CWE/kategori | Catch kosong menelan error. Catch kosong perlu ditinjau; tidak selalu merupakan eksploitasi. |
| Semgrep | `owasp2025-a10-fail-open` | A10 | CWE-636 | CWE/kategori | Catch mengembalikan true setelah gagal. Return true setelah kegagalan; makna keamanan hasil bergantung fungsi. |
| Semgrep | `owasp2025-a02-reflective-credential-cors` | A02 | CWE-942 | CWE/kategori | CORS mencerminkan origin bebas bersama credentials. Konfigurasi CORS tertentu; tidak memverifikasi allowlist runtime. |
| Semgrep | `owasp2025-a03-obsolete-buffer` | A03 | CWE-477 | CWE/kategori | Konstruktor Buffer usang. CWE-477/API usang; tidak menggantikan SCA dan pemeriksaan supply chain. |

## Koreksi dan batas pemetaan

- Penonaktifan verifikasi sertifikat TLS dipindahkan dari A07 ke **A04**,
  sesuai pembahasan validasi sertifikat pada [OWASP A04](https://top10.owasp.org/2025/A04_2025-Cryptographic_Failures/).
  ID aturan menjadi `owasp2025-a04-disabled-tls`; pola deteksinya tetap sama.
- Penggunaan fungsi usang, termasuk Buffer lama, berhubungan dengan
  CWE-477 yang dicantumkan [OWASP A03](https://top10.owasp.org/2025/A03_2025-Software_Supply_Chain_Failures/).
  Tes Buffer tidak menggantikan audit dependency atau integritas supply chain.
- Regex berisiko ditandai **kontekstual A10** karena potensi exhaustion dari
  input abnormal. CWE-1333 tidak tercantum langsung dalam daftar CWE A10.
  Hasil heuristik harus ditinjau dan tidak membuktikan serangan berhasil.
- Flag Buffer noAssert adalah pemeriksaan API legacy dengan hubungan
  kontekstual A10/CWE-754; bukan bukti bypass pada Node modern.
- PseudoRandomBytes dikelompokkan kontekstual pada A04 sebagai indikator API
  legacy. Nama API saja tidak membuktikan generator pada runtime yang dipakai
  lemah; review implementasi dan kebutuhan kriptografinya tetap diperlukan.
- Bidi dikelompokkan kontekstual pada A08 untuk membantu review integritas
  kode. Keberadaan karakter bidi saja tidak membuktikan kode berbahaya.
- JWT decode, catch kosong, dan penggunaan hash tertentu dapat mempunyai
  konteks yang sah. Scanner menghasilkan temuan untuk ditinjau, bukan vonis
  otomatis bahwa eksploitasi terbukti.

## Berkas dan alur tes

| Berkas | Apa yang diuji | Hubungan dengan OWASP |
|---|---|---|
| `eslint-owasp.test.mjs` | Scanner ESLint sungguhan membaca contoh positif/negatif untuk setiap 12 aturan; metadata temuan juga diperiksa. | Mengikuti kategori pada masing-masing aturan di tabel. |
| `semgrep.test.mjs` | Fixture gabungan lama tetap diperiksa; tes tambahan memindai 15 file positif dan 15 file negatif lalu memeriksa kecocokan aturan pada file masing-masing. | Memeriksa label OWASP/CWE untuk masing-masing 15 aturan. |
| `owasp.test.mjs` | Kelengkapan katalog terhadap konfigurasi aktif, keberadaan kedua kontrol setiap aturan, status cakupan, error, dan koreksi TLS. | Memvalidasi pemetaan semua kategori; bukan tes kerentanan aplikasi. |
| `sast.test.mjs` | Deteksi eval/HTML/shell, contoh aman, input rusak/hilang, laporan tersanitasi, target kelompok dan agregasi gate. | Contoh deteksi: A05; sisanya menguji keandalan alat. |
| `owasp-demo.test.mjs` | Penilaian demo menggunakan laporan simulasi: semua aturan harus terdeteksi pada file contoh; error/temuan file lain harus ditolak. | Membuktikan logika penilaian demo; tidak menjalankan scanner. |
| `../pr/console.test.mjs` | Tampilan kategori, scanner terpisah, lokasi temuan, error, serta tidak membocorkan source/secret. | Menguji laporan dan status; bukan kategori kerentanan baru. |

Tes keandalan scanner tidak diklaim sebagai uji risiko tambahan. Contohnya,
menolak file hilang tidak dihitung sebagai bukti aplikasi sudah aman dari A10.

Alur tes per aturan: siapkan file sementara -> scanner membaca contoh positif
-> aturan dan label kategori/CWE harus cocok -> ganti dengan contoh negatif
-> scanner harus menerima -> bersihkan file sementara. Pada Semgrep, contoh
dipindai sekaligus agar proses lebih singkat; kecocokan tetap diperiksa per file.

## Menjalankan sendiri

Suite tambahan untuk 10 kategori × lima target severity, file contoh permanen,
dan laporan hasil per scanner dijelaskan dalam
[panduan uji severity dan bukti SAST](UJI_SEVERITY_DAN_BUKTI_SAST.md).

Dari root repository, jalankan seluruh tes perangkat SAST:

```powershell
npm.cmd run test:sast
```

Nama tes menampilkan scanner, kategori OWASP, dan ID aturan. Target hasilnya
tidak ada tes gagal. Contoh rentan yang berhasil ditolak membuat tes lulus.
Tes ini membuat laporan sementara dan tidak menimpa hasil scan aplikasi root.

Untuk memeriksa penyajian laporan PR setelah pemetaan:

```powershell
node --test --test-reporter=spec devsecops/scripts/pr/console.test.mjs
```

Setelah tes alat selesai, scan source proyek secara terpisah:

```powershell
npm.cmd run ci:sast
```

Tes alat lulus tidak mengharuskan scan aplikasi lulus. Temuan aplikasi tetap
memblokir gate. Error scanner, kelompok target wajib kosong, dan aturan aktif
tanpa pemetaan tetap menggagalkan pemeriksaan. Demo OWASP terpisah memakai
fixture sintetis dan bukan hasil scan aplikasi; program demo dapat menulis ke
folder laporan SAST yang sama, sehingga hasilnya perlu dibedakan.

## Sumber konfigurasi dan laporan

- [Katalog aturan/kategori/CWE](../../devsecops/security/2-1-sast/owasp-2025-mapping.json).
- [Contoh positif dan negatif](../../devsecops/security/2-1-sast/fixtures/scanner-cases.json).
- [Aturan ESLint aktif](../../devsecops/config/eslint.security.config.js).
- [Aturan Semgrep aktif](../../devsecops/security/2-1-sast/owasp-2025.yaml).

Katalog dimuat dari source scanner tepercaya, termasuk saat memeriksa kandidat
PR. Kandidat tidak dapat mengubah kategorisasi scanner hanya dengan mengubah
file katalog di snapshot kandidat.

Setelah scan baru, `reports/sast/findings.json` memuat engine, aturan, lokasi,
OWASP, CWE dan dasar pemetaan. `coverage.json` menyajikan kategori per scanner:
`partial` atau `not-covered`, status engine, aturan kontekstual, dan jumlah
temuan. `null` berarti jumlah temuan belum dapat disimpulkan atau tidak ada
aturan; nilai nol hanya ditampilkan untuk kategori beraturan pada engine yang
selesai. `policy.json` menyimpan katalog yang digunakan oleh scan tersebut.
Kelompok source frontend/backend/DevSecOps/tes/config tetap terpisah dari
kategori OWASP; `groups.json` dan `inventory.json` tetap dipertahankan.

## Pengujian pelengkap yang belum dibuktikan oleh SAST

| Kategori | Pemeriksaan pelengkap |
|---|---|
| A01 | Tes izin API, RLS, dan akses antar pengguna. |
| A02 | Scan konfigurasi infrastruktur dan pemeriksaan runtime. |
| A03 | SCA, scan image, asal dependency, dan integritas pipeline. |
| A04 | Pemeriksaan TLS, penggunaan kunci, dan konfigurasi koneksi aktual. |
| A05 | Uji API/database, sanitasi HTML, dan review query SQL. |
| A06 | Threat modeling dan pengujian alur bisnis/otorisasi. |
| A07 | Uji login, token kedaluwarsa, pemulihan sesi, dan pembatasan percobaan. |
| A08 | Verifikasi artifact, sumber dependency, dan batas kepercayaan pipeline. |
| A09 | Uji pencatatan kejadian dan pengiriman alert pada runtime. |
| A10 | Uji kegagalan jaringan/database, rollback, dan respons API. |

Daftar pelengkap adalah kebutuhan verifikasi, bukan klaim bahwa tes tersebut sudah dijalankan dalam pekerjaan pemetaan ini.
