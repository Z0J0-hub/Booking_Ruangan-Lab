import type { HealthPayload } from "./types";

type Level = "ok" | "warning" | "critical" | "unknown";
export function healthAlerts(health: HealthPayload) {
  const ratio = ({ used, total }: { used: number; total: number }): number | null =>
    Number.isFinite(used) && Number.isFinite(total) && total > 0 && used >= 0 && used <= total
      ? used / total * 100 : null;
  const readings = [
    { metric: "cpu", value: Number.isFinite(health.cpu) && health.cpu >= 0 && health.cpu <= 100 ? health.cpu : null, warning: 70, critical: 90 },
    { metric: "ram", value: ratio(health.ram), warning: 70, critical: 90 },
    { metric: "storage", value: ratio(health.storage), warning: 60, critical: 85 },
  ];
  const alerts = readings.map(({ metric, value, warning, critical }) => ({
    metric, percent: value === null ? null : Math.round(value * 10) / 10,
    level: (value === null ? "unknown" : value >= critical ? "critical" : value >= warning ? "warning" : "ok") as Level,
    thresholds: { warning, critical },
  }));
  const rank: Record<Level, number> = { ok: 0, unknown: 1, warning: 2, critical: 3 };
  const alertStatus = alerts.reduce<Level>((level, alert) => rank[alert.level] > rank[level] ? alert.level : level, "ok");
  return { alerts, alertStatus };
}

export async function healthAlertsResponse(request: Request, load: () => Promise<HealthPayload>): Promise<Response> {
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
    status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });
  const enabled = new URL(request.url).searchParams.get("alerts");
  if (enabled !== null && enabled !== "1") return json({ error: "alerts must be 1 when provided" }, 400);
  try {
    const health = await load();
    return json(enabled === "1" ? { ...health, ...healthAlerts(health) } : health);
  } catch {
    return json({ error: "health unavailable" }, 500);
  }
}
