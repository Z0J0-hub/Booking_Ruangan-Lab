const same = (actual, expected) => JSON.stringify(actual) === JSON.stringify(expected);
export const gatewayCommand = ['nginx', '-c', '/etc/nginx/nginx-gateway.conf', '-g', 'daemon off;'];
export const deployments = [
  { file: 'devsecops/infra/compose/docker-compose.yml', project: 'library-booking-local', port: 8081 },
  { file: 'devsecops/infra/compose/docker-compose.staging.yml', project: 'library-booking-staging', port: 8082 },
  { file: 'devsecops/infra/compose/docker-compose.prod.yml', project: 'library-booking-prod', port: 8083 },
];

function bridge(network, internal) {
  return !!network && network.driver === 'bridge' && network.internal === internal &&
    Object.keys(network).every(key => ['driver', 'internal'].includes(key));
}

export function networkRules(document) {
  const frontend = document.services?.frontend || {};
  const gateway = document.services?.gateway || {};
  const backend = document.services?.backend;
  const services = Object.values(document.services || {});
  const expectedNetworks = backend ? ['backend', 'edge', 'frontend'] : ['edge', 'frontend'];
  return {
    LOOPBACK_ONLY: !frontend.ports && Array.isArray(gateway.ports) && gateway.ports.length === 1 &&
      /^127\.0\.0\.1:\d+:8080$/.test(gateway.ports[0]) &&
      (!backend || (document.name === 'library-booking-local' ? same(backend.ports, ['127.0.0.1:3001:3000']) : !backend.ports)),
    ISOLATED_NETWORK: same(frontend.networks, ['frontend']) && same(gateway.networks, backend ? ['edge', 'frontend', 'backend'] : ['edge', 'frontend']) &&
      same(Object.keys(document.networks || {}).sort(), expectedNetworks) &&
      bridge(document.networks.frontend, true) && bridge(document.networks.edge, false) &&
      (!backend || (same(backend.networks, ['backend']) && bridge(document.networks.backend, false))),
    NO_NETWORK_OVERRIDES: services.every(service => service && !service.network_mode && !service.links &&
      !service.external_links && !service.extra_hosts && !service.dns && !service.dns_search &&
      !service.dns_opt && !service.mac_address && !service.container_name && !service.extends &&
      !service.provider && !service.post_start && !service.pre_stop),
    TRUSTED_GATEWAY: same(gateway.command, gatewayCommand) && !gateway.entrypoint &&
      !frontend.command && !frontend.entrypoint && frontend.image === gateway.image &&
      same(gateway.depends_on, { frontend: { condition: 'service_healthy' } }),
    NO_SHARED_RESOURCES: !document.include && !document.volumes && !document.secrets && !document.configs &&
      services.every(service => !service.profiles),
  };
}

export function deploymentRules(documents) {
  return Object.fromEntries(deployments.map(({ file, project, port }) => {
    const document = documents[file];
    return [`ENVIRONMENT_${project.split('-').at(-1).toUpperCase()}`, !!document &&
      document.name === project && same(document.services?.gateway?.ports, [`127.0.0.1:${port}:8080`])];
  }));
}
