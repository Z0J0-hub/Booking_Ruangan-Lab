import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { projectRoot, planFile, repository } from './plan.mjs';

// Checks a prospective merge as Git data. Never checks out or executes PR code,
// and never updates either remote branch.
export function checkMergeability(plan, { root = projectRoot, execute = spawnSync } = {}) {
  const report = { number: plan.number, head: plan.head, base: plan.base, status: 'error', exitCode: 2, code: null, conflicts: [], merged: false };
  const store = path.join(root, '.runtime', 'pr', 'mergeability.git');
  mkdirSync(store, { recursive: true });
  const env = { ...process.env, GIT_TERMINAL_PROMPT: '0' };
  for (const key of Object.keys(env)) if (/TOKEN|PASSWORD|SECRET|STRIDE_DATABASE_URL|JENKINS_AUTH/i.test(key)) delete env[key];
  const run = args => execute('git', ['-c', 'credential.helper=', '-c', 'core.hooksPath=NUL', ...args], {
    cwd: store, env, encoding: 'utf8', windowsHide: true, timeout: 180_000, maxBuffer: 8 * 1024 * 1024,
  });
  const required = args => { const r = run(args); if (r.status !== 0 || r.error || r.signal) throw Error('PR_MERGE_CHECK_GIT_ERROR'); return r.stdout; };
  try {
    if (plan.status !== 'ready' || !/^[a-f0-9]{40}$/.test(plan.head) || !/^[a-f0-9]{40}$/.test(plan.base)) throw Error('INVALID_PR_PLAN');
    required(['init', '--bare', '--quiet', '.']);
    required(['fetch', '--no-tags', `https://github.com/${repository}.git`, plan.base, plan.head]);
    const merge = run(['merge-tree', '--write-tree', '--name-only', plan.base, plan.head]);
    if (merge.error || merge.signal || ![0, 1].includes(merge.status) || !/^[a-f0-9]{40}\r?\n/.test(merge.stdout || '')) throw Error('PR_MERGE_CHECK_GIT_ERROR');
    if (merge.status === 1) {
      report.status = 'blocked'; report.exitCode = 1; report.code = 'PR_MERGE_CONFLICT';
      report.conflicts = merge.stdout.split(/\r?\n/).slice(1).join('\n').split('\n\n')[0].split('\n').filter(Boolean);
    } else { report.status = 'passed'; report.exitCode = 0; }
  } catch (error) { report.code = /^[A-Z_]+$/.test(error.message) ? error.message : 'PR_MERGE_CHECK_ERROR'; }
  const directory = path.join(root, 'reports', 'pr'); mkdirSync(directory, { recursive: true });
  writeFileSync(path.join(directory, 'mergeability.json'), JSON.stringify(report, null, 2) + '\n');
  return report;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const report = checkMergeability(JSON.parse(readFileSync(planFile, 'utf8')));
  console.log(report.code === 'PR_MERGE_CONFLICT'
    ? `PR #${report.number} KONFLIK dengan branch tujuan (${report.conflicts.length} file). Selesaikan konflik pada branch PR, lalu build ulang. Scan belum dijalankan; PR belum di-merge. Lihat reports/pr/mergeability.json.`
    : report.status === 'passed' ? `PR #${report.number}: tidak ada konflik. Lanjut pemeriksaan sebelum merge; branch tujuan tidak diubah.`
      : `Pemeriksaan konflik gagal: ${report.code}. Ini bukan hasil scan bersih; lihat reports/pr/mergeability.json.`);
  process.exitCode = report.exitCode;
}
