import type { AuditLog, JenkinsBuild } from "./types";

export const DEMO_ACTIVE = 6;
export const DEMO_PENDING = 3;

const ERROR_ACTIONS = new Set(["login_failed", "auto_cancel_no_show"]);

const LOG_TEMPLATES: Array<{
  action: string;
  resource_type: string | null;
  resource_id: string | null;
  ip_address: string | null;
  minutesAgo: number;
}> = [
  { action: "check_in", resource_type: "booking", resource_id: "1048", ip_address: null, minutesAgo: 3 },
  { action: "approve_booking", resource_type: "booking", resource_id: "1047", ip_address: null, minutesAgo: 14 },
  { action: "login_failed", resource_type: null, resource_id: null, ip_address: "182.253.12.44", minutesAgo: 22 },
  { action: "create_booking", resource_type: "booking", resource_id: "1049", ip_address: null, minutesAgo: 41 },
  { action: "cancel_booking", resource_type: "booking", resource_id: "1033", ip_address: null, minutesAgo: 55 },
  { action: "reject_booking", resource_type: "booking", resource_id: "1030", ip_address: null, minutesAgo: 78 },
  { action: "auto_cancel_no_show", resource_type: "booking", resource_id: "1028", ip_address: null, minutesAgo: 140 },
  { action: "check_in", resource_type: "booking", resource_id: "1022", ip_address: null, minutesAgo: 200 },
];

export function demoLogs(now = Date.now()): AuditLog[] {
  return LOG_TEMPLATES.map((row, index) => ({
    id: `demo-${index + 1}`,
    action: row.action,
    resource_type: row.resource_type,
    resource_id: row.resource_id,
    ip_address: row.ip_address,
    created_at: new Date(now - row.minutesAgo * 60_000).toISOString(),
  }));
}

export function demoErrorCount(now = Date.now()): number {
  const cutoff = now - 24 * 60 * 60 * 1000;
  return demoLogs(now).filter(
    (row) => ERROR_ACTIONS.has(row.action) && Date.parse(row.created_at) >= cutoff,
  ).length;
}

const DEMO_RESULTS: JenkinsBuild["result"][] = [
  "SUCCESS",
  "SUCCESS",
  "FAILURE",
  "SUCCESS",
  "SUCCESS",
  "UNSTABLE",
  "SUCCESS",
  "SUCCESS",
  "FAILURE",
  "SUCCESS",
];

/** Newest first, matching the Jenkins API order. */
export function demoBuilds(now = Date.now()): JenkinsBuild[] {
  return DEMO_RESULTS.map((result, index) => ({
    number: 48 - index,
    result,
    timestamp: now - (index * 47 + 12) * 60_000,
    duration: (52 + ((index * 17) % 95)) * 1000,
    description: result === "SUCCESS" ? "lint + test" : "npm test",
  }));
}
