import { isIP } from 'node:net';
import { gateEntrypoint, backendEntrypoint, backendCommand, loadPolicy, sha256, validatePolicy } from '../network-contract.mjs';
import { validateEndpointPins, assertBackendPins } from '../backend-endpoints.mjs';

export const toolsTag = 'reservasi-network-policy-tools:local';
export const tokenCommand = 'printf "%s:%s:%s" "$(cat /proc/sys/kernel/random/boot_id)" "$(awk \'{print $22}\' /proc/1/stat)" "$(readlink /proc/1/ns/net)"';

function ipv4(value) {
  if (isIP(value) !== 4 || value.startsWith('127.') || value === '0.0.0.0') throw new Error('INVALID_POLICY_ENDPOINT');
  return value;
}

export const backendTokenCommand = "import { bootToken } from './src/start-policy.mjs'; process.stdout.write(await bootToken());";
const backendWaitingCommand = "import { readFile } from 'node:fs/promises'; import { bootToken } from './src/start-policy.mjs'; let started; try { started = await readFile('/tmp/network-policy.started','utf8'); } catch {} process.stdout.write(started === await bootToken() ? 'RUNNING' : 'WAITING');";
export const backendMarkerCommand = "import { writeFile } from 'node:fs/promises'; let value=''; for await (const chunk of process.stdin) value+=chunk; await writeFile('/tmp/network-policy.ready',value);";

function compileBackendRules({ backendIP, gatewayBackendIP, backendBridgeIP, backendEndpoints }) {
  const backend = ipv4(backendIP); const gateway = ipv4(gatewayBackendIP); const bridge = ipv4(backendBridgeIP);
  const pins = validateEndpointPins(backendEndpoints);
  return `add table inet reservasi_policy
flush table inet reservasi_policy
table inet reservasi_policy {
  chain dns_guard {
    type filter hook output priority -150; policy accept;
    ip daddr 127.0.0.11 counter drop
    meta l4proto { tcp, udp } th dport 53 counter drop
  }
  chain input {
    type filter hook input priority 0; policy drop;
    ct state invalid counter drop
    ct state established,related accept
    iifname "lo" ip daddr 127.0.0.1 tcp dport 3000 accept
    ip saddr { ${gateway}, ${bridge} } ip daddr ${backend} tcp dport 3000 ct state new accept
    counter drop
  }
  chain output {
    type filter hook output priority 0; policy drop;
    ct state invalid counter drop
    ct state established,related accept
    oifname "lo" ip daddr 127.0.0.1 tcp dport 3000 accept
    ${pins.map(pin => `ip daddr ${pin.address} tcp dport ${pin.port} ct state new accept`).join('\n    ')}
    counter drop
  }
  chain forward {
    type filter hook forward priority 0; policy drop;
  }
}
`;
}

export function compileRules({ role, frontendIP, gatewayIP, edgeIP, backendIP, ...backendOptions }, policy = loadPolicy()) {
  validatePolicy(policy);
  if (role === 'backend') return compileBackendRules({ backendIP, ...backendOptions });
  if (!['gateway', 'frontend'].includes(role)) throw new Error('INVALID_POLICY_ROLE');
  const frontend = ipv4(frontendIP); const gateway = ipv4(gatewayIP); const edge = ipv4(edgeIP);
  const backend = backendIP ? ipv4(backendIP) : null;
  const port = policy.gateway.ingress.port;
  if (port !== 8080 || policy.defaultAction !== 'deny' || policy.runtimeDns !== 'disabled') throw new Error('UNSAFE_POLICY_RENDER');
  return `add table inet reservasi_policy
flush table inet reservasi_policy
table inet reservasi_policy {
  chain dns_guard {
    type filter hook output priority -150; policy accept;
    ip daddr 127.0.0.11 counter drop
    meta l4proto { tcp, udp } th dport 53 counter drop
  }
  chain input {
    type filter hook input priority 0; policy drop;
    ct state invalid counter drop
    ct state established,related accept
    iifname "lo" ip daddr 127.0.0.1 tcp dport 8080 accept
    ${role === 'gateway' ? `ip daddr ${edge} tcp dport ${port} ct state new accept` : `ip saddr ${gateway} ip daddr ${frontend} tcp dport ${port} ct state new accept`}
    counter drop
  }
  chain output {
    type filter hook output priority 0; policy drop;
    ct state invalid counter drop
    ct state established,related accept
    oifname "lo" ip daddr 127.0.0.1 tcp dport 8080 accept
    ${role === 'gateway' ? `ip daddr ${frontend} tcp dport ${port} ct state new accept` : '# frontend may only reply to established connections'}
    ${role === 'gateway' && backend ? `ip daddr ${backend} tcp dport 3000 ct state new accept` : '# no additional API egress'}
    counter drop
  }
  chain forward {
    type filter hook forward priority 0; policy drop;
  }
}
`;
}

