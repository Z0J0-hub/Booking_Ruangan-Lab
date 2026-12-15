import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { isIP } from 'node:net';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { root } from './network-contract.mjs';
import { dockerRunner } from './firewall/docker.mjs';
import { main as policyController, nodeTcpProbe } from './network-policy.mjs';

const ports = [3000, 5432, 8080];
const listenerProgram = "const net=require('node:net'); for(const port of [3000,5432,8080]){const server=net.createServer(socket=>socket.end());server.on('error',()=>process.exit(71));server.listen(port,'0.0.0.0');}";
const controlProgram = "const net=require('node:net'); const host=process.argv[1]; Promise.all([3000,5432,8080].map(port=>new Promise((resolve,reject)=>{const s=net.createConnection({host,port});s.setTimeout(2500);s.once('connect',()=>{s.destroy();resolve();});s.once('timeout',()=>{s.destroy();reject();});s.once('error',reject);}))).then(()=>process.stdout.write('READY')).catch(()=>process.exit(71));";

export function deployThroughGates() {
  return new Promise(resolve => {
    const child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File',
      path.join(root, 'devsecops/scripts/3-1-container-image/container.ps1'), '-Start'], {
      cwd: root, windowsHide: true, stdio: ['ignore', 'inherit', 'inherit'],
    });
    child.once('error', () => resolve(2));
    child.once('exit', code => resolve(code === 0 ? 0 : code === 1 ? 1 : 2));
  });
}

export function verifyBackendCanary({ run, evidence, probe = nodeTcpProbe }) {
  if (!/^sha256:[a-f0-9]{64}$/.test(evidence.backendImageID) || !/^[a-f0-9]{64}$/.test(evidence.backend)) {
    throw new Error('INVALID_THREE_SERVICE_EVIDENCE');
  }
  const backend = JSON.parse(run(['container', 'inspect', evidence.backend]))[0];
  const networks = Object.values(backend.NetworkSettings.Networks);
  if (networks.length !== 1 || !/^[a-f0-9]{64}$/.test(networks[0].NetworkID)) throw new Error('INVALID_BACKEND_TEST_NETWORK');
  const network = networks[0].NetworkID;
  const token = `network-acceptance-${randomUUID().replaceAll('-', '')}`;
  const flags = ['--network', network, '--user', '65532:65532', '--read-only', '--cap-drop', 'ALL',
    '--security-opt', 'no-new-privileges:true', '--pids-limit', '32', '--memory', '64m', '--cpus', '0.25',
    '--label', `app.network-acceptance=${token}`, '--entrypoint', '/nodejs/bin/node'];
  const checks = [];
  let canary;
  try {
    canary = run(['create', '--name', token, ...flags, evidence.backendImageID, '-e', listenerProgram]);
    if (!/^[a-f0-9]{64}$/.test(canary)) throw new Error('INVALID_CANARY_CONTAINER');
    run(['start', canary]);
    const inspection = JSON.parse(run(['container', 'inspect', canary]))[0];
    const address = Object.values(inspection.NetworkSettings.Networks)[0].IPAddress;
    if (isIP(address) !== 4) throw new Error('INVALID_CANARY_ADDRESS');
    const control = () => {
      const result = run(['run', '--rm', ...flags, evidence.backendImageID, '-e', controlProgram, address]);
      if (result !== 'READY') throw new Error('CANARY_POSITIVE_CONTROL_FAILED');
    };
    control();
    checks.push({ name: 'same-backend-network canary ports reachable by unfiltered control', passed: true });
    for (const port of ports) {
      const passed = !probe(run, evidence.backend, address, port);
      checks.push({ name: `backend denies unlisted canary TCP ${port}`, passed });
      if (!passed) throw new Error('THREE_SERVICE_POLICY_VIOLATION');
    }
    control();
    checks.push({ name: 'canary remains reachable after negative probes', passed: true });
  } finally {
    if (canary && /^[a-f0-9]{64}$/.test(canary)) run(['container', 'rm', '--force', canary]);
  }
  return checks;
}

