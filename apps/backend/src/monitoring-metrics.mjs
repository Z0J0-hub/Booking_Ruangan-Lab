import { randomUUID } from 'node:crypto';
import { cpus, freemem, totalmem } from 'node:os';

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
  let inboundBytes = 0;
  let requestCount = 0;
  let baseline = { time: performance.now(), cpu: cpuTimes(), inboundBytes, requestCount };

  function observe(req, res, next) {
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
      requests.push({ time, failed: status >= 500 });
      while (requests.length > 10_000 || requests[0]?.time < time - 300_000) requests.shift();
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
    const recent = requests.filter(request => request.time >= time - 300_000);
    const result = {
      server: {
        cpuPercent,
        memoryPercent: 100 * usedMemory / totalMemory,
        memoryUsedMb: usedMemory / 1024 ** 2,
        memoryTotalMb: totalMemory / 1024 ** 2,
        errorRatePercent: recent.length ? 100 * recent.filter(request => request.failed).length / recent.length : 0,
      },
      network: {
        inboundMbps: (inboundBytes - baseline.inboundBytes) * 8 / seconds / 1_000_000,
        activeConnections: sockets.size,
        requestRate: (requestCount - baseline.requestCount) / seconds,
        source: 'application',
      },
      systemLogs: [...systemLogs],
    };
    baseline = { time, cpu, inboundBytes, requestCount };
    return result;
  }

  return { observe, snapshot };
}
