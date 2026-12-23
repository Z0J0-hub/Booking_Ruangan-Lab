import express from 'express';
import cors from 'cors';
import { rateLimit } from 'express-rate-limit';
import { isValidSchedule } from './booking-policy.mjs';
import { createMonitoringMetrics } from './monitoring-metrics.mjs';
import { createMonitoringSources } from './monitoring-sources.mjs';

const fail = (status, message) => Object.assign(new Error(message), { status });
const uuid = (value) => typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
function text(value, max, required = true) {
  if (typeof value !== 'string' || value.length > max || (required && !value.trim())
      || /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/u.test(value)) throw fail(400, 'Input tidak valid atau terlalu panjang.');
  return value.trim();
}
// Transaction-local identity prevents leaking one user's claims to pooled connections.
export async function asUser(pool, userId, operation) {
  const connection = await pool.connect();
  let discard;
  try {
    await connection.query('BEGIN');
    await connection.query('SET LOCAL ROLE authenticated');
    await connection.query("SELECT set_config('request.jwt.claims', $1, true), set_config('request.jwt.claim.sub', $2, true)",
      [JSON.stringify({ sub: userId, role: 'authenticated' }), userId]);
    const result = await operation(connection);
    await connection.query('COMMIT');
    return result;
  } catch (error) {
    try { await connection.query('ROLLBACK'); } catch (rollbackError) { discard = rollbackError; }
    throw error;
  } finally { connection.release(discard); }
}
async function monitoringSummary(db, available, query) {
  if (!available) return { status: 'not_configured', rows: [] };
  await db.query('SAVEPOINT monitoring_summary');
  try {
    const { rows } = await db.query(query);
    return { status: 'available', rows };
  } catch {
    await db.query('ROLLBACK TO SAVEPOINT monitoring_summary');
    return { status: 'unavailable', rows: [] };
  } finally {
    await db.query('RELEASE SAVEPOINT monitoring_summary');
  }
}

