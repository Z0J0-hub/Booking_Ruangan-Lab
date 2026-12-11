export function networkRules(document) {
  const service = document.services.frontend;
  const network = document.networks?.frontend;
  return {
    LOOPBACK_ONLY: Array.isArray(service.ports) && service.ports.length === 1 &&
      /^127\.0\.0\.1:\d+:8080$/.test(service.ports[0]),
    ISOLATED_NETWORK: Array.isArray(service.networks) && service.networks.length === 1 &&
      service.networks[0] === 'frontend' && network?.internal === true &&
      !network.external && !network.driver_opts && !network.enable_ipv6 &&
      (!network.driver || network.driver === 'bridge') &&
      Object.keys(document.networks).length === 1,
    NO_NETWORK_OVERRIDES: !service.network_mode && !service.links &&
      !service.external_links && !service.extra_hosts && !service.dns &&
      !service.dns_search && !service.mac_address,
  };
}
