import test from 'node:test';
import assert from 'node:assert/strict';
import { createJenkinsMonitor } from '../src/jenkins-monitor.mjs';

const configuration = {
  JENKINS_URL: 'http://127.0.0.1:8080/jenkins',
  JENKINS_JOB: 'team/reservasi PR',
  JENKINS_USER: 'test-user',
  JENKINS_TOKEN: 'test-token',
};

test('Jenkins monitoring requests a fixed job and returns only whitelisted build fields', async () => {
  const read = createJenkinsMonitor(configuration, async (url, options) => {
    assert.equal(url.pathname, '/jenkins/job/team/job/reservasi%20PR/api/json');
    assert.equal(url.searchParams.get('tree'), 'builds[number,result,building,timestamp,duration]{0,10}');
    assert.equal(options.redirect, 'error');
    assert.match(options.headers.Authorization, /^Basic /);
    return Response.json({ builds: [
      { number: 12, building: true, result: null, timestamp: 1500, duration: 0, description: 'excluded' },
      { number: 11, result: 'SUCCESS', timestamp: 1000, duration: 300 },
      { number: 10, result: 'FAILURE', timestamp: 'invalid', duration: 200 },
    ] });
  });
  assert.deepEqual(await read(), { status: 'available', builds: [
    { number: 12, result: 'RUNNING', timestamp: 1500, duration: 0 },
    { number: 11, result: 'SUCCESS', timestamp: 1000, duration: 300 },
  ] });
});

test('invalid configuration and upstream errors do not expose job data or credentials', async () => {
  const unexpectedFetch = async () => { assert.fail('No upstream call expected'); };
  assert.deepEqual(await createJenkinsMonitor({}, unexpectedFetch)(), { status: 'not_configured', builds: [] });
  assert.deepEqual(await createJenkinsMonitor({ ...configuration, JENKINS_URL: 'http://jenkins.example.invalid' }, unexpectedFetch)(),
    { status: 'unavailable', builds: [] });
  assert.deepEqual(await createJenkinsMonitor(configuration, async () => new Response(null, { status: 403 }))(),
    { status: 'unavailable', builds: [] });
});
