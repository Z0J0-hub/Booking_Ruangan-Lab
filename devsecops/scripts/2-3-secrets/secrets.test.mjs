import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { runSecretScan } from './secrets.mjs';

function fixture(t) {
  const root = mkdtempSync(path.join(os.tmpdir(), 'reservasi-secret-test-'));
  t.after(() => {
    const relative = path.relative(path.resolve(os.tmpdir()), path.resolve(root));
    assert.ok(relative.startsWith('reservasi-secret-test-') && !relative.includes(path.sep));
    rmSync(root, { recursive: true, force: true });
  });
  const init = spawnSync('git', ['init', '--quiet'], { cwd: root, windowsHide: true });
  assert.equal(init.status, 0);
  writeFileSync(path.join(root, '.gitignore'), '.env\nreports/\n');
  mkdirSync(path.join(root, 'devsecops/config'), { recursive: true });
  writeFileSync(path.join(root, 'devsecops/config/gitleaks.toml'), '[extend]\nuseDefault = true\n');
  writeFileSync(path.join(root, 'app.js'), 'console.log("test");\n');
  return root;
}

const tool = async () => 'test-scanner';

test('push scanning covers complete pushed ancestry while explicit history scanning retains all refs', async t => {
  const root = fixture(t);
  const git = args => {
    const result = spawnSync('git', args, { cwd: root, encoding: 'utf8', windowsHide: true });
    assert.equal(result.status, 0);
    return result.stdout.trim();
  };
  git(['add', '.']);
  git(['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', 'commit', '--quiet', '-m', 'fixture']);
  const head = git(['rev-parse', 'HEAD']);
  const pushed = await runSecretScan({ root, tool, mode: 'history', commitRefs: [head],
    runner: fakeScanner((_source, args) => {
      assert.ok(args.includes(`--log-opts=${head}`));
      assert.ok(!args.some(arg => arg.includes('--all')));
    }) });
  assert.equal(pushed.status, 'passed');
  assert.equal(pushed.scannedCommits, 1);
  const history = await runSecretScan({ root, tool, mode: 'history',
    runner: fakeScanner((_source, args) => assert.ok(args.includes('--log-opts=--all')),
      [{ RuleID: 'history-secret', File: 'app.js', StartLine: 1 }]) });
  assert.equal(history.status, 'blocked');
  const invalid = await runSecretScan({ root, tool, mode: 'history', commitRefs: ['HEAD --all'],
    runner: () => { throw new Error('SCANNER_MUST_NOT_RUN'); } });
  assert.equal(invalid.status, 'error');
});
function fakeScanner(inspect = () => {}, findings = []) {
  return (_binary, args, options) => {
    const source = args[1];
    const rawReport = args[args.indexOf('--report-path') + 1];
    inspect(source, args, options);
    writeFileSync(rawReport, JSON.stringify(findings));
    return { status: findings.length ? 10 : 0 };
  };
}

test('snapshot excludes ignored local files but includes newly added non-ignored source', async (t) => {
  const root = fixture(t);
  const contents = 'private local setting';
  writeFileSync(path.join(root, '.env'), contents);
  t.diagnostic(`File dibuat — .env berisi ${JSON.stringify(contents)} dan tercantum di .gitignore.`);
  t.diagnostic('Tujuan dan target — memeriksa salinan file kerja yang dikirim ke scanner simulasi.');
  t.diagnostic('Hasil yang diharapkan — .env tidak disalin, app.js disalin, status passed dan exit=0.');
  const result = await runSecretScan({ root, tool, runner: fakeScanner((source) => {
    const envIncluded = existsSync(path.join(source, '.env'));
    const appIncluded = existsSync(path.join(source, 'app.js'));
    t.diagnostic(`Isi salinan aktual — .env=${envIncluded}, app.js=${appIncluded}`);
    assert.equal(envIncluded, false);
    assert.equal(appIncluded, true);
  }) });
  t.diagnostic(`Hasil aktual — status=${result.status}, exit=${result.exitCode}, temuan=${result.findings.length}`);
  assert.equal(result.status, 'passed');
  assert.equal(result.exitCode, 0);
});

