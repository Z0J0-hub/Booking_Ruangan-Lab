import { readFileSync, lstatSync, realpathSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

// Values are read from an ignored local file, never command-line arguments or logs.
export async function putCredential({ id, source, replace = false, root = fileURLToPath(new URL('../../../', import.meta.url)), request = fetch }) {
  if (!/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,100}$/.test(id || '') || !source) throw Error('CREDENTIAL_ID_AND_PRIVATE_SOURCE_REQUIRED');
  const input = path.resolve(root, source);
  const relative = path.relative(root, input);
  if (!relative || relative.startsWith('..') || path.isAbsolute(relative) || !lstatSync(input).isFile() || lstatSync(input).isSymbolicLink()) throw Error('PRIVATE_LOCAL_FILE_REQUIRED');
  const resolved = path.relative(realpathSync(root), realpathSync(input));
  if (!resolved || resolved.startsWith('..') || path.isAbsolute(resolved)) throw Error('PRIVATE_LOCAL_FILE_REQUIRED');
  const ignored = spawnSync('git', ['check-ignore', '--quiet', '--', relative], { cwd: root, windowsHide: true });
  const tracked = spawnSync('git', ['ls-files', '--error-unmatch', '--', relative], { cwd: root, windowsHide: true });
  if (ignored.status !== 0 || tracked.status !== 1) throw Error('CREDENTIAL_SOURCE_MUST_BE_IGNORED_AND_UNTRACKED');
  const auth = JSON.parse(readFileSync(path.join(root, '.jenkins-auth.local.json'), 'utf8'));
  if (new URL(auth.url).origin !== 'http://localhost:8080') throw Error('LOCAL_JENKINS_REQUIRED');
  const value = readFileSync(input, 'utf8').trimEnd();
  if (!value || value.length > 1024 * 1024) throw Error('INVALID_CREDENTIAL_SOURCE');
  const base = auth.url.replace(/\/$/, '') + '/credentials/store/system/domain/_';
  const headers = { Authorization: 'Basic ' + Buffer.from(auth.username + ':' + auth.token).toString('base64') };
  const current = await request(`${base}/credential/${id}/api/json?tree=id`, { headers, redirect: 'manual', signal: AbortSignal.timeout(30000) });
  if (current.status !== 404 && !current.ok) throw Error('CREDENTIAL_METADATA_REQUEST_FAILED');
  if (current.ok && !replace) throw Error('CREDENTIAL_EXISTS_USE_REPLACE_FOR_ROTATION');
  const escape = text => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
  const response = current.status === 404
    ? await request(`${base}/createCredentials`, { method: 'POST', headers, body: new URLSearchParams({ json: JSON.stringify({ credentials: { scope: 'GLOBAL', id, description: 'Managed secret; bind only in trusted consuming stage', secret: value, '$class': 'org.jenkinsci.plugins.plaincredentials.impl.StringCredentialsImpl' } }) }), redirect: 'manual', signal: AbortSignal.timeout(30000) })
    : await request(`${base}/credential/${id}/config.xml`, { method: 'POST', headers: { ...headers, 'Content-Type': 'application/xml' }, body: `<org.jenkinsci.plugins.plaincredentials.impl.StringCredentialsImpl><scope>GLOBAL</scope><id>${id}</id><description>Managed secret; stage-scoped binding</description><secret>${escape(value)}</secret></org.jenkinsci.plugins.plaincredentials.impl.StringCredentialsImpl>`, redirect: 'manual', signal: AbortSignal.timeout(30000) });
  if (![200, 201, 302].includes(response.status)) throw Error('CREDENTIAL_WRITE_FAILED');
  return { id, status: current.status === 404 ? 'created' : 'updated' };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const args = process.argv.slice(2); const option = name => args[args.indexOf(name) + 1];
    if (!args.includes('--id') || !args.includes('--from-file')) throw Error('USE_ID_AND_FROM_FILE_FLAGS');
    console.log(JSON.stringify(await putCredential({ id: option('--id'), source: option('--from-file'), replace: args.includes('--replace') })));
  } catch (error) { console.error(/^[A-Z_]+$/.test(error.message) ? error.message : 'CREDENTIAL_OPERATION_FAILED'); process.exitCode = 1; }
}
