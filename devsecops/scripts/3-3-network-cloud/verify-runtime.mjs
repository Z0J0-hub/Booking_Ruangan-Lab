import { randomUUID } from 'node:crypto';
import { isIP } from 'node:net';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { gatewayCommand } from './policy.mjs';
import { inspectSegmentation } from './segmentation.mjs';
import { activatePair, helper, compileRules } from './firewall/namespace.mjs';
import { dockerRunner } from './firewall/docker.mjs';
export { dockerRunner } from './firewall/docker.mjs';

const root = fileURLToPath(new URL('../../..', import.meta.url));
const runtimeFlags = ['--user', '101:101', '--read-only', '--cap-drop', 'ALL', '--security-opt', 'no-new-privileges:true',
  '--pids-limit', '100', '--memory', '128m', '--cpus', '0.5', '--tmpfs', '/tmp:rw,noexec,nosuid,size=32m,mode=1777'];

function tcp(run, source, target) {
  const output = run(['exec', source, 'sh', '-c', 'command -v nc >/dev/null && command -v timeout >/dev/null || exit 71; if timeout 4 nc -z -w 2 "$1" 8080 >/dev/null 2>&1; then printf OPEN; else printf BLOCKED; fi', '--', target]);
  if (!['OPEN', 'BLOCKED'].includes(output)) throw new Error('TCP_PROBE_INVALID');
  return output === 'OPEN';
}

function healthy(run, container) {
  return run(['exec', container, 'wget', '-qO-', '-T', '4', 'http://127.0.0.1:8080/health']) === 'healthy';
}

async function hostHealthy(port) {
  for (let attempt = 0; attempt < 15; attempt++) {
    const ready = await fetch(`http://127.0.0.1:${port}/health`, { signal: AbortSignal.timeout(3000) })
      .then(async response => response.ok && (await response.text()).trim() === 'healthy')
      .catch(() => false);
    if (ready) return true;
    await new Promise(resolve => setTimeout(resolve, 300));
  }
  return false;
}

