import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import { projectRoot } from '../pr/plan.mjs';
import { runInfra } from '../shared/trivy.mjs';
import { stageImageContext } from './context.mjs';
import { verifySegmentation } from '../3-3-network-cloud/verify-runtime.mjs';

export { stageImageContext } from './context.mjs';

export async function runPrImage({ source, provenance, trustedRoot = projectRoot, execute = spawnSync, scanner = runInfra, verifier = verifySegmentation }) {
  const directory = path.join(source, 'reports', 'image');
  mkdirSync(directory, { recursive: true });
  const report = {
    status: 'error',
    exitCode: 2,
    ...provenance,
    checks: 0,
    findings: [],
    deployment: false,
    scope: 'PR development build dist packaged with pinned trusted Nginx runtime; exact image scan and temporary gateway/frontend segmentation tests. No PR Dockerfile execution or deployment.',
  };
  let scratch, image, env, docker;

  try {
    const build = JSON.parse(readFileSync(path.join(source, 'reports', 'build', 'summary.json'), 'utf8'));
    if (
      build.status !== 'passed' ||
      build.exitCode !== 0 ||
      build.merge !== provenance.merge ||
      build.scannerRevision !== provenance.scannerRevision
    ) {
      throw new Error('PR_IMAGE_REQUIRES_MATCHING_BUILD');
    }

    const toolDirectories = [
      process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Programs', 'DockerDesktop', 'resources', 'bin'),
      'C:\\Program Files\\Docker\\Docker\\resources\\bin',
    ].filter(Boolean);
    docker = toolDirectories.map(dir => path.join(dir, 'docker.exe')).find(existsSync) || 'docker';
    env = {};
    const allowedEnvironment = [
      'SystemRoot', 'WINDIR', 'TEMP', 'TMP', 'USERPROFILE', 'HOME',
      'APPDATA', 'LOCALAPPDATA', 'DOCKER_HOST', 'DOCKER_CONTEXT', 'DOCKER_CONFIG',
    ];
    for (const key of allowedEnvironment) {
      if (process.env[key]) env[key] = process.env[key];
    }
    env.PATH = [...toolDirectories, process.env.PATH || process.env.Path || ''].join(path.delimiter);
    const run = args => {
      const result = execute(docker, args, {
        cwd: trustedRoot,
        env,
        windowsHide: true,
        encoding: 'utf8',
        timeout: 600_000,
        maxBuffer: 4 * 1024 * 1024,
      });
      if (result.status !== 0 || result.error || result.signal) {
        throw new Error(args[0] === 'info' ? 'DOCKER_ENGINE_UNAVAILABLE' : 'PR_IMAGE_DOCKER_ERROR');
      }
      return result.stdout.trim();
    };
    if (run(['info', '--format', '{{.OSType}}']) !== 'linux') throw new Error('LINUX_DOCKER_ENGINE_REQUIRED');
    const store = path.join(trustedRoot, '.runtime', 'images');
    mkdirSync(store, { recursive: true });
    scratch = mkdtempSync(path.join(store, 'pr-'));
    const context = path.join(scratch, 'context');
    mkdirSync(context);
    stageImageContext(source, context, trustedRoot);

    image = `reservasi-pr:${path.basename(scratch).toLowerCase()}`;
    run(['build', '--tag', image, context]);
    report.image = image;
    report.imageId = run(['image', 'inspect', image, '--format', '{{.Id}}']);
    if (!/^sha256:[a-f0-9]{64}$/.test(report.imageId)) throw new Error('INVALID_BUILT_IMAGE_ID');

    const archive = path.join(scratch, 'frontend.tar');
    run(['image', 'save', '--output', archive, image]);
    report.archiveSha256 = createHash('sha256').update(readFileSync(archive)).digest('hex');
    const scanned = scanner('image', { sourceRoot: source, imageArchive: archive, scannerEnv: env });
    Object.assign(report, scanned, provenance, { scope: report.scope, deployment: false });
    if (report.exitCode === 0) {
      const runtime = await verifier({ image: report.imageId, run });
      report.networkPolicy = runtime;
      if (runtime.exitCode !== 0) {
        report.status = runtime.exitCode === 1 ? 'blocked' : 'error';
        report.exitCode = runtime.exitCode;
        report.code = runtime.code || 'SEGMENTATION_RUNTIME_FAILED';
      }
    }
  } catch (error) {
    report.code = /^[A-Z_]+$/.test(error.message) ? error.message : 'PR_IMAGE_ERROR';
    report.status = 'error';
    report.exitCode = 2;
  } finally {
    if (image) execute(docker, ['image', 'rm', image], { cwd: trustedRoot, env, windowsHide: true, encoding: 'utf8', timeout: 30_000 });
    if (scratch) rmSync(scratch, { recursive: true, force: true });
    writeFileSync(path.join(directory, 'summary.json'), JSON.stringify(report, null, 2) + '\n');
    writeFileSync(path.join(directory, 'summary.txt'), `Image PR: ${report.status}\nMerge: ${provenance.merge}\nImage ID: ${report.imageId || '-'}\nChecks: ${report.checks}\nFindings: ${report.findings.length}\n${report.code || ''}\nDeployment: tidak\n`);
  }
  console.log(`Image PR: ${report.status}; checks=${report.checks}; findings=${report.findings.length}; code=${report.code || '-'}; laporan reports/image/summary.json.`);
  return report;
}
