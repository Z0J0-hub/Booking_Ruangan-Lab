import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { ESLint } from 'eslint';
import { securityConfig } from '../../config/eslint.security.config.js';
import { validateMapping } from './owasp.mjs';
import { runSast } from './sast.mjs';
import { runSemgrep } from './semgrep.mjs';
import { projectRoot, fixtureRoot, loadSeverityManifest, assembleSeverityReport, writeSeverityReport } from './severity-report.mjs';

function writePointer(report, base, directory, planOnly) {
  writeFileSync(path.join(base, planOnly ? 'latest-plan.json' : 'latest.json'), JSON.stringify({
    directory: path.relative(projectRoot, directory).replaceAll('\\', '/'), status: report.status,
    detectionStatus: report.detectionStatus, coverageStatus: report.coverageStatus, exitCode: report.exitCode,
  }, null, 2) + '\n');
}

export async function runSeverityMatrix({ planOnly = false } = {}) {
  const base = path.join(projectRoot, 'reports/sast-validation');
  mkdirSync(base, { recursive: true });
  const directory = planOnly ? path.join(base, 'plan') : mkdtempSync(path.join(base, 'run-'));
  mkdirSync(directory, { recursive: true });
  const provenance = { preparedAt: new Date().toISOString(), executedAt: null, reportMode: planOnly ? 'plan' : 'execution',
    sourceManifestSha256: createHash('sha256').update(readFileSync(path.join(fixtureRoot, 'severity-scenarios.json'))).digest('hex'),
    scannerVersions: { eslint: ESLint.version, semgrep: null }, execution: { fixtureCodeExecuted: false, applicationStarted: false, cloudAccessed: false } };
  let manifest;
  let report;
  let sandbox;
  const results = {};
  const files = {};
  try {
    validateMapping(Object.keys(securityConfig[0].rules));
    manifest = loadSeverityManifest();
    report = assembleSeverityReport(manifest, results, files, provenance);
    writeSeverityReport(report, directory);
    writePointer(report, base, directory, planOnly);
    if (!planOnly) {
      provenance.executedAt = new Date().toISOString();
      const runtime = path.join(projectRoot, '.runtime');
      mkdirSync(runtime, { recursive: true });
      sandbox = mkdtempSync(path.join(runtime, 'sast-matrix-'));
      for (const item of manifest.cases) {
        files[item.id] = `apps/frontend/src/${item.id}.tsx`;
        const destination = path.join(sandbox, files[item.id]);
        mkdirSync(path.dirname(destination), { recursive: true });
        writeFileSync(destination, item.code, 'utf8');
      }
      const selected = Object.values(files);
      console.log(`Menguji ${manifest.cases.length} file sintetis dengan dua scanner. Kode contoh tidak dijalankan.`);
      try {
        const outcome = await runSast({ root: sandbox, files: selected, semgrep: false });
        results.eslint = { status: outcome.status, exitCode: outcome.exitCode, code: outcome.code,
          scannedFiles: outcome.scannedFiles, findings: outcome.findings };
      } catch { results.eslint = { status: 'error', exitCode: 2, code: 'ESLINT_EXECUTION_ERROR', findings: [] }; }
      mkdirSync(path.join(directory, 'scanners'), { recursive: true });
      writeFileSync(path.join(directory, 'scanners/eslint.json'), JSON.stringify(results.eslint, null, 2) + '\n');
      report = assembleSeverityReport(manifest, results, files, provenance);
      writeSeverityReport(report, directory);
      writePointer(report, base, directory, planOnly);
      try { results.semgrep = runSemgrep({ root: sandbox, files: selected }); }
      catch { results.semgrep = { status: 'error', exitCode: 2, code: 'SEMGREP_EXECUTION_ERROR', findings: [] }; }
      provenance.scannerVersions.semgrep = results.semgrep.version || null;
      writeFileSync(path.join(directory, 'scanners/semgrep.json'), JSON.stringify(results.semgrep, null, 2) + '\n');
      report = assembleSeverityReport(manifest, results, files, provenance);
      writeSeverityReport(report, directory);
    }
    writePointer(report, base, directory, planOnly);
    console.log(`Status: ${report.status}; deteksi: ${report.detectionStatus}; cakupan: ${report.coverageStatus}.`);
    console.log(`Laporan: ${path.relative(projectRoot, directory).replaceAll('\\', '/')}/summary.html`);
    return { report, directory, exitCode: planOnly ? 0 : report.exitCode };
  } catch (error) {
    const code = /^[A-Z_]+$/.test(error.message) ? error.message : 'SEVERITY_SUITE_FAILED';
    if (manifest) {
      report = assembleSeverityReport(manifest, results, files, provenance);
      Object.assign(report, { status: 'ERROR', detectionStatus: 'ERROR', exitCode: 2, suiteError: code });
      writeSeverityReport(report, directory);
      writePointer(report, base, directory, planOnly);
    } else writeFileSync(path.join(directory, 'summary.json'), JSON.stringify({ status: 'ERROR', exitCode: 2, code, ...provenance }, null, 2) + '\n');
    console.log(`Uji matriks tidak selesai: ${code}. Laporan: ${path.relative(projectRoot, directory)}`);
    return { report, directory, exitCode: 2 };
  } finally {
    if (sandbox) {
      const relative = path.relative(path.join(projectRoot, '.runtime'), sandbox);
      if (!/^sast-matrix-[a-zA-Z0-9]+$/.test(relative)) throw new Error('UNSAFE_MATRIX_CLEANUP');
      rmSync(sandbox, { recursive: true, force: true });
    }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const args = process.argv.slice(2);
  if (args.length > 1 || args.length === 1 && args[0] !== '--plan') {
    console.error('Gunakan tanpa argumen untuk menjalankan, atau --plan untuk rencana tanpa scan.');
    process.exitCode = 2;
  } else process.exitCode = (await runSeverityMatrix({ planOnly: args[0] === '--plan' })).exitCode;
}
