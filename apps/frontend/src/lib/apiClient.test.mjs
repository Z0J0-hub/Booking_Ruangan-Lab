import test from 'node:test';
import assert from 'node:assert/strict';
import { createApiClient } from './apiClient.ts';

test('API requests use the login token, stay on the same origin, and do not follow redirects', async () => {
  let captured;
  const api = createApiClient(async () => 'fixture-token', async (path, options) => {
    captured = { path, options };
    return Response.json({ id: 'booking' });
  });
  await api('/api/bookings', { method: 'POST', body: { purpose: 'Study' } });
  assert.equal(captured.path, '/api/bookings');
  assert.equal(captured.options.headers.Authorization, 'Bearer fixture-token');
  assert.equal(captured.options.credentials, 'omit');
  assert.equal(captured.options.redirect, 'error');
  assert.deepEqual(JSON.parse(captured.options.body), { purpose: 'Study' });
  await assert.rejects(api('https://other.example/api/bookings'), /Alamat API/);
});

test('missing sessions, backend errors and static HTML cannot be reported as API success', async () => {
  let calls = 0;
  await assert.rejects(createApiClient(async () => null, async () => { calls++; })('/api/dashboard'), /masuk/);
  assert.equal(calls, 0);
  await assert.rejects(createApiClient(async () => 'token', async () => Response.json({ message: 'Status berubah' }, { status: 409 }))('/api/bookings'), /Status berubah/);
  await assert.rejects(createApiClient(async () => 'token', async () => new Response('<html>Login</html>', { headers: { 'content-type': 'text/html' } }))('/api/dashboard'), /API tidak tersedia/);
});
