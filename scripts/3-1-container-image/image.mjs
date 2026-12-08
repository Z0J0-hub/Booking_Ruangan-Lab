import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync, copyFileSync, readdirSync, lstatSync, rmSync } from 'node:fs';
import path from 'node:path';
import { projectRoot } from '../pr/plan.mjs';
import { runInfra } from '../shared/trivy.mjs';

export function stageImageContext(source, destination, trustedRoot = projectRoot) {
  if (existsSync(path.join(source, '.output', 'server', 'index.mjs'))) {
    const runtime = readFileSync(path.join(trustedRoot, 'frontend', 'Dockerfile.runtime'), 'utf8');
    const removeBuildTools = 'RUN rm -rf /usr/local/lib/node_modules /opt/yarn* /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/yarn /usr/local/bin/yarnpkg';
    if (!/^FROM node:24-alpine@sha256:[a-f0-9]{64}\r?\n/.test(runtime) || /^\s*(ADD|ONBUILD|ARG)\s/im.test(runtime) || runtime.split(/\r?\n/).some(line => /^\s*RUN\s/.test(line) && line !== removeBuildTools) || !runtime.includes('USER 101:101') || !runtime.includes('CMD ["node", ".output/server/index.mjs"]')) throw new Error('INVALID_TRUSTED_RUNTIME_DOCKERFILE');
    writeFileSync(path.join(destination, 'Dockerfile'), runtime);
    copyTree(path.join(source, '.output'), path.join(destination, '.output'));
    return;
  }
  const template = readFileSync(path.join(trustedRoot, 'frontend', 'Dockerfile'), 'utf8');
  const production = template.slice(template.indexOf('FROM ghcr.io/nginx/nginx-unprivileged:'));
  const pinnedSlimRuntime = /^FROM ghcr\.io\/nginx\/nginx-unprivileged:[\w.-]+-alpine-slim@sha256:[a-f0-9]{64} AS production\r?\n/;
  if (
    !pinnedSlimRuntime.test(production) ||
    !production.includes('COPY --from=builder /app/dist /usr/share/nginx/html') ||
    /^\s*(RUN|ADD|ONBUILD|ARG)\s/im.test(production)
  ) {
    throw new Error('INVALID_TRUSTED_RUNTIME_DOCKERFILE');
  }
  writeFileSync(path.join(destination, 'Dockerfile'), production.replace('COPY --from=builder /app/dist', 'COPY dist'));
  mkdirSync(path.join(destination, 'frontend'));
  for (const name of ['nginx.conf', 'nginx-main.conf']) {
    copyFileSync(path.join(trustedRoot, 'frontend', name), path.join(destination, 'frontend', name));
  }

  function copyTree(from, to) {
    const stat = lstatSync(from);
    if (stat.isSymbolicLink()) throw new Error('UNSAFE_IMAGE_BUILD_OUTPUT');
    if (stat.isDirectory()) {
      mkdirSync(to);
      for (const name of readdirSync(from)) copyTree(path.join(from, name), path.join(to, name));
    } else if (stat.isFile()) {
      copyFileSync(from, to);
    } else {
      throw new Error('UNSAFE_IMAGE_BUILD_OUTPUT');
    }
  }
  if (!lstatSync(path.join(source, 'dist', 'index.html')).isFile()) throw new Error('PR_BUILD_OUTPUT_MISSING');
  copyTree(path.join(source, 'dist'), path.join(destination, 'dist'));
}

export function runPrImage({ source, provenance, trustedRoot = projectRoot, execute = spawnSync, scanner = runInfra }) {
  const directory = path.join(source, 'reports', 'image');
  mkdirSync(directory, { recursive: true });
  const report = {
    status: 'error',
    exitCode: 2,
    ...provenance,
    checks: 0,
    findings: [],
    deployment: false,
    scope: 'Actual reviewed PR build packaged with a pinned trusted Node SSR or legacy static runtime; exact image archive vulnerability scan. No PR Dockerfile execution, container start or deployment.',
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
