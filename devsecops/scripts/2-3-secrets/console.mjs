const safe = value => String(value ?? '-').replace(/[\x00-\x1f\x7f]/g, ' ').slice(0, 400);
const descriptions = {
  'hardcoded-sensitive-assignment': 'Nilai sensitif ditulis langsung dalam kode. Gunakan secret store atau environment server.',
  'supabase-secret-key': 'Kunci Supabase dengan hak istimewa terdeteksi.',
  'sensitive-file-path': 'File credential atau konfigurasi privat ikut dalam source.',
};
export function secretConsole(report) {
  const findings = Array.isArray(report.findings) ? report.findings : [];
  const status = report.status === 'blocked' ? 'DITOLAK: ada temuan yang memblokir pipeline.'
    : report.status === 'passed' ? 'LOLOS pemeriksaan secret pada cakupan ini.' : 'ERROR: scan tidak selesai; bukan hasil lolos.';
  const lines = ['[SECRET DETECTION - RINGKASAN]', `Hasil: ${status}`,
    `File diperiksa: ${Number.isInteger(report.scannedFiles) ? report.scannedFiles : '-'}; temuan: ${findings.length}.`,
    'Nilai kredensial dan potongan kode sengaja tidak dicetak.'];
  for (const finding of findings.slice(0, 20)) {
    lines.push(`- ${safe(finding.file)}:${Number.isInteger(finding.line) && finding.line > 0 ? finding.line : '-'} | aturan: ${safe(finding.rule)}`);
    lines.push(`  ${descriptions[finding.rule] || 'Pola secret terdeteksi; tinjau lokasi temuan tanpa menyalin nilainya ke log.'}`);
  }
  if (findings.length > 20) lines.push(`Ada ${findings.length - 20} temuan lain; lihat laporan lengkap.`);
  if (report.status === 'blocked') lines.push('Jika kredensial pernah valid, rotasi di penyedianya; penghapusan dari kode tidak menghapus riwayat Git.');
  lines.push('Laporan lengkap: Artifacts -> reports/secrets/findings.json');
  return lines.join('\n');
}
