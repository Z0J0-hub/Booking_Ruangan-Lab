import { coverage } from '../2-1-sast/semgrep.mjs';
import { catalog } from '../2-1-sast/owasp.mjs';
import { auditErrorExplanation } from '../2-2-sca/pr-audit.mjs';

// Allowlisted metadata only; no raw process output, matched source or credentials.
const safe = value => String(value ?? '-').replace(/[\x00-\x1f\x7f]/g, ' ').slice(0, 400);
const levels = { critical: 'kritis', high: 'tinggi', moderate: 'sedang', low: 'rendah', info: 'informasi' };
const resultLabel = report => report.status === 'error' ? 'ERROR: pemeriksaan tidak selesai; bukan hasil lolos.'
  : report.status === 'blocked' ? 'DITOLAK: ditemukan masalah yang memblokir pipeline.'
    : report.status === 'passed' ? 'LOLOS batas pemeriksaan yang digunakan.' : 'Hasil belum tersedia.';
const categoryDescriptions = Object.fromEntries(catalog.categories.map(category => [category.id, category.label]));

export function auditConsole(report) {
  const counts = report.vulnerabilities || {};
  const findings = [...(report.findings || [])].sort((a, b) =>
    ['critical', 'high', 'moderate', 'low', 'info'].indexOf(a.severity) - ['critical', 'high', 'moderate', 'low', 'info'].indexOf(b.severity));
  const lines = ['[DEPENDENCY AUDIT - RINGKASAN]',
    'Diperiksa: package.json dan package-lock.json dari gabungan kode PR dan branch tujuan.',
    'Cakupan: manifest frontend, backend, dan tooling root, termasuk dependency development dan tidak langsung.',
    'Metode: npm audit membaca daftar paket; tidak memasang paket atau menjalankan skrip PR.',
    `Entri paket di lockfile: ${report.lockfilePackages ?? 'belum tersedia'} (termasuk paket opsional/tidak langsung; bukan jumlah paket terpasang).`,
    'Batas gagal: ada temuan tinggi/kritis, atau alat/data pemeriksaan error.',
    `Hasil: ${resultLabel(report)}`,
    `Temuan: kritis=${counts.critical ?? '-'}, tinggi=${counts.high ?? '-'}, sedang=${counts.moderate ?? '-'}, rendah=${counts.low ?? '-'}, informasi=${counts.info ?? '-'}.`];
  if (report.status === 'passed' && findings.length) lines.push('Lolos tidak berarti nol masalah: temuan sedang/rendah berikut tetap perlu ditinjau.');
  if (report.cache?.mode === 'persistent') lines.push(`Cache: dipakai ulang antar-build; ${report.cache.hasPreviousData ? 'data sebelumnya tersedia' : 'pengisian awal'}. Data terbaru tetap diperiksa online.`);
  if (report.attempts) lines.push(`Percobaan audit: ${report.attempts.length}/${report.limits?.maxAttempts ?? 2}.`);
  if (report.code) lines.push(`Kode error: ${safe(report.code)}`, `Alasan: ${auditErrorExplanation(report.code)}`);
  for (const attempt of report.attempts || []) {
    lines.push(`  Percobaan ${attempt.attempt}: ${attempt.status}${attempt.code ? ' (' + safe(attempt.code) + ')' : ''}; ${(attempt.elapsedMs / 1000).toFixed(1)} detik.`);
  }
  for (const finding of findings.slice(0, 20)) {
    lines.push(`- ${safe(finding.package)} | ${levels[finding.severity] || 'tidak diketahui'} | ${finding.direct ? 'paket langsung' : 'paket tidak langsung'} | saran perbaikan npm: ${finding.fixAvailable ? 'tersedia; perlu review' : 'belum tersedia'}`);
    if (finding.titles?.length) lines.push(`  Masalah: ${safe(finding.titles.join('; '))}`);
  }
  if (findings.length > 20) lines.push(`Ada ${findings.length - 20} paket lain; lihat laporan lengkap.`);
  lines.push('Laporan lengkap: Artifacts -> reports/audit/summary.html', 'Ringkasan teks: Artifacts -> reports/audit/ringkasan.txt');
  return lines.join('\n');
}

export function sastConsole(report) {
  const mapping = coverage(report.findings || [], { eslint: report.engines?.eslint?.status, semgrep: report.engines?.semgrep?.status });
  const lines = ['[SAST OWASP TOP 10 - RINGKASAN]',
    'Diperiksa: source frontend, backend, otomatisasi DevSecOps, tes, dan konfigurasi JS/TS terpilih dari PR.',
    `Alat: ${safe(report.tool)}`,
    'Acuan: OWASP Top 10:2025. Kedua scanner memakai pemetaan kategori/CWE yang dinyatakan dalam policy proyek.',
    'Pola yang dicari per kelompok OWASP (cakupan sebagian):'];
  for (const entry of mapping.categories) {
    const id = entry.category.slice(0, 3);
    lines.push(`- ${id} ${categoryDescriptions[id]} (cakupan sebagian)`);
    for (const [scanner, label] of [['eslint', 'ESLint'], ['semgrep', 'Semgrep']]) {
      const item = entry.scanners[scanner];
      lines.push(item.coverage === 'not-covered' ? `  ${label}: belum ada aturan untuk kategori ini.`
        : `  ${label}: ${item.rules.length} aturan; status=${safe(item.status)}; temuan ${label}: ${item.findings ?? 'belum dapat disimpulkan'}; pemetaan kontekstual=${item.contextualRules.length}.`);
    }
  }
  lines.push(`File diperiksa: ${report.scannedFiles ?? 0}; total temuan SAST: ${report.findings?.length ?? 0}.`,
    `Hasil: ${resultLabel(report)}`, 'Batas gagal: ada temuan dari aturan SAST atau alat pemeriksa error.');
  if (report.code) lines.push(`Kode error: ${safe(report.code)}`);
  for (const [name, group] of Object.entries(report.groups || {})) {
    lines.push(`Kelompok ${safe(name)}: ${safe(group.status)}; file=${group.files.length}; temuan=${group.findings}.`);
  }
  for (const finding of (report.findings || []).slice(0, 20)) {
    lines.push(`- ${safe(finding.file)}:${finding.line} | ${safe(finding.engine)} | aturan ${safe(finding.rule)}`);
    if (finding.owasp?.length) lines.push(`  Kelompok: ${safe(finding.owasp.join('; '))}; jenis kelemahan: ${safe((finding.cwe || []).join(', '))}; dasar pemetaan: ${safe(finding.mappingBasis)}`);
  }
  if ((report.findings?.length || 0) > 20) lines.push('Temuan lain ada pada laporan lengkap.');
  lines.push('Nol temuan berarti aturan terpilih tidak menemukan masalah; bukan jaminan seluruh risiko OWASP aman.',
    'Laporan lengkap: Artifacts -> reports/sast/summary.html', 'Ringkasan teks: Artifacts -> reports/sast/ringkasan.txt');
  return lines.join('\n');
}
