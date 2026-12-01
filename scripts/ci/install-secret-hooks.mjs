import { spawnSync } from 'node:child_process';
const run = args => spawnSync('git', args, { encoding: 'utf8', windowsHide: true, timeout: 10000 });
const current = run(['config', '--get', 'core.hooksPath']);
if (![0, 1].includes(current.status) || current.status === 0 && current.stdout.trim() !== '.githooks') {
  console.error('Existing Git hooks configuration was preserved. Integrate the secret hooks into that configuration.'); process.exitCode = 1;
} else {
  const result = run(['config', '--local', 'core.hooksPath', '.githooks']);
  process.exitCode = result.status === 0 ? 0 : 1;
  console.log(result.status === 0 ? 'Local pre-commit and pre-push secret gates enabled.' : 'Cannot configure local Git hooks.');
}