export function helper(run, toolsImage, container, args, input) {
  if (!/^sha256:[a-f0-9]{64}$/.test(toolsImage) || !/^[a-f0-9]{64}$/.test(container)) throw new Error('INVALID_NAMESPACE_HELPER_TARGET');
  return run(['run', '--rm', '-i', '--network', `container:${container}`, '--user', '0:0', '--read-only',
    '--cap-drop', 'ALL', '--cap-add', 'NET_ADMIN', '--security-opt', 'no-new-privileges:true',
    '--pids-limit', '32', '--memory', '64m', '--cpus', '0.25', toolsImage, ...args], input);
}

export function inspectPair(run, frontendID, gatewayID, backendID) {
  const [frontend, gateway] = [frontendID, gatewayID].map(id => JSON.parse(run(['container', 'inspect', id]))[0]);
  for (const container of [frontend, gateway]) {
    if (!container.State.Running || container.Config.User !== '101:101' ||
      JSON.stringify(container.Config.Entrypoint) !== JSON.stringify(gateEntrypoint) ||
      !container.HostConfig.ReadonlyRootfs || !container.HostConfig.CapDrop?.includes('ALL') ||
      container.HostConfig.CapAdd?.length || container.HostConfig.Privileged ||
      !container.HostConfig.SecurityOpt?.includes('no-new-privileges:true') ||
      container.HostConfig.NetworkMode === 'host' || container.Mounts.some(mount => mount.Type !== 'tmpfs')) {
      throw new Error('UNSAFE_NETWORK_POLICY_CONTAINER');
    }
  }
  if (frontend.Image !== gateway.Image) throw new Error('NETWORK_POLICY_IMAGE_MISMATCH');
  const fNetworks = Object.values(frontend.NetworkSettings.Networks);
  const gNetworks = Object.values(gateway.NetworkSettings.Networks);
  const backend = backendID ? JSON.parse(run(['container', 'inspect', backendID]))[0] : null;
  const bNetworks = backend ? Object.values(backend.NetworkSettings.Networks) : [];
  if (backend && (!backend.State.Running || backend.Config.User !== '65532:65532' ||
    JSON.stringify(backend.Config.Entrypoint) !== JSON.stringify(backendEntrypoint) ||
    JSON.stringify(backend.Config.Cmd) !== JSON.stringify(backendCommand) ||
    !backend.HostConfig.ReadonlyRootfs || !backend.HostConfig.CapDrop?.includes('ALL') ||
    backend.HostConfig.CapAdd?.length || backend.HostConfig.Privileged ||
    !backend.HostConfig.SecurityOpt?.includes('no-new-privileges:true') || bNetworks.length !== 1 ||
    backend.Mounts.some(mount => mount.Type !== 'tmpfs'))) throw new Error('UNSAFE_BACKEND_CONTAINER');
  if (fNetworks.length !== 1 || gNetworks.length !== (backend ? 3 : 2)) throw new Error('NETWORK_POLICY_TOPOLOGY_MISMATCH');
  const internal = gNetworks.find(network => network.NetworkID === fNetworks[0].NetworkID);
  const api = backend ? gNetworks.find(network => network.NetworkID === bNetworks[0].NetworkID) : null;
  const edge = gNetworks.find(network => network.NetworkID !== fNetworks[0].NetworkID && network !== api);
  if (backend && (!api || api === internal)) throw new Error('NETWORK_POLICY_TOPOLOGY_MISMATCH');
  if (!internal || !edge) throw new Error('NETWORK_POLICY_TOPOLOGY_MISMATCH');
  const endpoints = { frontendIP: ipv4(fNetworks[0].IPAddress), gatewayIP: ipv4(internal.IPAddress), edgeIP: ipv4(edge.IPAddress) };
  if (backend) Object.assign(endpoints, { backendIP: ipv4(bNetworks[0].IPAddress),
    gatewayBackendIP: ipv4(api.IPAddress), backendBridgeIP: ipv4(bNetworks[0].Gateway) });
  return { frontend, gateway, backend, endpoints };
}

