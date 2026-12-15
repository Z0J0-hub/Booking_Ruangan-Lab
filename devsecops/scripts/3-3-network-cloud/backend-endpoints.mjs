import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { isDeepStrictEqual } from 'node:util';

// Runtime never resolves DNS. The trusted host resolves the configured names
// once, before creation, and Docker writes these pins into /etc/hosts.
export function configuredEndpoints(env) {
  try {
    const auth = new URL(env.SUPABASE_URL);
    const database = new URL(env.DATABASE_URL);
    if (auth.protocol !== 'https:' || auth.username || auth.password || auth.search || auth.hash ||
      auth.pathname !== '/' || (auth.port && auth.port !== '443') ||
      !/^[a-z0-9-]+\.supabase\.co$/.test(auth.hostname)) throw new Error();
    const poolerSuffix = '.pooler.supabase.com';
    const pooler = database.hostname.endsWith(poolerSuffix) &&
      database.hostname.slice(0, -poolerSuffix.length).split('.').every(label => /^[a-z0-9-]+$/.test(label));
    const direct = /^db\.[a-z0-9-]+\.supabase\.co$/.test(database.hostname);
    const port = Number(database.port || 5432);
    if (!['postgres:', 'postgresql:'].includes(database.protocol) || (!pooler && !direct) ||
      ![5432, 6543].includes(port) || (direct && port !== 5432)) throw new Error();
    return [{ service: 'auth', hostname: auth.hostname, port: 443 },
      { service: 'database', hostname: database.hostname, port }];
  } catch { throw new Error('INVALID_BACKEND_ENDPOINT_CONFIGURATION'); }
}

export function publicIPv4(address) {
  if (isIP(address) !== 4) return false;
  const [a, b, c] = address.split('.').map(Number);
  return !(a === 0 || a === 10 || a === 127 || a >= 224 ||
    (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) ||
    (a === 192 && b === 0 && [0, 2].includes(c)) || (a === 192 && b === 88 && c === 99) ||
    (a === 198 && [18, 19].includes(b)) || (a === 198 && b === 51 && c === 100) ||
    (a === 203 && b === 0 && c === 113));
}

export function validateEndpointPins(pins, env) {
  if (!Array.isArray(pins) || pins.length !== 2) throw new Error('INVALID_BACKEND_ENDPOINT_PINS');
  const expected = env ? configuredEndpoints(env) : configuredEndpoints({
    SUPABASE_URL: `https://${pins[0]?.hostname}/`,
    DATABASE_URL: `postgresql://${pins[1]?.hostname}:${pins[1]?.port}/database`,
  });
  for (const [index, pin] of pins.entries()) {
    const { address, ...endpoint } = pin;
    if (!publicIPv4(address) || !isDeepStrictEqual(endpoint, expected[index])) {
      throw new Error('INVALID_BACKEND_ENDPOINT_PINS');
    }
  }
  return pins;
}

export async function resolveBackendEndpoints(env, resolve = lookup) {
  const pins = [];
  for (const endpoint of configuredEndpoints(env)) {
    let records;
    try { records = await resolve(endpoint.hostname, { all: true, family: 4 }); }
    catch { throw new Error('BACKEND_ENDPOINT_DNS_UNAVAILABLE'); }
    if (!Array.isArray(records) || !records.length || records.length > 16 ||
      records.some(record => record.family !== 4 || !publicIPv4(record.address))) {
      throw new Error('BACKEND_ENDPOINT_DNS_UNSAFE');
    }
    // One address per hostname avoids Compose merging duplicate host entries.
    pins.push({ ...endpoint, address: [...new Set(records.map(record => record.address))].sort()[0] });
  }
  return validateEndpointPins(pins, env);
}

export function pinnedHosts(pins) {
  return validateEndpointPins(pins).map(pin => `${pin.hostname}:${pin.address}`);
}

export function endpointOverride(pins) {
  return { services: { backend: { extra_hosts: pinnedHosts(pins) } } };
}

export function assertBackendPins(container, pins) {
  const env = Object.fromEntries((container.Config.Env || []).map(value => {
    const equal = value.indexOf('='); return [value.slice(0, equal), value.slice(equal + 1)];
  }));
  validateEndpointPins(pins, env);
  if (!isDeepStrictEqual([...(container.HostConfig.ExtraHosts || [])].sort(), pinnedHosts(pins).sort())) {
    throw new Error('BACKEND_HOST_PINS_MISMATCH');
  }
}