test('an accidentally tracked env file is scanned despite ignore patterns', async (t) => {
  const root = fixture(t);
  const contents = 'test placeholder';
  writeFileSync(path.join(root, '.env'), contents);
  t.diagnostic(`File dibuat — .env berisi ${JSON.stringify(contents)} dan dipaksa masuk Git index.`);
  t.diagnostic('Tujuan dan target — menguji pemblokiran .env yang sudah dilacak, dengan respons scanner simulasi tanpa temuan isi file.');
  t.diagnostic('Hasil yang diharapkan — .env disalin, status blocked, exit=1, aturan sensitive-file-path.');
  assert.equal(spawnSync('git', ['add', '-f', '--', '.env'], { cwd: root, windowsHide: true }).status, 0);
  const result = await runSecretScan({ root, tool, runner: fakeScanner((source) => {
    const envIncluded = existsSync(path.join(source, '.env'));
    t.diagnostic(`Isi salinan aktual — .env=${envIncluded}`);
    assert.equal(envIncluded, true);
  }) });
  t.diagnostic(`Hasil aktual — status=${result.status}, exit=${result.exitCode}, temuan=${result.findings.length}`);
  for (const { rule, file, line } of result.findings) {
    t.diagnostic(`Temuan aktual — ${file}:${line} (${rule})`);
  }
  assert.equal(result.exitCode, 1);
  assert.ok(result.findings.some(f => f.rule === 'sensitive-file-path' && f.file === '.env'));
});

test('findings block the gate and artifacts omit secret, match, and source line', async (t) => {
  const root = fixture(t);
  const privateValue = ['fake', 'value', 'must', 'stay', 'private'].join('-');
  const result = await runSecretScan({ root, tool, runner: fakeScanner((_source, args) => {
    assert.ok(args.includes('--redact=100'));
    assert.ok(args.includes('--ignore-gitleaks-allow'));
  }, [{ RuleID: 'test-rule', File: 'app.js', StartLine: 1, Secret: privateValue, Match: privateValue, Line: privateValue }]) });
  assert.equal(result.exitCode, 1);
  assert.deepEqual(result.findings, [{ rule: 'test-rule', file: 'app.js', line: 1 }]);
  const artifacts = ['findings.json', 'summary.json', 'summary.txt'].map((name) => readFileSync(path.join(root, 'reports/secrets', name), 'utf8')).join('\n');
  assert.equal(artifacts.includes(privateValue), false);
});

test('missing scanner changes a previous pass into error rather than preserving stale success', async (t) => {
  const root = fixture(t);
  await runSecretScan({ root, tool, runner: fakeScanner() });
  const result = await runSecretScan({ root, tool: async () => { throw new Error('Tool unavailable'); } });
  assert.equal(result.exitCode, 2);
  const saved = JSON.parse(readFileSync(path.join(root, 'reports/secrets/summary.json'), 'utf8'));
  assert.equal(saved.status, 'error');
});

test('scanner errors, missing reports, and inconsistent exit codes cannot become a clean scan', async (t) => {
  const root = fixture(t);
  for (const runner of [
    () => ({ status: 1, stderr: 'private diagnostic not published' }),
    () => ({ status: 0 }),
    (_binary, args) => {
      writeFileSync(args[args.indexOf('--report-path') + 1], '[]');
      return { status: 10 };
    },
  ]) {
    const result = await runSecretScan({ root, tool, runner });
    assert.equal(result.exitCode, 2);
    assert.equal(readFileSync(path.join(root, 'reports/secrets/summary.txt'), 'utf8').includes('private diagnostic'), false);
  }
});

test('invalid JSON and finding paths outside the snapshot are rejected', async (t) => {
  const root = fixture(t);
  const malformed = await runSecretScan({ root, tool, runner: (_binary, args) => {
    writeFileSync(args[args.indexOf('--report-path') + 1], 'not JSON');
    return { status: 0 };
  } });
  assert.equal(malformed.exitCode, 2);
  const outside = await runSecretScan({ root, tool, runner: fakeScanner(() => {}, [
    { RuleID: 'test', File: '../outside.js', StartLine: 1 },
  ]) });
  assert.equal(outside.exitCode, 2);
});
