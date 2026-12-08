import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';

test('preview credential is absent without server configuration and uses only its server environment variable', () => {
  const moduleUrl = new URL('../../src/lib/auth/preview.ts', import.meta.url).href;
  const marker = randomUUID();
  for (const value of [undefined, '   ', marker]) {
    const env = { ...process.env }; delete env.GROK_PREVIEW_CLIENT_SECRET;
    if (value !== undefined) env.GROK_PREVIEW_CLIENT_SECRET = value;
    const script = `const config = await import(${JSON.stringify(moduleUrl)}); console.log(JSON.stringify({configured: config.PREVIEW_CLIENT_SECRET !== undefined, matches: config.PREVIEW_CLIENT_SECRET === (process.env.GROK_PREVIEW_CLIENT_SECRET?.trim() || undefined)}));`;
    const result = spawnSync(process.execPath, ['--experimental-strip-types', '--input-type=module', '-e', script], { env, encoding: 'utf8', windowsHide: true });
    assert.equal(result.status, 0);
    assert.deepEqual(JSON.parse(result.stdout), { configured: value === marker, matches: true });
    assert.equal(result.stdout.includes(marker), false);
  }
});
