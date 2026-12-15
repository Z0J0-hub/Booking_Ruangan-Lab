import { readFileSync, writeFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import { dockerRunner } from './firewall/docker.mjs';
import { main as policyController } from './network-policy.mjs';
import { verifyBackendCanary } from './verify-three-service-runtime.mjs';
import { root } from './network-contract.mjs';
import { validateConfig } from '../supabase/check.mjs';

export async function verifyPrRuntime({ images, directory }) {
  const result = { status: 'error', exitCode: 2, checks: [] };
  const tag = images.frontend.tag.split(':')[1];
  const project = `library-booking-${tag}`;
  const runtimePort = 18082;
  const composeFile = path.join(root, '.runtime', `${project}.yml`);
  const envFile = `${composeFile}.env`;
  const expectedImages = { frontend: images.frontend.imageId, backend: images.backend.imageId };
  const policyOptions = { project, composeFile, runtimePort, expectedImages,
    reportDirectory: path.join(directory, 'network'), useEnvFile: false };
  let compose, ownsCompose = false;
  try {
    if (!process.env.PR_SUPABASE_URL || !process.env.PR_SUPABASE_PUBLIC_KEY || !process.env.PR_DATABASE_URL) {
      throw new Error('PR_SUPABASE_RUNTIME_NOT_CONFIGURED');
    }
    const config = validateConfig({ VITE_SUPABASE_URL: process.env.PR_SUPABASE_URL, VITE_SUPABASE_ANON_KEY: process.env.PR_SUPABASE_PUBLIC_KEY });
    const buildConfig = validateConfig(process.env);
    if (config.url !== buildConfig.url || config.key !== buildConfig.key) throw new Error('PR_SUPABASE_BUILD_RUNTIME_MISMATCH');
    const database = new URL(process.env.PR_DATABASE_URL);
    const projectRef = new URL(config.url).hostname.split('.')[0];
    if (database.hostname !== `db.${projectRef}.supabase.co` &&
        !decodeURIComponent(database.username).endsWith(`.${projectRef}`)) throw new Error('PR_SUPABASE_DATABASE_PROJECT_MISMATCH');
    const run = dockerRunner({ env: { ...process.env, RELEASE_TAG: tag,
      SUPABASE_URL: config.url, SUPABASE_ANON_KEY: config.key, DATABASE_URL: process.env.PR_DATABASE_URL } });
    const trustedCompose = readFileSync(path.join(root, 'devsecops/infra/compose/docker-compose.staging.yml'), 'utf8');
    const isolatedCompose = trustedCompose.replaceAll('127.0.0.1:8082', `127.0.0.1:${runtimePort}`).replaceAll('localhost:8082', `localhost:${runtimePort}`);
    if (isolatedCompose === trustedCompose) throw new Error('PR_RUNTIME_PORT_MAPPING_MISSING');
    writeFileSync(composeFile, isolatedCompose, { flag: 'wx' });
    ownsCompose = true;
    writeFileSync(envFile, '', { flag: 'wx' });
    compose = args => run(['compose', '--env-file', envFile, ...args]);
    const execute = (args, input) => args[0] === 'compose' ? compose(args.slice(1)) : run(args, input);
    const policy = await policyController(['up', 'staging'], execute, policyOptions);
    Object.assign(result, { status: policy.status, exitCode: policy.exitCode, code: policy.code, checks: policy.checks,
      jenkinsVerified: policy.jenkinsVerified });
    if (policy.exitCode === 0) {
      result.checks.push(...verifyBackendCanary({ run, evidence: policy.evidence }));
    }
  } catch (error) {
    result.code = /^[A-Z_]+$/.test(error.message) ? error.message : 'PR_RUNTIME_ERROR';
    result.exitCode = result.code === 'THREE_SERVICE_POLICY_VIOLATION' ? 1 : 2;
    result.status = result.exitCode === 1 ? 'blocked' : 'error';
  } finally {
    if (compose) {
      try { compose(['-p', project, '-f', composeFile, 'down', '--timeout', '5']); }
      catch {
        result.status = 'error';
        result.exitCode = 2;
        result.cleanupFailed = true;
      }
    }
    if (ownsCompose && !result.cleanupFailed) {
      rmSync(composeFile, { force: true });
      rmSync(envFile, { force: true });
      rmSync(path.join(root, '.runtime', `network-policy-${project}.json`), { force: true });
    }
  }
  return result;
}
