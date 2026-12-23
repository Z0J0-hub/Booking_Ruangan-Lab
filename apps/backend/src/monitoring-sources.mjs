import { appendFile, mkdir, open, statfs } from 'node:fs/promises';
import { join } from 'node:path';

const minute = 60_000;
const day = 24 * 60 * minute;
const unavailable = { status: 'unavailable' };
const notConfigured = { status: 'not_configured' };

const authQuery = `
  SELECT
    countIf(is_login AND status BETWEEN 200 AND 299) AS successes,
    countIf(is_login AND status BETWEEN 400 AND 499) AS failures,
    countIf(is_login AND status BETWEEN 400 AND 499 AND timestamp >= now() - INTERVAL 5 MINUTE) AS failures5m,
    countIf(is_login AND status BETWEEN 400 AND 499 AND timestamp >= now() - INTERVAL 65 MINUTE
      AND timestamp < now() - INTERVAL 5 MINUTE) AS failuresPriorHour,
    countIf(NOT is_login AND status = 409) AS bookingDataApiConflicts
  FROM (
    SELECT timestamp, toInt32OrZero(log_attributes['response.status_code']) AS status,
      log_attributes['request.path'] = '/auth/v1/token' AS is_login
    FROM logs
    WHERE source = 'edge_logs'
      AND log_attributes['request.method'] = 'POST'
      AND (log_attributes['request.path'] = '/rest/v1/bookings' OR (
        log_attributes['request.path'] = '/auth/v1/token'
        AND extractURLParameter(concat('https://localhost/', log_attributes['request.search']), 'grant_type') = 'password'
      ))
  )
`;

export function createAuthMonitor(env, fetcher = globalThis.fetch) {
  const token = env.SUPABASE_MONITORING_LOGS_TOKEN;
  const project = /^https:\/\/([a-z0-9]+)\.supabase\.co\/?$/i.exec(env.SUPABASE_URL ?? '')?.[1];
  let cached;
  let expiresAt = 0;
  return async () => {
    if (!token) return notConfigured;
    if (!project) return unavailable;
    if (Date.now() < expiresAt) return cached;
    expiresAt = Date.now() + minute;
    cached = (async () => {
      try {
        const end = Math.floor(Date.now() / minute) * minute;
        const url = new URL('https://api.supabase.com/v1/projects/' + project + '/analytics/endpoints/logs');
        url.searchParams.set('sql', authQuery);
        url.searchParams.set('iso_timestamp_start', new Date(end - day).toISOString());
        url.searchParams.set('iso_timestamp_end', new Date(end).toISOString());
        const response = await fetcher(url, {
          headers: { Authorization: 'Bearer ' + token, Accept: 'application/json' },
          signal: AbortSignal.timeout(3500),
          redirect: 'error',
        });
        if (!response.ok) return unavailable;
        const { result, error } = await response.json();
        if (error || !Array.isArray(result) || result.length !== 1 || !result[0]) return unavailable;
        const fields = ['successes', 'failures', 'failures5m', 'failuresPriorHour', 'bookingDataApiConflicts'];
        const counts = Object.fromEntries(fields.map(name => [name, Number(result[0][name])]));
        if (fields.some(name => result[0][name] == null || !Number.isSafeInteger(counts[name]) || counts[name] < 0)) {
          return unavailable;
        }
        return { status: 'available', ...counts, through: new Date(end).toISOString(),
          spike: counts.failures5m >= 5 && counts.failures5m > counts.failuresPriorHour / 4 };
      } catch {
        return unavailable;
      }
    })();
    return cached;
  };
}

async function readBoundedFile(path, limit) {
  const file = await open(path, 'r');
  try {
    const { size } = await file.stat();
    if (!size || size > limit) throw new Error('Invalid monitoring file size');
    const bytes = Buffer.alloc(size);
    const result = await file.read(bytes, 0, size, 0);
    if (result.bytesRead !== size) throw new Error('Incomplete monitoring file');
    return bytes.toString('utf8');
  } finally {
    await file.close();
  }
}

