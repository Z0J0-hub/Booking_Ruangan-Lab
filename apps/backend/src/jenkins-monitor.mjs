const buildResults = new Set(['SUCCESS', 'FAILURE', 'UNSTABLE', 'ABORTED', 'NOT_BUILT']);

export function createJenkinsMonitor(env, fetcher = globalThis.fetch) {
  return async () => {
    const { JENKINS_URL: address, JENKINS_JOB: job, JENKINS_USER: user, JENKINS_TOKEN: token } = env;
    if (!address || !job || !user || !token) return { status: 'not_configured', builds: [] };

    try {
      const base = new URL(address);
      const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(base.hostname);
      const segments = job.split('/');
      if ((base.protocol !== 'https:' && !(base.protocol === 'http:' && loopback)) ||
          base.username || base.password || base.search || base.hash ||
          segments.some(segment => !segment.trim() || ['.', '..'].includes(segment))) {
        return { status: 'unavailable', builds: [] };
      }
      const jobPath = segments.map(segment => encodeURIComponent(segment)).join('/job/');
      const url = new URL(`${base.pathname.replace(/\/$/, '')}/job/${jobPath}/api/json`, base);
      url.searchParams.set('tree', 'builds[number,result,building,timestamp,duration]{0,10}');
      const response = await fetcher(url, {
        headers: { Accept: 'application/json', Authorization: `Basic ${Buffer.from(`${user}:${token}`).toString('base64')}` },
        redirect: 'error',
        signal: AbortSignal.timeout(3500),
      });
      if (!response.ok) return { status: 'unavailable', builds: [] };
      const { builds } = await response.json();
      if (!Array.isArray(builds)) return { status: 'unavailable', builds: [] };
      return {
        status: 'available',
        builds: builds.slice(0, 10).filter(build => build &&
          Number.isSafeInteger(build.number) && build.number > 0 &&
          Number.isSafeInteger(build.timestamp) && build.timestamp >= 0 && build.timestamp <= 8.64e15 &&
          Number.isSafeInteger(build.duration) && build.duration >= 0)
          .map(({ number, result, building, timestamp, duration }) => ({
            number, result: building === true ? 'RUNNING' : buildResults.has(result) ? result : 'UNKNOWN', timestamp, duration,
          })),
      };
    } catch {
      return { status: 'unavailable', builds: [] };
    }
  };
}
