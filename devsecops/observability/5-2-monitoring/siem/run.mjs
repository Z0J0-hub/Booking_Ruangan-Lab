import { randomBytes } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const runtime = fileURLToPath(new URL('../../../../.runtime/siem/', import.meta.url));
const logs = process.env.CENTRAL_LOG_DIR ? resolve(process.env.CENTRAL_LOG_DIR) : join(runtime, 'log');
const state = join(runtime, 'alloy');
const passwordFile = join(runtime, 'grafana-admin-password');
const compose = fileURLToPath(new URL('compose.yml', import.meta.url));
const commands = { up: ['up', '-d', '--wait'], down: ['down'], status: ['ps'], check: ['config', '--quiet'] };

async function run() {
  const command = process.argv[2];
  if (!Object.hasOwn(commands, command)) throw new Error('Expected up, down, status, or check');
  if (command === 'up' || command === 'check') {
    await Promise.all([logs, state].map(path => mkdir(path, { recursive: true, mode: 0o700 })));
    try {
      await writeFile(passwordFile, randomBytes(32).toString('base64url') + '\n', { flag: 'wx', mode: 0o600 });
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
    }
  }
  const result = spawnSync('docker', ['compose', '-f', compose, ...commands[command]], {
    stdio: 'inherit',
    env: { ...process.env, CENTRAL_LOG_DIR: logs, SIEM_ALLOY_STATE_DIR: state,
      SIEM_UID: String(process.getuid?.() ?? 0), SIEM_GID: String(process.getgid?.() ?? 0),
      SIEM_GRAFANA_ADMIN_PASSWORD: (await readFile(passwordFile, 'utf8')).trim() },
  });
  if (result.status !== 0) throw new Error('Docker Compose did not complete');
  if (command === 'up') console.log('Grafana: http://127.0.0.1:3301/ (user admin). Password file: ' + passwordFile);
}

run().catch(error => {
  console.error('SIEM command failed:', error.code || error.message);
  process.exitCode = 1;
});
