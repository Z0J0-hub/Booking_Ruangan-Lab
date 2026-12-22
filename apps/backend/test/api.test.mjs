import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { once } from 'node:events';
import { PGlite } from '@electric-sql/pglite';
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist';
import { createApp } from '../src/app.mjs';

const student = '11111111-1111-4111-8111-111111111111';
const other = '22222222-2222-4222-8222-222222222222';
const admin = '33333333-3333-4333-8333-333333333333';
const room = '44444444-4444-4444-8444-444444444444';

async function fixture(t, { readJenkins } = {}) {
  const db = new PGlite({ extensions: { btree_gist } });
  await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE SCHEMA auth;
    CREATE TABLE auth.users (id uuid PRIMARY KEY, email text, raw_user_meta_data jsonb DEFAULT '{}', created_at timestamptz NOT NULL DEFAULT now());
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS
      $$ SELECT (NULLIF(current_setting('request.jwt.claims',true),'')::jsonb->>'sub')::uuid $$;
    GRANT USAGE ON SCHEMA auth TO authenticated;`);
  await db.exec(await readFile(new URL('../../../database/supabase/baseline/initial_schema.sql', import.meta.url), 'utf8'));
  for (const id of [student, other, admin]) await db.query('INSERT INTO auth.users(id,email) VALUES ($1,$2)', [id, `${id}@example.invalid`]);
  await db.query("UPDATE public.profiles SET role='admin' WHERE id=$1", [admin]);
  await db.query("INSERT INTO public.rooms(id,name,location,capacity) VALUES ($1,'Study','Floor 1',4)", [room]);
  await db.exec(await readFile(new URL('../../../database/supabase/migrations/least_privilege_migration.sql', import.meta.url), 'utf8'));
  const query = (sql, values) => db.query(sql, values);
  const pool = { query, connect: async () => ({ query, release() {} }) };
  const app = createApp({ pool, verifyToken: async (token) => [student, other, admin].includes(token) ? { id: token } : null,
    now: () => new Date('2030-01-07T00:00:00Z'), readJenkins });
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => { await new Promise((resolve) => server.close(resolve)); await db.close(); });
  async function request(path, token, method = 'GET', body) {
    const response = await fetch(`http://127.0.0.1:${server.address().port}${path}`, {
      method, headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), 'Content-Type': 'application/json' },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    return { status: response.status, body: await response.json() };
  }
  return { db, request };
}

test('PostgreSQL API enforces authentication, ownership, conflicts, admin transitions and audit identity', async (t) => {
  const { db, request } = await fixture(t);
  assert.deepEqual(await request('/health'), { status: 200, body: { status: 'ok' } });
  assert.equal((await request('/api/bookings')).status, 401);
  assert.equal((await request('/api/bookings', 'forged-token')).status, 401);
  const input = { room_id: room, start_time: '2030-01-07T02:00:00Z', end_time: '2030-01-07T03:00:00Z', purpose: 'Study' };
  const created = await request('/api/bookings', student, 'POST', { ...input, user_id: other, status: 'approved' });
  assert.equal(created.status, 201, JSON.stringify(created));
  assert.equal(created.body.user_id, student);
  assert.equal(created.body.status, 'pending');
  assert.equal((await request('/api/bookings', other)).body.length, 0);
  assert.equal((await request('/api/bookings', student)).body.length, 1);
  assert.equal((await request('/api/bookings', other, 'POST', input)).status, 409);
  // A failed transaction must not poison the next pooled operation.
  assert.equal((await request('/api/rooms', other)).status, 200);
  const path = `/api/bookings/${created.body.id}`;
  assert.equal((await request(path, student, 'PATCH', { action: 'approve' })).status, 403);
  assert.equal((await request(path, admin, 'PATCH', { action: 'approve' })).body.status, 'approved');
  assert.equal((await request(path, admin, 'PATCH', { action: 'approve' })).status, 409);
  assert.equal((await request(path, admin, 'PATCH', { action: 'cancel', reason: 'Maintenance' })).status, 400);
  assert.equal((await request('/api/bookings', other, 'POST', input)).status, 409);
  const second = await request('/api/bookings', other, 'POST', { ...input, start_time: '2030-01-07T04:00:00Z', end_time: '2030-01-07T05:00:00Z' });
  assert.equal(second.status, 201);
  assert.equal((await request(`/api/bookings/${second.body.id}`, admin, 'PATCH', { action: 'reject', reason: 'Maintenance' })).body.cancellation_reason, 'Ditolak: Maintenance');
  const audits = await db.query('SELECT user_id FROM public.audit_logs ORDER BY created_at');
  assert.deepEqual(audits.rows.map((row) => row.user_id), [student, admin, other, admin]);
  assert.equal((await db.query('SELECT current_user AS role')).rows[0].role, 'postgres');
});

