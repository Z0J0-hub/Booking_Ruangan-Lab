import { randomUUID } from 'node:crypto';
import { cpus, freemem, totalmem } from 'node:os';

const fiveMinutes = 300_000;
const day = 86_400_000;
const maxSamples = 10_000;

function percentile95(samples) {
  if (!samples.length) return null;
  const sorted = samples.map(sample => sample.duration).sort((a, b) => a - b);
  return Math.round(sorted[Math.ceil(sorted.length * 0.95) - 1]);
}

function cpuTimes() {
  const snapshot = { idle: 0, total: 0 };
  for (const { times } of cpus()) {
    snapshot.idle += times.idle;
    snapshot.total += times.user + times.nice + times.sys + times.idle + times.irq;
  }
  return snapshot;
}

export function createMonitoringMetrics() {
  const sockets = new Set();
  const requests = [];
  const systemLogs = [];
  const activeUsers = new Map();
  let inboundBytes = 0;
  let requestCount = 0;
  let baseline = { time: performance.now(), cpu: cpuTimes(), inboundBytes, requestCount };

  function observe(req, res, next) {
    const started = performance.now();
    if (!sockets.has(req.socket)) {
      sockets.add(req.socket);
      req.socket.once('close', () => sockets.delete(req.socket));
    }
    requestCount++;
    const size = Number(req.headers['content-length'] || 0);
    if (Number.isInteger(size) && size >= 0 && size <= 32 * 1024) inboundBytes += size;

    res.once('finish', () => {
      const time = performance.now();
      const status = res.statusCode;
      const route = typeof req.route?.path === 'string' ? req.route.path : null;
      if (route !== '/api/admin/monitoring' && route !== '/api/health') {
        requests.push({ time, status, duration: time - started, route,
          method: req.method, bookingConflict: res.locals.bookingConflict === true });
        while (requests.length > maxSamples || requests[0]?.time < time - fiveMinutes) requests.shift();
        if (req.userId && status < 400) {
          activeUsers.delete(req.userId);
          activeUsers.set(req.userId, time);
          if (activeUsers.size > maxSamples) activeUsers.delete(activeUsers.keys().next().value);
        }
      }
      if (status >= 400) {
        systemLogs.unshift({
          id: randomUUID(),
          timestamp: new Date().toISOString(),
          severity: status >= 500 ? 'error' : 'warning',
          source: 'Express API',
          message: `Respons HTTP ${status}`,
        });
        if (systemLogs.length > 100) systemLogs.pop();
      }
    });
    next();
  }

  function snapshot() {
    const time = performance.now();
    const cpu = cpuTimes();
    const seconds = Math.max((time - baseline.time) / 1000, 1);
    const elapsedTicks = cpu.total - baseline.cpu.total;
    const busyTicks = elapsedTicks - (cpu.idle - baseline.cpu.idle);
    const cpuPercent = elapsedTicks > 0 ? Math.max(0, Math.min(100, 100 * busyTicks / elapsedTicks)) : 0;
    const totalMemory = totalmem();
    const usedMemory = totalMemory - freemem();
    const recent = requests.filter(request => request.time >= time - fiveMinutes);
    for (const [id, seen] of activeUsers) {
      if (seen >= time - day) break;
      activeUsers.delete(id);
    }
    const failed = recent.filter(request => request.status >= 500).length;
    const endpointErrors = new Map();
    for (const { route, method, status } of recent) {
      if (status < 500) continue;
      const endpoint = route ? method + ' ' + route : 'Rute belum teridentifikasi';
      endpointErrors.set(endpoint, (endpointErrors.get(endpoint) ?? 0) + 1);
    }
    const result = {
      server: {
        cpuPercent,
        memoryPercent: 100 * usedMemory / totalMemory,
        memoryUsedMb: usedMemory / 1024 ** 2,
        memoryTotalMb: totalMemory / 1024 ** 2,
        errorRatePercent: recent.length ? 100 * failed / recent.length : 0,
      },
      network: {
        inboundMbps: (inboundBytes - baseline.inboundBytes) * 8 / seconds / 1_000_000,
        activeConnections: sockets.size,
        requestRate: (requestCount - baseline.requestCount) / seconds,
        source: 'application',
      },
      systemLogs: [...systemLogs],
      activity: { authenticatedApiUsers24h: activeUsers.size },
      http: {
        requests: recent.length,
        errors5xx: failed,
        unauthorized: recent.filter(sample => sample.status === 401).length,
        forbidden: recent.filter(sample => sample.status === 403).length,
        rateLimited: recent.filter(sample => sample.status === 429).length,
        bookingConflicts: recent.filter(sample => sample.bookingConflict).length,
        p95Ms: percentile95(recent),
        endpointErrors: [...endpointErrors].map(([endpoint, count]) => ({ endpoint, count }))
          .sort((a, b) => b.count - a.count || a.endpoint.localeCompare(b.endpoint)).slice(0, 5),
      },
    };
    baseline = { time, cpu, inboundBytes, requestCount };
    return result;
  }

  return { observe, snapshot };
}
