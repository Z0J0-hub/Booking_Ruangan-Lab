import test from 'node:test';
import assert from 'node:assert/strict';
import { buildQueryResponse } from '../../src/lib/monitoring/build-query.ts';

const payload = { source: 'demo', builds: [
  { number: 3, result: 'SUCCESS' }, { number: 2, result: 'FAILURE' }, { number: 1, result: null },
] };
test('build endpoint keeps default data and filters before limiting without mutating its input', async () => {
  const load = async () => payload;
  const request = query => new Request('http://localhost/api/v1/admin/jenkins/builds' + query);
  assert.deepEqual(await (await buildQueryResponse(request(''), load)).json(), payload);
  const filtered = await buildQueryResponse(request('?status=failure&limit=1'), load);
  assert.equal(filtered.status, 200); assert.equal(filtered.headers.get('cache-control'), 'no-store');
  assert.deepEqual((await filtered.json()).builds.map(build => build.number), [2]);
  assert.deepEqual((await (await buildQueryResponse(request('?status=RUNNING'), load)).json()).builds.map(build => build.number), [1]);
  assert.equal(payload.builds.length, 3);
});
test('invalid filters do not call Jenkins and failures do not disclose upstream details', async () => {
  for (const query of ['?status=bad', '?status=', '?limit=0', '?limit=11', '?limit=1e1']) {
    const response = await buildQueryResponse(new Request('http://localhost/' + query), async () => { throw Error('must not run'); });
    assert.equal(response.status, 400);
  }
  const response = await buildQueryResponse(new Request('http://localhost/'), async () => { throw Error('private upstream detail'); });
  assert.equal(response.status, 502); assert.equal((await response.text()).includes('private upstream detail'), false);
});