export function activatePair({ run, frontend: frontendID, gateway: gatewayID, backend: backendID, backendEndpoints, policy = loadPolicy(), toolsImage }) {
  const tools = toolsImage || JSON.parse(run(['image', 'inspect', toolsTag]))[0].Id;
  const { frontend, gateway, backend, endpoints } = inspectPair(run, frontendID, gatewayID, backendID);
  const report = { policySha256: sha256(JSON.stringify(policy)), imageID: frontend.Image, toolsImageID: tools, endpoints, rules: {} };
  try {
    if (backend) {
      assertBackendPins(backend, backendEndpoints);
      Object.assign(report, { backend: backendID, backendImageID: backend.Image, backendEndpoints });
    }
    for (const [role, target] of [['frontend', frontend], ['gateway', gateway], ...(backend ? [['backend', backend]] : [])]) {
      // Never replace a policy underneath a running web server. Recreate for changes.
      const waiting = role === 'backend' ? ['exec', target.Id, '/nodejs/bin/node', '--input-type=module', '-e', backendWaitingCommand] :
        ['exec', target.Id, 'sh', '-c', 'if pidof nginx >/dev/null; then echo RUNNING; else echo WAITING; fi'];
      if (run(waiting) !== 'WAITING') {
        throw new Error('NETWORK_POLICY_RECREATE_REQUIRED');
      }
      const script = compileRules({ role, ...endpoints, backendEndpoints }, policy);
      helper(run, tools, target.Id, ['--check', '-f', '-'], script);
      helper(run, tools, target.Id, ['-f', '-'], script);
      const active = helper(run, tools, target.Id, ['--stateless', 'list', 'table', 'inet', 'reservasi_policy']);
      report.rules[role] = { scriptSha256: sha256(script), activeRulesSha256: sha256(active), active };
    }
    run(['exec', '-i', gateway.Id, 'sh', '-c', 'cat > /tmp/network-policy-upstream.conf'],
      `upstream policy_frontend { server ${endpoints.frontendIP}:8080; keepalive 8; }\n` +
      `upstream policy_backend { server ${endpoints.backendIP || '127.0.0.1'}:${backend ? 3000 : 1}; keepalive 8; }\n`);
    if (backend) {
      const token = run(['exec', backend.Id, '/nodejs/bin/node', '--input-type=module', '-e', backendTokenCommand]);
      run(['exec', '-i', backend.Id, '/nodejs/bin/node', '--input-type=module', '-e', backendMarkerCommand], token);
    }
    for (const target of [frontend, gateway]) {
      const token = run(['exec', target.Id, 'sh', '-c', tokenCommand]);
      run(['exec', '-i', target.Id, 'sh', '-c', 'cat > /tmp/network-policy.ready'], token);
    }
    return report;
  } catch (error) {
    const stopFailures = [];
    for (const id of [gatewayID, frontendID, ...(backendID ? [backendID] : [])]) {
      try { run(['stop', '--time', '1', id]); }
      catch { stopFailures.push(id); }
    }
    if (stopFailures.length) error.stopFailures = stopFailures.length;
    throw error;
  }
}
