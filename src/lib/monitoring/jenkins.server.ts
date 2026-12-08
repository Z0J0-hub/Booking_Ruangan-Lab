import { demoBuilds } from "./demo";
import type { BuildResult, JenkinsBuild, JenkinsPayload } from "./types";

const RESULTS = new Set(["SUCCESS", "FAILURE", "UNSTABLE", "NOT_BUILT"]);

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
    },
  });
}

/**
 * Optional admin gate. Set ADMIN_API_TOKEN on the server to require
 * `Authorization: Bearer <token>`. Unset (this preview) leaves the route open
 * so the monitoring page can read it. Jenkins credentials stay server-side.
 */
export function rejectIfNotAdmin(request: Request): Response | null {
  const token = process.env.ADMIN_API_TOKEN?.trim();
  if (!token) return null;
  const header = request.headers.get("authorization") ?? "";
  if (header === `Bearer ${token}`) return null;
  return json({ error: "unauthorized" }, 401);
}

function parseResult(value: unknown): BuildResult {
  if (value == null) return null;
  if (typeof value === "string" && RESULTS.has(value)) return value as BuildResult;
  return null;
}

function asNumber(value: unknown): number {
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : 0;
}

function normalize(raw: unknown): JenkinsBuild[] {
  const record = raw && typeof raw === "object" ? (raw as { builds?: unknown }) : {};
  const list = Array.isArray(record.builds) ? record.builds : [];
  const builds: JenkinsBuild[] = [];
  for (const item of list) {
    if (!item || typeof item !== "object") continue;
    const row = item as Record<string, unknown>;
    builds.push({
      number: Math.round(asNumber(row.number)),
      result: parseResult(row.result),
      timestamp: Math.round(asNumber(row.timestamp)),
      duration: Math.max(0, Math.round(asNumber(row.duration))),
      description: typeof row.description === "string" ? row.description : "",
    });
  }
  return builds.slice(0, 10);
}

export async function getJenkinsBuilds(): Promise<JenkinsPayload> {
  const base = process.env.JENKINS_URL?.trim().replace(/\/$/, "") ?? "";
  const job = (process.env.JENKINS_JOB || process.env.JOB_NAME || "").trim();
  const user = process.env.JENKINS_USER?.trim() ?? "";
  const token = process.env.JENKINS_TOKEN?.trim() ?? "";

  if (!base || !job || !user || !token) {
    return { builds: demoBuilds(), source: "demo" };
  }

  const jobPath = job.split("/").filter(Boolean).map(encodeURIComponent).join("/job/");
  const url = `${base}/job/${jobPath}/api/json?tree=${encodeURIComponent("builds[number,result,timestamp,duration,description]{0,10}")}`;
  const auth = Buffer.from(`${user}:${token}`).toString("base64");
  const response = await fetch(url, {
    headers: {
      Authorization: `Basic ${auth}`,
      Accept: "application/json",
    },
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) {
    throw new Error(`Jenkins HTTP ${response.status}`);
  }
  const payload: unknown = await response.json();
  return { builds: normalize(payload), source: "jenkins" };
}

export function jenkinsResponse(result: Promise<JenkinsPayload>): Promise<Response> {
  return result.then((body) => json(body)).catch(() => json({ builds: [], source: "jenkins" }, 502));
}
