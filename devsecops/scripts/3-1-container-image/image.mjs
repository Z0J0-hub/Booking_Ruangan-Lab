import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import { projectRoot } from '../pr/plan.mjs';
import { runInfra } from '../shared/trivy.mjs';
import { stageBackendContext, stageImageContext } from './context.mjs';
import { verifyPrRuntime } from '../3-3-network-cloud/verify-pr-runtime.mjs';

export { stageImageContext } from './context.mjs';

export async function runPrImage({ source, provenance, trustedRoot = projectRoot, execute = spawnSync, scanner = runInfra, verifier = verifyPrRuntime }) {
  const directory = path.join(source, 'reports', 'image');
  mkdirSync(directory, { recursive: true });
  const report = {
    status: 'error',
    exitCode: 2,
    ...provenance,
    checks: 0,
    findings: [],
    images: {},
    deployment: false,
    scope: 'Reviewed PR frontend and Distroless backend built with trusted recipes, scanned by immutable image ID, and tested with temporary three-service segmentation.',
  };
  let scratch, env, docker;
  const tags = [];

  try {
    const build = JSON.parse(readFileSync(path.join(source, 'reports', 'build', 'summary.json'), 'utf8'));
    if (
      build.status !== 'passed' ||
      build.exitCode !== 0 ||
      build.backendTests !== 'passed' ||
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
    for (const [role, stageContext] of [['frontend', stageImageContext], ['backend', stageBackendContext]]) {
      const context = path.join(scratch, role);
      mkdirSync(context);
      stageContext(source, context, trustedRoot);
      const tag = `reservasi-${role}:${path.basename(scratch).toLowerCase()}`;
      tags.push(tag);
      run(['build', '--tag', tag, context]);
      const imageId = run(['image', 'inspect', tag, '--format', '{{.Id}}']);
      if (!/^sha256:[a-f0-9]{64}$/.test(imageId)) throw new Error('INVALID_BUILT_IMAGE_ID');
      const archive = path.join(scratch, `${role}.tar`);
      run(['image', 'save', '--output', archive, imageId]);
      const archiveSha256 = createHash('sha256').update(readFileSync(archive)).digest('hex');
      const scanned = scanner('image', { sourceRoot: source, imageArchive: archive, scannerEnv: env,
        reportDirectory: path.join(directory, role) });
      report.images[role] = { ...scanned, tag, imageId, archiveSha256 };
      report.checks += scanned.checks;
      report.findings.push(...scanned.findings.map(finding => ({ ...finding, role })));
    }
    report.exitCode = Math.max(...Object.values(report.images).map(image => image.exitCode));
    report.status = ['passed', 'blocked', 'error'][report.exitCode];
    if (report.exitCode === 0) {
      const runtime = await verifier({ images: report.images, run, directory });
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
    for (const tag of tags) execute(docker, ['image', 'rm', tag], { cwd: trustedRoot, env, windowsHide: true, encoding: 'utf8', timeout: 30_000 });
    if (scratch) rmSync(scratch, { recursive: true, force: true });
    writeFileSync(path.join(directory, 'summary.json'), JSON.stringify(report, null, 2) + '\n');
    writeFileSync(path.join(directory, 'summary.txt'), `Image PR: ${report.status}\nMerge: ${provenance.merge}\nFrontend: ${report.images.frontend?.imageId || '-'}\nBackend: ${report.images.backend?.imageId || '-'}\nChecks: ${report.checks}\nFindings: ${report.findings.length}\n${report.code || ''}\nDeployment: tidak\n`);
  }
  console.log(`Image PR: ${report.status}; checks=${report.checks}; findings=${report.findings.length}; code=${report.code || '-'}; laporan reports/image/summary.json.`);
  for (const { role, severity, rule, package: packageName, installed, fixed } of report.findings) {
    if (['HIGH', 'CRITICAL', 'UNKNOWN'].includes(severity)) {
      console.log(`Image finding: ${JSON.stringify({ role, severity, rule, package: packageName, installed, fixed })}`);
    }
  }
  return report;
}
