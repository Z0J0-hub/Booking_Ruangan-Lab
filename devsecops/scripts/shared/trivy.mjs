import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, copyFileSync, readFileSync, writeFileSync, rmSync, realpathSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parse } from 'yaml';
import { hardeningRules } from '../3-2-iac-hardening/policy.mjs';
import { networkRules, deploymentRules } from '../3-3-network-cloud/policy.mjs';
import { inspectNetworkPolicy } from '../3-3-network-cloud/network-contract.mjs';

const root = fileURLToPath(new URL('../../..', import.meta.url));
const binary = path.join(root, '.tools', 'trivy', '0.76.2', 'trivy.exe');
const binaryHash = 'dd07adf881a72b54d1a922191d62fa939938df2155be85a727da93b67b24e617';

export function composeFindings(text, name) {
  const document = parse(text);
  const service = document?.services?.frontend;
  if (!service) throw new Error('COMPOSE_FRONTEND_MISSING');
  const rules = { ...hardeningRules(document), ...networkRules(document) };
  return { checks: Object.keys(rules).length, findings: Object.entries(rules).filter(([, passed]) => !passed).map(([rule]) => ({ file: name, rule, severity: 'HIGH' })) };
}

export function trivyFindings(raw, mode) {
  if (!raw || !Array.isArray(raw.Results) || raw.Results.length === 0) throw new Error('EMPTY_TRIVY_SCAN');
  let checks = 0;
  const findings = [];
  for (const result of raw.Results) {
    if (mode === 'config') {
      checks += Object.values(result.MisconfSummary || {}).filter(Number.isInteger).reduce((sum, value) => sum + value, 0);
      for (const item of result.Misconfigurations || []) {
        if (item.Status && item.Status !== 'FAIL') continue;
        findings.push({ file: path.basename(result.Target), rule: item.ID, severity: item.Severity });
      }
    } else {
      checks += result.Packages?.length || result.Vulnerabilities?.length || 0;
      for (const item of result.Vulnerabilities || []) findings.push({ rule: item.VulnerabilityID, package: item.PkgName, installed: item.InstalledVersion, fixed: item.FixedVersion || null, severity: item.Severity });
    }
  }
  if (mode === 'config' && checks === 0) throw new Error('NO_TRIVY_CHECKS');
  if (mode === 'image' && !raw.Metadata?.ImageID && !raw.Metadata?.OS) throw new Error('NO_IMAGE_METADATA');
  if (findings.some((item) => !['UNKNOWN', 'LOW', 'MEDIUM', 'HIGH', 'CRITICAL'].includes(item.severity))) throw new Error('INVALID_TRIVY_SEVERITY');
  return { checks, findings };
}

export function trivyGateExitCode(findings, mode) {
  const blockingSeverities = mode === 'image' ? ['HIGH', 'CRITICAL'] : ['HIGH', 'CRITICAL', 'UNKNOWN'];
  return findings.some(({ severity }) => blockingSeverities.includes(severity)) ? 1 : 0;
}

