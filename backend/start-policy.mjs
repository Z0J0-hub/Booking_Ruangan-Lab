import { readFile, readlink, writeFile } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';

export async function bootToken() {
  const [boot, stat, namespace] = await Promise.all([
    readFile('/proc/sys/kernel/random/boot_id', 'utf8'),
    readFile('/proc/1/stat', 'utf8'), readlink('/proc/1/ns/net'),
  ]);
  const started = stat.slice(stat.lastIndexOf(')') + 2).split(/\s+/)[19];
  if (!/^\d+$/.test(started)) throw new Error('INVALID_POLICY_BOOT_TOKEN');
  return `${boot.trim()}:${started}:${namespace}`;
}

export async function waitForPolicy({ token = bootToken, marker = () => readFile('/tmp/network-policy.ready', 'utf8'),
  sleep = delay, attempts = 120 } = {}) {
  const expected = await token();
  for (let attempt = 0; attempt < attempts; attempt++) {
    let current;
    try { current = await marker(); } catch { /* Missing marker keeps startup closed. */ }
    if (current?.trim() === expected) return;
    await sleep(1000);
  }
  throw new Error('BACKEND_NETWORK_POLICY_NOT_READY');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  // Importing the server is deferred: no database, DNS, or listening socket can
  // be created by application startup before the controller releases this boot.
  process.once('SIGTERM', () => process.exit(0));
  process.once('SIGINT', () => process.exit(0));
  waitForPolicy().then(async () => {
    await writeFile('/tmp/network-policy.started', await bootToken());
    process.removeAllListeners('SIGTERM');
    process.removeAllListeners('SIGINT');
    const { start } = await import('./server.mjs');
    await start();
  }).catch(() => {
    console.error('Unable to start booking API: network policy, database, TLS, or configuration unavailable.');
    process.exitCode = 1;
  });
}
