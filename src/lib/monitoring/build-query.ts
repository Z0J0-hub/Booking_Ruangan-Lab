import type { JenkinsPayload } from "./types";

const statuses = new Set(["SUCCESS", "FAILURE", "UNSTABLE", "NOT_BUILT", "RUNNING"]);
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
});

/** Filters the ten builds already available to the dashboard, before limiting. */
export async function buildQueryResponse(request: Request, load: () => Promise<JenkinsPayload>): Promise<Response> {
  const query = new URL(request.url).searchParams;
  const status = query.get("status")?.toUpperCase();
  const limit = query.get("limit") ?? "10";
  if ((status !== undefined && !statuses.has(status)) || !/^(?:[1-9]|10)$/.test(limit)) {
    return json({ error: "status must be SUCCESS, FAILURE, UNSTABLE, NOT_BUILT or RUNNING; limit must be 1-10" }, 400);
  }
  try {
    const payload = await load();
    const builds = payload.builds.filter(build => !status || (status === "RUNNING" ? build.result === null : build.result === status));
    return json({ ...payload, builds: builds.slice(0, Number(limit)) });
  } catch {
    return json({ builds: [], source: "jenkins" }, 502);
  }
}