export async function runThreeServiceRuntime({ deploy = deployThroughGates, run = dockerRunner(),
  controller = policyController, canary = verifyBackendCanary, save = true } = {}) {
  const result = { timestamp: new Date().toISOString(), status: 'error', exitCode: 2,
    scope: 'Gated local gateway/frontend/Distroless backend acceptance; no database writes or Jenkins activation.',
    runtimeStarted: false, checks: [] };
  let started = false;
  try {
    const gate = await deploy();
    result.deploymentGateExitCode = gate;
    if (gate !== 0) {
      result.status = gate === 1 ? 'blocked' : 'error';
      result.exitCode = gate === 1 ? 1 : 2;
      result.code = 'DEPLOYMENT_GATE_DID_NOT_PASS';
    } else {
      started = true;
      result.runtimeStarted = true;
      const initial = await controller(['verify', 'local'], run);
      if (initial.exitCode !== 0) throw new Error('THREE_SERVICE_INITIAL_VERIFICATION_FAILED');
      const evidence = initial.evidence;
      if (!evidence?.backend || !evidence?.rules?.backend || !initial.jenkinsVerified) throw new Error('THREE_SERVICE_EVIDENCE_REQUIRED');
      result.images = { frontend: evidence.imageID, backend: evidence.backendImageID, helper: evidence.toolsImageID };
      result.checks.push(...initial.checks, ...canary({ run, evidence }));
      run(['restart', '--time', '1', evidence.frontend, evidence.gateway, evidence.backend]);
      for (const [role, id] of [['frontend', evidence.frontend], ['gateway', evidence.gateway]]) {
        const value = run(['exec', id, 'sh', '-c', 'if pidof nginx >/dev/null; then echo RUNNING; else echo WAITING; fi']);
        if (value !== 'WAITING') throw new Error('STALE_FRONTEND_STARTUP_MARKER');
        result.checks.push({ name: `${role}: restart waits for policy`, passed: true });
      }
      const waiting = run(['exec', evidence.backend, '/nodejs/bin/node', '--input-type=module', '-e',
        "import {readFile} from 'node:fs/promises';import {bootToken} from './src/start-policy.mjs';let marker;try{marker=await readFile('/tmp/network-policy.started','utf8');}catch{}process.stdout.write(marker===await bootToken()?'RUNNING':'WAITING');"]);
      if (waiting !== 'WAITING') throw new Error('STALE_BACKEND_STARTUP_MARKER');
      result.checks.push({ name: 'backend: restart waits for policy before server import', passed: true });
      const recovered = await controller(['up', 'local'], run);
      if (recovered.exitCode !== 0) throw new Error('THREE_SERVICE_RECOVERY_FAILED');
      if (recovered.evidence?.imageID !== evidence.imageID || recovered.evidence?.backendImageID !== evidence.backendImageID ||
        recovered.evidence?.toolsImageID !== evidence.toolsImageID) throw new Error('SCANNED_IMAGES_CHANGED_DURING_RECOVERY');
      const final = await controller(['verify', 'local'], run);
      if (final.exitCode !== 0 || !final.jenkinsVerified) throw new Error('THREE_SERVICE_FINAL_VERIFICATION_FAILED');
      result.checks.push(...final.checks);
      result.status = 'passed'; result.exitCode = 0;
    }
  } catch (error) {
    result.code = /^[A-Z_]+$/.test(error.message) ? error.message : 'THREE_SERVICE_RUNTIME_ERROR';
    result.exitCode = error.message === 'THREE_SERVICE_POLICY_VIOLATION' ? 1 : 2;
    result.status = result.exitCode === 1 ? 'blocked' : 'error';
    if (started) {
      try {
        const stopped = await controller(['stop', 'local'], run);
        result.stoppedAfterFailure = stopped.exitCode === 0;
      } catch { result.stoppedAfterFailure = false; }
    }
  }
  if (save) {
    const directory = path.join(root, 'reports/network-runtime');
    mkdirSync(directory, { recursive: true });
    writeFileSync(path.join(directory, 'summary.json'), JSON.stringify(result, null, 2) + '\n');
  }
  return result;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  if (process.argv.length !== 2) {
    console.error('THREE_SERVICE_RUNNER_ACCEPTS_NO_ARGUMENTS'); process.exitCode = 2;
  } else {
    const result = await runThreeServiceRuntime();
    console.log(`Three-service network: ${result.status}; runtimeStarted=${result.runtimeStarted}; exit=${result.exitCode}; ${result.code || ''}`);
    process.exitCode = result.exitCode;
  }
}
