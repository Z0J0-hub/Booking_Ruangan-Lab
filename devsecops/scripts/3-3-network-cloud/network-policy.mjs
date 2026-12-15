import { existsSync, mkdirSync, readFileSync, writeFileSync, unlinkSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { isIP } from 'node:net';
import { deployments } from './policy.mjs';
import { inspectNetworkPolicy, loadPolicy, root, sha256, gateEntrypoint, backendEntrypoint, backendCommand } from './network-contract.mjs';
import { resolveBackendEndpoints, endpointOverride, assertBackendPins } from './backend-endpoints.mjs';
export { assertBackendPins } from './backend-endpoints.mjs';
import { dockerRunner } from './firewall/docker.mjs';
import { activatePair, helper, inspectPair, toolsTag } from './firewall/namespace.mjs';

const directory = path.join(root, 'reports/network-cloud');
const activeFile = environment => path.join(root, '.runtime', `network-policy-${environment}.json`);
const inspect = (run, id) => JSON.parse(run(['container', 'inspect', id]))[0];

export function tcpProbe(run, source, target, port) {
  if (!isIP(target) || !Number.isInteger(port) || port < 1 || port > 65535) throw new Error('INVALID_TCP_PROBE');
  const value = run(['exec', source, 'sh', '-c',
    'command -v nc >/dev/null && command -v timeout >/dev/null || exit 71; if timeout 4 nc -z -w 2 "$1" "$2"; then printf OPEN; else printf BLOCKED; fi', '--', target, String(port)]);
  if (!['OPEN', 'BLOCKED'].includes(value)) throw new Error('INVALID_TCP_PROBE_RESULT');
  return value === 'OPEN';
}

export function nodeTcpProbe(run, source, target, port) {
  if (!isIP(target) || !Number.isInteger(port) || port < 1 || port > 65535) throw new Error('INVALID_TCP_PROBE');
  const value = run(['exec', source, '/nodejs/bin/node', '-e',
    "const net=require('node:net'); const s=net.connect({host:process.argv[1],port:Number(process.argv[2])}); const done=v=>{s.destroy();process.stdout.write(v);}; s.setTimeout(2000,()=>done('BLOCKED')); s.once('connect',()=>done('OPEN')); s.once('error',e=>{if(['ECONNREFUSED','ETIMEDOUT','EHOSTUNREACH','ENETUNREACH'].includes(e.code))done('BLOCKED');else process.exit(71);});",
    target, String(port)]);
  if (!['OPEN', 'BLOCKED'].includes(value)) throw new Error('INVALID_TCP_PROBE_RESULT');
  return value === 'OPEN';
}

async function httpHealth(url) {
  for (let attempt = 0; attempt < 20; attempt++) {
    const healthy = await fetch(`${url}/health`, { signal: AbortSignal.timeout(2000) })
      .then(async response => response.status === 200 && (await response.text()).trim() === 'healthy')
      .catch(() => false);
    if (healthy) return true;
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  return false;
}

async function jenkinsHealthy() {
  try {
    const response = await fetch('http://127.0.0.1:8080/login', { redirect: 'manual', signal: AbortSignal.timeout(3000) });
    return response.status >= 200 && response.status < 500 && !!response.headers.get('x-jenkins');
  } catch { return false; }
}

export async function verifyPair({ run, frontend, gateway, evidence, port, hostIPs = [], requireJenkins = true }) {
  const results = [];
  const check = (name, passed) => {
    results.push({ name, passed: !!passed });
    if (!passed) { const error = new Error('NETWORK_POLICY_VIOLATION'); error.checks = results; throw error; }
  };
  const pair = inspectPair(run, frontend, gateway, evidence.backend);
  check('exact runtime image', pair.frontend.Image === evidence.imageID);
  check('current endpoints match applied policy', JSON.stringify(pair.endpoints) === JSON.stringify(evidence.endpoints));
  check('host reaches application through gateway', await httpHealth(`http://127.0.0.1:${port}`));
  for (const [role, id] of [['frontend', frontend], ['gateway', gateway]]) {
    const active = helper(run, evidence.toolsImageID, id, ['--stateless', 'list', 'table', 'inet', 'reservasi_policy']);
    check(`${role}: active rules unchanged`, sha256(active) === evidence.rules[role].activeRulesSha256);
    check(`${role}: healthy`, run(['exec', id, 'wget', '-qO-', '-T', '3', 'http://127.0.0.1:8080/health']) === 'healthy');
    const dns = run(['exec', id, 'sh', '-c', 'command -v nslookup >/dev/null && command -v timeout >/dev/null || exit 71; if timeout 3 nslookup example.org 127.0.0.11 >/dev/null 2>&1; then echo OPEN; else echo BLOCKED; fi']);
    check(`${role}: embedded DNS forwarding denied`, dns === 'BLOCKED');
    const nft = JSON.parse(helper(run, evidence.toolsImageID, id, ['--json', 'list', 'table', 'inet', 'reservasi_policy']));
    check(`${role}: DNS packet actually matched deny rule`, nft.nftables.some(item => item.rule?.chain === 'dns_guard' &&
      item.rule.expr.some(expression => expression.counter?.packets > 0)));
  }
  check('gateway reaches frontend TCP 8080', tcpProbe(run, gateway, pair.endpoints.frontendIP, 8080));
  if (pair.backend) {
    check('exact backend runtime image', pair.backend.Image === evidence.backendImageID);
    assertBackendPins(pair.backend, evidence.backendEndpoints);
    const active = helper(run, evidence.toolsImageID, evidence.backend, ['--stateless', 'list', 'table', 'inet', 'reservasi_policy']);
    check('backend: active rules unchanged', sha256(active) === evidence.rules.backend.activeRulesSha256);
    for (const endpoint of evidence.backendEndpoints) {
      check(`backend: configured ${endpoint.service} TCP reachable`, nodeTcpProbe(run, evidence.backend, endpoint.address, endpoint.port));
    }
    const auth = run(['exec', evidence.backend, '/nodejs/bin/node', '-e',
      "fetch(new URL('/auth/v1/user',process.env.SUPABASE_URL),{redirect:'error',headers:{apikey:process.env.SUPABASE_ANON_KEY,Authorization:'Bearer invalid-network-policy-probe'},signal:AbortSignal.timeout(5000)}).then(r=>process.stdout.write([401,403].includes(r.status)?'AUTH_REJECTED':'UNEXPECTED')).catch(()=>process.exit(71));"]);
    check('backend: Supabase Auth TLS responds and rejects invalid token', auth === 'AUTH_REJECTED');
    const dns = run(['exec', evidence.backend, '/nodejs/bin/node', '-e',
      "const {Resolver}=require('node:dns'); const r=new Resolver({timeout:500,tries:1}); r.setServers(['127.0.0.11']); r.resolve4('example.org',e=>{if(e&&['ETIMEOUT','ECONNREFUSED'].includes(e.code))process.stdout.write('BLOCKED');else if(!e)process.stdout.write('OPEN');else process.exit(71);});"]);
    check('backend: embedded DNS UDP forwarding denied', dns === 'BLOCKED');
    check('backend: embedded DNS TCP denied', !nodeTcpProbe(run, evidence.backend, '127.0.0.11', 53));
    const nft = JSON.parse(helper(run, evidence.toolsImageID, evidence.backend, ['--json', 'list', 'table', 'inet', 'reservasi_policy']));
    check('backend: DNS packets matched deny rule', nft.nftables.some(item => item.rule?.chain === 'dns_guard' &&
      item.rule.expr.some(expression => expression.counter?.packets > 0)));
    check('backend: cannot initiate connection to gateway TCP 8080', !nodeTcpProbe(run, evidence.backend, pair.endpoints.gatewayBackendIP, 8080));
    check('backend: cannot reach frontend TCP 8080', !nodeTcpProbe(run, evidence.backend, pair.endpoints.frontendIP, 8080));
    check('gateway reaches backend TCP 3000', tcpProbe(run, gateway, pair.endpoints.backendIP, 3000));
    check('frontend cannot reach backend TCP 3000', !tcpProbe(run, frontend, pair.endpoints.backendIP, 3000));
    let apiHealthy = false;
    for (let attempt = 0; attempt < 20 && !apiHealthy; attempt++) {
      apiHealthy = await fetch(`http://127.0.0.1:${port}/api/health`, { signal: AbortSignal.timeout(2000) })
        .then(async response => response.ok && (await response.json()).status === 'ok')
        .catch(() => false);
      if (!apiHealthy) await new Promise(resolve => setTimeout(resolve, 250));
    }
    check('backend and database healthy through gateway API route', apiHealthy);
    const unauthenticated = await fetch(`http://127.0.0.1:${port}/api/dashboard`, { signal: AbortSignal.timeout(3000) });
    check('gateway API route rejects unauthenticated dashboard', unauthenticated.status === 401);
  }
  check('frontend cannot initiate connection to gateway', !tcpProbe(run, frontend, pair.endpoints.gatewayIP, 8080));
  check('frontend cannot reach edge gateway address', !tcpProbe(run, frontend, pair.endpoints.edgeIP, 8080));
  const page = await fetch(`http://127.0.0.1:${port}/`, { signal: AbortSignal.timeout(3000) });
  const html = await page.text();
  const asset = html.match(/<script[^>]+src="(\/assets\/[^"?#]+\.js)"/);
  check('HTML and CSP available', page.ok && !!asset && !!page.headers.get('content-security-policy'));
  const javascript = await fetch(`http://127.0.0.1:${port}${asset[1]}`, { signal: AbortSignal.timeout(3000) });
  check('JavaScript asset available', javascript.ok && /javascript/.test(javascript.headers.get('content-type') || ''));
  const write = await fetch(`http://127.0.0.1:${port}/`, { method: 'POST', signal: AbortSignal.timeout(3000) });
  check('HTTP write rejected', write.status === 405);
  const controlBefore = await jenkinsHealthy();
  if (requireJenkins && (!controlBefore || hostIPs.length === 0)) throw new Error('JENKINS_POSITIVE_CONTROL_UNAVAILABLE');
  if (controlBefore && hostIPs.length) {
    for (const ip of hostIPs) for (const [role, id] of [['gateway', gateway], ['frontend', frontend], ...(pair.backend ? [['backend', evidence.backend]] : [])]) {
      check(`${role}: Jenkins ${ip}:8080 denied`, !(role === 'backend' ? nodeTcpProbe : tcpProbe)(run, id, ip, 8080));
    }
    check('Jenkins still reachable to host administrator', await jenkinsHealthy());
  }
  for (const [role, id] of [['frontend', frontend], ['gateway', gateway]]) {
    check(`${role}: remains alive after negative probes`, run(['exec', id, 'wget', '-qO-', '-T', '3', 'http://127.0.0.1:8080/health']) === 'healthy');
  }
  if (pair.backend) check('backend: remains healthy after negative probes', run(['exec', evidence.backend, '/nodejs/bin/node', '-e',
    "fetch('http://127.0.0.1:3000/health',{signal:AbortSignal.timeout(3000)}).then(r=>process.stdout.write(r.ok?'HEALTHY':'UNHEALTHY')).catch(()=>process.exit(71));"]) === 'HEALTHY');
  return { checks: results, jenkinsVerified: controlBefore && hostIPs.length > 0 };
}

export async function main(args = process.argv.slice(2), run = dockerRunner(), { project, composeFile, runtimePort, expectedImages, reportDirectory = directory, useEnvFile = true } = {}) {
  let report = { status: 'error', exitCode: 2, timestamp: new Date().toISOString(), scope: 'Namespace nftables for the selected environment; local backend uses exact Supabase IPv4/port pins and no runtime DNS. No Windows firewall or cloud changes. This controller is not an image vulnerability gate.', checks: [] };
  const started = [];
  mkdirSync(reportDirectory, { recursive: true });
  try {
    const [command = 'check', environment = 'local', ...extra] = args;
    if (extra.length || !['check', 'setup', 'up', 'verify', 'inspect', 'stop'].includes(command)) throw new Error('INVALID_POLICY_COMMAND');
    const deployment = deployments.find(item => item.project === `library-booking-${environment}`);
    if (!deployment) throw new Error('INVALID_POLICY_ENVIRONMENT');
    const checks = inspectNetworkPolicy();
    report.checks = checks;
    if (checks.some(check => !check.passed)) { const error = new Error('UNSAFE_NETWORK_POLICY_CONFIGURATION'); error.exitCode = 1; throw error; }
    report.policySha256 = sha256(JSON.stringify(loadPolicy()));
    report.environment = environment;
    if (command !== 'check') {
      if (run(['info', '--format', '{{.OSType}}']) !== 'linux') throw new Error('LINUX_DOCKER_REQUIRED');
      if (command === 'setup') {
        run(['build', '--tag', toolsTag, path.join(root, 'devsecops/scripts/3-3-network-cloud/firewall')]);
        report.toolsImageID = JSON.parse(run(['image', 'inspect', toolsTag]))[0].Id;
      } else {
        const envFile = path.join(root, '.env');
        const compose = ['compose', ...(useEnvFile && existsSync(envFile) ? ['--env-file', envFile] : []), ...(project ? ['-p', project] : []), '-f', composeFile || deployment.file];
        if (command === 'up') {
          const raw = JSON.parse(run([...compose, 'config', '--format', 'json']));
          const image = raw.services.frontend.image;
          const identity = JSON.parse(run(['image', 'inspect', image]))[0];
          if (expectedImages && identity.Id !== expectedImages.frontend) throw new Error('PR_RUNTIME_IMAGE_ID_MISMATCH');
          if (JSON.stringify(identity.Config.Entrypoint) !== JSON.stringify(gateEntrypoint)) throw new Error('GUARDED_IMAGE_REQUIRED_REBUILD_FRONTEND');
          const toolsImage = JSON.parse(run(['image', 'inspect', toolsTag]))[0].Id;
          const services = raw.services.backend ? ['frontend', 'gateway', 'backend'] : ['frontend', 'gateway'];
          const backendEndpoints = raw.services.backend ? await resolveBackendEndpoints(raw.services.backend.environment) : undefined;
          if (backendEndpoints) {
            const backendImage = JSON.parse(run(['image', 'inspect', raw.services.backend.image]))[0];
            if (expectedImages && backendImage.Id !== expectedImages.backend) throw new Error('PR_RUNTIME_IMAGE_ID_MISMATCH');
            if (JSON.stringify(backendImage.Config.Entrypoint) !== JSON.stringify(backendEntrypoint) ||
              JSON.stringify(backendImage.Config.Cmd) !== JSON.stringify(backendCommand)) throw new Error('GUARDED_IMAGE_REQUIRED_REBUILD_BACKEND');
            mkdirSync(path.join(root, '.runtime'), { recursive: true });
            const override = path.join(root, '.runtime', `network-policy-hosts-${project || environment}.json`);
            writeFileSync(override, JSON.stringify(endpointOverride(backendEndpoints)) + '\n');
            try { run([...compose, '-f', override, 'create', '--force-recreate', '--no-build', '--pull', 'never', ...services]); }
            finally { unlinkSync(override); }
          } else run([...compose, 'create', '--force-recreate', '--no-build', '--pull', 'never', ...services]);
          const frontend = run([...compose, 'ps', '-a', '-q', 'frontend']);
          const gateway = run([...compose, 'ps', '-a', '-q', 'gateway']);
          const backend = raw.services.backend ? run([...compose, 'ps', '-a', '-q', 'backend']) : undefined;
          if (expectedImages && (!backend || inspect(run, frontend).Image !== expectedImages.frontend ||
            inspect(run, gateway).Image !== expectedImages.frontend || inspect(run, backend).Image !== expectedImages.backend)) {
            throw new Error('PR_RUNTIME_IMAGE_ID_MISMATCH');
          }
          started.push(frontend, gateway, ...(backend ? [backend] : []));
          run(['start', ...started]);
          const hostIPs = [...new Set(run(['exec', gateway, 'getent', 'hosts', 'host.docker.internal']).split(/\s+/).filter(value => isIP(value)))];
          const evidence = activatePair({ run, frontend, gateway, backend, backendEndpoints, toolsImage });
          Object.assign(evidence, { frontend, gateway, hostIPs, environment, port: runtimePort || deployment.port,
            composeSha256: sha256(JSON.stringify(raw)), dockerVersion: run(['version', '--format', '{{.Server.Version}}']),
            ipv6Routed: started.some(id => Object.values(inspect(run, id).NetworkSettings.Networks).some(network => !!network.GlobalIPv6Address)) });
          mkdirSync(path.join(root, '.runtime'), { recursive: true });
          writeFileSync(activeFile(project || environment), JSON.stringify(evidence, null, 2) + '\n');
          // A host without Jenkins may deploy the policy, but cannot claim C1 verification.
          const verification = await verifyPair({ run, frontend, gateway, evidence, port: runtimePort || deployment.port, hostIPs, requireJenkins: false });
          Object.assign(report, { evidence, ...verification, checks: [...checks, ...verification.checks] });
        } else if (command === 'stop') {
          const effective = JSON.parse(run([...compose, 'config', '--format', 'json']));
          run([...compose, 'stop', '--timeout', '5', 'gateway', 'frontend', ...(effective.services.backend ? ['backend'] : [])]);
          report.scope = 'Project services stopped; no unprotected rollback and no host firewall changes.';
        } else {
          const evidence = JSON.parse(readFileSync(activeFile(project || environment), 'utf8'));
          const effective = JSON.parse(run([...compose, 'config', '--format', 'json']));
          const frontend = run([...compose, 'ps', '-q', 'frontend']); const gateway = run([...compose, 'ps', '-q', 'gateway']);
          if (effective.services.backend && run([...compose, 'ps', '-q', 'backend']) !== evidence.backend) throw new Error('NETWORK_POLICY_EVIDENCE_STALE');
          if (frontend !== evidence.frontend || gateway !== evidence.gateway || evidence.policySha256 !== report.policySha256 ||
            evidence.composeSha256 !== sha256(JSON.stringify(effective))) throw new Error('NETWORK_POLICY_EVIDENCE_STALE');
          if (command === 'inspect') {
            report.containers = [frontend, gateway, ...(evidence.backend ? [evidence.backend] : [])].map(id => { const value = inspect(run, id); return { id, imageID: value.Image, startedAt: value.State.StartedAt, user: value.Config.User }; });
            report.evidence = evidence;
          } else {
            const verification = await verifyPair({ run, frontend, gateway, evidence, port: runtimePort || deployment.port, hostIPs: evidence.hostIPs });
            Object.assign(report, { evidence, ...verification, checks: [...checks, ...verification.checks] });
          }
        }
      }
    }
    report.status = 'passed'; report.exitCode = 0;
  } catch (error) {
    let stopFailures = 0;
    for (const id of started) {
      try { run(['stop', '--time', '1', id]); }
      catch { stopFailures++; }
    }
    if (stopFailures) report.stopFailures = stopFailures;
    report.status = error.exitCode === 1 || error.message === 'NETWORK_POLICY_VIOLATION' ? 'blocked' : 'error';
    report.exitCode = report.status === 'blocked' ? 1 : 2;
    report.code = /^[A-Z_]+$/.test(error.message) ? error.message : 'NETWORK_POLICY_OPERATION_FAILED';
    if (error.checks) report.checks.push(...error.checks);
  }
  writeFileSync(path.join(reportDirectory, 'summary.json'), JSON.stringify(report, null, 2) + '\n');
  writeFileSync(path.join(reportDirectory, 'summary.txt'), `Network policy: ${report.status}\nExit: ${report.exitCode}\nChecks: ${report.checks.filter(check => check.passed).length}/${report.checks.length}\n${report.code || ''}\n`);
  console.log(`Network policy: ${report.status}; checks=${report.checks.filter(check => check.passed).length}/${report.checks.length}; exit=${report.exitCode}; ${report.code || ''}`);
  return report;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  process.exitCode = (await main()).exitCode;
}
