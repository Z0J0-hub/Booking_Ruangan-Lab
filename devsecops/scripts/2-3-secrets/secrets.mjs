import { spawnSync } from 'node:child_process';
import { copyFileSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { ensureGitleaks, GITLEAKS_VERSION } from './gitleaks-tool.mjs';
import { sensitiveFile } from './secret-policy.mjs';
import { secretConsole } from './console.mjs';

const projectRoot = fileURLToPath(new URL('../../..', import.meta.url));

function within(directory, file) {
  const relative = path.relative(directory, file);
  if (relative === '' || relative === '..' || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) {
    throw new Error('Scan path is outside the expected directory.');
  }
  return relative;
}

function collectFiles(root) {
  const result = spawnSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', '-z'], {
    cwd: root, encoding: 'utf8', windowsHide: true, timeout: 30_000, maxBuffer: 16 * 1024 * 1024,
  });
  if (result.error || result.status !== 0) throw new Error('Cannot enumerate Git files for secret scanning.');
  return [...new Set(result.stdout.split('\0').filter(Boolean))];
}

function prepareSnapshot(root, snapshot, files = collectFiles(root), staged = false) {
  let scannedFiles = 0;
  const names = [];
  for (const entry of files) {
    const match = staged ? /^(100644|100755) ([a-f0-9]{40}) 0\t(.+)$/.exec(entry) : null;
    if (staged && !match) throw new Error('Unsupported staged entry or unresolved merge.');
    const name = staged ? match[3] : entry;
    const source = path.resolve(root, name);
    within(root, source);
    const destination = path.resolve(snapshot, name);
    within(snapshot, destination);
    if (staged) {
      const blob = spawnSync('git', ['cat-file', 'blob', match[2]], { cwd: root, windowsHide: true, timeout: 30_000, maxBuffer: 32 * 1024 * 1024 });
      if (blob.error || blob.status !== 0) throw new Error('Cannot read staged Git blob.');
      mkdirSync(path.dirname(destination), { recursive: true });
      writeFileSync(destination, blob.stdout); scannedFiles++; names.push(name); continue;
    }
    let stat;
    try { stat = lstatSync(source); }
    catch (error) { if (error.code === 'ENOENT') continue; throw error; }
    if (!stat.isFile() || stat.isSymbolicLink()) throw new Error('Scan includes an unsupported symlink, directory, or submodule.');
    let parent = path.dirname(source);
    while (parent !== path.resolve(root)) {
      if (lstatSync(parent).isSymbolicLink()) throw new Error('Scan includes a symbolic link in a source directory.');
      parent = path.dirname(parent);
    }
    mkdirSync(path.dirname(destination), { recursive: true });
    copyFileSync(source, destination);
    scannedFiles++;
    names.push(name);
  }
  if (scannedFiles === 0) throw new Error('No source files found; empty scan is not accepted.');
  return names;
}

// Only location/type metadata is published. Never forward raw findings or scanner output.
function sanitizeFinding(finding, snapshot) {
  if (typeof finding.RuleID !== 'string' || typeof finding.File !== 'string' ||
      !Number.isInteger(finding.StartLine) || finding.StartLine < 1) {
    throw new Error('Scanner returned an invalid finding.');
  }
  const file = path.isAbsolute(finding.File) ? within(snapshot, finding.File) : finding.File;
  within(snapshot, path.resolve(snapshot, file));
  return { rule: finding.RuleID, file: file.replaceAll('\\', '/'), line: finding.StartLine };
}

