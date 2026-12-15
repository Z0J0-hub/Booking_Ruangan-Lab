import { spawn } from 'node:child_process';
import { closeSync, mkdirSync, openSync, writeSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../..', import.meta.url));
const suites = {
  sast: ['sast', '--test', '--test-reporter=spec', 'devsecops/scripts/2-1-sast/*.test.mjs'],
  'sast-matrix': ['sast', 'devsecops/scripts/2-1-sast/severity-matrix.mjs'],
  sca: ['sca', '--test', '--test-reporter=spec', 'devsecops/scripts/2-2-sca/*.test.mjs'],
  secret: ['secret', '--test', '--test-reporter=spec', 'devsecops/scripts/2-3-secrets/*.test.mjs', 'devsecops/scripts/2-3-secrets/secret-gate.integration.mjs'],
};

const suiteName = process.argv[2];
if (!Object.hasOwn(suites, suiteName) || process.argv.length !== 3) {
  console.error('Pilih suite sast, sast-matrix, sca, atau secret.');
  process.exitCode = 2;
} else {
  const [category, ...args] = suites[suiteName];
  const directory = path.join(root, 'reports', 'tests', 'scanning');
  const report = path.join(directory, `${category}.txt`);
  mkdirSync(directory, { recursive: true });
  const file = openSync(report, 'w');
  writeSync(file, `Suite: ${suiteName}\nMulai (UTC): ${new Date().toISOString()}\n\n`);

  const child = spawn(process.execPath, args, { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] });
  child.stdout.on('data', chunk => {
    writeSync(file, chunk);
    process.stdout.write(chunk);
  });
  child.stderr.on('data', chunk => {
    writeSync(file, chunk);
    process.stderr.write(chunk);
  });
  child.on('error', error => {
    const message = `Gagal memulai suite (${error.code ?? 'UNKNOWN'}).\n`;
    writeSync(file, message);
    process.stderr.write(message);
  });
  child.on('close', (code, signal) => {
    const exitCode = code === null || code < 0 ? 2 : code;
    writeSync(file, `\nSelesai (UTC): ${new Date().toISOString()}\nExit code: ${exitCode}\n`);
    if (signal) writeSync(file, `Sinyal: ${signal}\n`);
    closeSync(file);
    console.log(`Laporan tes: ${path.relative(root, report)}`);
    process.exitCode = exitCode;
  });
}
