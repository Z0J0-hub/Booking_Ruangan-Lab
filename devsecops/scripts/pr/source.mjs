import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { projectRoot, repository } from './plan.mjs';

export function validateSnapshotPath(name) {
  if (typeof name !== 'string' || name.length > 220 || !/^[A-Za-z0-9_. /@+\[\]-]+$/.test(name) || name.split('/').some(part =>
    !part || ['.', '..', '.git'].includes(part.toLowerCase()) || /[. ]$/.test(part) || /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(part))) throw new Error('UNSAFE_PR_SOURCE_PATH');
  if (name.split('/').some(part => ['node_modules', '.tools', '.runtime', 'reports', 'dist'].includes(part.toLowerCase()))) throw new Error('GENERATED_PR_SOURCE_PATH');
  return name;
}
export function verifyMerge(parents, plan) {
  const actual = parents.trim().split(/\s+/);
  if (actual.length !== 2 || actual[0] !== plan.base || actual[1] !== plan.head) throw new Error('STALE_OR_INVALID_PR_MERGE');
}
export function createCandidateMerge(git, plan) {
  const tree = git(['merge-tree', '--write-tree', plan.base, plan.head]).trim();
  if (!/^[a-f0-9]{40}$/.test(tree)) throw new Error('INVALID_MERGE_TREE');
  const merge = git(['commit-tree', tree, '-p', plan.base, '-p', plan.head, '-m', 'Local pre-merge PR candidate; no remote merge']).trim();
  if (!/^[a-f0-9]{40}$/.test(merge)) throw new Error('INVALID_MERGE_SHA');
  verifyMerge(git(['show', '-s', '--format=%P', merge]), plan);
  return merge;
}
export function preparePrSource(plan, parent) {
  const store = path.join(projectRoot, '.runtime', 'pr', 'candidate.git'); mkdirSync(store, { recursive: true });
  const noHooks = path.join(projectRoot, '.runtime', 'pr', 'no-hooks'); mkdirSync(noHooks, { recursive: true });
  const env = { ...process.env, GIT_TERMINAL_PROMPT: '0' };
  for (const key of Object.keys(env)) if (/TOKEN|PASSWORD|SECRET|STRIDE_DATABASE_URL|JENKINS_AUTH/i.test(key)) delete env[key];
  Object.assign(env, { GIT_AUTHOR_NAME: 'PR scanner', GIT_COMMITTER_NAME: 'PR scanner',
    GIT_AUTHOR_EMAIL: 'scanner@example.invalid', GIT_COMMITTER_EMAIL: 'scanner@example.invalid',
    GIT_AUTHOR_DATE: '2000-01-01T00:00:00Z', GIT_COMMITTER_DATE: '2000-01-01T00:00:00Z' });
  const git = (args, binary = false) => {
    const execution = spawnSync('git', ['-c', 'credential.helper=', '-c', `core.hooksPath=${noHooks}`, ...args], {
      cwd: store, env, encoding: binary ? undefined : 'utf8', windowsHide: true, timeout: 120_000, maxBuffer: 64 * 1024 * 1024,
    });
    if (execution.status !== 0 || execution.error || execution.signal) throw new Error(args[0] === 'merge-tree' && execution.status === 1 ? 'PR_MERGE_CONFLICT' : 'PR_GIT_ERROR');
    return execution.stdout;
  };
  git(['init', '--bare', '--quiet', '.']);
  git(['fetch', '--no-tags', `https://github.com/${repository}.git`, plan.base, plan.head]);
  // GitHub's refs/pull/N/merge can be absent or stale. Build a deterministic
  // candidate from the exact reviewed SHAs; neither remote branch is updated.
  const merge = createCandidateMerge(git, plan);
  const source = mkdtempSync(path.join(parent, 'private-source-'));
  const files = []; const seen = new Set(); let bytes = 0;
  for (const entry of git(['ls-tree', '-rlz', '--full-tree', merge]).split('\0').filter(Boolean)) {
    const match = /^(\d+) (\w+) ([a-f0-9]{40})\s+(-|\d+)\t(.+)$/.exec(entry);
    if (!match) throw new Error('INVALID_GIT_TREE');
    const [, mode, type, sha, size, name] = match;
    validateSnapshotPath(name);
    if (!['100644', '100755'].includes(mode) || type !== 'blob' || !/^\d+$/.test(size)) throw new Error('UNSUPPORTED_PR_SOURCE_ENTRY');
    if (Number(size) > 5_000_000 || files.length >= 2000 || (bytes += Number(size)) > 50_000_000 || seen.has(name.toLowerCase())) throw new Error('PR_SOURCE_LIMIT_OR_COLLISION');
    seen.add(name.toLowerCase());
    const file = path.join(source, name); mkdirSync(path.dirname(file), { recursive: true });
    const contents = git(['cat-file', 'blob', sha], true);
    if (contents.length !== Number(size)) throw new Error('PR_SOURCE_SIZE_MISMATCH');
    writeFileSync(file, contents); files.push(name);
  }
  if (!files.length) throw new Error('EMPTY_PR_SOURCE');
  return { source, files, bytes, merge };
}
