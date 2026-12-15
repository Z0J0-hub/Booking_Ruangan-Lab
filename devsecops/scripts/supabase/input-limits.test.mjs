import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist';
import { runStride } from '../1-2-threat-modeling/run.mjs';

const schema = readFileSync(new URL('../../../database/supabase/baseline/initial_schema.sql', import.meta.url), 'utf8');
const migration = readFileSync(new URL('../../../database/supabase/migrations/input_limits_migration.sql', import.meta.url), 'utf8');

async function database(t) {
  const db = new PGlite({ extensions: { btree_gist } });
  t.after(() => db.close());
  await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated;
    CREATE SCHEMA auth;
    CREATE TABLE auth.users (id uuid PRIMARY KEY, email text, raw_user_meta_data jsonb DEFAULT '{}');
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS
      $$ SELECT NULLIF(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    GRANT USAGE ON SCHEMA auth TO anon, authenticated;`);
  return db;
}

test('fresh schema preserves all 14 STRIDE SQL scenarios with the new input triggers', async (t) => {
  const db = await database(t);
  await db.exec(schema);
  const reportDir = mkdtempSync(path.join(os.tmpdir(), 'reservasi-sql-limits-'));
  t.after(() => rmSync(reportDir, { recursive: true, force: true }));
  const report = await runStride({
    env: { STRIDE_ALLOW_TEST_WRITES: 'rollback-only', STRIDE_DB_HOST: 'test.invalid', STRIDE_DATABASE_URL: 'postgresql://fixture:fixture@test.invalid/postgres' },
    reportDir,
    clientFactory: async () => ({ connect: async () => {}, end: async () => {},
      query: (sql, params) => params ? db.query(sql, params) : db.exec(sql) }),
  });
  assert.equal(report.rollback, 'confirmed');
  assert.equal(report.status, 'passed', JSON.stringify(report));
  assert.equal(report.tests.filter((item) => item.status === 'passed').length, 14);
});

test('migration rejects oversized writes while preserving existing booking data and status updates', async (t) => {
  const db = await database(t);
  await db.exec(schema.replace(migration.slice('BEGIN;'.length).trim().replace(/COMMIT;$/u, '').trim(), ''));
  const owner = '11111111-1111-4111-8111-111111111111';
  const room = '22222222-2222-4222-8222-222222222222';
  const booking = '33333333-3333-4333-8333-333333333333';
  await db.query('INSERT INTO auth.users (id,email) VALUES ($1,$2)', [owner, 'fixture@example.invalid']);
  await db.query('INSERT INTO public.rooms (id,name,location,capacity) VALUES ($1,$2,$3,4)', [room, 'Fixture room', 'Floor 1']);
  await db.query(`INSERT INTO public.bookings (id,user_id,room_id,start_time,end_time,purpose)
    VALUES ($1,$2,$3, date_trunc('week',now() AT TIME ZONE 'Asia/Jakarta') AT TIME ZONE 'Asia/Jakarta' + interval '7 days 9 hours',
      date_trunc('week',now() AT TIME ZONE 'Asia/Jakarta') AT TIME ZONE 'Asia/Jakarta' + interval '7 days 10 hours',$4)`, [booking, owner, room, 'x'.repeat(450)]);
  await db.exec(migration);
  await db.query("UPDATE public.bookings SET status='approved' WHERE id=$1", [booking]);
  assert.equal((await db.query('SELECT length(purpose) AS length FROM public.bookings WHERE id=$1', [booking])).rows[0].length, 450);
  const rejected = (operation) => assert.rejects(operation, (error) => error.code === '23514');
  await rejected(db.query('UPDATE public.bookings SET purpose=$1 WHERE id=$2', ['x'.repeat(301), booking]));
  await db.query('UPDATE public.bookings SET purpose=$1 WHERE id=$2', ['x'.repeat(300), booking]);
  await rejected(db.query('UPDATE public.bookings SET cancellation_reason=$1 WHERE id=$2', ['x'.repeat(301), booking]));
  await db.query("UPDATE public.bookings SET status='cancelled', cancellation_reason=$1 WHERE id=$2", ['Ditolak: ' + 'x'.repeat(300), booking]);
  await rejected(db.query('UPDATE public.bookings SET cancellation_reason=$1 WHERE id=$2', ['Ditolak: ' + 'x'.repeat(301), booking]));
  await rejected(db.query('UPDATE public.bookings SET cancellation_reason=$1 WHERE id=$2', ['Ditolak:    ', booking]));
  for (const [field, max] of [['username', 50], ['full_name', 100], ['email', 254], ['phone', 20], ['student_id', 32]]) {
    await rejected(db.query(`UPDATE public.profiles SET ${field}=$1 WHERE id=$2`, ['x'.repeat(max + 1), owner]));
  }
  for (const [field, max] of [['name', 100], ['location', 160], ['description', 300]]) {
    await rejected(db.query(`UPDATE public.rooms SET ${field}=$1 WHERE id=$2`, ['x'.repeat(max + 1), room]));
  }
  await rejected(db.query("INSERT INTO auth.users (id,email,raw_user_meta_data) VALUES (gen_random_uuid(),'oversized@example.invalid',$1)", [JSON.stringify({ full_name: 'x'.repeat(101) })]));
  assert.equal((await db.query("SELECT count(*)::int AS count FROM auth.users WHERE email='oversized@example.invalid'")).rows[0].count, 0);
});