export async function verifySegmentation({ image, run = dockerRunner(), log = console.log } = {}) {
  const results = [];
  const containers = [];
  const networks = [];
  const policies = [];
  const token = `seg-${randomUUID().replaceAll('-', '')}`;
  let code;
  const check = (name, passed) => {
    results.push({ name, passed: !!passed });
    log(`${passed ? 'PASS' : 'FAIL'} ${name}`);
    if (!passed) throw new Error('SEGMENTATION_FAILED');
  };
  const inspect = id => JSON.parse(run(['container', 'inspect', id]))[0];
  const network = (name, internal) => {
    const id = run(['network', 'create', '--driver', 'bridge', '--label', `app.segmentation=${token}`, ...(internal ? ['--internal'] : []), `${token}-${name}`]);
    networks.push(id);
    check(`${name}: network ${internal ? 'internal' : 'edge'} aktif`, JSON.parse(run(['network', 'inspect', id]))[0].Internal === internal);
    return id;
  };
  const create = (name, net, args = [], command = []) => {
    const id = run(['create', '--name', `${token}-${name}`, '--label', `app.segmentation=${token}`, ...runtimeFlags,
      '--network', net, ...args, image, ...command]);
    containers.push(id);
    return id;
  };
  try {
    check('Docker Linux tersedia', run(['info', '--format', '{{.OSType}}']) === 'linux');
    const identity = JSON.parse(run(['image', 'inspect', image]))[0];
    image = identity.Id;
    check('Image runtime dipin ke ID dan berjalan non-root', /^sha256:[a-f0-9]{64}$/.test(image) && identity.Config.User === '101:101');
    const zones = [];
    for (const name of ['local', 'staging', 'prod']) {
      const backend = network(`${name}-frontend`, true);
      const edge = network(`${name}-edge`, false);
      const frontend = create(`${name}-frontend`, backend, ['--network-alias', 'frontend']);
      run(['start', frontend]);
      const gateway = create(`${name}-gateway`, edge, ['--publish', '127.0.0.1::8080'], gatewayCommand);
      run(['network', 'connect', backend, gateway]);
      run(['start', gateway]);
      const hosts = await Promise.resolve().then(() => run(['exec', gateway, 'getent', 'hosts', 'host.docker.internal']))
        .catch(() => '');
      const hostIPs = [...new Set(hosts.split(/\s+/).filter(value => isIP(value)))];
      const frontBefore = inspect(frontend);
      const frontendIP = Object.values(frontBefore.NetworkSettings.Networks)[0].IPAddress;
      run(['exec', '-d', frontend, 'sh', '-c', 'while :; do nc -l -p 9090 >/dev/null; done']);
      check(`${name}: alternate frontend port is reachable before policy`, run(['exec', gateway, 'nc', '-z', '-w', '2', frontendIP, '9090']) === '');
      const policy = activatePair({ run, frontend, gateway });
      policies.push({ environment: name, ...policy });
      check(`${name}: namespace policies installed before Nginx`, true);
      const front = inspect(frontend);
      const gate = inspect(gateway);
      const frontNetwork = Object.values(front.NetworkSettings.Networks)[0];
      const edgeAddress = Object.values(gate.NetworkSettings.Networks).find(item => item.NetworkID === edge)?.IPAddress;
      check(`${name}: frontend hanya di network internal tanpa port host`, Object.keys(front.NetworkSettings.Networks).length === 1 &&
        frontNetwork.NetworkID === backend && Object.keys(front.HostConfig.PortBindings || {}).length === 0);
      check(`${name}: gateway menghubungkan dua zona yang ditentukan`, Object.keys(gate.NetworkSettings.Networks).length === 2 &&
        [backend, edge].every(id => Object.values(gate.NetworkSettings.Networks).some(item => item.NetworkID === id)));
      const ports = gate.NetworkSettings.Ports['8080/tcp'] || [];
      check(`${name}: hanya gateway dipublikasikan pada loopback`, ports.length === 1 && ports[0].HostIp === '127.0.0.1');
      const port = ports[0].HostPort;
      check(`${name}: host mengakses health melalui gateway`, await hostHealthy(port));
      check(`${name}: frontend sehat sebagai kontrol positif`, healthy(run, frontend));
      check(`${name}: gateway dapat menjangkau frontend`, tcp(run, gateway, frontNetwork.IPAddress));
      check(`${name}: frontend tidak memiliki default route`, !/^default\s/m.test(run(['exec', frontend, 'ip', '-4', 'route'])));
      check(`${name}: frontend tidak dapat menjangkau alamat network edge`, !tcp(run, frontend, edgeAddress));
      const response = await fetch(`http://127.0.0.1:${port}/`, { signal: AbortSignal.timeout(5000) });
      const html = await response.text();
      const asset = html.match(/<script[^>]+src="(\/assets\/[^"?#]+\.js)"/);
      check(`${name}: halaman aplikasi diteruskan gateway`, response.ok && !!asset && !!response.headers.get('content-security-policy'));
      const javascript = await fetch(`http://127.0.0.1:${port}${asset[1]}`, { signal: AbortSignal.timeout(5000) });
      check(`${name}: asset JavaScript dapat dimuat`, javascript.ok && /javascript/.test(javascript.headers.get('content-type') || ''));
      const write = await fetch(`http://127.0.0.1:${port}/`, { method: 'POST', signal: AbortSignal.timeout(5000) });
      check(`${name}: metode tulis ditolak gateway`, write.status === 405);
      const { verifyPair } = await import('./network-policy.mjs');
      const verified = await verifyPair({ run, frontend, gateway, evidence: policy, port, hostIPs, requireJenkins: false });
      for (const result of verified.checks) check(`${name}: ${result.name}`, result.passed);
      check(`${name}: alternate frontend port denied after policy`, run(['exec', gateway, 'sh', '-c',
        'if nc -z -w 2 "$1" 9090; then printf OPEN; else printf BLOCKED; fi', '--', frontendIP]) === 'BLOCKED');
      check(`${name}: alternate listener remains alive`, /:9090\s/.test(run(['exec', frontend, 'netstat', '-lnt'])));
      const canary = create(`${name}-egress-canary`, edge, ['--entrypoint', 'nginx'], ['-g', 'daemon off;']);
      run(['start', canary]);
      const canaryIP = Object.values(inspect(canary).NetworkSettings.Networks)[0].IPAddress;
      // Same-network positive control proves the denial is not bridge isolation.
      run(['run', '--rm', '--network', edge, '--user', '101:101', '--cap-drop', 'ALL', '--read-only', '--entrypoint', 'nc', image,
        '-z', '-w', '3', canaryIP, '8080']);
      check(`${name}: same-edge egress canary is reachable by unfiltered control`, healthy(run, canary));
      check(`${name}: gateway cannot reach same-edge egress canary`, !tcp(run, gateway, canaryIP));
      helper(run, policy.toolsImageID, gateway, ['-f', '-'],
        `insert rule inet reservasi_policy output ip daddr ${canaryIP} tcp dport 8080 accept\n`);
      check(`${name}: deliberately weakened rule is detected by a successful forbidden connection`, tcp(run, gateway, canaryIP));
      helper(run, policy.toolsImageID, gateway, ['-f', '-'], compileRules({ role: 'gateway', ...policy.endpoints }));
      check(`${name}: original default deny restored`, !tcp(run, gateway, canaryIP));
      check(`${name}: egress canary still healthy`, healthy(run, canary));
      run(['restart', '--time', '1', frontend, gateway]);
      for (const [role, id] of [['frontend', frontend], ['gateway', gateway]]) {
        check(`${name}: ${role} restart cannot reuse stale startup marker`, run(['exec', id, 'sh', '-c',
          'if pidof nginx >/dev/null; then echo RUNNING; else echo WAITING; fi']) === 'WAITING');
      }
      const reapplied = activatePair({ run, frontend, gateway, toolsImage: policy.toolsImageID });
      policies.push({ environment: name, afterRestart: true, ...reapplied });
      const rebound = inspect(gateway).NetworkSettings.Ports['8080/tcp'] || [];
      check(`${name}: restarted gateway remains loopback-only`, rebound.length === 1 && rebound[0].HostIp === '127.0.0.1');
      // Docker may allocate a new ephemeral host port after restart in test fixtures.
      check(`${name}: service recovers only after policy reapplied`, await hostHealthy(rebound[0].HostPort));
      check(`${name}: deny survives controlled restart and reapply`, !tcp(run, gateway, canaryIP));
      zones.push({ name, frontend, gateway, ip: reapplied.endpoints.frontendIP, edgeAddress: reapplied.endpoints.edgeIP,
        port: rebound[0].HostPort, hostIPs, jenkinsVerified: verified.jenkinsVerified });
    }
    for (const source of zones) {
      for (const target of zones.filter(zone => zone !== source)) {
        check(`${source.name} → ${target.name}: akses langsung frontend diblokir`, !tcp(run, source.frontend, target.ip));
        check(`gateway ${source.name} → frontend ${target.name}: diblokir`, !tcp(run, source.gateway, target.ip));
        for (const hostIP of source.hostIPs) {
          check(`${source.name} → ${target.name}: published target remains healthy`, await hostHealthy(target.port));
          for (const [role, container] of [['frontend', source.frontend], ['gateway', source.gateway]]) {
            const value = run(['exec', container, 'sh', '-c',
              'command -v nc >/dev/null && command -v timeout >/dev/null || exit 71; if timeout 4 nc -z -w 2 "$1" "$2"; then echo OPEN; else echo BLOCKED; fi', '--', hostIP, target.port]);
            check(`${role} ${source.name} → host port ${target.name}: denied`, value === 'BLOCKED');
          }
        }
      }
    }
    const managementNetwork = network('management-canary', false);
    const management = create('management-canary', managementNetwork, ['--entrypoint', 'nginx'], ['-g', 'daemon off;']);
    run(['start', management]);
    check('Layanan pembanding zona pengelolaan hidup', healthy(run, management));
    const managementIP = Object.values(inspect(management).NetworkSettings.Networks)[0].IPAddress;
    for (const zone of zones) {
      check(`${zone.name}: frontend tidak menjangkau network canary pengelolaan`, !tcp(run, zone.frontend, managementIP));
      check(`${zone.name}: gateway tidak menjangkau network canary pengelolaan`, !tcp(run, zone.gateway, managementIP));
      check(`${zone.name}: sumber tes tetap hidup dan probe TCP berfungsi`, healthy(run, zone.frontend) &&
        healthy(run, zone.gateway) && tcp(run, zone.gateway, zone.ip));
    }
    check('Layanan pembanding tetap hidup setelah pengujian negatif', healthy(run, management));
  } catch (error) {
    code = error.message === 'SEGMENTATION_FAILED' ? error.message : 'RUNTIME_INFRASTRUCTURE_ERROR';
    log(`ERROR ${code}`);
  } finally {
    let cleaned = true;
    for (const id of containers.reverse()) {
      try { run(['container', 'rm', '--force', id]); } catch { cleaned = false; }
    }
    for (const id of networks.reverse()) {
      try { run(['network', 'rm', id]); } catch { cleaned = false; }
    }
    results.push({ name: 'Resource pengujian sementara dibersihkan', passed: cleaned });
    log(`${cleaned ? 'PASS' : 'FAIL'} Resource pengujian sementara dibersihkan`);
    if (!cleaned) code = 'RUNTIME_CLEANUP_FAILED';
  }
  const exitCode = code ? code === 'SEGMENTATION_FAILED' ? 1 : 2 : 0;
  log(`Segmentation runtime: ${results.filter(result => result.passed).length}/${results.length} pemeriksaan lulus; exit=${exitCode}.`);
  log('Zona pengelolaan diuji dengan layanan pembanding Docker. Firewall Windows dan isolasi akun Jenkins diuji terpisah.');
  return { scope: 'Temporary gateway/frontend pairs only; no backend API or database runtime coverage.', status: exitCode ? 'failed' : 'passed', exitCode, checks: results, policies, ...(code ? { code } : {}) };
}

async function main() {
  const args = process.argv.slice(2);
  const seen = new Set();
  for (let index = 0; index < args.length; index++) {
    const arg = args[index];
    if (!['--build-runtime', '--image'].includes(arg) || seen.has(arg)) throw new Error('INVALID_ARGUMENTS');
    seen.add(arg);
    if (arg === '--image' && (!args[++index] || args[index].startsWith('-'))) throw new Error('IMAGE_REQUIRED');
  }
  const run = dockerRunner();
  if (inspectSegmentation().some(result => !result.passed)) throw new Error('UNSAFE_SEGMENTATION_CONFIGURATION');
  let image = args.includes('--image') ? args[args.indexOf('--image') + 1] : 'reservasi-frontend:local';
  if (!image || image.startsWith('-')) throw new Error('IMAGE_REQUIRED');
  if (args.includes('--build-runtime')) {
    if (args.includes('--image')) throw new Error('BUILD_USES_LOCAL_TAG');
    mkdirSync(path.join(root, '.runtime'), { recursive: true });
    const scratch = mkdtempSync(path.join(root, '.runtime', 'segmentation-build-'));
    try {
      const { stageImageContext } = await import('../3-1-container-image/context.mjs');
      stageImageContext(root, scratch);
      run(['build', '--tag', image, scratch]);
      console.log('Image lokal: asset dist lokal dikemas dengan stage runtime Nginx tepercaya.');
    } finally {
      const relative = path.relative(path.join(root, '.runtime'), scratch);
      if (!relative.startsWith('segmentation-build-') || relative.includes(path.sep)) throw new Error('INVALID_BUILD_DIRECTORY');
      rmSync(scratch, { recursive: true, force: true });
    }
  }
  const result = await verifySegmentation({ image, run });
  mkdirSync(path.join(root, 'reports/network-cloud'), { recursive: true });
  writeFileSync(path.join(root, 'reports/network-cloud/runtime.json'), JSON.stringify({ timestamp: new Date().toISOString(), ...result }, null, 2) + '\n');
  return result.exitCode;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try { process.exitCode = await main(); }
  catch (error) {
    console.error(/^[A-Z_]+$/.test(error.message) ? error.message : 'SEGMENTATION_RUNTIME_ERROR');
    process.exitCode = 2;
  }
}
