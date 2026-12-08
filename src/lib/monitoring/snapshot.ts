import { createServerFn } from "@tanstack/react-start";
import { DEMO_ACTIVE, DEMO_PENDING, demoErrorCount, demoLogs } from "./demo";
import type { AuditLog, HealthPayload, JenkinsPayload, OpsSnapshot } from "./types";

export interface MonitoringSnapshot {
  health: HealthPayload | null;
  jenkins: JenkinsPayload | null;
  ops: OpsSnapshot;
  fetchedAt: number;
  errors: string[];
}

function supabaseTarget(): { url: string; key: string } | null {
  const url = (process.env.SUPABASE_URL || import.meta.env.VITE_SUPABASE_URL || "")
    .trim()
    .replace(/\/$/, "");
  const key = (
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_ANON_KEY ||
    import.meta.env.VITE_SUPABASE_ANON_KEY ||
    ""
  ).trim();
  if (!url || !key) return null;
  return { url, key };
}

function countFrom(response: Response): number {
  const range = response.headers.get("content-range") ?? "";
  const total = Number(range.split("/")[1]);
  return Number.isFinite(total) ? total : 0;
}

async function liveOps(now: number): Promise<{ data: OpsSnapshot | null; error: string | null }> {
  const target = supabaseTarget();
  if (!target) return { data: null, error: null };
  const headers = {
    apikey: target.key,
    Authorization: `Bearer ${target.key}`,
    Accept: "application/json",
    Prefer: "count=exact",
  };
  const since = new Date(now - 24 * 60 * 60 * 1000).toISOString();
  const countUrl = (query: string) =>
    fetch(`${target.url}/rest/v1/${query}`, { headers: { ...headers, Range: "0-0" } });

  try {
    const [active, pending, errors, logs] = await Promise.all([
      countUrl("bookings?select=id&status=eq.in_progress"),
      countUrl("bookings?select=id&status=eq.pending"),
      countUrl(
        `audit_logs?select=id&action=in.(login_failed,auto_cancel_no_show)&created_at=gte.${encodeURIComponent(since)}`,
      ),
      fetch(
        `${target.url}/rest/v1/audit_logs?select=id,action,resource_type,resource_id,ip_address,created_at&order=created_at.desc&limit=8`,
        { headers },
      ),
    ]);
    if (![active, pending, errors, logs].every((response) => response.ok)) {
      return { data: null, error: "HTTP error" };
    }
    const rows = (await logs.json()) as Array<Record<string, unknown>>;
    const parsed: AuditLog[] = rows.map((row) => ({
      id: String(row.id ?? ""),
      action: String(row.action ?? ""),
      resource_type: row.resource_type == null ? null : String(row.resource_type),
      resource_id: row.resource_id == null ? null : String(row.resource_id),
      ip_address: row.ip_address == null ? null : String(row.ip_address),
      created_at: String(row.created_at ?? ""),
    }));
    return {
      data: {
        source: "supabase",
        active: countFrom(active),
        pending: countFrom(pending),
        errors24h: countFrom(errors),
        logs: parsed,
      },
      error: null,
    };
  } catch {
    return { data: null, error: "tidak terhubung" };
  }
}

export const loadMonitoringSnapshot = createServerFn({ method: "GET" }).handler(async () => {
  const now = Date.now();
  const errors: string[] = [];
  let health: HealthPayload | null = null;
  let jenkins: JenkinsPayload | null = null;

  const { getHealth } = await import("./health.server");
  const { getJenkinsBuilds } = await import("./jenkins.server");
  const [healthResult, jenkinsResult, opsResult] = await Promise.all([
    getHealth().then(
      (value) => ({ ok: true as const, value }),
      () => ({ ok: false as const, value: null }),
    ),
    getJenkinsBuilds().then(
      (value) => ({ ok: true as const, value }),
      () => ({ ok: false as const, value: null }),
    ),
    liveOps(now),
  ]);

  if (healthResult.ok) health = healthResult.value;
  else errors.push("Server health tidak terhubung");

  if (jenkinsResult.ok) jenkins = jenkinsResult.value;
  else errors.push("Jenkins tidak terhubung");

  let ops: OpsSnapshot;
  if (opsResult.data) ops = opsResult.data;
  else if (supabaseTarget()) {
    errors.push(`Supabase ${opsResult.error ?? "gagal"}`);
    ops = { source: "supabase", active: 0, pending: 0, errors24h: 0, logs: [] };
  } else {
    ops = {
      source: "demo",
      active: DEMO_ACTIVE,
      pending: DEMO_PENDING,
      errors24h: demoErrorCount(now),
      logs: demoLogs(now),
    };
  }

  const snapshot: MonitoringSnapshot = { health, jenkins, ops, fetchedAt: now, errors };
  return snapshot;
});
