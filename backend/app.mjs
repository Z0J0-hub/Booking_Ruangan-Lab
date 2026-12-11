import express from 'express';
import cors from 'cors';
import { rateLimit } from 'express-rate-limit';
import { isValidSchedule } from './booking-policy.mjs';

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
export function createApp({ pool, verifyToken, allowedOrigins = 'http://localhost:5173', now = () => new Date() }) {
  const app = express();
  app.disable('x-powered-by');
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
  app.use('/api', rateLimit({ windowMs: 60000, limit: 100, standardHeaders: true, legacyHeaders: false }));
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
  async function admin(db, userId) {
    const { rows } = await db.query('SELECT role FROM public.profiles WHERE id = $1', [userId]);
    if (rows[0]?.role !== 'admin') throw fail(403, 'Akses khusus administrator.');
  }
  app.get('/api/rooms', async (req, res) => {
    const result = await run(req, (db) => db.query('SELECT * FROM public.rooms ORDER BY name'));
    res.json(result.rows);
  });
  async function saveRoom(req, res) {
    const { name, location, capacity, description = '' } = req.body;
    const values = [text(name, 100), text(location, 160), capacity, text(description, 300, false)];
    if (!Number.isInteger(capacity) || capacity < 1 || capacity > 500) throw fail(400, 'Kapasitas harus 1-500.');
    if (req.params.id && !uuid(req.params.id)) throw fail(400, 'ID ruangan tidak valid.');
    const result = await run(req, async (db) => {
      await admin(db, req.userId);
      return req.params.id
        ? db.query('UPDATE public.rooms SET name=$1, location=$2, capacity=$3, description=$4 WHERE id=$5 RETURNING *', [...values, req.params.id])
        : db.query('INSERT INTO public.rooms (name,location,capacity,description) VALUES ($1,$2,$3,$4) RETURNING *', values);
    });
    if (!result.rows[0]) throw fail(404, 'Ruangan tidak ditemukan.');
    res.status(req.params.id ? 200 : 201).json(result.rows[0]);
  }
  app.post('/api/rooms', saveRoom);
  app.put('/api/rooms/:id', saveRoom);
  app.get('/api/bookings', async (req, res) => {
    const result = await run(req, (db) => db.query(`SELECT b.*, row_to_json(r) AS room,
      json_build_object('full_name', p.full_name) AS profile FROM public.bookings b
      JOIN public.rooms r ON r.id=b.room_id JOIN public.profiles p ON p.id=b.user_id
      ORDER BY b.start_time`));
    res.json(result.rows);
  });
  app.post('/api/bookings', async (req, res) => {
    const { room_id, start_time, end_time, purpose } = req.body;
    if (!uuid(room_id) || typeof start_time !== 'string' || typeof end_time !== 'string'
        || !isValidSchedule(new Date(start_time), new Date(end_time), now())) throw fail(400, 'Jadwal atau ruangan tidak valid.');
    const description = text(purpose, 300);
    const result = await run(req, (db) => db.query(`INSERT INTO public.bookings
      (user_id,room_id,start_time,end_time,purpose,status) VALUES ($1,$2,$3,$4,$5,'pending') RETURNING *`,
    [req.userId, room_id, start_time, end_time, description]));
    res.status(201).json(result.rows[0]);
  });
  app.patch('/api/bookings/:id', async (req, res) => {
    if (!uuid(req.params.id)) throw fail(400, 'ID reservasi tidak valid.');
    const { action, reason } = req.body;
    if (!['approve', 'reject', 'cancel'].includes(action)) throw fail(400, 'Tindakan tidak valid.');
    const explanation = action === 'approve' ? null : text(reason, 300);
    if (action === 'cancel' && explanation.startsWith('Ditolak:')) throw fail(400, 'Alasan pembatalan tidak boleh diawali Ditolak:.');
    const booking = await run(req, async (db) => {
      await admin(db, req.userId);
      const { rows } = await db.query('SELECT * FROM public.bookings WHERE id=$1 FOR UPDATE', [req.params.id]);
      const current = rows[0];
      if (!current) throw fail(404, 'Reservasi tidak ditemukan.');
      if (action === 'cancel' ? current.status !== 'approved' || new Date(current.start_time) <= now() : current.status !== 'pending') {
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
    const databaseErrors = { '23P01': [409, 'Jadwal ruangan bentrok.'], '23503': [400, 'Referensi data tidak valid.'],
      '23514': [400, 'Data tidak memenuhi aturan database.'], '23505': [409, 'Data sudah digunakan.'], '42501': [403, 'Akses tidak diizinkan.'], '22P02': [400, 'Format data tidak valid.'] };
    const [status, message] = databaseErrors[error.code] || [error.status || 500, error.status && error.status < 500 ? error.message : 'Layanan tidak tersedia.'];
    if (status >= 500) console.error('API request failed:', error.code || status);
    res.status(status).json({ message });
  });
  return app;
}
