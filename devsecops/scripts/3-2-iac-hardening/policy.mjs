const same = (actual, expected) => JSON.stringify(actual) === JSON.stringify(expected);

function serviceRules(service, { user = '101:101', memory = '128m' } = {}) {
  return {
    NON_ROOT: service.user === user,
    READ_ONLY: service.read_only === true,
    DROP_CAPABILITIES: Array.isArray(service.cap_drop) && service.cap_drop.includes('ALL'),
    NO_PRIVILEGE_ESCALATION: Array.isArray(service.security_opt) &&
      service.security_opt.includes('no-new-privileges:true') &&
      service.security_opt.every(option => option === 'no-new-privileges:true'),
    NO_HOST_PRIVILEGES: !service.privileged && !service.pid && !service.ipc &&
      !service.network_mode && !service.cap_add?.length && !service.devices?.length &&
      !service.device_cgroup_rules?.length && !service.use_api_socket && !service.userns_mode,
    NO_HOST_MOUNTS: !service.volumes?.length && !service.volumes_from?.length,
    BOUNDED_TEMP_STORAGE: Array.isArray(service.tmpfs) && service.tmpfs.length === 1 &&
      service.tmpfs[0] === '/tmp:rw,noexec,nosuid,size=32m,mode=1777',
    RESOURCE_LIMITS: Number.isInteger(service.pids_limit) && service.pids_limit > 0 &&
      service.pids_limit <= 256 && service.mem_limit === memory &&
      typeof service.cpus === 'number' && service.cpus > 0 && service.cpus <= 1,
    BOUNDED_LOGS: service.logging?.driver === 'json-file' &&
      service.logging.options?.['max-size'] === '10m' && service.logging.options?.['max-file'] === '3',
  };
}

export function hardeningRules(document) {
  const services = document.services || {};
  const results = ['frontend', 'gateway'].map(name => serviceRules(services[name] || {}));
  const backend = services.backend;
  if (backend) results.push(serviceRules(backend, { user: '65532:65532', memory: '256m' }));
  const local = document.name === 'library-booking-local';
  const releasePort = { 'library-booking-staging': 8082, 'library-booking-prod': 8083 }[document.name];
  const expected = local && !backend ? ['frontend', 'gateway'] : ['backend', 'frontend', 'gateway'];
  const backendEnvironment = backend?.environment || {};
  return {
    EXPECTED_SERVICES_ONLY: same(Object.keys(services).sort(), expected),
    FRONTEND_BUILD_CONTEXT: !services.frontend?.build || (services.frontend.build.context === '../../..' &&
      services.frontend.build.dockerfile === 'apps/frontend/Dockerfile'),
    ...Object.fromEntries(Object.keys(results[0]).map(rule => [rule, results.every(result => result[rule])])),
    NO_RUNTIME_SECRETS_IN_FRONTEND: ['frontend', 'gateway'].every(name => {
      const service = services[name] || {};
      return !service.environment && !service.env_file && !service.secrets && !service.configs;
    }),
    LOCAL_BACKEND: !backend || ((local
      ? backend.image === 'reservasi-backend:local' && same(backend.build, { context: '../../../apps/backend', dockerfile: 'Dockerfile.distroless' })
      : releasePort && backend.image === 'reservasi-backend:${RELEASE_TAG:?Use an immutable scanned release tag}' && !backend.build) &&
      !backend.profiles && !backend.command && !backend.entrypoint && !backend.depends_on),
    BACKEND_RUNTIME_ENVIRONMENT: !backend || (!backend.env_file && !backend.secrets && !backend.configs &&
      same(Object.keys(backendEnvironment).sort(), ['CORS_ORIGIN', 'DATABASE_URL', 'NODE_ENV', 'PORT', 'SUPABASE_ANON_KEY', 'SUPABASE_URL']) &&
      backendEnvironment.NODE_ENV === 'production' && backendEnvironment.PORT === '3000' &&
      ['DATABASE_URL', 'SUPABASE_URL', 'SUPABASE_ANON_KEY'].every(key => backendEnvironment[key] === '${' + key + ':-}') &&
      backendEnvironment.CORS_ORIGIN === (local ? 'http://localhost:8081,http://127.0.0.1:8081,http://localhost:5173' :
        `http://localhost:${releasePort},http://127.0.0.1:${releasePort}`)),
  };
}
