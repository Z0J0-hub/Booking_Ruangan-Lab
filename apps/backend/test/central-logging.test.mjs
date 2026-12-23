import { once } from 'node:events';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';
import { createApp } from '../src/app.mjs';
import { createCentralLogging } from '../src/central-logging.mjs';
import { collectAuditBatch } from '../src/siem-audit-collector.mjs';

test('Express ships sanitized access denials without request headers or query values', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'booking-siem-api-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const centralLogging = createCentralLogging(directory);
  const app = createApp({ pool: {}, verifyToken: async () => null, centralLogging });
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  centralLogging.start();
  const response = await fetch('http://127.0.0.1:' + server.address().port + '/api/admin/monitoring?secret=not-a-log-field', {
    headers: { Authorization: 'Bearer private-test-token' },
  });
  assert.equal(response.status, 401);
  await centralLogging.close();
  const [name] = await readdir(directory);
  const contents = await readFile(join(directory, name), 'utf8');
  const records = contents.trim().split('\n').map(JSON.parse);
  assert.equal(records[0].event, 'api_started');
  assert.equal(records[1].event, 'access_denied');
  assert.equal(records[1].status, 401);
  assert.doesNotMatch(contents, /private-test-token|not-a-log-field|Authorization/);
});

test('audit collector keeps events on spool failure, then exports only the redacted record', async t => {
  const db = new PGlite();
  t.after(() => db.close());
  const directory = await mkdtemp(join(tmpdir(), 'booking-siem-audit-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated;
    CREATE TABLE public.audit_logs (id uuid, action text, resource_type text, changes jsonb, created_at timestamptz DEFAULT now());`);
  await db.exec(`INSERT INTO public.audit_logs (action, resource_type, changes, created_at) VALUES
    ('INSERT', 'bookings', '{}', now() - interval '8 days'),
    ('INSERT', 'bookings', '{}', now() - interval '2 days');`);
  const migration = await readFile(new URL('../../../database/supabase/migrations/siem_audit_export.sql', import.meta.url), 'utf8');
  await db.exec(migration);
  await db.exec(migration);
  await db.query('INSERT INTO public.audit_logs (action, resource_type, changes) VALUES ($1,$2,$3)', [
    'PROFILE_ROLE_CHANGED', 'profiles', JSON.stringify({ extra: 'private-audit-detail' }),
  ]);
  await db.exec('SET ROLE authenticated');
  await assert.rejects(db.query('SELECT * FROM booking_siem.read_batch()'), { code: '42501' });
  await db.exec('SET ROLE booking_siem_reader');
  await assert.rejects(db.query('SELECT * FROM booking_siem.audit_outbox'), { code: '42501' });
  await assert.rejects(collectAuditBatch(db, directory, { save: async () => { throw new Error('Spool unavailable'); } }), /Spool unavailable/);
  assert.equal((await db.query('SELECT * FROM booking_siem.read_batch()')).rows.length, 2);
  assert.equal(await collectAuditBatch(db, directory), 2);
  assert.equal(await collectAuditBatch(db, directory), 0);
  const [name] = await readdir(directory);
  const [historical, record] = (await readFile(join(directory, name), 'utf8')).trim().split('\n').map(JSON.parse);
  assert.equal(historical.event, 'booking_created');
  assert.equal(record.event, 'role_changed');
  assert.deepEqual(Object.keys(record).sort(), ['audit_id', 'event', 'event_at', 'level', 'service', 'timestamp']);
  await db.exec('RESET ROLE');
  await db.exec(migration);
  assert.equal(await collectAuditBatch(db, directory), 0);
});

test('SIEM test rows are exported only when explicitly marked as a test', async t => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated;
    CREATE TABLE public.audit_logs (id uuid, action text, resource_type text, changes jsonb, created_at timestamptz DEFAULT now());`);
  await db.exec(await readFile(new URL('../../../database/supabase/migrations/siem_audit_export.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('../../../database/supabase/migrations/siem_audit_test_event.sql', import.meta.url), 'utf8'));
  await db.exec(`INSERT INTO public.audit_logs (action, resource_type, changes) VALUES
    ('SIEM_TEST', 'siem', '{}'), ('SIEM_TEST', 'siem', '{"test": true}');`);
  const result = await db.query('SELECT event FROM booking_siem.read_batch()');
  assert.deepEqual(result.rows, [{ event: 'siem_test' }]);
});
