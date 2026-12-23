import { appendFile, mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { setTimeout as wait } from 'node:timers/promises';
import pg from 'pg';
import { postgresPoolOptions } from './server.mjs';

export async function collectAuditBatch(db, directory, { save = appendFile, drillId } = {}) {
  const { rows } = await db.query('SELECT * FROM booking_siem.read_batch()');
  if (!rows.length) return 0;
  const day = new Date().toISOString().slice(0, 10);
  const identity = drillId
    ? { service: 'booking-db-drill', drill_id: drillId }
    : { service: 'booking-db' };
  const events = rows.map(({ id, event_at, event }) => JSON.stringify({
    timestamp: new Date().toISOString(),
    event_at: new Date(event_at).toISOString(),
    ...identity,
    level: event === 'role_changed' ? 'warn' : 'info',
    event,
    audit_id: id,
  }));
  const filename = (drillId ? 'audit-drill-' : 'audit-') + day + '.jsonl';
  await save(join(directory, filename), events.join('\n') + '\n', { mode: 0o600, flush: true });
  await db.query('SELECT booking_siem.ack_batch($1::bigint[])', [rows.map(row => row.id)]);
  return rows.length;
}

async function reportCollectorHealth(directory, state) {
  const now = new Date();
  const timestamp = now.toISOString();
  const event = state === 'connected' ? 'collector_ready' : 'collector_error';
  const level = state === 'connected' ? 'info' : 'error';
  const message = JSON.stringify({ timestamp, service: 'booking-audit-collector', level, event });
  await appendFile(join(directory, 'collector-' + timestamp.slice(0, 10) + '.jsonl'), message + '\n', { mode: 0o600 });
}

async function run() {
  const uri = process.env.SIEM_AUDIT_DATABASE_URL;
  if (!uri) throw new Error('SIEM_AUDIT_DATABASE_URL required');
  const directory = process.env.CENTRAL_LOG_DIR || fileURLToPath(new URL('../../../.runtime/siem/log', import.meta.url));
  const ca = process.env.SIEM_AUDIT_CA_FILE ? await readFile(process.env.SIEM_AUDIT_CA_FILE, 'utf8') : undefined;
  const db = new pg.Pool({ ...postgresPoolOptions(uri, ca), max: 1 });
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const abort = new AbortController();
  let lastHealth;
  let lastHealthAt = 0;
  process.once('SIGINT', () => abort.abort());
  process.once('SIGTERM', () => abort.abort());
  db.on('error', () => console.error('SIEM audit database connection closed.'));
  try {
    while (!abort.signal.aborted) {
      let batchSize = 0;
      let state = 'connected';
      try {
        batchSize = await collectAuditBatch(db, directory);
      } catch (error) {
        state = 'unavailable';
        console.error('SIEM audit delivery failed:', /^[0-9A-Z_]+$/.test(error.code ?? '') ? error.code : error.name);
      }
      if (lastHealth !== state || Date.now() - lastHealthAt >= 60_000) {
        try {
          await reportCollectorHealth(directory, state);
          lastHealth = state;
          lastHealthAt = Date.now();
        } catch {
          console.error('SIEM audit collector could not write its health event.');
        }
      }
      if (batchSize < 200) {
        await wait(15_000, undefined, { signal: abort.signal }).catch(error => {
          if (error.code !== 'ABORT_ERR') throw error;
        });
      }
    }
  } finally {
    await db.end();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  run().catch(() => {
    console.error('Set a dedicated SIEM audit database login and a writable spool directory.');
    process.exitCode = 1;
  });
}