export function runInfra(mode = 'config', { sourceRoot = root, imageArchive = process.env.IMAGE_TAR, scannerEnv = process.env, reportDirectory } = {}) {
  if (!['config', 'image'].includes(mode)) throw new Error('INVALID_SCAN_MODE');
  const directory = reportDirectory || path.join(sourceRoot, 'reports', mode === 'config' ? 'infra' : 'image');
  mkdirSync(directory, { recursive: true });
  const report = {
    status: 'error',
    exitCode: 2,
    tool: 'Trivy 0.76.2 + project Compose policy',
    mode,
    checks: 0,
    findings: [],
    scope: mode === 'config' ? 'Active apps/frontend/backend Dockerfiles and Compose project policy; not full CIS compliance' : 'Exact exported application image archive; HIGH/CRITICAL gate',
    sourceDigest: process.env.CI_SOURCE_DIGEST || null,
    buildUrl: process.env.BUILD_URL || null,
  };
  const save = () => writeFileSync(path.join(directory, 'summary.json'), JSON.stringify(report, null, 2) + '\n');
  save();
  const scratch = mkdtempSync(path.join(directory, 'private-'));

  try {
    if (createHash('sha256').update(readFileSync(binary)).digest('hex') !== binaryHash) throw new Error('TRIVY_BINARY_CHECKSUM');
    const rawFile = path.join(scratch, 'raw.json');
    let args;
    if (mode === 'config') {
      const input = path.join(scratch, 'source');
      mkdirSync(input);
      copyFileSync(path.join(sourceRoot, 'apps/frontend', 'Dockerfile'), path.join(input, 'Dockerfile'));
      mkdirSync(path.join(input, 'apps/backend'), { recursive: true });
      copyFileSync(path.join(sourceRoot, 'apps/backend', 'Dockerfile.distroless'), path.join(input, 'apps/backend', 'Dockerfile'));
      args = ['config', '--skip-check-update', '--include-non-failures', '--misconfig-scanners', 'dockerfile', input];
      const documents = {};
      for (const name of ['devsecops/infra/compose/docker-compose.yml', 'devsecops/infra/compose/docker-compose.staging.yml', 'devsecops/infra/compose/docker-compose.prod.yml']) {
        const text = readFileSync(path.join(sourceRoot, name), 'utf8');
        documents[name] = parse(text);
        const policy = composeFindings(text, name);
        report.checks += policy.checks;
        report.findings.push(...policy.findings);
      }
      for (const [rule, passed] of Object.entries(deploymentRules(documents))) {
        report.checks++;
        if (!passed) report.findings.push({ file: 'docker-compose*.yml', rule, severity: 'HIGH' });
      }
      for (const check of inspectNetworkPolicy(sourceRoot)) {
        report.checks++;
        if (!check.passed) report.findings.push({ file: 'network-policy', rule: check.name, severity: 'HIGH' });
      }
      const ignore = readFileSync(path.join(sourceRoot, '.dockerignore'), 'utf8').split(/\r?\n/);
      for (const required of ['.git', '.env', '.env.*', '*.local.json', '.runtime']) {
        report.checks++;
        if (!ignore.includes(required)) report.findings.push({ file: '.dockerignore', rule: 'EXCLUDE_' + required, severity: 'HIGH' });
      }
    } else {
      if (!imageArchive) throw new Error('IMAGE_TAR_REQUIRED');
      const archive = realpathSync(path.resolve(root, imageArchive));
      const safe = path.relative(path.join(root, '.runtime', 'images'), archive);
      if (!safe || safe.startsWith('..') || path.isAbsolute(safe) || !archive.endsWith('.tar')) throw new Error('IMAGE_ARCHIVE_OUTSIDE_STORE');
      args = ['image', '--input', archive, '--scanners', 'vuln', '--list-all-pkgs'];
    }
    const scannerArguments = [
      ...args,
      '--quiet',
      '--format', 'json',
      '--output', rawFile,
      '--cache-dir', path.join(root, '.tools', 'trivy', 'cache'),
      '--timeout', '8m',
    ];
    const execution = spawnSync(binary, scannerArguments, {
      cwd: root,
      env: scannerEnv,
      windowsHide: true,
      encoding: 'utf8',
      timeout: 510_000,
    });
    if (execution.status !== 0 || execution.error || execution.signal) throw new Error('TRIVY_EXECUTION_ERROR');
    const result = trivyFindings(JSON.parse(readFileSync(rawFile, 'utf8')), mode);
    report.checks += result.checks;
    report.findings.push(...result.findings);
    report.exitCode = trivyGateExitCode(report.findings, mode);
    report.status = report.exitCode ? 'blocked' : 'passed';
  } catch (error) {
    report.code = /^[A-Z_]+$/.test(error.message) ? error.message : 'INFRA_SCAN_ERROR';
  } finally {
    const relative = path.relative(directory, scratch);
    if (!relative.startsWith('private-') || relative.includes(path.sep)) throw new Error('INVALID_INFRA_SCRATCH');
    rmSync(scratch, { recursive: true, force: true });
    save();
  }
  console.log(`Infrastructure ${mode}: ${report.status}; checks=${report.checks}; findings=${report.findings.length}; exit=${report.exitCode}. Reports: ${path.relative(root, directory)}`);
  if (mode === 'config') {
    console.log('Cakupan: Dockerfile apps/frontend/backend + hardening dan jaringan pada tiga Compose. Cloud live/CIS penuh: belum diverifikasi.');
    for (const finding of report.findings.slice(0, 20)) {
      console.log(`${finding.severity}: ${finding.file || '-'} | ${finding.rule}`);
    }
  }
  return report;
}
if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  process.exitCode = runInfra(process.argv[2]).exitCode;
}
