import test from 'node:test';
import assert from 'node:assert/strict';
import { createAuthService } from './services/authService.ts';
import { createAuthStore } from './store/createAuthStore.ts';

const session = (id) => ({ user: { id } });
const profile = (id) => ({ id, full_name: id, role: 'student' });
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

test('startup leaves loading and exposes an error when session restoration never responds', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const service = createAuthService({ auth: { getSession: () => new Promise(() => {}) } });
  const store = createAuthStore(fixture({ getSession: service.getSession }));
  const cleanup = store.getState().initialize();
  t.after(cleanup);
  assert.equal(store.getState().initialized, false);
  t.mock.timers.tick(10_000);
  // Let the timeout propagate through the service and initialization promises.
  for (let i = 0; i < 10; i++) await Promise.resolve();
  assert.equal(store.getState().initialized, true);
  assert.equal(store.getState().user, null);
  assert.match(store.getState().sessionError, /Memulihkan sesi login terlalu lama/);
});

test('startup exposes a profile timeout without granting access to a session without a profile', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const service = createAuthService({ from: () => ({ select: () => ({ eq: () => ({ maybeSingle: () => new Promise(() => {}) }) }) }) });
  const store = createAuthStore(fixture({ getSession: async () => session('a'), getProfile: service.getProfile }));
  const cleanup = store.getState().initialize();
  t.after(cleanup);
  for (let i = 0; i < 10; i++) await Promise.resolve();
  t.mock.timers.tick(10_000);
  for (let i = 0; i < 20; i++) await Promise.resolve();
  assert.equal(store.getState().initialized, true);
  assert.equal(store.getState().user, null);
  assert.match(store.getState().sessionError, /Mengambil profil terlalu lama/);
});

function fixture(overrides = {}) {
  return {
    getSession: async () => null,
    getProfile: async (id) => profile(id),
    subscribe: () => () => {},
    signIn: async () => session('a'),
    signUp: async () => ({ requiresEmailConfirmation: true }),
    requestPasswordReset: async () => {},
    updatePassword: async () => {},
    signOut: async () => {},
    ...overrides,
  };
}

test('SDK failures are exposed and loading is cleared on failed login/reset', async () => {
  const store = createAuthStore(fixture({
    signIn: async () => { throw new Error('Invalid credentials'); },
    requestPasswordReset: async () => { throw new Error('Email unavailable'); },
  }));
  assert.equal((await store.getState().signIn('test@example.invalid', 'invalid')).error, 'Invalid credentials');
  assert.equal((await store.getState().requestPasswordReset('test@example.invalid')).error, 'Email unavailable');
  assert.equal(store.getState().loading, false);
  assert.equal(store.getState().user, null);
});

test('profile response after logout cannot restore the previous user', async () => {
  let resolveProfile;
  const store = createAuthStore(fixture({ getProfile: () => new Promise((resolve) => { resolveProfile = resolve; }) }));
  const login = store.getState().signIn('test@example.invalid', 'password');
  await flush();
  await store.getState().signOut();
  resolveProfile(profile('a'));
  await login;
  assert.equal(store.getState().session, null);
  assert.equal(store.getState().user, null);
});

test('reinitialization cleans up listener and ignores a stale session snapshot', async () => {
  const pending = [];
  let active = 0;
  const store = createAuthStore(fixture({
    getSession: () => new Promise((resolve) => pending.push(resolve)),
    subscribe: () => { active++; return () => { active--; }; },
  }));
  const firstCleanup = store.getState().initialize();
  firstCleanup();
  const cleanup = store.getState().initialize();
  assert.equal(active, 1);
  pending[1](null);
  await flush();
  pending[0](session('stale'));
  await flush();
  assert.equal(store.getState().session, null);
  assert.equal(store.getState().initialized, true);
  cleanup();
  assert.equal(active, 0);
});

