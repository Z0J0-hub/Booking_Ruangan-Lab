import { readFileSync, mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { Client } from 'pg';
import { testLeastPrivilege } from './least-privilege-cases.mjs';

const mode = process.argv[2] || 'inspect';
if (!['inspect','apply','test'].includes(mode)) throw new Error('Use inspect, apply, or test');
const app = new URL(process.env.VITE_SUPABASE_URL);
const url = new URL(process.env.DATABASE_URL);
if (app.protocol !== 'https:' || (!url.username.endsWith('.' + app.hostname.split('.')[0]) && url.hostname !== 'db.' + app.hostname)) throw new Error('DATABASE_PROJECT_MISMATCH');
for (const key of [...url.searchParams.keys()]) if (key.startsWith('ssl') || key === 'options') url.searchParams.delete(key);
const caFile = process.env.DB_SSL_CA_FILE && existsSync(process.env.DB_SSL_CA_FILE)
  ? process.env.DB_SSL_CA_FILE : 'devsecops/security/certificates/prod-ca-2021.crt';
const client = new Client({ connectionString: url.href, ssl: { rejectUnauthorized: true,
  ca: readFileSync(caFile, 'utf8') },
connectionTimeoutMillis: 10000, query_timeout: 30000 });
client.on('error', () => {});
mkdirSync('reports/least-privilege', { recursive: true });
let transaction = false;
if (mode !== 'inspect') writeFileSync('reports/least-privilege/live.json', JSON.stringify({ status:'running',mode,migrationCommitted:false,fixturesRolledBack:false }));
try {
  await client.connect();
  if (mode === 'inspect') {
    const tables = (await client.query(`SELECT c.relname,c.relrowsecurity FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
      WHERE n.nspname='public' AND c.relname IN ('profiles','rooms','bookings','audit_logs')`)).rows;
    const policies = (await client.query(`SELECT tablename,policyname,cmd,roles,qual,with_check FROM pg_policies WHERE schemaname='public'`)).rows;
    const functions = (await client.query(`SELECT p.oid::regprocedure::text AS function,p.prosecdef AS security_definer,
      has_function_privilege('authenticated',p.oid,'EXECUTE') AS authenticated_execute,
      has_function_privilege('anon',p.oid,'EXECUTE') AS anon_execute
      FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.prosecdef`)).rows;
    const grants = (await client.query(`SELECT grantee,table_name,privilege_type FROM information_schema.role_table_grants
      WHERE table_schema='public' AND grantee IN ('anon','authenticated','PUBLIC')`)).rows;
    const report = { sameProject: true, tables, policies, functions, grants };
    writeFileSync('reports/least-privilege/before.json', JSON.stringify(report, null, 2));
    console.log(JSON.stringify(report, null, 2));
  } else {
    await client.query('BEGIN'); transaction = true;
    await client.query("SET LOCAL statement_timeout='20s'; SET LOCAL lock_timeout='5s'; SET LOCAL idle_in_transaction_session_timeout='60s'");
    if (mode === 'apply') {
      const snapshot = {};
      snapshot.policies = (await client.query(`SELECT * FROM pg_policies WHERE schemaname='public' AND tablename IN ('profiles','rooms','bookings','audit_logs')`)).rows;
      snapshot.tableGrants = (await client.query(`SELECT grantee,table_name,privilege_type FROM information_schema.role_table_grants WHERE table_schema='public' AND table_name IN ('profiles','rooms','bookings','audit_logs')`)).rows;
      snapshot.columnGrants = (await client.query(`SELECT grantee,table_name,column_name,privilege_type FROM information_schema.column_privileges WHERE table_schema='public' AND table_name IN ('profiles','rooms','bookings','audit_logs')`)).rows;
      snapshot.functions = (await client.query(`SELECT pg_get_functiondef(p.oid) AS definition FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.proname IN ('handle_new_user','current_profile_role')`)).rows;
      writeFileSync('reports/least-privilege/before-apply.json',JSON.stringify(snapshot,null,2));
      const migration = readFileSync('database/supabase/migrations/least_privilege_migration.sql','utf8').replace(/^BEGIN;$/m,'').replace(/^COMMIT;$/m,'');
      await client.query(migration);
    }
    await client.query('SAVEPOINT before_fixtures');
    const tests = await testLeastPrivilege(client);
    await client.query('ROLLBACK TO SAVEPOINT before_fixtures');
    await client.query('RELEASE SAVEPOINT before_fixtures');
    if (tests.some(t => t.status !== 'passed')) {
      await client.query('ROLLBACK'); transaction = false;
      writeFileSync('reports/least-privilege/live.json', JSON.stringify({ status:'failed',mode,migrationCommitted:false,fixturesRolledBack:true,tests },null,2));
      console.log(JSON.stringify(tests.filter(t => t.status !== 'passed')));process.exitCode=1;
    } else {
      await client.query(mode === 'apply' ? 'COMMIT' : 'ROLLBACK'); transaction = false;
      const report = { status:'passed',mode,migrationCommitted:mode === 'apply',fixturesRolledBack:true,tests };
      writeFileSync('reports/least-privilege/live.json',JSON.stringify(report,null,2));
      if (mode === 'apply') writeFileSync('reports/least-privilege/deployment.json',JSON.stringify(report,null,2));
      console.log(JSON.stringify(report,null,2));
    }
  }
} catch(error) {
  let rolledBack = false;
  if(transaction) { try { await client.query('ROLLBACK'); rolledBack = true; } catch {} }
  const code = /^[A-Z0-9_]+$/.test(error.code || '') ? error.code : 'CONFIG_OR_QUERY_ERROR';
  if (mode !== 'inspect') writeFileSync('reports/least-privilege/live.json',JSON.stringify({ status:'error',mode,migrationCommitted:false,fixturesRolledBack:rolledBack,code },null,2));
  console.error('LEAST_PRIVILEGE_DATABASE_ERROR: ' + code);
  process.exitCode=1;
} finally { await client.end().catch(()=>{}); }
