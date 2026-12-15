import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync, mkdtempSync } from 'node:fs';
import path from 'node:path';
import { stageImageContext } from '../3-1-container-image/context.mjs';
import { main as networkPolicy } from '../3-3-network-cloud/network-policy.mjs';

function docker(args) {
  const r = spawnSync('docker', args, { encoding:'utf8', windowsHide:true, timeout:120000 });
  if (r.status !== 0 || r.error) throw new Error('DOCKER_OPERATION_FAILED');
  return r.stdout.trim();
}
mkdirSync('reports/least-privilege', { recursive:true });
const report = { status:'error', checks:{}, scope:'Actual local frontend container; no database credentials passed to container.' };
try {
  if (process.argv.includes('--build-runtime')) {
    // Build assets first with npm run build. Only dist and reviewed Nginx files
    // enter this context; .env and DB credentials are never copied.
    mkdirSync('.runtime',{recursive:true});
    const context = mkdtempSync(path.resolve('.runtime/least-privilege-runtime-'));
    stageImageContext(process.cwd(), context);
    docker(['build','-t','reservasi-frontend:local',context]);
    report.buildMode = 'Locally compiled Vite assets, same reviewed Dockerfile runtime stage';
  }
  const policy = await networkPolicy(['up', 'local']);
  if (policy.exitCode !== 0) throw new Error('NETWORK_POLICY_STARTUP_FAILED');
  const container = docker(['compose','-f','devsecops/infra/compose/docker-compose.yml','ps','-q','frontend']);
  if (!/^[a-f0-9]+$/.test(container)) throw new Error('CONTAINER_ID_INVALID');
  const inspection = JSON.parse(docker(['inspect',container]))[0];
  report.image = inspection.Image;
  report.checks.nonRootConfiguration = inspection.Config.User === '101:101';
  report.checks.readOnlyFilesystem = inspection.HostConfig.ReadonlyRootfs === true;
  report.checks.dropAllCapabilities = inspection.HostConfig.CapDrop.includes('ALL');
  report.checks.noNewPrivileges = inspection.HostConfig.SecurityOpt.includes('no-new-privileges:true');
  report.checks.noPrivilegedMode = inspection.HostConfig.Privileged === false;
  report.uid = docker(['exec',container,'id','-u']);
  report.checks.nonRootProcess = report.uid === '101';
  const status = docker(['exec',container,'cat','/proc/1/status']);
  report.checks.mainProcessNonRoot = /^Uid:\s+101\s+101\s+101\s+101$/m.test(status);
  report.checks.effectiveCapabilitiesEmpty = /^CapEff:\s+0+$/m.test(status);
  report.checks.noNewPrivilegesRuntime = /^NoNewPrivs:\s+1$/m.test(status);
  docker(['exec',container,'sh','-c','if touch /usr/share/nginx/html/.least-privilege-probe 2>/dev/null; then exit 1; fi']);
  report.checks.writeToApplicationDenied = true;
  let ready = false;
  for (let attempt=0;attempt<15;attempt++) {
    ready = await fetch('http://127.0.0.1:8081/health', { signal: AbortSignal.timeout(2000) })
      .then(response => response.ok).catch(() => false);
    if (ready) break;
    await new Promise(resolve=>setTimeout(resolve,1000));
  }
  report.checks.internalHealthEndpoint = docker(['exec',container,'wget','-qO-','http://127.0.0.1:8080/health']) === 'healthy';
  report.hostHealthReachable = ready;
  if (!ready) report.limitation = 'Container is healthy internally, but host localhost:8081 is unreachable with the current Docker networking. Host publishing is outside this privilege verification.';
  report.status = Object.values(report.checks).every(Boolean) ? 'passed' : 'failed';
} catch(error) { report.code = /^[A-Z_]+$/.test(error.message) ? error.message : 'CONTAINER_VERIFICATION_ERROR'; }
writeFileSync('reports/least-privilege/container.json',JSON.stringify(report,null,2));
console.log(JSON.stringify(report,null,2));
process.exitCode = report.status === 'passed' ? 0 : 1;
