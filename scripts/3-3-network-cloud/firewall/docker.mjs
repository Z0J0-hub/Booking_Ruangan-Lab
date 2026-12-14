import { spawnSync } from 'node:child_process';
import { root } from '../network-contract.mjs';

export function dockerRunner({ binary = 'docker', execute = spawnSync, env = process.env } = {}) {
  const clean = {};
  for (const key of ['SystemRoot', 'WINDIR', 'PATH', 'Path', 'TEMP', 'TMP', 'USERPROFILE', 'HOME', 'APPDATA', 'LOCALAPPDATA',
    'ProgramFiles', 'ProgramFiles(x86)', 'ProgramW6432', 'ProgramData', 'DOCKER_HOST', 'DOCKER_CONTEXT', 'DOCKER_CONFIG']) {
    if (env[key]) clean[key] = env[key];
  }
  return (args, input) => {
    const result = execute(binary, args, { cwd: root, env: clean, windowsHide: true, encoding: 'utf8', timeout: 60_000,
      maxBuffer: 2 * 1024 * 1024, ...(input === undefined ? {} : { input }) });
    if (result.status !== 0 || result.error || result.signal) throw new Error('DOCKER_OPERATION_FAILED');
    return result.stdout.trim();
  };
}
