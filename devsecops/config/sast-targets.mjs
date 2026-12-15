import { globSync, lstatSync } from 'node:fs';
import path from 'node:path';

export const requiredGroups = ['frontend', 'backend', 'devsecops', 'tests', 'config'];
export const targetPatterns = [
  'apps/frontend/src/**/*.{js,jsx,mjs,cjs,ts,tsx}',
  'apps/backend/{src,test}/**/*.{js,jsx,mjs,cjs,ts,tsx}',
  'devsecops/scripts/**/*.{js,jsx,mjs,cjs,ts,tsx}',
  'apps/frontend/{vite.config.ts,tailwind.config.js,postcss.config.js}',
  'devsecops/config/{eslint.config.js,eslint.security.config.js,sast-targets.mjs}',
];
export const exclusions = [
  { pattern: '**/node_modules/**', reason: 'Installed dependencies are checked by SCA and image scans.' },
  { pattern: '**/dist/**', reason: 'Generated build output.' },
  { pattern: '.git/**', reason: 'Git metadata.' },
  { pattern: '.tools/**', reason: 'Installed tools and caches.' },
  { pattern: '.runtime/**', reason: 'Private temporary runtime data.' },
  { pattern: 'reports/**', reason: 'Generated reports.' },
  { pattern: 'devsecops/security/2-1-sast/fixtures/**', reason: 'Intentionally vulnerable and safe detector controls are scanned by detector tests.' },
];

export function classifyTarget(name) {
  if (/(?:^|\/)(?:test|tests)\//.test(name) || /\.(?:test|spec|integration)\.[cm]?[jt]sx?$/.test(name)) return 'tests';
  if (name.startsWith('apps/frontend/src/')) return 'frontend';
  if (name.startsWith('apps/backend/src/')) return 'backend';
  if (name.startsWith('devsecops/scripts/')) return 'devsecops';
  return 'config';
}

export function selectTargets(root, patterns = targetPatterns) {
  return [...new Set(patterns.flatMap(pattern => [...globSync(pattern, { cwd: root, exclude: exclusions.map(entry => entry.pattern) })]))]
    .map(name => name.replaceAll('\\', '/')).sort();
}

export function excludedTargets(root, selected) {
  return [...globSync(['apps/**/*', 'database/**/*', 'devsecops/**/*', 'Jenkinsfile*'], {
    cwd: root, exclude: exclusions.filter(entry => !entry.pattern.includes('fixtures')).map(entry => entry.pattern),
  })].map(name => name.replaceAll('\\', '/')).filter(name => !selected.includes(name) && lstatSync(path.join(root, name)).isFile())
    .sort().map(file => ({ file, reason: file.includes('/fixtures/') ? 'Detector control, checked by detector tests.'
      : /\.[cm]?[jt]sx?$/.test(file) ? 'Outside the explicit JS/TS target policy.' : 'Separate format; outside JS/TS SAST coverage.' }));
}
