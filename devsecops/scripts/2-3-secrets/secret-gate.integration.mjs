import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, copyFileSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { runSecretScan } from './secrets.mjs';

function showScenario(t, purpose, target, expected) {
  t.diagnostic(`Tujuan — ${purpose}`);
  t.diagnostic(`Target pemindaian — ${target}`);
  t.diagnostic(`Hasil yang diharapkan — ${expected}`);
}

function showResult(t, result) {
  t.diagnostic(`Hasil aktual — ${result.tool} ${result.version}, status=${result.status}, exit=${result.exitCode}, temuan=${result.findings.length}`);
  for (const { rule, file, line } of result.findings) {
    t.diagnostic(`Temuan aktual — ${file}:${line} (${rule})`);
  }
}

test('real pinned Gitleaks accepts clean source and blocks a synthetic privileged key', async (t) => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'reservasi-real-secret-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  assert.equal(spawnSync('git', ['init', '--quiet'], { cwd: root, windowsHide: true }).status, 0);
  t.diagnostic(`Repo Git sementara dibuat — ${root}`);
  writeFileSync(path.join(root, '.gitignore'), 'reports/\n');
  t.diagnostic('File dibuat — .gitignore berisi reports/ agar laporan tidak ikut dipindai.');
  mkdirSync(path.join(root, 'devsecops/config'), { recursive: true });
  copyFileSync(fileURLToPath(new URL('../../config/gitleaks.toml', import.meta.url)), path.join(root, 'devsecops/config/gitleaks.toml'));
  t.diagnostic('File dibuat — devsecops/config/gitleaks.toml, salinan aturan Gitleaks proyek.');
  const source = path.join(root, 'fixture.js');
  const writeSource = (contents, visibleContents = contents) => {
    writeFileSync(source, contents);
    t.diagnostic(`fixture.js ditulis — ${visibleContents.trim()}`);
  };
  showScenario(t, 'Memastikan kode biasa bisa lolos.', 'File kerja fixture.js.', 'passed, exit=0, tanpa temuan.');
  writeSource('export const mode = "test";\n');
  const clean = await runSecretScan({ root });
  showResult(t, clean);
  assert.equal(clean.exitCode, 0);
  const synthetic = ['sb', 'secret', 'integrationFixtureOnlyNotACredential123456'].join('_');
  const writeSyntheticKey = () => writeSource(`export const token = '${synthetic}';\n`, "export const token = '[KEY SUPABASE SINTETIS DISAMARKAN]';");
  showScenario(t, 'Mendeteksi key Supabase yang ditulis langsung ke kode.', 'Isi file kerja fixture.js.', 'blocked, exit=1, aturan supabase-secret-key, dan nilai key absen dari laporan.');
  writeSyntheticKey();
  const result = await runSecretScan({ root });
  showResult(t, result);
  assert.equal(result.exitCode, 1);
  assert.ok(result.findings.some((finding) => finding.rule === 'supabase-secret-key'));
  const saved = readFileSync(path.join(root, 'reports/secrets/summary.json'), 'utf8');
  const keyInReport = saved.includes(synthetic);
  t.diagnostic(`Nilai key ditemukan di reports/secrets/summary.json — ${keyInReport ? 'ya' : 'tidak'}`);
  assert.equal(keyInReport, false);

  showScenario(t, 'Memastikan perubahan di file kerja tidak menutupi key yang sudah di-stage.', 'Versi fixture.js di Git index.', 'blocked, exit=1, aturan supabase-secret-key.');
  assert.equal(spawnSync('git', ['add', '--', 'fixture.js', '.gitignore', 'devsecops/config/gitleaks.toml'], { cwd: root, windowsHide: true }).status, 0);
  t.diagnostic('Git index — versi fixture.js yang berisi key sintetis ditambahkan ke staging.');
  writeSource('export const mode = "clean-working-tree";\n');
  const staged = await runSecretScan({ root, mode: 'staged' });
  showResult(t, staged);
  assert.equal(staged.exitCode, 1);
  assert.ok(staged.findings.some(f => f.rule === 'supabase-secret-key'));

  showScenario(t, 'Memastikan konfigurasi kandidat PR tidak bisa menonaktifkan aturan tepercaya.', 'Snapshot simulasi PR berisi fixture.js dan gitleaks.toml.', 'blocked, exit=1, aturan supabase-secret-key.');
  writeSyntheticKey();
  const candidateConfig = '[extend]\nuseDefault = false\n';
  writeFileSync(path.join(root, 'devsecops/config/gitleaks.toml'), candidateConfig);
  t.diagnostic(`devsecops/config/gitleaks.toml versi kandidat ditulis — ${JSON.stringify(candidateConfig)}`);
  const pr = await runSecretScan({ root, files: ['fixture.js', 'devsecops/config/gitleaks.toml'], configFile: fileURLToPath(new URL('../../config/gitleaks.toml', import.meta.url)) });
  showResult(t, pr);
  assert.equal(pr.exitCode, 1);
  assert.ok(pr.findings.some(f => f.rule === 'supabase-secret-key'));

  showScenario(t, 'Mendeteksi key yang sudah dihapus dari commit terbaru.', 'Riwayat Git repo sementara, termasuk commit awal dari Git index.', 'blocked, exit=1, aturan supabase-secret-key, dan nilai key absen dari laporan.');
  mkdirSync(path.join(root, 'devsecops/config'), { recursive: true });
  copyFileSync(fileURLToPath(new URL('../../config/gitleaks.toml', import.meta.url)), path.join(root, 'devsecops/config/gitleaks.toml'));
  t.diagnostic('devsecops/config/gitleaks.toml dikembalikan ke aturan proyek.');
  const commit = message => spawnSync('git', ['-c', 'user.name=Secret Gate Test', '-c', 'user.email=secret-test@example.invalid', 'commit', '--quiet', '-m', message], { cwd: root, windowsHide: true });
  assert.equal(commit('synthetic fixture only').status, 0);
  t.diagnostic('Commit dibuat — synthetic fixture only, berisi versi fixture.js dengan key sintetis.');
  writeSource('export const mode = "clean";\n');
  assert.equal(spawnSync('git', ['add', '--', 'fixture.js'], { cwd: root, windowsHide: true }).status, 0);
  assert.equal(commit('remove synthetic fixture').status, 0);
  t.diagnostic('Commit dibuat — remove synthetic fixture, berisi versi fixture.js yang sudah bersih.');
  const history = await runSecretScan({ root, mode: 'history' });
  showResult(t, history);
  assert.equal(history.exitCode, 1);
  assert.ok(history.findings.some(f => f.rule === 'supabase-secret-key'));
  const keyInHistoryReport = readFileSync(path.join(root, 'reports/secrets-history/summary.json'), 'utf8').includes(synthetic);
  t.diagnostic(`Nilai key ditemukan di reports/secrets-history/summary.json — ${keyInHistoryReport ? 'ya' : 'tidak'}`);
  assert.equal(keyInHistoryReport, false);
});
