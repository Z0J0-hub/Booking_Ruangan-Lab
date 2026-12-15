import { mkdirSync, readFileSync, writeFileSync, copyFileSync, readdirSync, lstatSync } from 'node:fs';
import path from 'node:path';
import { projectRoot } from '../pr/plan.mjs';

export function stageImageContext(source, destination, trustedRoot = projectRoot) {
  const template = readFileSync(path.join(trustedRoot, 'apps/frontend', 'Dockerfile'), 'utf8');
  const production = template.slice(template.indexOf('FROM ghcr.io/nginx/nginx-unprivileged:'));
  const pinnedSlimRuntime = /^FROM ghcr\.io\/nginx\/nginx-unprivileged:[\w.-]+-alpine-slim@sha256:[a-f0-9]{64} AS production\r?\n/;
  const approvedPackagePatch = 'RUN apk add --no-cache --upgrade busybox=1.37.0-r32 busybox-binsh=1.37.0-r32 ssl_client=1.37.0-r32';
  if (
    !pinnedSlimRuntime.test(production) ||
    !production.includes('COPY --from=builder /app/dist /usr/share/nginx/html') ||
    /^\s*(RUN|ADD|ONBUILD|ARG)\s/im.test(production.replace(approvedPackagePatch, ''))
  ) {
    throw new Error('INVALID_TRUSTED_RUNTIME_DOCKERFILE');
  }
  writeFileSync(path.join(destination, 'Dockerfile'), production.replace('COPY --from=builder /app/dist', 'COPY dist'));
  mkdirSync(path.join(destination, 'apps/frontend/nginx'), { recursive: true });
  for (const name of ['nginx.conf', 'nginx-main.conf', 'nginx-gateway.conf', 'start-policy.sh']) {
    copyFileSync(path.join(trustedRoot, 'apps/frontend', name.endsWith('.conf') ? 'nginx/' + name : name), path.join(destination, 'apps/frontend', name.endsWith('.conf') ? 'nginx/' + name : name));
  }

  if (!lstatSync(path.join(source, 'apps/frontend/dist', 'index.html')).isFile()) throw new Error('PR_BUILD_OUTPUT_MISSING');
  copyTree(path.join(source, 'apps/frontend/dist'), path.join(destination, 'dist'));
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

export function stageBackendContext(source, destination, trustedRoot = projectRoot) {
  const template = readFileSync(path.join(trustedRoot, 'apps/backend/Dockerfile.distroless'), 'utf8');
  writeFileSync(path.join(destination, 'Dockerfile'), template);
  for (const name of ['package.json', 'package-lock.json', 'src']) {
    copyTree(path.join(source, 'apps/backend', name), path.join(destination, name));
  }
}
