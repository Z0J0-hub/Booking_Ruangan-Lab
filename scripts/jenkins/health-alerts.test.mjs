import test from 'node:test';
import assert from 'node:assert/strict';
import { healthAlerts, healthAlertsResponse } from '../../src/lib/monitoring/health-alerts.ts';

const health = { cpu: 10, ram: { used: 1, total: 10 }, storage: { used: 1, total: 10 }, uptime: 1, db: 'connected' };
test('health warnings and criticals apply at exact thresholds; incomplete readings cannot look healthy', () => {
  assert.equal(healthAlerts(health).alertStatus, 'ok');
  for (const [cpu, expected] of [[69.9, 'ok'], [70, 'warning'], [89.9, 'warning'], [90, 'critical']]) {
    assert.equal(healthAlerts({ ...health, cpu }).alerts[0].level, expected);
  }
  assert.equal(healthAlerts({ ...health, ram: { used: 7, total: 10 } }).alerts[1].level, 'warning');
  assert.equal(healthAlerts({ ...health, ram: { used: 9, total: 10 } }).alerts[1].level, 'critical');
  assert.equal(healthAlerts({ ...health, storage: { used: 6, total: 10 } }).alerts[2].level, 'warning');
  assert.equal(healthAlerts({ ...health, storage: { used: 8.5, total: 10 } }).alertStatus, 'critical');
  for (const storage of [{ used: 0, total: 0 }, { used: -1, total: 10 }, { used: 11, total: 10 }, { used: NaN, total: 10 }]) {
    assert.equal(healthAlerts({ ...health, storage }).alertStatus, 'unknown');
    assert.equal(healthAlerts({ ...health, storage }).alerts[2].percent, null);
  }
});
test('alerts API is opt-in and preserves ordinary health responses; failures are sanitized', async () => {
  const request = query => new Request('http://localhost/api/v1/health' + query);
  assert.deepEqual(await (await healthAlertsResponse(request(''), async () => health)).json(), health);
  const response = await healthAlertsResponse(request('?alerts=1'), async () => health);
  assert.equal(response.status, 200); assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.equal((await response.json()).alerts.length, 3);
  assert.equal((await healthAlertsResponse(request('?alerts=yes'), async () => { throw Error('must not run'); })).status, 400);
  const failed = await healthAlertsResponse(request('?alerts=1'), async () => { throw Error('private detail'); });
  assert.equal(failed.status, 500); assert.equal((await failed.text()).includes('private detail'), false);
});