async function imageReport(directory, image) {
  try {
    const { status, mode, findings, exitCode } = JSON.parse(await readBoundedFile(
      join(directory, image + '-summary.json'), 1024 * 1024,
    ));
    const counts = { UNKNOWN: 0, LOW: 0, MEDIUM: 0, HIGH: 0, CRITICAL: 0 };
    const exitCodes = { passed: 0, blocked: 1, error: 2 };
    if (mode !== 'image' || !Array.isArray(findings) || !Object.hasOwn(exitCodes, status) ||
        exitCodes[status] !== exitCode ||
        findings.some(finding => !finding || !Object.hasOwn(counts, finding.severity))) return unavailable;
    for (const { severity } of findings) counts[severity]++;
    return { status, counts };
  } catch {
    return unavailable;
  }
}

async function diskUsage() {
  try {
    const { blocks, bsize, bavail } = await statfs('.');
    return { status: 'available', totalBytes: blocks * bsize, availableBytes: bavail * bsize };
  } catch {
    return unavailable;
  }
}

async function incidentDrill(directory) {
  if (!directory) return notConfigured;
  try {
    const report = JSON.parse(await readBoundedFile(join(directory, 'summary.json'), 128 * 1024));
    const { id, status, scope, completedAt, checks, rollback, siem } = report;
    if (scope !== 'local_frontend_drill' || !['passed', 'failed', 'error'].includes(status) ||
        !/^[0-9a-f-]{36}$/.test(id) || !Number.isFinite(Date.parse(completedAt))) return unavailable;
    const recovery = checks?.automaticRollback === true && rollback?.status === 'rolled_back' &&
      /^[a-z0-9-]{1,64}$/.test(rollback.activeRelease) && /^[a-z0-9-]{1,64}$/.test(rollback.failedRelease) &&
      Number.isSafeInteger(rollback.recoveryMs) && rollback.recoveryMs >= 0
      ? { activeRelease: rollback.activeRelease, failedRelease: rollback.failedRelease, durationMs: rollback.recoveryMs }
      : null;
    return { status: 'available', id, outcome: status, completedAt,
      availabilityDetected: checks?.criticalAvailabilityAlert === true,
      releaseFailureDetected: checks?.deploymentFailureAlert === true,
      siem: siem === 'spooled' ? 'spooled' : 'unavailable', recovery };
  } catch {
    return unavailable;
  }
}

export function createMonitoringSources(env) {
  const reportDirectory = env.MONITORING_REPORT_DIR;
  const stateDirectory = env.MONITORING_STATE_DIR;
  const readAuth = createAuthMonitor(env);
  const startedAt = new Date(Date.now() - 1000 * process.uptime()).toISOString();
  const startFile = stateDirectory ? join(stateDirectory, 'api-starts.log') : null;
  let startRecorded;

  function recordStart() {
    if (!startFile || startRecorded) return;
    startRecorded = mkdir(stateDirectory, { recursive: true, mode: 0o700 })
      .then(() => appendFile(startFile, startedAt + '\n', { mode: 0o600 }))
      .then(() => true, () => false);
  }

  async function starts() {
    if (!startFile) return notConfigured;
    if (!await startRecorded) return unavailable;
    try {
      const lines = (await readBoundedFile(startFile, 256 * 1024)).trim().split('\n');
      const times = lines.map(value => Date.parse(value));
      if (times.some(value => !Number.isFinite(value))) return unavailable;
      const time = Date.now();
      const inWindow = value => value >= time - day && value <= time;
      return { status: 'available', starts24h: times.filter(inWindow).length,
        restarts24h: times.slice(1).filter(inWindow).length };
    } catch {
      return unavailable;
    }
  }

  async function snapshot() {
    const [auth, disk, restartHistory, frontend, backend, incident] = await Promise.all([
      readAuth(), diskUsage(), starts(),
      reportDirectory ? imageReport(reportDirectory, 'frontend') : notConfigured,
      reportDirectory ? imageReport(reportDirectory, 'backend') : notConfigured,
      incidentDrill(env.INCIDENT_DRILL_REPORT_DIR),
    ]);
    return { auth, disk, restartHistory, startedAt, images: { frontend, backend }, incident };
  }

  return { recordStart, snapshot };
}
