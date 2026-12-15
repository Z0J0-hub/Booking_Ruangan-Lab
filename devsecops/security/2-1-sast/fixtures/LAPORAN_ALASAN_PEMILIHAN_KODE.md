# Alasan pemilihan kode fixture SAST

Dokumen ini menjelaskan 135 file contoh untuk 27 aturan pada 10 kategori OWASP Top 10:2025. Isinya merupakan alasan dan ekspektasi pengujian, bukan hasil scan baru. Tes atau scanner tidak dijalankan untuk menyusun dokumen ini.

## Cara membaca file

- Baris 1, `export const scenarioId = ...`, hanya memberi identitas skenario. Baris ini bukan kelemahan yang ingin dicari.
- Baris 2 memuat pola atau beberapa statement yang menjadi sasaran scanner. Penjelasan tiap bagian ada pada bagian aturan di bawah.
- Kode hanya dibaca oleh ESLint/Semgrep. Kode contoh tidak diimpor atau dieksekusi.
- Variabel yang belum dideklarasikan adalah placeholder. Garis merah TypeScript karena nama tidak dikenal berbeda dari temuan keamanan. Kekurangan deklarasi tersebut bukan tujuan tes keamanan.
- File `.tsx` mendukung contoh JSX. Saat suite berjalan, kode dari `severity-scenarios.json` ditulis ke path frontend sementara agar aturan Semgrep khusus browser berlaku.
- Tanda **—** berarti scanner belum mempunyai aturan yang sesuai dengan bentuk contoh itu.

## Arti lima target

**Critical, High, Medium, dan Low belum merupakan severity yang terbukti dari isi file.** Pola yang sama diulang dengan nama berbeda dan diberi asumsi akses/dampak. Nama `critical_input` tidak membuat input lebih berbahaya daripada `low_input`; scanner juga tidak memberi severity berdasarkan nama tersebut. Login, hak akses, dampak bisnis, dan eksploitasi tidak disimulasikan secara nyata oleh potongan kode ini.

| Target | Alasan penggunaan label | Yang diperiksa |
|---|---|---|
| Critical | Asumsi tanpa login dan fungsi berprivilege tinggi; dampak luas pada banyak pengguna/operasi inti. | Scanner menemukan pola yang diharapkan; tingkat risiko aktual belum dinilai. |
| High | Asumsi akun biasa dapat menjangkau fungsi yang mengelola data penting layanan. | Scanner menemukan pola yang diharapkan; tingkat risiko aktual belum dinilai. |
| Medium | Asumsi perlu akun/prasyarat tambahan; dampak terbatas pada sebagian fungsi atau data. | Scanner menemukan pola yang diharapkan; tingkat risiko aktual belum dinilai. |
| Low | Asumsi lingkungan terbatas, data sintetis, dan dampak kecil. | Scanner menemukan pola yang diharapkan; tingkat risiko aktual belum dinilai. |
| Aman | Kontrol negatif: pola yang dilarang diganti dengan bentuk pembanding. | Scanner menerima pembanding tanpa temuan yang tidak diharapkan. |

Aman berarti pembanding untuk pola tertentu. JSON.parse masih dapat gagal pada JSON rusak, SHA256 bukan solusi penyimpanan password, dan nama trustedPayload/verifiedProfile bukan bukti data telah diverifikasi.

## Peta kategori

| Kategori | Aturan yang dijelaskan |
|---|---|
| A01:2025 - Broken Access Control | `owasp2025-a01-browser-admin-api` |
| A02:2025 - Security Misconfiguration | `owasp2025-a02-reflective-credential-cors` |
| A03:2025 - Software Supply Chain Failures | `security/detect-new-buffer`, `owasp2025-a03-obsolete-buffer` |
| A04:2025 - Cryptographic Failures | `security/detect-pseudoRandomBytes`, `owasp2025-a04-disabled-tls`, `owasp2025-a04-weak-hash` |
| A05:2025 - Injection | `no-eval`, `no-implied-eval`, `no-new-func`, `no-script-url`, `security/detect-child-process`, `security/detect-disable-mustache-escape`, `no-restricted-syntax`, `owasp2025-a05-dynamic-eval`, `owasp2025-a05-request-to-shell`, `owasp2025-a05-raw-html` |
| A06:2025 - Insecure Design | `owasp2025-a06-client-role-trust` |
| A07:2025 - Authentication Failures | `owasp2025-a07-jwt-without-verification` |
| A08:2025 - Software or Data Integrity Failures | `security/detect-bidi-characters`, `owasp2025-a08-untrusted-module`, `owasp2025-a08-untrusted-deserialization` |
| A09:2025 - Security Logging and Alerting Failures | `owasp2025-a09-credential-logging` |
| A10:2025 - Mishandling of Exceptional Conditions | `security/detect-buffer-noassert`, `security/detect-unsafe-regex`, `owasp2025-a10-empty-catch`, `owasp2025-a10-fail-open` |

## A01:2025 - Broken Access Control