test('API rejects invalid schedules and room writes by students; supports admin room management', async (t) => {
  const { request } = await fixture(t);
  const input = { room_id: room, start_time: '2030-01-07T02:00:00Z', end_time: '2030-01-08T03:00:00Z', purpose: 'Study' };
  assert.equal((await request('/api/bookings', student, 'POST', input)).status, 400);
  assert.equal((await request('/api/bookings', student, 'POST', { ...input, end_time: '2030-01-07T03:00:00Z', purpose: 'x'.repeat(301) })).status, 400);
  const newRoom = { name: 'New room', location: 'Floor 2', capacity: 5, description: '' };
  assert.equal((await request('/api/rooms', student, 'POST', newRoom)).status, 403);
  const saved = await request('/api/rooms', admin, 'POST', newRoom);
  assert.equal(saved.status, 201);
  assert.equal((await request(`/api/rooms/${saved.body.id}`, admin, 'PUT', { ...newRoom, capacity: 6 })).status, 404);
  assert.equal((await request(`/api/rooms/${saved.body.id}`, student, 'DELETE')).status, 403);
  assert.equal((await request(`/api/rooms/${saved.body.id}`, admin, 'DELETE')).status, 200);
  assert.equal((await request(`/api/rooms/${saved.body.id}`, admin, 'DELETE')).status, 404);
  const valid = { ...input, end_time: '2030-01-07T03:00:00Z' };
  assert.equal((await request('/api/bookings', admin, 'POST', valid)).status, 403);
  assert.equal((await request('/api/bookings', student, 'POST', valid)).status, 201);
  assert.equal((await request(`/api/rooms/${room}`, admin, 'DELETE')).status, 409);
});

test('dashboard statistics are computed on the backend and respect each user RLS identity', async t => {
  const { request } = await fixture(t);
  const input = { room_id: room, start_time: '2030-01-07T02:00:00Z', end_time: '2030-01-07T03:00:00Z', purpose: 'Study' };
  assert.equal((await request('/api/bookings', student, 'POST', input)).status, 201);
  assert.equal((await request('/api/dashboard')).status, 401);
  const mine = await request('/api/dashboard', student);
  assert.deepEqual(mine.body.stats, { upcoming: 1, pending: 1, rooms: 1 });
  assert.equal(mine.body.upcomingBookings[0].user_id, student);
  assert.equal((await request('/api/dashboard', other)).body.stats.upcoming, 0);
  assert.equal((await request('/api/dashboard', admin)).body.stats.pending, 1);
  assert.equal((await request('/api/bookings', admin)).body.length, 1);
});

test('health and authentication fail closed when dependencies are unavailable', async (t) => {
  const app = createApp({ pool: { query: async () => { throw new Error('offline'); } },
    verifyToken: async () => { throw new Error('offline'); } });
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const url = `http://127.0.0.1:${server.address().port}`;
  assert.equal((await fetch(`${url}/health`)).status, 503);
  assert.equal((await fetch(`${url}/api/bookings`, { headers: { Authorization: 'Bearer test' } })).status, 503);
  assert.equal((await fetch(`${url}/api/rooms`, { headers: { Origin: 'https://untrusted.invalid' } })).status, 403);
});


