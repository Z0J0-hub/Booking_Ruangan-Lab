export function hardeningRules(document) {
  const service = document.services.frontend;
  return {
    EXPECTED_SERVICES_ONLY: Object.keys(document.services).length === 1,
    NON_ROOT: service.user === '101:101',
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
    NO_RUNTIME_SECRETS_IN_FRONTEND: !service.environment && !service.env_file &&
      !service.secrets && !service.configs,
    RESOURCE_LIMITS: Number.isInteger(service.pids_limit) && service.pids_limit > 0 &&
      service.pids_limit <= 256 && service.mem_limit === '128m' &&
      typeof service.cpus === 'number' && service.cpus > 0 && service.cpus <= 1,
    BOUNDED_LOGS: service.logging?.driver === 'json-file' &&
      service.logging.options?.['max-size'] === '10m' && service.logging.options?.['max-file'] === '3',
  };
}