test('login and auth event share one pending profile request', async () => {
  let listener;
  let resolveProfile;
  let requests = 0;
  const store = createAuthStore(fixture({
    subscribe: (callback) => { listener = callback; return () => {}; },
    getProfile: () => { requests++; return new Promise((resolve) => { resolveProfile = resolve; }); },
  }));
  const cleanup = store.getState().initialize();
  await flush();
  const login = store.getState().signIn('test@example.invalid', 'password');
  await flush();
  listener('SIGNED_IN', session('a'));
  assert.equal(requests, 1);
  resolveProfile(profile('a'));
  await login;
  await flush();
  assert.equal(store.getState().user?.id, 'a');
  cleanup();
});

test('recovery session opens recovery state and failed logout preserves it', async () => {
  let listener;
  const store = createAuthStore(fixture({
    subscribe: (callback) => { listener = callback; return () => {}; },
    signOut: async () => { throw new Error('Logout failed'); },
  }));
  const cleanup = store.getState().initialize();
  await flush();
  listener('PASSWORD_RECOVERY', session('a'));
  await flush();
  assert.equal(store.getState().passwordRecovery, true);
  assert.equal(store.getState().user, null);
  assert.equal((await store.getState().completePasswordRecovery()).error, 'Logout failed');
  assert.equal(store.getState().session?.user.id, 'a');
  assert.equal(store.getState().passwordRecovery, true);
  cleanup();
});

test('signup metadata excludes role and preserves confirmation requirement', async () => {
  let sent;
  const client = { auth: { signUp: async (input) => {
    sent = input;
    return { data: { session: null }, error: null };
  } } };
  const service = createAuthService(client);
  const result = await service.signUp({
    email: 'test@example.invalid', password: 'test-password', username: 'test', full_name: 'Test',
    ...{ role: 'admin' },
  });
  assert.equal(result.requiresEmailConfirmation, true);
  assert.equal(Object.hasOwn(sent.options.data, 'role'), false);
});

test('SDK subscription defers handlers and cancels pending work on cleanup', async () => {
  let callback;
  let unsubscribed = 0;
  const client = { auth: { onAuthStateChange: (listener) => {
    callback = listener;
    return { data: { subscription: { unsubscribe: () => { unsubscribed++; } } } };
  } } };
  let received = 0;
  const stop = createAuthService(client).subscribe(() => { received++; });
  callback('SIGNED_IN', session('a'));
  assert.equal(received, 0);
  await flush();
  assert.equal(received, 1);
  callback('SIGNED_OUT', null);
  stop();
  await flush();
  assert.equal(received, 1);
  assert.equal(unsubscribed, 1);
});

test('oversized account inputs are rejected before invoking Supabase Auth', async () => {
  let calls = 0;
  const service = createAuthService({ auth: new Proxy({}, { get: () => async () => { calls++; throw new Error('Unexpected SDK call'); } }) });
  await assert.rejects(service.signIn('x'.repeat(255), 'password'), /maksimal/);
  await assert.rejects(service.signIn('user@example.invalid', 'x'.repeat(129)), /maksimal/);
  await assert.rejects(service.signUp({ email: 'user@example.invalid', password: 'password', username: 'user', full_name: 'x'.repeat(101) }), /maksimal/);
  await assert.rejects(service.updatePassword('x'.repeat(129)), /maksimal/);
  assert.equal(calls, 0);
});

test('duplicate auth actions are blocked while logout remains available during login', async () => {
  let finish;
  let calls = 0;
  const store = createAuthStore(fixture({ signIn: async () => { calls++; return new Promise((resolve) => { finish = resolve; }); } }));
  const login = store.getState().signIn('user@example.invalid', 'password');
  assert.match((await store.getState().signIn('user@example.invalid', 'password')).error, /sedang diproses/);
  assert.equal(calls, 1);
  assert.equal((await store.getState().signOut()).error, null);
  assert.equal(store.getState().loading, true);
  finish(session('a'));
  await login;
  assert.equal(store.getState().loading, false);
});
