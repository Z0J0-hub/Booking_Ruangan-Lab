import test from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { postgresPoolOptions } from '../src/server.mjs';

const uri = 'postgresql://fixture:fixture@db.fixture.supabase.co:5432/postgres';

test('URI options cannot disable PostgreSQL TLS, skip certificate verification, or override the pinned connection host', () => {
  for (const query of ['ssl=0', 'ssl=no-verify', 'sslmode=disable', 'sslmode=no-verify', 'uselibpqcompat=true&sslmode=require',
    'host=127.0.0.1&port=8080', 'sslrootcert=/missing/ca&sslkey=/missing/key']) {
    // Constructing a Client exposes pg's effective parser result; no connection
    // is opened and no project credentials are involved.
    const client = new pg.Client(postgresPoolOptions(`${uri}?${query}`));
    assert.deepEqual(client.connectionParameters.ssl, { rejectUnauthorized: true });
    assert.equal(client.connectionParameters.host, 'db.fixture.supabase.co');
    assert.equal(client.connectionParameters.port, 5432);
  }
});

test('the explicitly supplied CA survives pg URI parsing', () => {
  const client = new pg.Client(postgresPoolOptions(`${uri}?ssl=true&sslmode=require`, 'fixture CA'));
  assert.deepEqual(client.connectionParameters.ssl, { rejectUnauthorized: true, ca: 'fixture CA' });
  assert.equal(client.connectionParameters.database, 'postgres');
});

test('non-PostgreSQL URIs cannot configure the pool', () => {
  assert.throws(() => postgresPoolOptions('https://db.fixture.supabase.co/database'), /must use PostgreSQL/);
});