export function createApp({ pool, verifyToken, allowedOrigins = 'http://localhost:5173', now = () => new Date(), readJenkins = async () => ({ status: 'not_configured', builds: [] }), readMonitoring = createMonitoringSources({}).snapshot, centralLogging, requestLimit = 100 }) {
  const app = express();
  const monitoringMetrics = createMonitoringMetrics();
  app.disable('x-powered-by');
  if (centralLogging) app.use('/api', centralLogging.observe);
  app.use('/api', monitoringMetrics.observe);
  const origins = allowedOrigins.split(',').map((origin) => origin.trim());
  app.use(cors({ origin(origin, callback) {
    callback(origin && !origins.includes(origin) ? fail(403, 'Origin tidak diizinkan.') : null, true);
  } }));
  app.use(express.json({ limit: '32kb' }));
  app.use((req, _res, next) => {
    if (['POST', 'PUT', 'PATCH'].includes(req.method)
        && (!req.body || typeof req.body !== 'object' || Array.isArray(req.body))) {
      throw fail(400, 'Body harus berupa objek JSON.');
    }
    next();
  });
  app.use('/api', rateLimit({ windowMs: 60000, limit: requestLimit, standardHeaders: true, legacyHeaders: false }));
  app.get(['/health', '/api/health'], async (_req, res) => {
    try { await pool.query('SELECT 1'); res.json({ status: 'ok' }); }
    catch { res.status(503).json({ message: 'Database is unavailable.' }); }
  });
  app.use('/api', async (req, _res, next) => {
    const match = /^Bearer (\S+)$/i.exec(req.headers.authorization || '');
    if (!match) throw fail(401, 'Silakan masuk terlebih dahulu.');
    let user;
    try { user = await verifyToken(match[1]); }
    catch { throw fail(503, 'Layanan autentikasi tidak tersedia.'); }
    if (!user || !uuid(user.id)) throw fail(401, 'Sesi tidak valid atau kedaluwarsa.');
    req.userId = user.id;
    next();
  });
  const run = (req, operation) => asUser(pool, req.userId, operation);
  const bookingList = `SELECT b.*, row_to_json(r) AS room FROM public.bookings b
    JOIN public.rooms r ON r.id=b.room_id ORDER BY b.start_time`;
  async function admin(db, userId) {
    const { rows } = await db.query('SELECT role FROM public.profiles WHERE id = $1', [userId]);
    if (rows[0]?.role !== 'admin') throw fail(403, 'Akses khusus administrator.');
  }
  app.get('/api/admin/monitoring', async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const snapshot = await run(req, async db => {
      await admin(db, req.userId);
      const probeStarted = performance.now();
      await db.query('SELECT 1');
      const databaseLatencyMs = Math.round(performance.now() - probeStarted);
      const { rows: [bookings] } = await db.query(`SELECT
        count(*) FILTER (WHERE status = 'in_progress' OR
          (status = 'approved' AND start_time <= $1 AND end_time > $1))::int AS active,
        count(*) FILTER (WHERE status = 'pending')::int AS pending,
        count(*) FILTER (WHERE status IN ('pending', 'approved', 'in_progress'))::int AS open
        FROM public.bookings`, [now()]);
      const { rows: [support] } = await db.query(`SELECT
        to_regprocedure('public.monitoring_audit_summary()') IS NOT NULL AS audit,
        to_regprocedure('public.monitoring_activity_summary()') IS NOT NULL AS activity`);
      const audit = await monitoringSummary(db, support.audit, 'SELECT * FROM public.monitoring_audit_summary()');
      const activity = await monitoringSummary(db, support.activity, 'SELECT * FROM public.monitoring_activity_summary()');
      return { bookings, databaseLatencyMs, audit: { status: audit.status, events: audit.rows },
        databaseActivity: { status: activity.status, summary: activity.rows[0] ?? null } };
    });
    const [jenkins, sources] = await Promise.all([readJenkins(), readMonitoring()]);
    res.json({ ...snapshot, ...monitoringMetrics.snapshot(), sources, jenkins, logging: centralLogging?.snapshot() ?? { status: 'not_configured' }, fetchedAt: now().toISOString(),
      health: { database: 'connected', uptimeSeconds: Math.floor(process.uptime()), memoryBytes: process.memoryUsage.rss(),
        pool: Number.isInteger(pool.totalCount)
          ? { total: pool.totalCount, idle: pool.idleCount, waiting: pool.waitingCount, max: pool.options.max }
          : null } });
  });
  app.get('/api/rooms', async (req, res) => {
    const result = await run(req, (db) => db.query('SELECT * FROM public.rooms ORDER BY name'));
    res.json(result.rows);
  });
  app.get('/api/dashboard', async (req, res) => {
    const dashboard = await run(req, async db => {
      const { rows: bookings } = await db.query(bookingList);
      const { rows: rooms } = await db.query('SELECT * FROM public.rooms ORDER BY name');
      const upcoming = bookings.filter(booking => new Date(booking.start_time) >= now()
        && !['cancelled', 'completed'].includes(booking.status));
      return { upcomingBookings: upcoming.slice(0, 6), rooms,
        stats: { upcoming: upcoming.length, pending: bookings.filter(booking => booking.status === 'pending').length, rooms: rooms.length } };
    });
    res.json(dashboard);
  });
  async function saveRoom(req, res) {
    const { name, location, capacity, description = '' } = req.body;
    const values = [text(name, 100), text(location, 160), capacity, text(description, 300, false)];
    if (!Number.isInteger(capacity) || capacity < 1 || capacity > 500) throw fail(400, 'Kapasitas harus 1-500.');
    const result = await run(req, async (db) => {
      await admin(db, req.userId);
      return db.query('INSERT INTO public.rooms (name,location,capacity,description) VALUES ($1,$2,$3,$4) RETURNING *', values);
    });
    if (!result.rows[0]) throw fail(404, 'Ruangan tidak ditemukan.');
    res.status(201).json(result.rows[0]);
  }
  app.post('/api/rooms', saveRoom);
  app.delete('/api/rooms/:id', async (req, res) => {
    if (!uuid(req.params.id)) throw fail(400, 'ID ruangan tidak valid.');
    const result = await run(req, async db => {
      await admin(db, req.userId);
      const history = await db.query('SELECT 1 FROM public.bookings WHERE room_id=$1 LIMIT 1', [req.params.id]);
      if (history.rows.length) throw fail(409, 'Ruangan memiliki riwayat reservasi dan tidak dapat dihapus.');
      return db.query('DELETE FROM public.rooms WHERE id=$1 RETURNING id', [req.params.id]);
    });
    if (!result.rows[0]) throw fail(404, 'Ruangan tidak dihapus. Periksa akses dan muat ulang daftar.');
    res.json(result.rows[0]);
  });
  app.get('/api/bookings', async (req, res) => {
    const result = await run(req, (db) => db.query(bookingList));
    res.json(result.rows);
  });
  app.post('/api/bookings', async (req, res) => {
    const { room_id, start_time, end_time, purpose } = req.body;
    if (!uuid(room_id) || typeof start_time !== 'string' || typeof end_time !== 'string'
        || !isValidSchedule(new Date(start_time), new Date(end_time), now())) throw fail(400, 'Jadwal atau ruangan tidak valid.');
    const description = text(purpose, 300);
    const result = await run(req, async db => {
      const profile = await db.query('SELECT role FROM public.profiles WHERE id=$1', [req.userId]);
      if (profile.rows[0]?.role !== 'student') throw fail(403, 'Hanya mahasiswa yang dapat mengajukan reservasi.');
      return db.query(`INSERT INTO public.bookings
        (user_id,room_id,start_time,end_time,purpose,status) VALUES ($1,$2,$3,$4,$5,'pending') RETURNING *`,
      [req.userId, room_id, start_time, end_time, description]);
    });
    res.status(201).json(result.rows[0]);
  });
  app.patch('/api/bookings/:id', async (req, res) => {
    if (!uuid(req.params.id)) throw fail(400, 'ID reservasi tidak valid.');
    const { action, reason } = req.body;
    if (!['approve', 'reject'].includes(action)) throw fail(400, 'Tindakan tidak valid.');
    const explanation = action === 'approve' ? null : text(reason, 300);
    const booking = await run(req, async (db) => {
      await admin(db, req.userId);
      const visible = await db.query('SELECT status FROM public.bookings WHERE id=$1', [req.params.id]);
      if (!visible.rows[0]) throw fail(404, 'Reservasi tidak ditemukan.');
      if (visible.rows[0].status !== 'pending') throw fail(409, 'Status reservasi telah berubah atau tindakan tidak diizinkan.');
      const { rows } = await db.query('SELECT * FROM public.bookings WHERE id=$1 FOR UPDATE', [req.params.id]);
      const current = rows[0];
      if (!current) throw fail(409, 'Status reservasi telah berubah atau tindakan tidak diizinkan.');
      if (current.status !== 'pending') {
        throw fail(409, 'Status reservasi telah berubah atau tindakan tidak diizinkan.');
      }
      const result = await db.query('UPDATE public.bookings SET status=$1, cancellation_reason=$2 WHERE id=$3 RETURNING *',
        [action === 'approve' ? 'approved' : 'cancelled', action === 'reject' ? `Ditolak: ${explanation}` : explanation, current.id]);
      return result.rows[0];
    });
    res.json(booking);
  });
  app.use((_req, res) => res.status(404).json({ message: 'Endpoint tidak ditemukan. Login dan daftar melalui Supabase Auth.' }));
  app.use((error, _req, res, _next) => {
    res.locals.bookingConflict = error.code === '23P01';
    const databaseErrors = { '23P01': [409, 'Jadwal ruangan bentrok.'], '23503': [400, 'Referensi data tidak valid.'],
      '23514': [400, 'Data tidak memenuhi aturan database.'], '23505': [409, 'Data sudah digunakan.'], '42501': [403, 'Akses tidak diizinkan.'], '22P02': [400, 'Format data tidak valid.'] };
    const [status, message] = databaseErrors[error.code] || [error.status || 500, error.status && error.status < 500 ? error.message : 'Layanan tidak tersedia.'];
    if (status >= 500) console.error('API request failed:', error.code || status);
    res.status(status).json({ message });
  });
  return app;
}