Acuan kategori: [OWASP A01](https://top10.owasp.org/2025/A01_2025-Broken_Access_Control/).

### owasp2025-a01-browser-admin-api

**Alasan memilih kode:** Kode memanggil auth.admin.listUsers, yaitu fasilitas admin yang tidak semestinya dibundel ke browser.

**Cara mendeteksi:** Semgrep mencari rantai auth.admin.<metode> pada path frontend. ESLint belum mempunyai aturan khusus API admin.

**Alasan memilih pembanding Aman:** auth.getUser dipilih sebagai operasi pengguna sendiri, tanpa API admin.

**Dasar pemetaan:** CWE-862; pemetaan kategori/CWE proyek. **Batas:** API admin browser, bukan bukti izin API/RLS keseluruhan.

| Target | File | Isi baris 2 yang dibaca scanner | Alasan per target | ESLint | Semgrep |
|---|---|---|---|---|---|
| CRITICAL | [A01-13-CRITICAL](severity/A01/semgrep-owasp2025-a01-browser-admin-api/critical.tsx) | `critical_client.auth.admin.listUsers();` | Asumsi tanpa login dan fungsi berprivilege tinggi; dampak luas pada banyak pengguna/operasi inti. | — | Diharapkan terdeteksi: `owasp2025-a01-browser-admin-api` |
| HIGH | [A01-13-HIGH](severity/A01/semgrep-owasp2025-a01-browser-admin-api/high.tsx) | `high_client.auth.admin.listUsers();` | Asumsi akun biasa dapat menjangkau fungsi yang mengelola data penting layanan. | — | Diharapkan terdeteksi: `owasp2025-a01-browser-admin-api` |
| MEDIUM | [A01-13-MEDIUM](severity/A01/semgrep-owasp2025-a01-browser-admin-api/medium.tsx) | `medium_client.auth.admin.listUsers();` | Asumsi perlu akun/prasyarat tambahan; dampak terbatas pada sebagian fungsi atau data. | — | Diharapkan terdeteksi: `owasp2025-a01-browser-admin-api` |
| LOW | [A01-13-LOW](severity/A01/semgrep-owasp2025-a01-browser-admin-api/low.tsx) | `low_client.auth.admin.listUsers();` | Asumsi lingkungan terbatas, data sintetis, dan dampak kecil. | — | Diharapkan terdeteksi: `owasp2025-a01-browser-admin-api` |
| Aman | [A01-13-SAFE](severity/A01/semgrep-owasp2025-a01-browser-admin-api/safe.tsx) | `safe_client.auth.getUser();` | Kontrol negatif: pola yang dilarang diganti dengan bentuk pembanding. | — | Tidak ada temuan; aturan pembanding: `owasp2025-a01-browser-admin-api` |

## A02:2025 - Security Misconfiguration

Acuan kategori: [OWASP A02](https://top10.owasp.org/2025/A02_2025-Security_Misconfiguration/).

### owasp2025-a02-reflective-credential-cors

**Alasan memilih kode:** origin: true mencerminkan origin request, sementara credentials: true mengizinkan credential pada CORS.

**Cara mendeteksi:** Semgrep mencari dua opsi tersebut dalam satu pemanggilan konfigurasi. ESLint belum mempunyai aturan CORS ini.

**Alasan memilih pembanding Aman:** origin memakai variabel allowedOrigin; tes mengasumsikan allowlistnya benar dan tidak memvalidasinya pada runtime.

**Dasar pemetaan:** CWE-942; pemetaan kategori/CWE proyek. **Batas:** Konfigurasi CORS tertentu; tidak memverifikasi allowlist runtime.

| Target | File | Isi baris 2 yang dibaca scanner | Alasan per target | ESLint | Semgrep |
|---|---|---|---|---|---|
| CRITICAL | [A02-26-CRITICAL](severity/A02/semgrep-owasp2025-a02-reflective-credential-cors/critical.tsx) | `cors({ origin: true, credentials: true });` | Asumsi tanpa login dan fungsi berprivilege tinggi; dampak luas pada banyak pengguna/operasi inti. | — | Diharapkan terdeteksi: `owasp2025-a02-reflective-credential-cors` |
| HIGH | [A02-26-HIGH](severity/A02/semgrep-owasp2025-a02-reflective-credential-cors/high.tsx) | `cors({ origin: true, credentials: true });` | Asumsi akun biasa dapat menjangkau fungsi yang mengelola data penting layanan. | — | Diharapkan terdeteksi: `owasp2025-a02-reflective-credential-cors` |
| MEDIUM | [A02-26-MEDIUM](severity/A02/semgrep-owasp2025-a02-reflective-credential-cors/medium.tsx) | `cors({ origin: true, credentials: true });` | Asumsi perlu akun/prasyarat tambahan; dampak terbatas pada sebagian fungsi atau data. | — | Diharapkan terdeteksi: `owasp2025-a02-reflective-credential-cors` |
| LOW | [A02-26-LOW](severity/A02/semgrep-owasp2025-a02-reflective-credential-cors/low.tsx) | `cors({ origin: true, credentials: true });` | Asumsi lingkungan terbatas, data sintetis, dan dampak kecil. | — | Diharapkan terdeteksi: `owasp2025-a02-reflective-credential-cors` |
| Aman | [A02-26-SAFE](severity/A02/semgrep-owasp2025-a02-reflective-credential-cors/safe.tsx) | `cors({ origin: allowedOrigin, credentials: true });` | Kontrol negatif: pola yang dilarang diganti dengan bentuk pembanding. | — | Tidak ada temuan; aturan pembanding: `owasp2025-a02-reflective-credential-cors` |

## A03:2025 - Software Supply Chain Failures

Acuan kategori: [OWASP A03](https://top10.owasp.org/2025/A03_2025-Software_Supply_Chain_Failures/).

### security/detect-new-buffer

**Alasan memilih kode:** new Buffer menerima variabel, yaitu bentuk konstruktor usang yang bisa bermakna ukuran atau isi buffer.

**Cara mendeteksi:** ESLint mencari new Buffer dengan argumen nonliteral. Semgrep juga menandai konstruktor Buffer usang ini.

**Alasan memilih pembanding Aman:** Buffer.from menyatakan bahwa argumen adalah data yang disalin menjadi buffer.

**Dasar pemetaan:** CWE-477; pemetaan kategori/CWE proyek. **Batas:** Pencocokan pola kode; konteks dan risiko nyata tetap perlu ditinjau.

| Target | File | Isi baris 2 yang dibaca scanner | Alasan per target | ESLint | Semgrep |
|---|---|---|---|---|---|
| CRITICAL | [A03-07-CRITICAL](severity/A03/eslint-security-detect-new-buffer/critical.tsx) | `new Buffer(critical_input);` | Asumsi tanpa login dan fungsi berprivilege tinggi; dampak luas pada banyak pengguna/operasi inti. | Diharapkan terdeteksi: `security/detect-new-buffer` | Diharapkan terdeteksi: `owasp2025-a03-obsolete-buffer` |
| HIGH | [A03-07-HIGH](severity/A03/eslint-security-detect-new-buffer/high.tsx) | `new Buffer(high_input);` | Asumsi akun biasa dapat menjangkau fungsi yang mengelola data penting layanan. | Diharapkan terdeteksi: `security/detect-new-buffer` | Diharapkan terdeteksi: `owasp2025-a03-obsolete-buffer` |
| MEDIUM | [A03-07-MEDIUM](severity/A03/eslint-security-detect-new-buffer/medium.tsx) | `new Buffer(medium_input);` | Asumsi perlu akun/prasyarat tambahan; dampak terbatas pada sebagian fungsi atau data. | Diharapkan terdeteksi: `security/detect-new-buffer` | Diharapkan terdeteksi: `owasp2025-a03-obsolete-buffer` |
| LOW | [A03-07-LOW](severity/A03/eslint-security-detect-new-buffer/low.tsx) | `new Buffer(low_input);` | Asumsi lingkungan terbatas, data sintetis, dan dampak kecil. | Diharapkan terdeteksi: `security/detect-new-buffer` | Diharapkan terdeteksi: `owasp2025-a03-obsolete-buffer` |
| Aman | [A03-07-SAFE](severity/A03/eslint-security-detect-new-buffer/safe.tsx) | `Buffer.from(safe_input);` | Kontrol negatif: pola yang dilarang diganti dengan bentuk pembanding. | Tidak ada temuan; aturan pembanding: `security/detect-new-buffer` | Tidak ada temuan; aturan pembanding: `owasp2025-a03-obsolete-buffer` |
### owasp2025-a03-obsolete-buffer

**Alasan memilih kode:** new Buffer(128) dipilih sebagai contoh API usang, sesuai pembahasan fungsi usang pada A03.

**Cara mendeteksi:** Semgrep mencocokkan konstruktor Buffer. ESLint detect-new-buffer tidak menandai argumen literal 128; aturannya berfokus pada argumen nonliteral.

**Alasan memilih pembanding Aman:** Buffer.alloc menyatakan alokasi buffer secara eksplisit.

**Dasar pemetaan:** CWE-477; pemetaan kategori/CWE proyek. **Batas:** CWE-477/API usang; tidak menggantikan SCA dan pemeriksaan supply chain.

| Target | File | Isi baris 2 yang dibaca scanner | Alasan per target | ESLint | Semgrep |
|---|---|---|---|---|---|
| CRITICAL | [A03-27-CRITICAL](severity/A03/semgrep-owasp2025-a03-obsolete-buffer/critical.tsx) | `new Buffer(128);` | Asumsi tanpa login dan fungsi berprivilege tinggi; dampak luas pada banyak pengguna/operasi inti. | — | Diharapkan terdeteksi: `owasp2025-a03-obsolete-buffer` |
| HIGH | [A03-27-HIGH](severity/A03/semgrep-owasp2025-a03-obsolete-buffer/high.tsx) | `new Buffer(128);` | Asumsi akun biasa dapat menjangkau fungsi yang mengelola data penting layanan. | — | Diharapkan terdeteksi: `owasp2025-a03-obsolete-buffer` |
| MEDIUM | [A03-27-MEDIUM](severity/A03/semgrep-owasp2025-a03-obsolete-buffer/medium.tsx) | `new Buffer(128);` | Asumsi perlu akun/prasyarat tambahan; dampak terbatas pada sebagian fungsi atau data. | — | Diharapkan terdeteksi: `owasp2025-a03-obsolete-buffer` |
| LOW | [A03-27-LOW](severity/A03/semgrep-owasp2025-a03-obsolete-buffer/low.tsx) | `new Buffer(128);` | Asumsi lingkungan terbatas, data sintetis, dan dampak kecil. | — | Diharapkan terdeteksi: `owasp2025-a03-obsolete-buffer` |
| Aman | [A03-27-SAFE](severity/A03/semgrep-owasp2025-a03-obsolete-buffer/safe.tsx) | `Buffer.alloc(128);` | Kontrol negatif: pola yang dilarang diganti dengan bentuk pembanding. | — | Tidak ada temuan; aturan pembanding: `owasp2025-a03-obsolete-buffer` |

## A04:2025 - Cryptographic Failures

Acuan kategori: [OWASP A04](https://top10.owasp.org/2025/A04_2025-Cryptographic_Failures/).

### security/detect-pseudoRandomBytes

**Alasan memilih kode:** Nama API pseudoRandomBytes dipakai sebagai indikator API legacy yang perlu ditinjau.

**Cara mendeteksi:** ESLint mencocokkan akses properti pseudoRandomBytes. Ini tidak membuktikan generator runtime lemah. Semgrep belum mempunyai aturan untuk nama API tersebut.

**Alasan memilih pembanding Aman:** randomBytes dipilih sebagai API pembanding; tes tidak mengukur kualitas angka acaknya.

**Dasar pemetaan:** CWE-338; hubungan kontekstual yang ditetapkan proyek, bukan klaim pemetaan CWE langsung OWASP. **Batas:** Indikator API legacy untuk ditinjau; tidak membuktikan kelemahan generator pada runtime Node yang dipakai.

| Target | File | Isi baris 2 yang dibaca scanner | Alasan per target | ESLint | Semgrep |
|---|---|---|---|---|---|
| CRITICAL | [A04-09-CRITICAL](severity/A04/eslint-security-detect-pseudoRandomBytes/critical.tsx) | `critical_crypto.pseudoRandomBytes(16);` | Asumsi tanpa login dan fungsi berprivilege tinggi; dampak luas pada banyak pengguna/operasi inti. | Diharapkan terdeteksi: `security/detect-pseudoRandomBytes` | — |
| HIGH | [A04-09-HIGH](severity/A04/eslint-security-detect-pseudoRandomBytes/high.tsx) | `high_crypto.pseudoRandomBytes(16);` | Asumsi akun biasa dapat menjangkau fungsi yang mengelola data penting layanan. | Diharapkan terdeteksi: `security/detect-pseudoRandomBytes` | — |
| MEDIUM | [A04-09-MEDIUM](severity/A04/eslint-security-detect-pseudoRandomBytes/medium.tsx) | `medium_crypto.pseudoRandomBytes(16);` | Asumsi perlu akun/prasyarat tambahan; dampak terbatas pada sebagian fungsi atau data. | Diharapkan terdeteksi: `security/detect-pseudoRandomBytes` | — |
| LOW | [A04-09-LOW](severity/A04/eslint-security-detect-pseudoRandomBytes/low.tsx) | `low_crypto.pseudoRandomBytes(16);` | Asumsi lingkungan terbatas, data sintetis, dan dampak kecil. | Diharapkan terdeteksi: `security/detect-pseudoRandomBytes` | — |
| Aman | [A04-09-SAFE](severity/A04/eslint-security-detect-pseudoRandomBytes/safe.tsx) | `safe_crypto.randomBytes(16);` | Kontrol negatif: pola yang dilarang diganti dengan bentuk pembanding. | Tidak ada temuan; aturan pembanding: `security/detect-pseudoRandomBytes` | — |
### owasp2025-a04-disabled-tls

**Alasan memilih kode:** Assignment environment mematikan pemeriksaan sertifikat secara global. Opsi rejectUnauthorized: false menunjukkan bentuk pematian verifikasi pada client.

**Cara mendeteksi:** Semgrep memiliki dua alternatif pola TLS tersebut. TLS tidak benar-benar dihubungkan dalam tes. ESLint belum mempunyai aturan penonaktifan TLS.

**Alasan memilih pembanding Aman:** Client pembanding memakai rejectUnauthorized: true.

**Dasar pemetaan:** CWE-295; pemetaan kategori/CWE proyek. **Batas:** Pola penonaktifan verifikasi sertifikat; tidak menguji handshake TLS aktual.

| Target | File | Isi baris 2 yang dibaca scanner | Alasan per target | ESLint | Semgrep |
|---|---|---|---|---|---|
| CRITICAL | [A04-14-CRITICAL](severity/A04/semgrep-owasp2025-a04-disabled-tls/critical.tsx) | `process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0'; critical_client({ rejectUnauthorized: false });` | Asumsi tanpa login dan fungsi berprivilege tinggi; dampak luas pada banyak pengguna/operasi inti. | — | Diharapkan terdeteksi: `owasp2025-a04-disabled-tls` |
| HIGH | [A04-14-HIGH](severity/A04/semgrep-owasp2025-a04-disabled-tls/high.tsx) | `process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0'; high_client({ rejectUnauthorized: false });` | Asumsi akun biasa dapat menjangkau fungsi yang mengelola data penting layanan. | — | Diharapkan terdeteksi: `owasp2025-a04-disabled-tls` |
| MEDIUM | [A04-14-MEDIUM](severity/A04/semgrep-owasp2025-a04-disabled-tls/medium.tsx) | `process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0'; medium_client({ rejectUnauthorized: false });` | Asumsi perlu akun/prasyarat tambahan; dampak terbatas pada sebagian fungsi atau data. | — | Diharapkan terdeteksi: `owasp2025-a04-disabled-tls` |
| LOW | [A04-14-LOW](severity/A04/semgrep-owasp2025-a04-disabled-tls/low.tsx) | `process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0'; low_client({ rejectUnauthorized: false });` | Asumsi lingkungan terbatas, data sintetis, dan dampak kecil. | — | Diharapkan terdeteksi: `owasp2025-a04-disabled-tls` |
| Aman | [A04-14-SAFE](severity/A04/semgrep-owasp2025-a04-disabled-tls/safe.tsx) | `safe_client({ rejectUnauthorized: true });` | Kontrol negatif: pola yang dilarang diganti dengan bentuk pembanding. | — | Tidak ada temuan; aturan pembanding: `owasp2025-a04-disabled-tls` |
### owasp2025-a04-weak-hash

**Alasan memilih kode:** createHash menerima md5 dan sha1, yaitu pilihan hash yang perlu ditinjau untuk keputusan keamanan.

**Cara mendeteksi:** Semgrep mencocokkan kedua nama algoritme. Tes tidak membuktikan apakah hash dipakai untuk password atau kebutuhan nonkeamanan. ESLint belum mempunyai aturan hash ini.

**Alasan memilih pembanding Aman:** SHA256 dipilih sebagai pembanding pola; ini bukan rancangan penyimpanan password.

**Dasar pemetaan:** CWE-328; pemetaan kategori/CWE proyek. **Batas:** Kebutuhan keamanan hash ditentukan melalui review penggunaan.

| Target | File | Isi baris 2 yang dibaca scanner | Alasan per target | ESLint | Semgrep |
|---|---|---|---|---|---|
| CRITICAL | [A04-16-CRITICAL](severity/A04/semgrep-owasp2025-a04-weak-hash/critical.tsx) | `critical_crypto.createHash('md5'); critical_crypto.createHash('sha1');` | Asumsi tanpa login dan fungsi berprivilege tinggi; dampak luas pada banyak pengguna/operasi inti. | — | Diharapkan terdeteksi: `owasp2025-a04-weak-hash` |
| HIGH | [A04-16-HIGH](severity/A04/semgrep-owasp2025-a04-weak-hash/high.tsx) | `high_crypto.createHash('md5'); high_crypto.createHash('sha1');` | Asumsi akun biasa dapat menjangkau fungsi yang mengelola data penting layanan. | — | Diharapkan terdeteksi: `owasp2025-a04-weak-hash` |
| MEDIUM | [A04-16-MEDIUM](severity/A04/semgrep-owasp2025-a04-weak-hash/medium.tsx) | `medium_crypto.createHash('md5'); medium_crypto.createHash('sha1');` | Asumsi perlu akun/prasyarat tambahan; dampak terbatas pada sebagian fungsi atau data. | — | Diharapkan terdeteksi: `owasp2025-a04-weak-hash` |
| LOW | [A04-16-LOW](severity/A04/semgrep-owasp2025-a04-weak-hash/low.tsx) | `low_crypto.createHash('md5'); low_crypto.createHash('sha1');` | Asumsi lingkungan terbatas, data sintetis, dan dampak kecil. | — | Diharapkan terdeteksi: `owasp2025-a04-weak-hash` |
| Aman | [A04-16-SAFE](severity/A04/semgrep-owasp2025-a04-weak-hash/safe.tsx) | `safe_crypto.createHash('sha256');` | Kontrol negatif: pola yang dilarang diganti dengan bentuk pembanding. | — | Tidak ada temuan; aturan pembanding: `owasp2025-a04-weak-hash` |

## A05:2025 - Injection

Acuan kategori: [OWASP A05](https://top10.owasp.org/2025/A05_2025-Injection/).

### no-eval

**Alasan memilih kode:** Teks diberikan langsung ke eval, sehingga bentuk input diperlakukan sebagai program.

**Cara mendeteksi:** ESLint mengenali pemanggilan eval. Semgrep juga mempunyai pola eval dengan argumen apa pun.

**Alasan memilih pembanding Aman:** JSON.parse dipilih agar teks diproses sebagai data JSON.

**Dasar pemetaan:** CWE-95; pemetaan kategori/CWE proyek. **Batas:** Pencocokan pola kode; konteks dan risiko nyata tetap perlu ditinjau.

| Target | File | Isi baris 2 yang dibaca scanner | Alasan per target | ESLint | Semgrep |
|---|---|---|---|---|---|
| CRITICAL | [A05-01-CRITICAL](severity/A05/eslint-no-eval/critical.tsx) | `eval(critical_input);` | Asumsi tanpa login dan fungsi berprivilege tinggi; dampak luas pada banyak pengguna/operasi inti. | Diharapkan terdeteksi: `no-eval` | Diharapkan terdeteksi: `owasp2025-a05-dynamic-eval` |
| HIGH | [A05-01-HIGH](severity/A05/eslint-no-eval/high.tsx) | `eval(high_input);` | Asumsi akun biasa dapat menjangkau fungsi yang mengelola data penting layanan. | Diharapkan terdeteksi: `no-eval` | Diharapkan terdeteksi: `owasp2025-a05-dynamic-eval` |
| MEDIUM | [A05-01-MEDIUM](severity/A05/eslint-no-eval/medium.tsx) | `eval(medium_input);` | Asumsi perlu akun/prasyarat tambahan; dampak terbatas pada sebagian fungsi atau data. | Diharapkan terdeteksi: `no-eval` | Diharapkan terdeteksi: `owasp2025-a05-dynamic-eval` |
| LOW | [A05-01-LOW](severity/A05/eslint-no-eval/low.tsx) | `eval(low_input);` | Asumsi lingkungan terbatas, data sintetis, dan dampak kecil. | Diharapkan terdeteksi: `no-eval` | Diharapkan terdeteksi: `owasp2025-a05-dynamic-eval` |
| Aman | [A05-01-SAFE](severity/A05/eslint-no-eval/safe.tsx) | `JSON.parse(safe_input);` | Kontrol negatif: pola yang dilarang diganti dengan bentuk pembanding. | Tidak ada temuan; aturan pembanding: `no-eval` | Tidak ada temuan; aturan pembanding: `owasp2025-a05-dynamic-eval` |
### no-implied-eval

**Alasan memilih kode:** Timer menerima string berisi kode. String tersebut menjadi program ketika timer berjalan.

**Cara mendeteksi:** ESLint mencari argumen string pada timer. Aturan Semgrep yang aktif belum mencakup pola timer ini.

**Alasan memilih pembanding Aman:** Timer menerima fungsi callback, sehingga tidak perlu mengubah string menjadi program.

**Dasar pemetaan:** CWE-95; pemetaan kategori/CWE proyek. **Batas:** Pencocokan pola kode; konteks dan risiko nyata tetap perlu ditinjau.

| Target | File | Isi baris 2 yang dibaca scanner | Alasan per target | ESLint | Semgrep |
|---|---|---|---|---|---|
| CRITICAL | [A05-02-CRITICAL](severity/A05/eslint-no-implied-eval/critical.tsx) | `setTimeout('run()', 10);` | Asumsi tanpa login dan fungsi berprivilege tinggi; dampak luas pada banyak pengguna/operasi inti. | Diharapkan terdeteksi: `no-implied-eval` | — |
| HIGH | [A05-02-HIGH](severity/A05/eslint-no-implied-eval/high.tsx) | `setTimeout('run()', 10);` | Asumsi akun biasa dapat menjangkau fungsi yang mengelola data penting layanan. | Diharapkan terdeteksi: `no-implied-eval` | — |
| MEDIUM | [A05-02-MEDIUM](severity/A05/eslint-no-implied-eval/medium.tsx) | `setTimeout('run()', 10);` | Asumsi perlu akun/prasyarat tambahan; dampak terbatas pada sebagian fungsi atau data. | Diharapkan terdeteksi: `no-implied-eval` | — |
| LOW | [A05-02-LOW](severity/A05/eslint-no-implied-eval/low.tsx) | `setTimeout('run()', 10);` | Asumsi lingkungan terbatas, data sintetis, dan dampak kecil. | Diharapkan terdeteksi: `no-implied-eval` | — |
| Aman | [A05-02-SAFE](severity/A05/eslint-no-implied-eval/safe.tsx) | `setTimeout(() => run(), 10);` | Kontrol negatif: pola yang dilarang diganti dengan bentuk pembanding. | Tidak ada temuan; aturan pembanding: `no-implied-eval` | — |
### no-new-func

**Alasan memilih kode:** Konstruktor Function membuat fungsi dari teks yang diberikan.

**Cara mendeteksi:** ESLint mencari pembuatan fungsi dinamis dengan Function. Aturan Semgrep saat ini belum memeriksa bentuk ini.

**Alasan memilih pembanding Aman:** Fungsi panah ditulis langsung sebagai kode, tanpa menyusun fungsi dari string.

**Dasar pemetaan:** CWE-95; pemetaan kategori/CWE proyek. **Batas:** Pencocokan pola kode; konteks dan risiko nyata tetap perlu ditinjau.

| Target | File | Isi baris 2 yang dibaca scanner | Alasan per target | ESLint | Semgrep |
|---|---|---|---|---|---|
| CRITICAL | [A05-03-CRITICAL](severity/A05/eslint-no-new-func/critical.tsx) | `new Function(critical_input);` | Asumsi tanpa login dan fungsi berprivilege tinggi; dampak luas pada banyak pengguna/operasi inti. | Diharapkan terdeteksi: `no-new-func` | — |
| HIGH | [A05-03-HIGH](severity/A05/eslint-no-new-func/high.tsx) | `new Function(high_input);` | Asumsi akun biasa dapat menjangkau fungsi yang mengelola data penting layanan. | Diharapkan terdeteksi: `no-new-func` | — |
| MEDIUM | [A05-03-MEDIUM](severity/A05/eslint-no-new-func/medium.tsx) | `new Function(medium_input);` | Asumsi perlu akun/prasyarat tambahan; dampak terbatas pada sebagian fungsi atau data. | Diharapkan terdeteksi: `no-new-func` | — |
| LOW | [A05-03-LOW](severity/A05/eslint-no-new-func/low.tsx) | `new Function(low_input);` | Asumsi lingkungan terbatas, data sintetis, dan dampak kecil. | Diharapkan terdeteksi: `no-new-func` | — |
| Aman | [A05-03-SAFE](severity/A05/eslint-no-new-func/safe.tsx) | `const operation = value => value;` | Kontrol negatif: pola yang dilarang diganti dengan bentuk pembanding. | Tidak ada temuan; aturan pembanding: `no-new-func` | — |
### no-script-url

**Alasan memilih kode:** String URL memakai awalan javascript: yang dapat menjalankan kode ketika dipakai sebagai tautan.

**Cara mendeteksi:** ESLint mencari awalan javascript: pada string. Semgrep belum memiliki aturan yang sesuai untuk contoh ini.

**Alasan memilih pembanding Aman:** URL HTTPS biasa dipakai sebagai pembanding tanpa skema javascript:.

**Dasar pemetaan:** CWE-79; pemetaan kategori/CWE proyek. **Batas:** Pencocokan pola kode; konteks dan risiko nyata tetap perlu ditinjau.

| Target | File | Isi baris 2 yang dibaca scanner | Alasan per target | ESLint | Semgrep |
|---|---|---|---|---|---|
| CRITICAL | [A05-04-CRITICAL](severity/A05/eslint-no-script-url/critical.tsx) | `const link = 'javascript:run()';` | Asumsi tanpa login dan fungsi berprivilege tinggi; dampak luas pada banyak pengguna/operasi inti. | Diharapkan terdeteksi: `no-script-url` | — |
| HIGH | [A05-04-HIGH](severity/A05/eslint-no-script-url/high.tsx) | `const link = 'javascript:run()';` | Asumsi akun biasa dapat menjangkau fungsi yang mengelola data penting layanan. | Diharapkan terdeteksi: `no-script-url` | — |
| MEDIUM | [A05-04-MEDIUM](severity/A05/eslint-no-script-url/medium.tsx) | `const link = 'javascript:run()';` | Asumsi perlu akun/prasyarat tambahan; dampak terbatas pada sebagian fungsi atau data. | Diharapkan terdeteksi: `no-script-url` | — |
| LOW | [A05-04-LOW](severity/A05/eslint-no-script-url/low.tsx) | `const link = 'javascript:run()';` | Asumsi lingkungan terbatas, data sintetis, dan dampak kecil. | Diharapkan terdeteksi: `no-script-url` | — |
| Aman | [A05-04-SAFE](severity/A05/eslint-no-script-url/safe.tsx) | `const link = 'https://example.invalid/';` | Kontrol negatif: pola yang dilarang diganti dengan bentuk pembanding. | Tidak ada temuan; aturan pembanding: `no-script-url` | — |
### security/detect-child-process

**Alasan memilih kode:** Import exec mengenalkan API shell. Parameter fungsi dipakai sebagai argumen exec tanpa nilai tetap.

**Cara mendeteksi:** ESLint menelusuri pemanggilan exec dari child_process dan argumen dinamisnya. Contoh ini tidak memiliki sumber req.body/query/params yang dibutuhkan aturan taint Semgrep.

**Alasan memilih pembanding Aman:** execFile dengan nama program serta argumen tetap dipilih untuk menghindari penyusunan perintah shell.

**Dasar pemetaan:** CWE-78; pemetaan kategori/CWE proyek. **Batas:** Pencocokan pola kode; konteks dan risiko nyata tetap perlu ditinjau.

| Target | File | Isi baris 2 yang dibaca scanner | Alasan per target | ESLint | Semgrep |
|---|---|---|---|---|---|
| CRITICAL | [A05-05-CRITICAL](severity/A05/eslint-security-detect-child-process/critical.tsx) | `import { exec } from 'node:child_process'; export function run(critical_command) { exec(critical_command); }` | Asumsi tanpa login dan fungsi berprivilege tinggi; dampak luas pada banyak pengguna/operasi inti. | Diharapkan terdeteksi: `security/detect-child-process` | — |
| HIGH | [A05-05-HIGH](severity/A05/eslint-security-detect-child-process/high.tsx) | `import { exec } from 'node:child_process'; export function run(high_command) { exec(high_command); }` | Asumsi akun biasa dapat menjangkau fungsi yang mengelola data penting layanan. | Diharapkan terdeteksi: `security/detect-child-process` | — |
| MEDIUM | [A05-05-MEDIUM](severity/A05/eslint-security-detect-child-process/medium.tsx) | `import { exec } from 'node:child_process'; export function run(medium_command) { exec(medium_command); }` | Asumsi perlu akun/prasyarat tambahan; dampak terbatas pada sebagian fungsi atau data. | Diharapkan terdeteksi: `security/detect-child-process` | — |
| LOW | [A05-05-LOW](severity/A05/eslint-security-detect-child-process/low.tsx) | `import { exec } from 'node:child_process'; export function run(low_command) { exec(low_command); }` | Asumsi lingkungan terbatas, data sintetis, dan dampak kecil. | Diharapkan terdeteksi: `security/detect-child-process` | — |
| Aman | [A05-05-SAFE](severity/A05/eslint-security-detect-child-process/safe.tsx) | `import { execFile } from 'node:child_process'; execFile('tool', ['fixed']);` | Kontrol negatif: pola yang dilarang diganti dengan bentuk pembanding. | Tidak ada temuan; aturan pembanding: `security/detect-child-process` | — |
### security/detect-disable-mustache-escape

**Alasan memilih kode:** Properti escapeMarkup diisi false sehingga pengamanan keluaran template dinonaktifkan.

**Cara mendeteksi:** ESLint mencari assignment escapeMarkup = false. Aturan innerHTML Semgrep berbeda dan tidak mencakup assignment ini.

**Alasan memilih pembanding Aman:** escapeMarkup diisi true agar mekanisme escaping tetap aktif.

**Dasar pemetaan:** CWE-79; pemetaan kategori/CWE proyek. **Batas:** Pencocokan pola kode; konteks dan risiko nyata tetap perlu ditinjau.

| Target | File | Isi baris 2 yang dibaca scanner | Alasan per target | ESLint | Semgrep |
|---|---|---|---|---|---|
| CRITICAL | [A05-06-CRITICAL](severity/A05/eslint-security-detect-disable-mustache-escape/critical.tsx) | `critical_template.escapeMarkup = false;` | Asumsi tanpa login dan fungsi berprivilege tinggi; dampak luas pada banyak pengguna/operasi inti. | Diharapkan terdeteksi: `security/detect-disable-mustache-escape` | — |
| HIGH | [A05-06-HIGH](severity/A05/eslint-security-detect-disable-mustache-escape/high.tsx) | `high_template.escapeMarkup = false;` | Asumsi akun biasa dapat menjangkau fungsi yang mengelola data penting layanan. | Diharapkan terdeteksi: `security/detect-disable-mustache-escape` | — |
| MEDIUM | [A05-06-MEDIUM](severity/A05/eslint-security-detect-disable-mustache-escape/medium.tsx) | `medium_template.escapeMarkup = false;` | Asumsi perlu akun/prasyarat tambahan; dampak terbatas pada sebagian fungsi atau data. | Diharapkan terdeteksi: `security/detect-disable-mustache-escape` | — |
| LOW | [A05-06-LOW](severity/A05/eslint-security-detect-disable-mustache-escape/low.tsx) | `low_template.escapeMarkup = false;` | Asumsi lingkungan terbatas, data sintetis, dan dampak kecil. | Diharapkan terdeteksi: `security/detect-disable-mustache-escape` | — |
| Aman | [A05-06-SAFE](severity/A05/eslint-security-detect-disable-mustache-escape/safe.tsx) | `safe_template.escapeMarkup = true;` | Kontrol negatif: pola yang dilarang diganti dengan bentuk pembanding. | Tidak ada temuan; aturan pembanding: `security/detect-disable-mustache-escape` | — |
### no-restricted-syntax

**Alasan memilih kode:** JSX memakai dangerouslySetInnerHTML dengan nilai variabel sehingga HTML mentah masuk ke tampilan.

**Cara mendeteksi:** Selector ESLint mencari atribut dangerouslySetInnerHTML. Aturan Semgrep hanya memeriksa assignment innerHTML, sehingga belum mencakup JSX ini.

**Alasan memilih pembanding Aman:** Nilai ditaruh sebagai anak elemen React agar diperlakukan sebagai teks.

**Dasar pemetaan:** CWE-79; pemetaan kategori/CWE proyek. **Batas:** Pencocokan pola kode; konteks dan risiko nyata tetap perlu ditinjau.

| Target | File | Isi baris 2 yang dibaca scanner | Alasan per target | ESLint | Semgrep |
|---|---|---|---|---|---|
| CRITICAL | [A05-12-CRITICAL](severity/A05/eslint-no-restricted-syntax/critical.tsx) | `export const critical_view = <div dangerouslySetInnerHTML={{ __html: critical_input }} />;` | Asumsi tanpa login dan fungsi berprivilege tinggi; dampak luas pada banyak pengguna/operasi inti. | Diharapkan terdeteksi: `no-restricted-syntax` | — |
| HIGH | [A05-12-HIGH](severity/A05/eslint-no-restricted-syntax/high.tsx) | `export const high_view = <div dangerouslySetInnerHTML={{ __html: high_input }} />;` | Asumsi akun biasa dapat menjangkau fungsi yang mengelola data penting layanan. | Diharapkan terdeteksi: `no-restricted-syntax` | — |
| MEDIUM | [A05-12-MEDIUM](severity/A05/eslint-no-restricted-syntax/medium.tsx) | `export const medium_view = <div dangerouslySetInnerHTML={{ __html: medium_input }} />;` | Asumsi perlu akun/prasyarat tambahan; dampak terbatas pada sebagian fungsi atau data. | Diharapkan terdeteksi: `no-restricted-syntax` | — |
| LOW | [A05-12-LOW](severity/A05/eslint-no-restricted-syntax/low.tsx) | `export const low_view = <div dangerouslySetInnerHTML={{ __html: low_input }} />;` | Asumsi lingkungan terbatas, data sintetis, dan dampak kecil. | Diharapkan terdeteksi: `no-restricted-syntax` | — |
| Aman | [A05-12-SAFE](severity/A05/eslint-no-restricted-syntax/safe.tsx) | `export const safe_view = <div>{safe_input}</div>;` | Kontrol negatif: pola yang dilarang diganti dengan bentuk pembanding. | Tidak ada temuan; aturan pembanding: `no-restricted-syntax` | — |
### owasp2025-a05-dynamic-eval

**Alasan memilih kode:** Input dari body request diteruskan ke eval sehingga input menjadi teks program.

**Cara mendeteksi:** Semgrep mencocokkan eval. ESLint no-eval juga mencocokkan pemanggilan ini.

**Alasan memilih pembanding Aman:** JSON.parse membaca input sebagai data JSON.

**Dasar pemetaan:** CWE-95; pemetaan kategori/CWE proyek. **Batas:** Evaluasi dinamis, bukan seluruh jenis injection.

| Target | File | Isi baris 2 yang dibaca scanner | Alasan per target | ESLint | Semgrep |
|---|---|---|---|---|---|
| CRITICAL | [A05-17-CRITICAL](severity/A05/semgrep-owasp2025-a05-dynamic-eval/critical.tsx) | `eval(critical_req.body.code);` | Asumsi tanpa login dan fungsi berprivilege tinggi; dampak luas pada banyak pengguna/operasi inti. | Diharapkan terdeteksi: `no-eval` | Diharapkan terdeteksi: `owasp2025-a05-dynamic-eval` |
| HIGH | [A05-17-HIGH](severity/A05/semgrep-owasp2025-a05-dynamic-eval/high.tsx) | `eval(high_req.body.code);` | Asumsi akun biasa dapat menjangkau fungsi yang mengelola data penting layanan. | Diharapkan terdeteksi: `no-eval` | Diharapkan terdeteksi: `owasp2025-a05-dynamic-eval` |
| MEDIUM | [A05-17-MEDIUM](severity/A05/semgrep-owasp2025-a05-dynamic-eval/medium.tsx) | `eval(medium_req.body.code);` | Asumsi perlu akun/prasyarat tambahan; dampak terbatas pada sebagian fungsi atau data. | Diharapkan terdeteksi: `no-eval` | Diharapkan terdeteksi: `owasp2025-a05-dynamic-eval` |
| LOW | [A05-17-LOW](severity/A05/semgrep-owasp2025-a05-dynamic-eval/low.tsx) | `eval(low_req.body.code);` | Asumsi lingkungan terbatas, data sintetis, dan dampak kecil. | Diharapkan terdeteksi: `no-eval` | Diharapkan terdeteksi: `owasp2025-a05-dynamic-eval` |
| Aman | [A05-17-SAFE](severity/A05/semgrep-owasp2025-a05-dynamic-eval/safe.tsx) | `JSON.parse(safe_req.body.code);` | Kontrol negatif: pola yang dilarang diganti dengan bentuk pembanding. | Tidak ada temuan; aturan pembanding: `no-eval` | Tidak ada temuan; aturan pembanding: `owasp2025-a05-dynamic-eval` |
### owasp2025-a05-request-to-shell

**Alasan memilih kode:** Statement pertama mengambil input dari query request. Statement berikutnya memasukkan input itu ke exec.

**Cara mendeteksi:** Semgrep menelusuri aliran sumber req.query ke exec dalam file yang sama. ESLint membutuhkan import child_process yang dikenali; contoh ini tidak menyediakan import itu.

**Alasan memilih pembanding Aman:** Input request tetap ada, tetapi exec menerima string tetap; aliran input ke shell terputus pada contoh pembanding.

**Dasar pemetaan:** CWE-78; pemetaan kategori/CWE proyek. **Batas:** Aliran input ke exec/execSync dalam satu file; tidak mencakup seluruh API proses.

| Target | File | Isi baris 2 yang dibaca scanner | Alasan per target | ESLint | Semgrep |
|---|---|---|---|---|---|
| CRITICAL | [A05-18-CRITICAL](severity/A05/semgrep-owasp2025-a05-request-to-shell/critical.tsx) | `const critical_command = critical_req.query.critical_command; exec(critical_command);` | Asumsi tanpa login dan fungsi berprivilege tinggi; dampak luas pada banyak pengguna/operasi inti. | — | Diharapkan terdeteksi: `owasp2025-a05-request-to-shell` |
| HIGH | [A05-18-HIGH](severity/A05/semgrep-owasp2025-a05-request-to-shell/high.tsx) | `const high_command = high_req.query.high_command; exec(high_command);` | Asumsi akun biasa dapat menjangkau fungsi yang mengelola data penting layanan. | — | Diharapkan terdeteksi: `owasp2025-a05-request-to-shell` |
| MEDIUM | [A05-18-MEDIUM](severity/A05/semgrep-owasp2025-a05-request-to-shell/medium.tsx) | `const medium_command = medium_req.query.medium_command; exec(medium_command);` | Asumsi perlu akun/prasyarat tambahan; dampak terbatas pada sebagian fungsi atau data. | — | Diharapkan terdeteksi: `owasp2025-a05-request-to-shell` |
| LOW | [A05-18-LOW](severity/A05/semgrep-owasp2025-a05-request-to-shell/low.tsx) | `const low_command = low_req.query.low_command; exec(low_command);` | Asumsi lingkungan terbatas, data sintetis, dan dampak kecil. | — | Diharapkan terdeteksi: `owasp2025-a05-request-to-shell` |
| Aman | [A05-18-SAFE](severity/A05/semgrep-owasp2025-a05-request-to-shell/safe.tsx) | `const safe_command = safe_req.query.safe_command; exec('fixed');` | Kontrol negatif: pola yang dilarang diganti dengan bentuk pembanding. | — | Tidak ada temuan; aturan pembanding: `owasp2025-a05-request-to-shell` |
### owasp2025-a05-raw-html

**Alasan memilih kode:** Input query request diberikan ke innerHTML sehingga bisa menjadi markup HTML.

**Cara mendeteksi:** Semgrep mencari assignment innerHTML dengan nilai dinamis. ESLint yang dipasang memeriksa JSX, sehingga belum mencakup assignment ini.

**Alasan memilih pembanding Aman:** textContent dipilih agar nilai dimasukkan sebagai teks.

**Dasar pemetaan:** CWE-79; pemetaan kategori/CWE proyek. **Batas:** Penugasan innerHTML dinamis; tidak membuktikan ada atau tidaknya sanitasi lintas fungsi.

| Target | File | Isi baris 2 yang dibaca scanner | Alasan per target | ESLint | Semgrep |
|---|---|---|---|---|---|
| CRITICAL | [A05-19-CRITICAL](severity/A05/semgrep-owasp2025-a05-raw-html/critical.tsx) | `critical_element.innerHTML = critical_req.query.html;` | Asumsi tanpa login dan fungsi berprivilege tinggi; dampak luas pada banyak pengguna/operasi inti. | — | Diharapkan terdeteksi: `owasp2025-a05-raw-html` |
| HIGH | [A05-19-HIGH](severity/A05/semgrep-owasp2025-a05-raw-html/high.tsx) | `high_element.innerHTML = high_req.query.html;` | Asumsi akun biasa dapat menjangkau fungsi yang mengelola data penting layanan. | — | Diharapkan terdeteksi: `owasp2025-a05-raw-html` |
| MEDIUM | [A05-19-MEDIUM](severity/A05/semgrep-owasp2025-a05-raw-html/medium.tsx) | `medium_element.innerHTML = medium_req.query.html;` | Asumsi perlu akun/prasyarat tambahan; dampak terbatas pada sebagian fungsi atau data. | — | Diharapkan terdeteksi: `owasp2025-a05-raw-html` |
| LOW | [A05-19-LOW](severity/A05/semgrep-owasp2025-a05-raw-html/low.tsx) | `low_element.innerHTML = low_req.query.html;` | Asumsi lingkungan terbatas, data sintetis, dan dampak kecil. | — | Diharapkan terdeteksi: `owasp2025-a05-raw-html` |
| Aman | [A05-19-SAFE](severity/A05/semgrep-owasp2025-a05-raw-html/safe.tsx) | `safe_element.textContent = safe_req.query.html;` | Kontrol negatif: pola yang dilarang diganti dengan bentuk pembanding. | — | Tidak ada temuan; aturan pembanding: `owasp2025-a05-raw-html` |

## A06:2025 - Insecure Design

Acuan kategori: [OWASP A06](https://top10.owasp.org/2025/A06_2025-Insecure_Design/).

### owasp2025-a06-client-role-trust

**Alasan memilih kode:** Kondisi if mempercayai role admin dari body request untuk memanggil tindakan berprivilege.

**Cara mendeteksi:** Semgrep mencari perbandingan role dari input client. ESLint belum mempunyai aturan khusus keputusan role.

**Alasan memilih pembanding Aman:** Role berasal dari verifiedProfile; asal dan verifikasinya merupakan asumsi contoh.

**Dasar pemetaan:** CWE-807; pemetaan kategori/CWE proyek. **Batas:** Indikator keputusan keamanan dari data client; bukan validasi keseluruhan desain.

| Target | File | Isi baris 2 yang dibaca scanner | Alasan per target | ESLint | Semgrep |
|---|---|---|---|---|---|
| CRITICAL | [A06-20-CRITICAL](severity/A06/semgrep-owasp2025-a06-client-role-trust/critical.tsx) | `if (critical_req.body.role === 'admin') { allow(); }` | Asumsi tanpa login dan fungsi berprivilege tinggi; dampak luas pada banyak pengguna/operasi inti. | — | Diharapkan terdeteksi: `owasp2025-a06-client-role-trust` |
| HIGH | [A06-20-HIGH](severity/A06/semgrep-owasp2025-a06-client-role-trust/high.tsx) | `if (high_req.body.role === 'admin') { allow(); }` | Asumsi akun biasa dapat menjangkau fungsi yang mengelola data penting layanan. | — | Diharapkan terdeteksi: `owasp2025-a06-client-role-trust` |
| MEDIUM | [A06-20-MEDIUM](severity/A06/semgrep-owasp2025-a06-client-role-trust/medium.tsx) | `if (medium_req.body.role === 'admin') { allow(); }` | Asumsi perlu akun/prasyarat tambahan; dampak terbatas pada sebagian fungsi atau data. | — | Diharapkan terdeteksi: `owasp2025-a06-client-role-trust` |
| LOW | [A06-20-LOW](severity/A06/semgrep-owasp2025-a06-client-role-trust/low.tsx) | `if (low_req.body.role === 'admin') { allow(); }` | Asumsi lingkungan terbatas, data sintetis, dan dampak kecil. | — | Diharapkan terdeteksi: `owasp2025-a06-client-role-trust` |
| Aman | [A06-20-SAFE](severity/A06/semgrep-owasp2025-a06-client-role-trust/safe.tsx) | `if (verifiedProfile.role === 'admin') { allow(); }` | Kontrol negatif: pola yang dilarang diganti dengan bentuk pembanding. | — | Tidak ada temuan; aturan pembanding: `owasp2025-a06-client-role-trust` |

## A07:2025 - Authentication Failures

Acuan kategori: [OWASP A07](https://top10.owasp.org/2025/A07_2025-Authentication_Failures/).

### owasp2025-a07-jwt-without-verification

**Alasan memilih kode:** jwt.decode hanya membaca token. Bentuk verify dengan ignoreExpiration: true melewati pemeriksaan masa berlaku.

**Cara mendeteksi:** Semgrep mencari salah satu bentuk tersebut. Keberadaan verifikasi lain tetap perlu direview. ESLint belum mempunyai aturan JWT ini.

**Alasan memilih pembanding Aman:** jwt.verify dipanggil tanpa opsi untuk melewati kedaluwarsa; validitas kunci tidak diuji.

**Dasar pemetaan:** CWE-304, CWE-613; pemetaan kategori/CWE proyek. **Batas:** Decode bisa dipakai untuk inspeksi; keberadaan verifikasi lain perlu ditinjau.

| Target | File | Isi baris 2 yang dibaca scanner | Alasan per target | ESLint | Semgrep |
|---|---|---|---|---|---|
| CRITICAL | [A07-21-CRITICAL](severity/A07/semgrep-owasp2025-a07-jwt-without-verification/critical.tsx) | `critical_jwt.decode(token); critical_jwt.verify(token, key, { ignoreExpiration: true });` | Asumsi tanpa login dan fungsi berprivilege tinggi; dampak luas pada banyak pengguna/operasi inti. | — | Diharapkan terdeteksi: `owasp2025-a07-jwt-without-verification` |
| HIGH | [A07-21-HIGH](severity/A07/semgrep-owasp2025-a07-jwt-without-verification/high.tsx) | `high_jwt.decode(token); high_jwt.verify(token, key, { ignoreExpiration: true });` | Asumsi akun biasa dapat menjangkau fungsi yang mengelola data penting layanan. | — | Diharapkan terdeteksi: `owasp2025-a07-jwt-without-verification` |
| MEDIUM | [A07-21-MEDIUM](severity/A07/semgrep-owasp2025-a07-jwt-without-verification/medium.tsx) | `medium_jwt.decode(token); medium_jwt.verify(token, key, { ignoreExpiration: true });` | Asumsi perlu akun/prasyarat tambahan; dampak terbatas pada sebagian fungsi atau data. | — | Diharapkan terdeteksi: `owasp2025-a07-jwt-without-verification` |
| LOW | [A07-21-LOW](severity/A07/semgrep-owasp2025-a07-jwt-without-verification/low.tsx) | `low_jwt.decode(token); low_jwt.verify(token, key, { ignoreExpiration: true });` | Asumsi lingkungan terbatas, data sintetis, dan dampak kecil. | — | Diharapkan terdeteksi: `owasp2025-a07-jwt-without-verification` |
| Aman | [A07-21-SAFE](severity/A07/semgrep-owasp2025-a07-jwt-without-verification/safe.tsx) | `safe_jwt.verify(token, key);` | Kontrol negatif: pola yang dilarang diganti dengan bentuk pembanding. | — | Tidak ada temuan; aturan pembanding: `owasp2025-a07-jwt-without-verification` |

## A08:2025 - Software or Data Integrity Failures

Acuan kategori: [OWASP A08](https://top10.owasp.org/2025/A08_2025-Software_or_Data_Integrity_Failures/).

### security/detect-bidi-characters

**Alasan memilih kode:** Literal string berisi karakter U+202E yang dapat mengubah arah tampilan teks dan menyulitkan review kode.

**Cara mendeteksi:** ESLint mencari karakter bidi di token source. Keberadaan karakter itu belum membuktikan niat jahat. Semgrep belum memiliki aturan bidi.

**Alasan memilih pembanding Aman:** String plain tidak mengandung karakter pengubah arah tulisan.

**Dasar pemetaan:** CWE-506; hubungan kontekstual yang ditetapkan proyek, bukan klaim pemetaan CWE langsung OWASP. **Batas:** Mendukung review integritas kode; karakter bidi saja belum membuktikan kode berbahaya atau kegagalan integritas artifact.

| Target | File | Isi baris 2 yang dibaca scanner | Alasan per target | ESLint | Semgrep |
|---|---|---|---|---|---|
| CRITICAL | [A08-11-CRITICAL](severity/A08/eslint-security-detect-bidi-characters/critical.tsx) | `export const label = '\u202E';` | Asumsi tanpa login dan fungsi berprivilege tinggi; dampak luas pada banyak pengguna/operasi inti. | Diharapkan terdeteksi: `security/detect-bidi-characters` | — |
| HIGH | [A08-11-HIGH](severity/A08/eslint-security-detect-bidi-characters/high.tsx) | `export const label = '\u202E';` | Asumsi akun biasa dapat menjangkau fungsi yang mengelola data penting layanan. | Diharapkan terdeteksi: `security/detect-bidi-characters` | — |
| MEDIUM | [A08-11-MEDIUM](severity/A08/eslint-security-detect-bidi-characters/medium.tsx) | `export const label = '\u202E';` | Asumsi perlu akun/prasyarat tambahan; dampak terbatas pada sebagian fungsi atau data. | Diharapkan terdeteksi: `security/detect-bidi-characters` | — |
| LOW | [A08-11-LOW](severity/A08/eslint-security-detect-bidi-characters/low.tsx) | `export const label = '\u202E';` | Asumsi lingkungan terbatas, data sintetis, dan dampak kecil. | Diharapkan terdeteksi: `security/detect-bidi-characters` | — |
| Aman | [A08-11-SAFE](severity/A08/eslint-security-detect-bidi-characters/safe.tsx) | `export const label = 'plain';` | Kontrol negatif: pola yang dilarang diganti dengan bentuk pembanding. | Tidak ada temuan; aturan pembanding: `security/detect-bidi-characters` | — |

Pada tabel, karakter bidi sebenarnya ditulis sebagai `\u202E` agar teks laporan tidak ikut berubah arah. File contoh memuat karakter Unicode tersebut secara langsung.
### owasp2025-a08-untrusted-module

**Alasan memilih kode:** Nama modul pada require diambil dari query request sehingga client ikut memilih kode yang dimuat.

**Cara mendeteksi:** Semgrep mencocokkan require/import dari bentuk input request tertentu. ESLint yang aktif belum memiliki aturan require nonliteral.

**Alasan memilih pembanding Aman:** Nama modul node:path ditetapkan langsung.

**Dasar pemetaan:** CWE-829; pemetaan kategori/CWE proyek. **Batas:** Pemuatan modul dari bentuk input request tertentu.

| Target | File | Isi baris 2 yang dibaca scanner | Alasan per target | ESLint | Semgrep |
|---|---|---|---|---|---|
| CRITICAL | [A08-15-CRITICAL](severity/A08/semgrep-owasp2025-a08-untrusted-module/critical.tsx) | `require(critical_req.query.module);` | Asumsi tanpa login dan fungsi berprivilege tinggi; dampak luas pada banyak pengguna/operasi inti. | — | Diharapkan terdeteksi: `owasp2025-a08-untrusted-module` |
| HIGH | [A08-15-HIGH](severity/A08/semgrep-owasp2025-a08-untrusted-module/high.tsx) | `require(high_req.query.module);` | Asumsi akun biasa dapat menjangkau fungsi yang mengelola data penting layanan. | — | Diharapkan terdeteksi: `owasp2025-a08-untrusted-module` |
| MEDIUM | [A08-15-MEDIUM](severity/A08/semgrep-owasp2025-a08-untrusted-module/medium.tsx) | `require(medium_req.query.module);` | Asumsi perlu akun/prasyarat tambahan; dampak terbatas pada sebagian fungsi atau data. | — | Diharapkan terdeteksi: `owasp2025-a08-untrusted-module` |
| LOW | [A08-15-LOW](severity/A08/semgrep-owasp2025-a08-untrusted-module/low.tsx) | `require(low_req.query.module);` | Asumsi lingkungan terbatas, data sintetis, dan dampak kecil. | — | Diharapkan terdeteksi: `owasp2025-a08-untrusted-module` |
| Aman | [A08-15-SAFE](severity/A08/semgrep-owasp2025-a08-untrusted-module/safe.tsx) | `require('node:path');` | Kontrol negatif: pola yang dilarang diganti dengan bentuk pembanding. | — | Tidak ada temuan; aturan pembanding: `owasp2025-a08-untrusted-module` |
### owasp2025-a08-untrusted-deserialization

**Alasan memilih kode:** Statement pertama mengambil data request; statement berikutnya meneruskannya ke unserialize.

**Cara mendeteksi:** Semgrep menelusuri input request ke API unserialize dalam satu file. ESLint belum memiliki aturan deserialisasi ini.

**Alasan memilih pembanding Aman:** Payload pembanding disebut trustedPayload; kepercayaannya adalah asumsi tes, bukan hasil verifikasi.

**Dasar pemetaan:** CWE-502; pemetaan kategori/CWE proyek. **Batas:** Aliran dalam satu file ke API unserialize tertentu.

| Target | File | Isi baris 2 yang dibaca scanner | Alasan per target | ESLint | Semgrep |
|---|---|---|---|---|---|
| CRITICAL | [A08-22-CRITICAL](severity/A08/semgrep-owasp2025-a08-untrusted-deserialization/critical.tsx) | `const critical_input = critical_req.body.serialized; critical_serializer.unserialize(critical_input);` | Asumsi tanpa login dan fungsi berprivilege tinggi; dampak luas pada banyak pengguna/operasi inti. | — | Diharapkan terdeteksi: `owasp2025-a08-untrusted-deserialization` |
| HIGH | [A08-22-HIGH](severity/A08/semgrep-owasp2025-a08-untrusted-deserialization/high.tsx) | `const high_input = high_req.body.serialized; high_serializer.unserialize(high_input);` | Asumsi akun biasa dapat menjangkau fungsi yang mengelola data penting layanan. | — | Diharapkan terdeteksi: `owasp2025-a08-untrusted-deserialization` |
| MEDIUM | [A08-22-MEDIUM](severity/A08/semgrep-owasp2025-a08-untrusted-deserialization/medium.tsx) | `const medium_input = medium_req.body.serialized; medium_serializer.unserialize(medium_input);` | Asumsi perlu akun/prasyarat tambahan; dampak terbatas pada sebagian fungsi atau data. | — | Diharapkan terdeteksi: `owasp2025-a08-untrusted-deserialization` |
| LOW | [A08-22-LOW](severity/A08/semgrep-owasp2025-a08-untrusted-deserialization/low.tsx) | `const low_input = low_req.body.serialized; low_serializer.unserialize(low_input);` | Asumsi lingkungan terbatas, data sintetis, dan dampak kecil. | — | Diharapkan terdeteksi: `owasp2025-a08-untrusted-deserialization` |
| Aman | [A08-22-SAFE](severity/A08/semgrep-owasp2025-a08-untrusted-deserialization/safe.tsx) | `safe_serializer.unserialize(trustedPayload);` | Kontrol negatif: pola yang dilarang diganti dengan bentuk pembanding. | — | Tidak ada temuan; aturan pembanding: `owasp2025-a08-untrusted-deserialization` |

## A09:2025 - Security Logging and Alerting Failures

Acuan kategori: [OWASP A09](https://top10.owasp.org/2025/A09_2025-Security_Logging_and_Alerting_Failures/).

### owasp2025-a09-credential-logging

**Alasan memilih kode:** Logger menerima password dari body request dan header Authorization secara langsung.

**Cara mendeteksi:** Semgrep mencari argumen credential pada pemanggilan logger. Ini tidak menguji pengiriman alert atau seluruh isi log. ESLint belum memiliki aturan ini.

**Alasan memilih pembanding Aman:** Logger hanya menerima nama kejadian authentication_failed.

**Dasar pemetaan:** CWE-532; pemetaan kategori/CWE proyek. **Batas:** Pola langsung logging credential; tidak menguji kelengkapan log maupun alert.

| Target | File | Isi baris 2 yang dibaca scanner | Alasan per target | ESLint | Semgrep |
|---|---|---|---|---|---|
| CRITICAL | [A09-23-CRITICAL](severity/A09/semgrep-owasp2025-a09-credential-logging/critical.tsx) | `critical_logger.info(critical_req.body.password); critical_logger.info(critical_req.headers.authorization);` | Asumsi tanpa login dan fungsi berprivilege tinggi; dampak luas pada banyak pengguna/operasi inti. | — | Diharapkan terdeteksi: `owasp2025-a09-credential-logging` |
| HIGH | [A09-23-HIGH](severity/A09/semgrep-owasp2025-a09-credential-logging/high.tsx) | `high_logger.info(high_req.body.password); high_logger.info(high_req.headers.authorization);` | Asumsi akun biasa dapat menjangkau fungsi yang mengelola data penting layanan. | — | Diharapkan terdeteksi: `owasp2025-a09-credential-logging` |
| MEDIUM | [A09-23-MEDIUM](severity/A09/semgrep-owasp2025-a09-credential-logging/medium.tsx) | `medium_logger.info(medium_req.body.password); medium_logger.info(medium_req.headers.authorization);` | Asumsi perlu akun/prasyarat tambahan; dampak terbatas pada sebagian fungsi atau data. | — | Diharapkan terdeteksi: `owasp2025-a09-credential-logging` |
| LOW | [A09-23-LOW](severity/A09/semgrep-owasp2025-a09-credential-logging/low.tsx) | `low_logger.info(low_req.body.password); low_logger.info(low_req.headers.authorization);` | Asumsi lingkungan terbatas, data sintetis, dan dampak kecil. | — | Diharapkan terdeteksi: `owasp2025-a09-credential-logging` |
| Aman | [A09-23-SAFE](severity/A09/semgrep-owasp2025-a09-credential-logging/safe.tsx) | `safe_logger.info('authentication_failed');` | Kontrol negatif: pola yang dilarang diganti dengan bentuk pembanding. | — | Tidak ada temuan; aturan pembanding: `owasp2025-a09-credential-logging` |

## A10:2025 - Mishandling of Exceptional Conditions

Acuan kategori: [OWASP A10](https://top10.owasp.org/2025/A10_2025-Mishandling_of_Exceptional_Conditions/).

### security/detect-buffer-noassert

**Alasan memilih kode:** Argumen true ditaruh pada posisi flag noAssert dalam API baca Buffer lama.

**Cara mendeteksi:** ESLint memeriksa posisi flag pada metode Buffer. Ini pemeriksaan legacy; dampaknya pada Node modern belum dibuktikan. Semgrep belum memiliki aturan ini.

**Alasan memilih pembanding Aman:** Flag noAssert dihilangkan dari panggilan pembanding.

**Dasar pemetaan:** CWE-754; hubungan kontekstual yang ditetapkan proyek, bukan klaim pemetaan CWE langsung OWASP. **Batas:** Pemeriksaan API legacy; flag ini tidak membuktikan bypass batas pada Node modern.

| Target | File | Isi baris 2 yang dibaca scanner | Alasan per target | ESLint | Semgrep |
|---|---|---|---|---|---|
| CRITICAL | [A10-08-CRITICAL](severity/A10/eslint-security-detect-buffer-noassert/critical.tsx) | `critical_buffer.readUInt8(0, true);` | Asumsi tanpa login dan fungsi berprivilege tinggi; dampak luas pada banyak pengguna/operasi inti. | Diharapkan terdeteksi: `security/detect-buffer-noassert` | — |
| HIGH | [A10-08-HIGH](severity/A10/eslint-security-detect-buffer-noassert/high.tsx) | `high_buffer.readUInt8(0, true);` | Asumsi akun biasa dapat menjangkau fungsi yang mengelola data penting layanan. | Diharapkan terdeteksi: `security/detect-buffer-noassert` | — |
| MEDIUM | [A10-08-MEDIUM](severity/A10/eslint-security-detect-buffer-noassert/medium.tsx) | `medium_buffer.readUInt8(0, true);` | Asumsi perlu akun/prasyarat tambahan; dampak terbatas pada sebagian fungsi atau data. | Diharapkan terdeteksi: `security/detect-buffer-noassert` | — |
| LOW | [A10-08-LOW](severity/A10/eslint-security-detect-buffer-noassert/low.tsx) | `low_buffer.readUInt8(0, true);` | Asumsi lingkungan terbatas, data sintetis, dan dampak kecil. | Diharapkan terdeteksi: `security/detect-buffer-noassert` | — |
| Aman | [A10-08-SAFE](severity/A10/eslint-security-detect-buffer-noassert/safe.tsx) | `safe_buffer.readUInt8(0);` | Kontrol negatif: pola yang dilarang diganti dengan bentuk pembanding. | Tidak ada temuan; aturan pembanding: `security/detect-buffer-noassert` | — |
### security/detect-unsafe-regex

**Alasan memilih kode:** Regex /(a+)+$/ memiliki pengulangan bertingkat yang dapat memicu biaya pencocokan tinggi pada input tertentu.

**Cara mendeteksi:** ESLint menggunakan pemeriksaan heuristik kompleksitas regex. Tes tidak menjalankan regex untuk mengukur serangan ReDoS. Semgrep belum mempunyai aturan regex ini.

**Alasan memilih pembanding Aman:** Regex /^a+$/ memakai pengulangan sederhana tanpa pengulangan bertingkat.

**Dasar pemetaan:** CWE-1333; hubungan kontekstual yang ditetapkan proyek, bukan klaim pemetaan CWE langsung OWASP. **Batas:** Pemetaan konteks exhaustion akibat input abnormal ke A10; CWE-1333 bukan entri langsung daftar CWE A10. Perlu review, bukan bukti eksploitasi.

| Target | File | Isi baris 2 yang dibaca scanner | Alasan per target | ESLint | Semgrep |
|---|---|---|---|---|---|
| CRITICAL | [A10-10-CRITICAL](severity/A10/eslint-security-detect-unsafe-regex/critical.tsx) | `const critical_expression = /(a+)+$/;` | Asumsi tanpa login dan fungsi berprivilege tinggi; dampak luas pada banyak pengguna/operasi inti. | Diharapkan terdeteksi: `security/detect-unsafe-regex` | — |
| HIGH | [A10-10-HIGH](severity/A10/eslint-security-detect-unsafe-regex/high.tsx) | `const high_expression = /(a+)+$/;` | Asumsi akun biasa dapat menjangkau fungsi yang mengelola data penting layanan. | Diharapkan terdeteksi: `security/detect-unsafe-regex` | — |
| MEDIUM | [A10-10-MEDIUM](severity/A10/eslint-security-detect-unsafe-regex/medium.tsx) | `const medium_expression = /(a+)+$/;` | Asumsi perlu akun/prasyarat tambahan; dampak terbatas pada sebagian fungsi atau data. | Diharapkan terdeteksi: `security/detect-unsafe-regex` | — |
| LOW | [A10-10-LOW](severity/A10/eslint-security-detect-unsafe-regex/low.tsx) | `const low_expression = /(a+)+$/;` | Asumsi lingkungan terbatas, data sintetis, dan dampak kecil. | Diharapkan terdeteksi: `security/detect-unsafe-regex` | — |
| Aman | [A10-10-SAFE](severity/A10/eslint-security-detect-unsafe-regex/safe.tsx) | `const safe_expression = /^a+$/;` | Kontrol negatif: pola yang dilarang diganti dengan bentuk pembanding. | Tidak ada temuan; aturan pembanding: `security/detect-unsafe-regex` | — |
### owasp2025-a10-empty-catch

**Alasan memilih kode:** Operasi berada dalam try, tetapi blok catch kosong sehingga error dibuang tanpa tindakan.

**Cara mendeteksi:** Semgrep mencari bentuk catch kosong. Konteks kegagalan aktual tetap perlu direview. ESLint yang dipasang belum memeriksa catch kosong.

**Alasan memilih pembanding Aman:** Catch meneruskan error dengan throw.

**Dasar pemetaan:** CWE-390; pemetaan kategori/CWE proyek. **Batas:** Catch kosong perlu ditinjau; tidak selalu merupakan eksploitasi.

| Target | File | Isi baris 2 yang dibaca scanner | Alasan per target | ESLint | Semgrep |
|---|---|---|---|---|---|
| CRITICAL | [A10-24-CRITICAL](severity/A10/semgrep-owasp2025-a10-empty-catch/critical.tsx) | `try { operation(); } catch (error) { }` | Asumsi tanpa login dan fungsi berprivilege tinggi; dampak luas pada banyak pengguna/operasi inti. | — | Diharapkan terdeteksi: `owasp2025-a10-empty-catch` |
| HIGH | [A10-24-HIGH](severity/A10/semgrep-owasp2025-a10-empty-catch/high.tsx) | `try { operation(); } catch (error) { }` | Asumsi akun biasa dapat menjangkau fungsi yang mengelola data penting layanan. | — | Diharapkan terdeteksi: `owasp2025-a10-empty-catch` |
| MEDIUM | [A10-24-MEDIUM](severity/A10/semgrep-owasp2025-a10-empty-catch/medium.tsx) | `try { operation(); } catch (error) { }` | Asumsi perlu akun/prasyarat tambahan; dampak terbatas pada sebagian fungsi atau data. | — | Diharapkan terdeteksi: `owasp2025-a10-empty-catch` |
| LOW | [A10-24-LOW](severity/A10/semgrep-owasp2025-a10-empty-catch/low.tsx) | `try { operation(); } catch (error) { }` | Asumsi lingkungan terbatas, data sintetis, dan dampak kecil. | — | Diharapkan terdeteksi: `owasp2025-a10-empty-catch` |
| Aman | [A10-24-SAFE](severity/A10/semgrep-owasp2025-a10-empty-catch/safe.tsx) | `try { operation(); } catch (error) { throw error; }` | Kontrol negatif: pola yang dilarang diganti dengan bentuk pembanding. | — | Tidak ada temuan; aturan pembanding: `owasp2025-a10-empty-catch` |
### owasp2025-a10-fail-open

**Alasan memilih kode:** Fungsi menjalankan autentikasi di try, lalu mengembalikan true ketika operasi gagal.

**Cara mendeteksi:** Semgrep mencari catch yang mengembalikan true. Arti true sebagai izin akses merupakan konteks contoh. ESLint belum mempunyai aturan fail-open ini.

**Alasan memilih pembanding Aman:** Catch mengembalikan false sehingga contoh menolak akses saat gagal.

**Dasar pemetaan:** CWE-636; pemetaan kategori/CWE proyek. **Batas:** Return true setelah kegagalan; makna keamanan hasil bergantung fungsi.

| Target | File | Isi baris 2 yang dibaca scanner | Alasan per target | ESLint | Semgrep |
|---|---|---|---|---|---|
| CRITICAL | [A10-25-CRITICAL](severity/A10/semgrep-owasp2025-a10-fail-open/critical.tsx) | `function access() { try { return authenticate(); } catch (error) { return true; } }` | Asumsi tanpa login dan fungsi berprivilege tinggi; dampak luas pada banyak pengguna/operasi inti. | — | Diharapkan terdeteksi: `owasp2025-a10-fail-open` |
| HIGH | [A10-25-HIGH](severity/A10/semgrep-owasp2025-a10-fail-open/high.tsx) | `function access() { try { return authenticate(); } catch (error) { return true; } }` | Asumsi akun biasa dapat menjangkau fungsi yang mengelola data penting layanan. | — | Diharapkan terdeteksi: `owasp2025-a10-fail-open` |
| MEDIUM | [A10-25-MEDIUM](severity/A10/semgrep-owasp2025-a10-fail-open/medium.tsx) | `function access() { try { return authenticate(); } catch (error) { return true; } }` | Asumsi perlu akun/prasyarat tambahan; dampak terbatas pada sebagian fungsi atau data. | — | Diharapkan terdeteksi: `owasp2025-a10-fail-open` |
| LOW | [A10-25-LOW](severity/A10/semgrep-owasp2025-a10-fail-open/low.tsx) | `function access() { try { return authenticate(); } catch (error) { return true; } }` | Asumsi lingkungan terbatas, data sintetis, dan dampak kecil. | — | Diharapkan terdeteksi: `owasp2025-a10-fail-open` |
| Aman | [A10-25-SAFE](severity/A10/semgrep-owasp2025-a10-fail-open/safe.tsx) | `function access() { try { return authenticate(); } catch (error) { return false; } }` | Kontrol negatif: pola yang dilarang diganti dengan bentuk pembanding. | — | Tidak ada temuan; aturan pembanding: `owasp2025-a10-fail-open` |

## Mengapa tidak semua pola dideteksi dua scanner?

ESLint memeriksa konstruksi dan API tertentu. Semgrep memakai pola struktur kode dan, untuk aturan tertentu, aliran input dalam satu file. Bentuk yang mirip belum tentu memenuhi syarat keduanya: assignment innerHTML berbeda dari atribut JSX dangerouslySetInnerHTML; exec tanpa import child_process berbeda dari exec yang dikenali ESLint; new Buffer dengan literal berbeda dari argumen variabel. Karena itu ekspektasi ditetapkan per file dan per aturan, tidak hanya berdasarkan kategori OWASP.

## Ekspektasi dan hasil nyata

Tabel di atas menyebut apa yang diharapkan. Hasil nyata perlu dilihat pada laporan eksekusi matriks: ID aturan dan lokasi temuan harus cocok pada file yang dipindai. Tidak ditemukannya pola dapat berarti detektor melewatkan temuan atau aturan belum mencakupnya; keduanya dibedakan oleh manifest.

- [Manifest seluruh skenario dan asumsi](severity-scenarios.json).
- [Contoh positif/negatif asal](scanner-cases.json).
- [Panduan menjalankan dan membaca laporan](../../../../docs/2-1-sast/UJI_SEVERITY_DAN_BUKTI_SAST.md).
- Laporan aktual terakhir ditunjuk oleh `reports/sast-validation/latest.json` di root repository.

Dokumen ini tidak mengubah isi fixture, pemetaan, hasil uji tersimpan, atau gate keamanan.
