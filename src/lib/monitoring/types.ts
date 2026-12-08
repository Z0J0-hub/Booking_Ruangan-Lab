export type BuildResult = "SUCCESS" | "FAILURE" | "UNSTABLE" | "NOT_BUILT" | null;

export interface JenkinsBuild {
  number: number;
  result: BuildResult;
  timestamp: number;
  duration: number;
  description: string;
}

export interface JenkinsPayload {
  builds: JenkinsBuild[];
  source: "jenkins" | "demo";
}

export interface HealthPayload {
  cpu: number;
  ram: { used: number; total: number };
  storage: { used: number; total: number };
  uptime: number;
  db: "connected" | "error";
}

export interface AuditLog {
  id: string;
  action: string;
  resource_type: string | null;
  resource_id: string | null;
  ip_address: string | null;
  created_at: string;
}

export interface OpsSnapshot {
  source: "demo" | "supabase";
  active: number;
  pending: number;
  errors24h: number;
  logs: AuditLog[];
}
