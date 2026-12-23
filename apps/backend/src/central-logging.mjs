import { randomUUID } from 'node:crypto';
import { createWriteStream, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const fileLimit = 8 * 1024 * 1024;

export function createCentralLogging(directory, { drillId } = {}) {
  let status = directory ? 'ready' : 'not_configured';
  let stream;
  let written = 0;
  let dropped = 0;
  let fileBytes = 0;
  let fileDate;
  let previousClose = Promise.resolve();

  function close() {
    if (stream) {
      const current = stream;
      stream = undefined;
      const done = current.closed ? Promise.resolve() : new Promise(resolve => {
        current.once('close', resolve);
        current.end();
      });
      previousClose = Promise.all([previousClose, done]).then(() => undefined);
    }
    return previousClose;
  }

  function write(entry) {
    if (!directory || status === 'unavailable') return;
    const timestamp = new Date().toISOString();
    const date = timestamp.slice(0, 10);
    const identity = drillId
      ? { service: 'booking-api-drill', drill_id: drillId }
      : { service: 'booking-api' };
    const line = JSON.stringify({ timestamp, ...identity, ...entry }) + '\n';
    const size = Buffer.byteLength(line);
    if (stream?.writableNeedDrain) {
      dropped++;
      return;
    }
    if (!stream || date !== fileDate || fileBytes + size > fileLimit) {
      void close();
      try {
        mkdirSync(directory, { recursive: true, mode: 0o700 });
        stream = createWriteStream(join(directory, 'api-' + date + '-' + randomUUID() + '.jsonl'), {
          flags: 'a', mode: 0o600, highWaterMark: 64 * 1024,
        });
        stream.on('error', () => {
          status = 'unavailable';
          process.stderr.write('Central logging spool unavailable.\n');
        });
        fileDate = date;
        fileBytes = 0;
      } catch {
        status = 'unavailable';
        dropped++;
        return;
      }
    }
    fileBytes += size;
    stream.write(line, error => { if (error) dropped++; else written++; });
  }

  function observe(req, res, next) {
    const start = performance.now();
    res.once('finish', () => {
      const { statusCode } = res;
      const route = req.route?.path;
      if (statusCode < 400 && (route === '/api/admin/monitoring' || Array.isArray(route))) return;
      const event = statusCode === 401 || statusCode === 403 ? 'access_denied'
        : statusCode === 429 ? 'rate_limited'
          : statusCode >= 500 ? 'request_failed'
            : res.locals.bookingConflict ? 'booking_conflict' : 'request_completed';
      write({ event, level: statusCode >= 500 ? 'error' : statusCode >= 400 ? 'warn' : 'info',
        method: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS', 'HEAD'].includes(req.method) ? req.method : 'OTHER',
        route: typeof route === 'string' ? route : Array.isArray(route) && route.includes('/api/health') ? '/api/health' : 'unmatched',
        status: statusCode,
        duration_ms: Math.round(performance.now() - start) });
    });
    next();
  }

  return { observe, close, start: () => write({ event: 'api_started', level: 'info' }),
    snapshot: () => ({ status, written, dropped }) };
}
