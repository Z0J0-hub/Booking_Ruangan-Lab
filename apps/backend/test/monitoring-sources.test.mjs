import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createAuthMonitor, createMonitoringSources } from '../src/monitoring-sources.mjs';

test('Supabase Logs request returns only cached aggregates from the configured project', async () => {
  let requests = 0;
  const monitor = createAuthMonitor({
    SUPABASE_URL: 'https://example.supabase.co',
    SUPABASE_MONITORING_LOGS_TOKEN: 'test-only',
  }, async (url, options) => {
    requests++;
    assert.equal(url.origin, 'https://api.supabase.com');
    assert.equal(url.pathname, '/v1/projects/example/analytics/endpoints/logs');
    assert.equal(options.redirect, 'error');
    assert.match(url.searchParams.get('sql'), /source = 'edge_logs'/);
    assert.equal(Date.parse(url.searchParams.get('iso_timestamp_end')) -
      Date.parse(url.searchParams.get('iso_timestamp_start')), 86_400_000);
    return Response.json({ result: [{ successes: '12', failures: '7', failures5m: '5',
      failuresPriorHour: '2', bookingDataApiConflicts: '3', email: 'ignored@example.invalid' }] });
  });
  const [first, second] = await Promise.all([monitor(), monitor()]);
  assert.deepEqual(first, second);
  assert.equal(requests, 1);
  assert.equal(first.status, 'available');
  assert.equal(first.spike, true);
  assert.equal(first.bookingDataApiConflicts, 3);
  assert.equal(Object.hasOwn(first, 'email'), false);
});

test('missing, rejected and malformed log access report source status', async () => {
  const env = { SUPABASE_URL: 'https://example.supabase.co', SUPABASE_MONITORING_LOGS_TOKEN: 'test-only' };
  assert.deepEqual(await createAuthMonitor({})(), { status: 'not_configured' });
  assert.deepEqual(await createAuthMonitor(env, async () => new Response(null, { status: 403 }))(), { status: 'unavailable' });
  assert.deepEqual(await createAuthMonitor(env, async () => Response.json({ result: [{}] }))(), { status: 'unavailable' });
});

test('startup history and Trivy reports expose counts without returning file contents', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'booking-monitor-test-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  await writeFile(join(directory, 'api-starts.log'), new Date(Date.now() - 1000).toISOString() + '\n');
  await writeFile(join(directory, 'frontend-summary.json'), JSON.stringify({
    mode: 'image', status: 'blocked', exitCode: 1, findings: [{ severity: 'HIGH', package: 'example' }],
  }));
  const sources = createMonitoringSources({ MONITORING_REPORT_DIR: directory, MONITORING_STATE_DIR: directory });
  sources.recordStart();
  sources.recordStart();
  const snapshot = await sources.snapshot();
  assert.deepEqual(snapshot.restartHistory, { status: 'available', starts24h: 2, restarts24h: 1 });
  assert.equal(snapshot.images.frontend.status, 'blocked');
  assert.equal(snapshot.images.frontend.counts.HIGH, 1);
  assert.equal(Object.hasOwn(snapshot.images.frontend, 'findings'), false);
  assert.equal(snapshot.images.backend.status, 'unavailable');
});

test('incident evidence returns only verified local recovery fields', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'booking-incident-test-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const path = join(directory, 'summary.json');
  const report = {
    id: 'db656ac1-863f-48f8-a089-2197f04d91b0',
    scope: 'local_frontend_drill',
    status: 'passed',
    completedAt: new Date().toISOString(),
    checks: { automaticRollback: true, criticalAvailabilityAlert: true, deploymentFailureAlert: true },
    rollback: { status: 'rolled_back', activeRelease: 'baseline', failedRelease: 'broken-build', recoveryMs: 172 },
    siem: 'spooled',
    events: ['must not be exposed'],
  };
  const source = createMonitoringSources({ INCIDENT_DRILL_REPORT_DIR: directory });
  await writeFile(path, JSON.stringify(report));
  const { incident } = await source.snapshot();
  assert.deepEqual(incident.recovery, { activeRelease: 'baseline', failedRelease: 'broken-build', durationMs: 172 });
  assert.equal(incident.outcome, 'passed');
  assert.equal(Object.hasOwn(incident, 'events'), false);
  await writeFile(path, JSON.stringify({ ...report, checks: { automaticRollback: false } }));
  assert.equal((await source.snapshot()).incident.recovery, null);
  await writeFile(path, JSON.stringify({ ...report, scope: 'production' }));
  assert.deepEqual((await source.snapshot()).incident, { status: 'unavailable' });
});