export async function runSecretScan({ root = projectRoot, tool = ensureGitleaks, runner = spawnSync, files,
  configFile = path.join(root, 'devsecops/config/gitleaks.toml'), mode = 'working-tree', provenance = {}, commitRefs = [] } = {}) {
  const reportDir = path.join(root, 'reports', mode === 'working-tree' ? 'secrets' : `secrets-${mode}`);
  mkdirSync(reportDir, { recursive: true });
  // Replace old results before any operation that can fail.
  const result = {
    status: 'error', exitCode: 2, tool: 'gitleaks', version: GITLEAKS_VERSION,
    ...provenance, scope: mode === 'history' ? (commitRefs.length ? 'Complete ancestry of the explicitly pushed commit tips; unrelated refs excluded.' : 'All locally available Git refs/history; no remote branch protection.') : mode === 'staged' ? 'Full staged Git index blobs; working tree changes cannot hide staged secrets.' : files ? 'Actual PR merge snapshot; trusted scanner configuration; no PR scripts or history.' : 'working-tree tracked and non-ignored new files; no Git history',
    scannedFiles: 0, findings: [],
  };
  const save = () => {
    writeFileSync(path.join(reportDir, 'findings.json'), JSON.stringify(result.findings, null, 2) + '\n');
    writeFileSync(path.join(reportDir, 'summary.json'), JSON.stringify(result, null, 2) + '\n');
    writeFileSync(path.join(reportDir, 'summary.txt'),
      `Secret scan: ${result.status}; findings=${result.findings.length}; files=${result.scannedFiles}; exit=${result.exitCode}\n` +
      (result.message ? `${result.message}\n` : '') +
      `Gitleaks ${GITLEAKS_VERSION}. Reports: reports/secrets/\n` + secretConsole(result) + '\n');
  };
  save();
  let scratch;
  try {
    const binary = await tool();
    scratch = mkdtempSync(path.join(os.tmpdir(), 'reservasi-secrets-'));
    const snapshot = path.join(scratch, 'source');
    mkdirSync(snapshot);
    if (!['working-tree', 'staged', 'history'].includes(mode)) throw new Error('Invalid secret scan mode.');
    if (!Array.isArray(commitRefs) || commitRefs.length > 100 || commitRefs.some(ref => !/^[a-f0-9]{40}$/.test(ref))) throw new Error('Invalid pushed commit reference.');
    let names;
    if (mode === 'history') {
      const count = spawnSync('git', ['rev-list', '--count', ...(commitRefs.length ? commitRefs : ['--all'])], { cwd: root, windowsHide: true, encoding: 'utf8', timeout: 30_000 });
      if (count.status !== 0 || !/^\d+\s*$/.test(count.stdout) || Number(count.stdout) < 1) throw new Error('No Git history available to scan.');
      result.scannedCommits = Number(count.stdout);
      names = collectFiles(root).filter(name => !name.startsWith('reports/'));
    } else {
      if (mode === 'staged') {
        const index = spawnSync('git', ['ls-files', '--stage', '-z'], { cwd: root, encoding: 'utf8', windowsHide: true, timeout: 30_000 });
        if (index.status !== 0 || index.error) throw new Error('Cannot enumerate staged Git index.');
        files = index.stdout.split('\0').filter(Boolean);
      }
      names = prepareSnapshot(root, snapshot, files, mode === 'staged');
      result.scannedFiles = names.length;
    }
    const rawReport = path.join(scratch, 'raw.json');
    const ignoreFile = path.join(scratch, 'empty.gitleaksignore');
    writeFileSync(ignoreFile, '');
    const execution = runner(binary, [
      mode === 'history' ? 'git' : 'dir', mode === 'history' ? root : snapshot, ...(mode === 'history' ? [`--log-opts=${commitRefs.length ? commitRefs.join(' ') : '--all'}`] : []), '--config', configFile,
      '--report-format=json', '--report-path', rawReport,
      '--redact=100', '--exit-code=10', '--no-banner', '--no-color',
      '--ignore-gitleaks-allow', '--gitleaks-ignore-path', ignoreFile,
      '--log-level=error', '--timeout=120',
    ], { cwd: snapshot, env: Object.fromEntries(Object.entries(process.env).filter(([key]) => !/TOKEN|PASSWORD|SECRET|STRIDE_DATABASE_URL|GITLEAKS_CONFIG|GITLEAKS_ENABLE|GITLEAKS_IGNORE/i.test(key))), encoding: 'utf8', windowsHide: true, timeout: 130_000, maxBuffer: 8 * 1024 * 1024 });
    if (execution.error || execution.signal || ![0, 10].includes(execution.status)) {
      throw new Error('Scanner execution failed; no clean result is available. Check tool access/configuration.');
    }
    let raw;
    try { raw = JSON.parse(readFileSync(rawReport, 'utf8')); }
    catch { throw new Error('Scanner did not produce a valid JSON report.'); }
    if (!Array.isArray(raw)) throw new Error('Scanner report must be a findings array.');
    if ((execution.status === 0) !== (raw.length === 0)) throw new Error('Scanner exit code and report disagree.');
    result.findings = [...raw.map((finding) => sanitizeFinding(finding, mode === 'history' ? root : snapshot)),
      ...names.filter(sensitiveFile).map(file => ({ rule: 'sensitive-file-path', file: file.replaceAll('\\', '/'), line: 1 }))];
    result.status = result.findings.length ? 'blocked' : 'passed';
    result.exitCode = result.findings.length ? 1 : 0;
  } catch (error) {
    // All messages above are controlled text; installation errors also exclude file contents.
    result.message = 'Secret scan could not complete. No clean result is available; check scanner, configuration and Git input.';
    result.findings = [];
    result.status = 'error';
    result.exitCode = 2;
  } finally {
    if (scratch) {
      within(path.resolve(os.tmpdir()), path.resolve(scratch));
      rmSync(scratch, { recursive: true, force: true });
    }
    save();
  }
  return result;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const prePush = process.argv.includes('--pre-push');
  const mode = process.argv.includes('--staged') ? 'staged' : process.argv.includes('--history') || prePush ? 'history' : 'working-tree';
  let commitRefs = [];
  if (prePush) {
    const updates = readFileSync(0, 'utf8').trim().split(/\r?\n/).filter(Boolean);
    if (updates.some(line => !/^\S+ [a-f0-9]{40} \S+ [a-f0-9]{40}$/.test(line))) { console.error('Invalid pre-push input.'); process.exit(2); }
    commitRefs = [...new Set(updates.map(line => line.split(' ')[1]).filter(sha => !/^0+$/.test(sha)))];
    if (!commitRefs.length) { console.log('No new commits in push.'); process.exit(0); }
  }
  const result = await runSecretScan({ mode, commitRefs });
  console.log(`Secret scan: ${result.status}; findings=${result.findings.length}; files=${result.scannedFiles}.`);
  console.log(secretConsole(result));
  console.log(`Reports: reports/${mode === 'working-tree' ? 'secrets' : `secrets-${mode}`}/ (values and matched source lines are not published).`);
  process.exitCode = result.exitCode;
}