test('monitoring authorizes admins before reading Jenkins or returning operational data', async (t) => {
  let jenkinsReads = 0;
  const { db, request } = await fixture(t, { readJenkins: async () => {
    jenkinsReads++;
    return { status: 'available', builds: [] };
  } });
  const path = '/api/admin/monitoring';
  assert.equal((await request(path)).status, 401);
  assert.equal((await request(path, student)).status, 403);
  assert.equal(jenkinsReads, 0);
  const initial = await request(path, admin);
  assert.equal(initial.status, 200);
  assert.equal(initial.body.health.database, 'connected');
  assert.ok(initial.body.databaseLatencyMs >= 0);
  assert.deepEqual(initial.body.databaseActivity, { status: 'not_configured', summary: null });
  assert.ok(initial.body.server.cpuPercent >= 0 && initial.body.server.cpuPercent <= 100);
  assert.ok(initial.body.server.memoryTotalMb > 0);
  assert.equal(initial.body.network.source, 'application');
  assert.ok(initial.body.network.activeConnections > 0);
  assert.ok(initial.body.systemLogs.some(entry => entry.message === 'Respons HTTP 403'));
  assert.deepEqual(initial.body.audit, { status: 'not_configured', events: [] });
  assert.equal(jenkinsReads, 1);

  await db.exec(await readFile(new URL('../../../database/supabase/migrations/monitoring_audit_summary.sql', import.meta.url), 'utf8'));
  const activityMigration = await readFile(new URL('../../../database/supabase/migrations/monitoring_activity_summary.sql', import.meta.url), 'utf8');
  await db.exec(activityMigration);
  await db.exec(activityMigration);
  await db.query("UPDATE public.profiles SET role = 'admin' WHERE id = $1", [other]);
  const input = { room_id: room, start_time: '2030-01-07T02:00:00Z', end_time: '2030-01-07T03:00:00Z', purpose: 'Study' };
  assert.equal((await request('/api/bookings', student, 'POST', input)).status, 201);
  assert.equal((await request('/api/bookings', student, 'POST', input)).status, 409);
  const snapshot = await request(path, admin);
  assert.equal(snapshot.status, 200);
  assert.deepEqual(snapshot.body.bookings, { active: 0, pending: 1, open: 1 });
  assert.equal(snapshot.body.audit.status, 'available');
  assert.equal(snapshot.body.audit.events.length, 2);
  assert.deepEqual(Object.keys(snapshot.body.audit.events[0]).sort(), ['event_action', 'event_at']);
  assert.deepEqual(snapshot.body.databaseActivity.summary, {
    registrations: 3, role_changes: 1, bookings_created: 1, bookings_approved: 0,
    bookings_rejected: 0, booking_users: 1,
  });
  assert.equal(snapshot.body.activity.authenticatedApiUsers24h, 1);
  assert.equal(snapshot.body.http.bookingConflicts, 1);
  assert.ok(snapshot.body.http.p95Ms >= 0);

  await db.exec("BEGIN; SET LOCAL ROLE authenticated");
  await db.query("SELECT set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: student })]);
  await assert.rejects(db.query('SELECT * FROM public.monitoring_audit_summary()'), { code: '42501' });
  await db.exec('ROLLBACK');
  await db.exec("BEGIN; SET LOCAL ROLE authenticated");
  await db.query("SELECT set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: student })]);
  await assert.rejects(db.query('SELECT * FROM public.monitoring_activity_summary()'), { code: '42501' });
  await db.exec('ROLLBACK');
  await db.exec("BEGIN; SET LOCAL ROLE authenticated");
  await db.query("SELECT set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: admin })]);
  await assert.rejects(db.query('SELECT * FROM public.audit_logs'), { code: '42501' });
  await db.exec('ROLLBACK');
});
