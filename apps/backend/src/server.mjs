import { config } from 'dotenv';
import { readFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import pg from 'pg';
import { createApp } from './app.mjs';
import { createJenkinsMonitor } from './jenkins-monitor.mjs';
import { createMonitoringSources } from './monitoring-sources.mjs';
import { createCentralLogging } from './central-logging.mjs';

// Local Node runs share the root .env; existing runtime variables take precedence.
config({ path: fileURLToPath(new URL('../../../.env', import.meta.url)) });

export function postgresPoolOptions(value, ca) {
  const databaseUrl = new URL(value);
  if (!['postgres:', 'postgresql:'].includes(databaseUrl.protocol)) throw new Error('DATABASE_URL must use PostgreSQL.');
  // pg merges URI query parameters over explicit options. Keep only the URI
  // authority/database so neither TLS nor the pinned host can be overridden.
  // Runtime options and the CA belong to the explicit configuration below.
  databaseUrl.search = '';
  return { connectionString: databaseUrl.toString(),
    ssl: { rejectUnauthorized: true, ...(ca ? { ca } : {}) }, max: 10,
    connectionTimeoutMillis: 5000, idleTimeoutMillis: 30000, statement_timeout: 10000 };
}

export async function start(env = process.env) {
  for (const key of ['DATABASE_URL', 'SUPABASE_URL', 'SUPABASE_ANON_KEY']) {
    if (!env[key]) throw new Error(`${key} must be configured.`);
  }
  const supabaseUrl = new URL(env.SUPABASE_URL);
  if (supabaseUrl.protocol !== 'https:') throw new Error('SUPABASE_URL must use HTTPS.');
  const databaseUrl = new URL(env.DATABASE_URL);
  if (!['postgres:', 'postgresql:'].includes(databaseUrl.protocol)) throw new Error('DATABASE_URL must use PostgreSQL.');
  const ca = env.DB_SSL_CA_FILE ? await readFile(env.DB_SSL_CA_FILE, 'utf8') : undefined;
  const pool = new pg.Pool(postgresPoolOptions(databaseUrl, ca));
  pool.on('error', (error) => console.error('Idle database connection failed:', error.code));
  const verifyToken = async (token) => {
    const response = await fetch(new URL('/auth/v1/user', supabaseUrl), {
      redirect: 'error',
      headers: { apikey: env.SUPABASE_ANON_KEY, Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(5000),
    });
    if ([401, 403].includes(response.status)) return null;
    if (!response.ok) throw new Error('Authentication service unavailable.');
    return response.json();
  };
  try {
    // Read-only startup checks. Never run migrations or seed accounts here.
    await pool.query('SELECT id FROM public.profiles LIMIT 0');
    await pool.query('SELECT id FROM public.rooms LIMIT 0');
    await pool.query('SELECT id FROM public.bookings LIMIT 0');
    const { rows } = await pool.query(`SELECT count(*)::int AS count FROM pg_class c
      JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public'
      AND c.relname IN ('profiles','rooms','bookings') AND c.relrowsecurity`);
    if (rows[0].count !== 3) throw new Error('RLS must be enabled on all application tables.');
    const monitoring = createMonitoringSources(env);
    const centralLogging = createCentralLogging(env.CENTRAL_LOG_DIR);
    const app = createApp({ pool, verifyToken, allowedOrigins: env.CORS_ORIGIN,
      readJenkins: createJenkinsMonitor(env), readMonitoring: monitoring.snapshot, centralLogging });
    const server = app.listen(Number(env.PORT || 3000), env.APP_BIND_HOST || '0.0.0.0', () => {
      monitoring.recordStart();
      centralLogging.start();
      console.info('Booking API listening.');
    });
    const shutdown = () => server.close(() => {
      Promise.all([pool.end(), centralLogging.close()]).catch(() => { process.exitCode = 1; });
    });
    process.once('SIGTERM', shutdown);
    process.once('SIGINT', shutdown);
    return { server, pool };
  } catch (error) { await pool.end(); throw error; }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  start().catch((error) => {
    console.error('Unable to start booking API:', error.code || 'Check database, TLS, and environment configuration.');
    process.exitCode = 1;
  });
}
