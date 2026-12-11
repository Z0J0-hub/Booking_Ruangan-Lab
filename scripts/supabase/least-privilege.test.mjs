import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist';
import { testLeastPrivilege } from './least-privilege-cases.mjs';
import { parse } from 'yaml';
import { hardeningRules } from '../3-2-iac-hardening/policy.mjs';

test('Supabase least privilege rejects direct SQL bypasses and permits intended workflows', async t => {
  const db = new PGlite({ extensions: { btree_gist } });
  t.after(() => db.close());
  await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE SCHEMA auth;
    CREATE TABLE auth.users(id uuid PRIMARY KEY,email text,raw_user_meta_data jsonb DEFAULT '{}');
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT NULLIF(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    GRANT USAGE ON SCHEMA auth TO anon,authenticated;`);
  await db.exec(readFileSync(new URL('../../supabase/initial_schema.sql', import.meta.url), 'utf8'));
  // Simulate old permissive policies AND column grants: migration must close both.
  await db.exec(`CREATE POLICY stale_profiles_write ON public.profiles FOR ALL TO authenticated USING(true) WITH CHECK(true);
    GRANT UPDATE(role) ON public.profiles TO authenticated;`);
  await db.exec(readFileSync(new URL('../../supabase/least_privilege_migration.sql', import.meta.url), 'utf8'));
  await db.exec(readFileSync(new URL('../../supabase/schema_smoke_test.sql', import.meta.url), 'utf8'));
  await db.exec('BEGIN');
  const results = await testLeastPrivilege({ query: (sql, params) => params ? db.query(sql, params) : db.exec(sql) });
  await db.exec('ROLLBACK');
  assert.deepEqual(results.filter(r => r.status !== 'passed'), []);
  assert.equal((await db.query('SELECT count(*)::int AS n FROM auth.users')).rows[0].n, 0);
});

test('all frontend deployment configurations enforce non-root and drop privileges', () => {
  for (const file of ['docker-compose.yml','docker-compose.staging.yml','docker-compose.prod.yml']) {
    const rules = hardeningRules(parse(readFileSync(new URL('../../' + file, import.meta.url), 'utf8')));
    for (const name of ['NON_ROOT','READ_ONLY','DROP_CAPABILITIES','NO_PRIVILEGE_ESCALATION','NO_HOST_PRIVILEGES']) assert.equal(rules[name], true, `${file}: ${name}`);
  }
  for (const file of ['frontend/Dockerfile','frontend/Dockerfile.slim']) {
    const runtime = readFileSync(new URL('../../' + file, import.meta.url), 'utf8').split(/^FROM /m).at(-1);
    assert.match(runtime, /^USER 101:101\s*$/m);
  }
});
