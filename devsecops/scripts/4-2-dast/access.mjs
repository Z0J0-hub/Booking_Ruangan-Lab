import { mkdirSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const staging = 'http://127.0.0.1:8082';
function isUuid(value) {
  if (typeof value !== 'string' || value.length !== 36) return false;
  const parts = value.split('-');
  const lengths = [8, 4, 4, 4, 12];
  return parts.length === lengths.length &&
    parts.every((part, index) => part.length === lengths[index] && /^[0-9a-f]+$/i.test(part));
}

export async function verifyBookingAccess({ url, key, accounts, request = fetch }) {
  const prefix = 'https://';
  const suffix = '.supabase.co';
  const project = typeof url === 'string' && url.startsWith(prefix) && url.endsWith(suffix)
    ? url.slice(prefix.length, -suffix.length) : '';
  if (!/^[a-z0-9]+$/.test(project) || !key || !Array.isArray(accounts) || accounts.length !== 2 ||
      accounts.some(account => !account.email || !account.password || !isUuid(account.bookingId)) ||
      accounts[0].bookingId === accounts[1].bookingId) throw new Error('INVALID_STAGING_FIXTURES');

  const send = (target, options) => request(target, { ...options, redirect: 'error', signal: AbortSignal.timeout(10000) });
  const anonymous = await send(`${staging}/api/bookings`);
  if (anonymous.status !== 401) return 'ANONYMOUS_ACCESS_NOT_REJECTED';
  const sessions = [];
  for (const { email, password } of accounts) {
    const response = await send(`${url}/auth/v1/token?grant_type=password`, {
      method: 'POST', headers: { apikey: key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });
    if (!response.ok) throw new Error('STAGING_LOGIN_FAILED');
    const { access_token: token, user } = await response.json();
    if (typeof token !== 'string' || !token || !isUuid(user?.id)) throw new Error('INVALID_STAGING_SESSION');
    sessions.push({ token, userId: user.id });
  }
  if (sessions[0].userId === sessions[1].userId) throw new Error('STAGING_ACCOUNTS_MUST_DIFFER');

  for (const [index, { token, userId }] of sessions.entries()) {
    const response = await send(`${staging}/api/bookings`, { headers: { Authorization: `Bearer ${token}` } });
    if (!response.ok) throw new Error('STAGING_BOOKING_LIST_FAILED');
    const bookings = await response.json();
    if (!Array.isArray(bookings)) throw new Error('INVALID_STAGING_BOOKING_LIST');
    if (bookings.some(booking => booking.user_id !== userId)) return 'CROSS_ACCOUNT_BOOKING_VISIBLE';
    if (!bookings.some(booking => booking.id === accounts[index].bookingId)) throw new Error('STAGING_OWN_BOOKING_MISSING');
  }
  return null;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const report = { status: 'error', exitCode: 2, check: 'staging booking read authorization' };
  try {
    const reason = await verifyBookingAccess({ url: process.env.SUPABASE_URL, key: process.env.SUPABASE_ANON_KEY,
      accounts: JSON.parse(process.env.DAST_STAGING_ACCOUNTS || 'null') });
    Object.assign(report, { status: reason ? 'blocked' : 'passed', exitCode: reason ? 1 : 0, reason });
  } catch {
    report.reason = 'STAGING_ACCESS_CHECK_INCOMPLETE';
  }
  mkdirSync('reports/dast-release', { recursive: true });
  writeFileSync('reports/dast-release/access.json', JSON.stringify(report, null, 2) + '\n');
  console.log(`Staging access check: ${report.status}${report.reason ? ` (${report.reason})` : ''}.`);
  process.exitCode = report.exitCode;
}
