import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { createApp } from '../src/app.mjs';
import { createCentralLogging } from '../src/central-logging.mjs';
import { collectAuditBatch } from '../src/siem-audit-collector.mjs';

const directory = process.env.CENTRAL_LOG_DIR || fileURLToPath(new URL('../../../.runtime/siem/log', import.meta.url));
const drillId = randomUUID();
const centralLogging = createCentralLogging(directory, { drillId });

async function exerciseHttp() {
  let healthQueries = 0;
  const pool = { query: async () => {
    if (++healthQueries <= 3) throw new Error('Isolated database failure');
  } };
  const app = createApp({ pool, verifyToken: async () => null, centralLogging, requestLimit: 5 });
  const server = app.listen(0, '127.0.0.1');
  try {
    await once(server, 'listening');
    const url = 'http://127.0.0.1:' + server.address().port + '/api/health';
    const expected = [503, 503, 503, 200, 200, 429, 429, 429, 429, 429];
    for (const status of expected) {
      const response = await fetch(url, { signal: AbortSignal.timeout(3000) });
      await response.arrayBuffer();
      if (response.status !== status) throw new Error('Unexpected SIEM drill HTTP status: ' + response.status);
    }
  } finally {
    await new Promise(resolve => { server.close(resolve); server.closeAllConnections(); });
    await centralLogging.close();
  }
  const spool = centralLogging.snapshot();
  if (spool.written !== 8 || spool.dropped) throw new Error('Incomplete SIEM drill HTTP spool');
}

async function exerciseRoleAudit() {
  const db = new PGlite();
  try {
    await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE SCHEMA auth;
      CREATE TABLE auth.users (created_at timestamptz DEFAULT now());
      CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT NULL::uuid $$;
      CREATE TABLE public.profiles (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), role text NOT NULL);
      CREATE FUNCTION public.current_profile_role() RETURNS text LANGUAGE sql STABLE AS $$ SELECT NULL::text $$;
      CREATE TABLE public.audit_logs (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid, action text,
        resource_type text, resource_id uuid, changes jsonb, created_at timestamptz DEFAULT now());`);
    for (const file of ['monitoring_activity_summary.sql', 'siem_audit_export.sql']) {
      await db.exec(await readFile(new URL('../../../database/supabase/migrations/' + file, import.meta.url), 'utf8'));
    }
    await db.exec("INSERT INTO public.profiles (role) VALUES ('student'); UPDATE public.profiles SET role = 'admin'");
    const written = await collectAuditBatch(db, directory, { drillId });
    if (written !== 1) throw new Error('Missing isolated role change event');
  } finally {
    await db.close();
  }
}

await mkdir(directory, { recursive: true, mode: 0o700 });
await exerciseHttp();
await exerciseRoleAudit();
console.log(JSON.stringify({ drillId, rateLimited: 5, apiErrors: 3, roleChanges: 1 }));
