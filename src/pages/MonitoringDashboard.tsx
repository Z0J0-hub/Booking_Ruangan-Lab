import { useEffect, useRef, useState } from "react";
import {
  Bar,
  BarChart,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Moon, RefreshCw, Sun } from "lucide-react";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { previewPathPrefix } from "@/lib/preview-path-prefix";
import { supabase } from "../lib/supabaseClient";
import { DEMO_ACTIVE, DEMO_PENDING, demoErrorCount, demoLogs } from "@/lib/monitoring/demo";
import type {
  AuditLog,
  HealthPayload,
  JenkinsBuild,
  JenkinsPayload,
  OpsSnapshot,
} from "@/lib/monitoring/types";
import type { MonitoringSnapshot } from "@/lib/monitoring/snapshot";

type Tone = "ok" | "warn" | "danger" | "neutral";
type Severity = "error" | "warning" | "ok";

const ERROR_ACTIONS = new Set(["login_failed", "auto_cancel_no_show"]);
const WARN_ACTIONS = new Set(["cancel_booking", "reject_booking"]);

function apiPath(path: string): string {
  if (typeof window === "undefined") return path;
  const prefix = previewPathPrefix(window.location.hostname, window.location.pathname);
  return `${prefix ?? ""}${path}`;
}

function relativeTime(then: number, now: number): string {
  const sec = Math.max(0, Math.round((now - then) / 1000));
  if (sec < 5) return "baru saja";
  if (sec < 60) return `${sec} dtk lalu`;
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min} mnt lalu`;
  return `${Math.floor(min / 60)} j lalu`;
}

function formatUptime(seconds: number): string {
  const total = Math.max(0, Math.round(seconds));
  const hours = Math.floor(total / 3600);
  if (hours >= 1) return `${hours} jam`;
  return `${Math.floor(total / 60)} mnt`;
}

function severityOf(action: string): Severity {
  if (ERROR_ACTIONS.has(action)) return "error";
  if (WARN_ACTIONS.has(action)) return "warning";
  return "ok";
}

function toneOfSeverity(severity: Severity): Tone {
  if (severity === "error") return "danger";
  if (severity === "warning") return "warn";
  return "ok";
}

function pressureTone(value: number, warnAt: number, dangerAt: number): Tone {
  if (value >= dangerAt) return "danger";
  if (value >= warnAt) return "warn";
  return "ok";
}

function resultLabel(result: JenkinsBuild["result"]): string {
  if (result == null) return "RUNNING";
  return result;
}

function resultTone(result: JenkinsBuild["result"]): Tone {
  if (result === "SUCCESS") return "ok";
  if (result == null) return "warn";
  if (result === "NOT_BUILT") return "neutral";
  return "danger";
}

function percent(used: number, total: number): number {
  if (total <= 0) return 0;
  return Math.round(Math.min(100, Math.max(0, (used / total) * 100)));
}

function text(value: unknown): string | null {
  if (value == null || value === "") return null;
  return String(value);
}

async function readJson<T>(path: string): Promise<{ data: T | null; error: string | null }> {
  try {
    const response = await fetch(apiPath(path), {
      credentials: "include",
      headers: { accept: "application/json" },
    });
    if (!response.ok) return { data: null, error: `HTTP ${response.status}` };
    return { data: (await response.json()) as T, error: null };
  } catch {
    return { data: null, error: "tidak terhubung" };
  }
}

async function loadOps(): Promise<{ data: OpsSnapshot | null; error: string | null }> {
  if (!supabase) {
    const now = Date.now();
    return {
      data: {
        source: "demo",
        active: DEMO_ACTIVE,
        pending: DEMO_PENDING,
        errors24h: demoErrorCount(now),
        logs: demoLogs(now),
      },
      error: null,
    };
  }

  try {
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const [active, pending, errors, logs] = await Promise.all([
      supabase.from("bookings").select("id", { count: "exact", head: true }).eq("status", "in_progress"),
      supabase.from("bookings").select("id", { count: "exact", head: true }).eq("status", "pending"),
      supabase
        .from("audit_logs")
        .select("id", { count: "exact", head: true })
        .in("action", ["login_failed", "auto_cancel_no_show"])
        .gte("created_at", since),
      supabase
        .from("audit_logs")
        .select("id, action, resource_type, resource_id, ip_address, created_at")
        .order("created_at", { ascending: false })
        .limit(8),
    ]);
    const message =
      active.error?.message || pending.error?.message || errors.error?.message || logs.error?.message;
    if (message) return { data: null, error: message };
    const rows = (logs.data ?? []).map((row) => ({
      id: String(row.id),
      action: String(row.action ?? ""),
      resource_type: text(row.resource_type),
      resource_id: text(row.resource_id),
      ip_address: text(row.ip_address),
      created_at: String(row.created_at ?? ""),
    }));
    return {
      data: {
        source: "supabase",
        active: active.count ?? 0,
        pending: pending.count ?? 0,
        errors24h: errors.count ?? 0,
        logs: rows,
      },
      error: null,
    };
  } catch (error) {
    return { data: null, error: error instanceof Error ? error.message : "gagal memuat log" };
  }
}

const TONE_TEXT: Record<Tone, string> = {
  ok: "text-green-600 dark:text-green-400",
  warn: "text-yellow-600 dark:text-yellow-400",
  danger: "text-red-600 dark:text-red-400",
  neutral: "text-ink",
};

const TONE_STRIP: Record<Tone, string> = {
  ok: "bg-green-600",
  warn: "bg-yellow-500",
  danger: "bg-red-600",
  neutral: "bg-line",
};

const TONE_FILL: Record<Tone, string> = {
  ok: "bg-green-600",
  warn: "bg-yellow-500",
  danger: "bg-red-600",
  neutral: "bg-line",
};

const TONE_DOT: Record<Tone, string> = {
  ok: "bg-green-600",
  warn: "bg-yellow-500",
  danger: "bg-red-600",
  neutral: "bg-gray-400",
};

const TONE_BADGE: Record<Tone, string> = {
  ok: "bg-green-50 text-green-600 dark:bg-green-950/40 dark:text-green-400",
  warn: "bg-yellow-50 text-yellow-600 dark:bg-yellow-950/40 dark:text-yellow-400",
  danger: "bg-red-50 text-red-600 dark:bg-red-950/40 dark:text-red-400",
  neutral: "bg-gray-100 text-gray-500 dark:bg-white/10 dark:text-gray-300",
};

function MetricCard({
  label,
  value,
  sub,
  tone,
}: {
  label: string;
  value: string;
  sub: string;
  tone: Tone;
}) {
  return (
    <article className="relative overflow-hidden rounded-xl border border-line bg-card p-4 shadow-card">
      <span className={`absolute inset-x-0 top-0 h-0.5 ${TONE_STRIP[tone]}`} aria-hidden />
      <p className="text-xs text-muted">{label}</p>
      <p className={`mt-2 text-metric font-medium tabular-nums ${TONE_TEXT[tone]}`}>{value}</p>
      <p className="mt-1 text-xs text-muted">{sub}</p>
    </article>
  );
}

function Meter({
  label,
  value,
  warnAt,
  dangerAt,
}: {
  label: string;
  value: number;
  warnAt: number;
  dangerAt: number;
}) {
  const pct = Math.round(Math.min(100, Math.max(0, value)));
  const tone = pressureTone(pct, warnAt, dangerAt);
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3 text-xs">
        <span className="text-ink">{label}</span>
        <span className={`font-medium tabular-nums ${TONE_TEXT[tone]}`}>{pct}%</span>
      </div>
      <div
        className="mt-1.5 h-2 overflow-hidden rounded-full bg-track"
        role="meter"
        aria-valuenow={pct}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={label}
      >
        <div
          className={`h-full rounded-full transition-[width] duration-200 ease-out motion-reduce:transition-none ${TONE_FILL[tone]}`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

function StatusPill({
  label,
  tone,
  pulse,
}: {
  label: string;
  tone: Tone;
  pulse?: boolean;
}) {
  return (
    <span
      className={`inline-flex h-8 items-center gap-1.5 rounded-full px-2.5 text-xs font-medium ${TONE_BADGE[tone]}`}
    >
      <span className="relative flex size-1.5" aria-hidden>
        {pulse ? (
          <span className="absolute inline-flex size-full animate-ping rounded-full bg-current opacity-50 motion-reduce:hidden" />
        ) : null}
        <span className={`relative size-1.5 rounded-full ${TONE_DOT[tone]}`} />
      </span>
      {label}
    </span>
  );
}

interface ChartRow {
  label: string;
  seconds: number;
  result: string;
  fill: string;
  description: string;
}

function chartRows(builds: JenkinsBuild[]): ChartRow[] {
  return [...builds]
    .sort((a, b) => a.number - b.number)
    .map((build) => {
      const tone = resultTone(build.result);
      const fill =
        tone === "ok" ? "var(--ok)" : tone === "warn" ? "var(--warn)" : tone === "danger" ? "var(--danger)" : "var(--muted)";
      return {
        label: `#${build.number}`,
        seconds: Math.max(0, Math.round(build.duration / 1000)),
        result: resultLabel(build.result),
        fill,
        description: build.description,
      };
    });
}

function BuildChart({ builds }: { builds: JenkinsBuild[] }) {
  const rows = chartRows(builds);
  return (
    <div className="mt-4">
      <div className="h-56 w-full min-w-0">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={rows} margin={{ top: 8, right: 4, left: 0, bottom: 0 }}>
            <XAxis
              dataKey="label"
              tick={{ fill: "var(--muted)", fontSize: 12 }}
              axisLine={{ stroke: "var(--line)" }}
              tickLine={false}
              interval={0}
            />
            <YAxis
              tick={{ fill: "var(--muted)", fontSize: 12 }}
              axisLine={false}
              tickLine={false}
              allowDecimals={false}
              width={36}
            />
            <Tooltip
              cursor={{ fill: "var(--track)" }}
              content={({ active, payload, label }) => {
                if (!active || !payload?.length) return null;
                const row = payload[0]?.payload as ChartRow | undefined;
                if (!row) return null;
                return (
                  <div className="rounded-lg border border-line bg-card px-3 py-2 text-xs shadow-card">
                    <p className="font-medium text-ink">{label}</p>
                    <p className="mt-0.5 tabular-nums text-muted">
                      {row.result} · {row.seconds} dtk
                    </p>
                    {row.description ? <p className="mt-0.5 text-muted">{row.description}</p> : null}
                  </div>
                );
              }}
            />
            <Bar dataKey="seconds" radius={[4, 4, 0, 0]} maxBarSize={28} isAnimationActive={false}>
              {rows.map((row) => (
                <Cell key={row.label} fill={row.fill} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
      <div className="mt-2 flex items-center gap-4 text-xs text-muted">
        <span className="inline-flex items-center gap-1.5">
          <span className="size-2 rounded-sm bg-green-600" aria-hidden />
          Sukses
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="size-2 rounded-sm bg-red-600" aria-hidden />
          Gagal
        </span>
        <span className="ml-auto tabular-nums">detik</span>
      </div>
      <p className="sr-only">
        {rows.map((row) => `${row.label} ${row.result} ${row.seconds} detik`).join(", ")}
      </p>
    </div>
  );
}

function LogRow({ log, now }: { log: AuditLog; now: number }) {
  const severity = severityOf(log.action);
  const tone = toneOfSeverity(severity);
  const resource = log.resource_type
    ? `${log.resource_type} #${log.resource_id ?? "—"}`
    : (log.ip_address ?? "—");
  const when = Number.isNaN(Date.parse(log.created_at))
    ? "—"
    : relativeTime(Date.parse(log.created_at), now);

  return (
    <div className="border-t border-line py-3">
      <div className="flex items-start gap-3 sm:hidden">
        <span className={`mt-1.5 size-2 shrink-0 rounded-full ${TONE_DOT[tone]}`} aria-hidden />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-medium text-ink">{log.action}</span>
            <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${TONE_BADGE[tone]}`}>
              {severity}
            </span>
          </div>
          <div className="mt-1 flex items-baseline justify-between gap-3 text-xs text-muted">
            <span className="truncate">{resource}</span>
            <span className="shrink-0 tabular-nums">{when}</span>
          </div>
        </div>
      </div>
      <div className="hidden grid-cols-[auto_minmax(0,1.4fr)_minmax(0,1fr)_auto_auto] items-center gap-3 sm:grid">
        <span className={`size-2 rounded-full ${TONE_DOT[tone]}`} aria-hidden />
        <span className="truncate text-sm font-medium text-ink">{log.action}</span>
        <span className="truncate text-xs text-muted">{resource}</span>
        <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${TONE_BADGE[tone]}`}>
          {severity}
        </span>
        <span className="text-xs tabular-nums text-muted">{when}</span>
      </div>
    </div>
  );
}

function SkeletonBlock({ className }: { className: string }) {
  return <div className={`animate-pulse rounded-md bg-track ${className}`} />;
}

function useTheme() {
  const [dark, setDark] = useState(false);
  useEffect(() => {
    setDark(document.documentElement.classList.contains("dark"));
  }, []);
  const toggle = () => {
    const next = !document.documentElement.classList.contains("dark");
    document.documentElement.classList.toggle("dark", next);
    try {
      localStorage.setItem("monitoring-theme", next ? "dark" : "light");
    } catch {
      console.warn("[theme] Preference persistence unavailable for this session.");
    }
    setDark(next);
  };
  return { dark, toggle };
}

export function MonitoringDashboard({ initial }: { initial: MonitoringSnapshot }) {
  const { dark, toggle } = useTheme();
  const [phase, setPhase] = useState<"loading" | "ready">("ready");
  const [refreshing, setRefreshing] = useState(false);
  const [now, setNow] = useState<number | null>(initial.fetchedAt);
  const [fetchedAt, setFetchedAt] = useState<number | null>(initial.fetchedAt);
  const [health, setHealth] = useState<HealthPayload | null>(initial.health);
  const [builds, setBuilds] = useState<JenkinsBuild[]>(initial.jenkins?.builds ?? []);
  const [jenkinsSource, setJenkinsSource] = useState<"jenkins" | "demo">(
    initial.jenkins?.source === "jenkins" ? "jenkins" : "demo",
  );
  const [ops, setOps] = useState<OpsSnapshot | null>(initial.ops);
  const [errors, setErrors] = useState<string[]>(initial.errors);
  const loadRef = useRef<(manual: boolean) => Promise<void>>(async () => {});

  useEffect(() => {
    let cancelled = false;
    let seq = 0;
    let channel: RealtimeChannel | null = null;
    const client = supabase;

    const load = async (manual: boolean) => {
      const id = ++seq;
      if (manual) setRefreshing(true);
      const [healthResult, jenkinsResult, opsResult] = await Promise.all([
        readJson<HealthPayload>("/api/v1/health"),
        readJson<JenkinsPayload>("/api/v1/admin/jenkins/builds"),
        loadOps(),
      ]);
      if (cancelled || id !== seq) return;

      if (healthResult.data) setHealth(healthResult.data);
      if (jenkinsResult.data) {
        setBuilds(jenkinsResult.data.builds ?? []);
        setJenkinsSource(jenkinsResult.data.source === "jenkins" ? "jenkins" : "demo");
      }
      if (opsResult.data) setOps(opsResult.data);

      const nextErrors = [
        healthResult.error ? `Server health ${healthResult.error}` : null,
        jenkinsResult.error ? `Jenkins ${jenkinsResult.error}` : null,
        opsResult.error ? `Supabase ${opsResult.error}` : null,
      ].filter((item): item is string => Boolean(item));
      setErrors(nextErrors);
      setFetchedAt(Date.now());
      setPhase("ready");
      setRefreshing(false);
    };

    setNow(Date.now());
    loadRef.current = load;
    void load(false);

    const poll = window.setInterval(() => void load(false), 30_000);
    const clock = window.setInterval(() => setNow(Date.now()), 1000);

    if (client) {
      const run = () => void load(false);
      channel = client
        .channel("monitoring-dashboard")
        .on("postgres_changes", { event: "INSERT", schema: "public", table: "bookings" }, run)
        .on("postgres_changes", { event: "UPDATE", schema: "public", table: "bookings" }, run)
        .on("postgres_changes", { event: "INSERT", schema: "public", table: "audit_logs" }, run)
        .on("postgres_changes", { event: "UPDATE", schema: "public", table: "audit_logs" }, run)
        .subscribe();
    }

    return () => {
      cancelled = true;
      window.clearInterval(poll);
      window.clearInterval(clock);
      if (channel && client) void client.removeChannel(channel);
    };
  }, []);

  const latest = [...builds].sort((a, b) => b.number - a.number)[0];
  const cpu = health ? Math.round(health.cpu) : 0;
  const ramPct = health ? percent(health.ram.used, health.ram.total) : 0;
  const storagePct = health ? percent(health.storage.used, health.storage.total) : 0;
  const active = ops?.active ?? 0;
  const pending = ops?.pending ?? 0;
  const errorCount = ops?.errors24h ?? 0;
  const configured = Boolean(supabase);

  const supabaseTone: Tone = !configured
    ? "neutral"
    : health?.db === "error" || errors.some((item) => item.startsWith("Supabase"))
      ? "danger"
      : "ok";
  const supabaseLabel = !configured
    ? "Supabase demo"
    : supabaseTone === "danger"
      ? "Supabase error"
      : "Supabase connected";

  const serverWarning =
    phase === "ready" &&
    (!health ||
      errors.some((item) => item.startsWith("Server")) ||
      cpu >= 90 ||
      ramPct >= 90 ||
      (configured && health.db === "error"));
  const serverTone: Tone = phase !== "ready" ? "neutral" : serverWarning ? "warn" : "ok";
  const serverLabel =
    phase !== "ready" ? "Server …" : serverTone === "ok" ? "Server healthy" : "Server warning";

  const age =
    fetchedAt != null && now != null ? `diperbarui ${relativeTime(fetchedAt, now)}` : "memuat data…";

  const demoNote =
    phase === "ready" && (ops?.source === "demo" || jenkinsSource === "demo")
      ? ops?.source === "demo" && jenkinsSource === "demo"
        ? "Booking, log, dan riwayat build ditampilkan sebagai contoh. Kesehatan server dibaca langsung dari mesin ini."
        : ops?.source === "demo"
          ? "Booking dan log ditampilkan sebagai contoh sampai Supabase terhubung."
          : "Riwayat build ditampilkan sebagai contoh sampai Jenkins terhubung."
      : null;

  return (
    <main className="min-h-screen bg-paper text-ink">
      <div className="h-1 bg-accent" />
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-4 px-4 py-5 sm:gap-5 sm:px-6 sm:py-8">
        <header className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="flex min-w-0 items-start gap-3">
            <span
              className="grid size-11 shrink-0 place-items-center overflow-hidden rounded-xl bg-accent font-display text-lg leading-none text-on-accent"
              aria-hidden
            >
              P
            </span>
            <div className="min-w-0">
              <p className="text-xs tracking-widest text-muted uppercase">Perpustakaan · operasi</p>
              <h1 className="mt-1 text-3xl leading-tight font-medium text-ink sm:text-4xl">
                System monitoring
              </h1>
              <p className="mt-1 text-sm text-muted">Booking ruangan perpustakaan · {age}</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <StatusPill label={supabaseLabel} tone={supabaseTone} pulse={supabaseTone === "ok"} />
            <StatusPill label={serverLabel} tone={serverTone} pulse={serverTone === "ok"} />
            <button
              type="button"
              onClick={toggle}
              aria-pressed={dark}
              aria-label={dark ? "Mode terang" : "Mode gelap"}
              className="inline-flex size-11 items-center justify-center rounded-full border border-line bg-card text-ink"
            >
              {dark ? <Sun className="size-4" /> : <Moon className="size-4" />}
            </button>
            <button
              type="button"
              onClick={() => void loadRef.current(true)}
              className="inline-flex h-11 items-center gap-2 rounded-full bg-accent px-4 text-sm font-medium text-on-accent transition-opacity duration-150 hover:opacity-90 disabled:opacity-60"
              disabled={refreshing}
            >
              <RefreshCw className={`size-4 ${refreshing ? "animate-spin" : ""}`} />
              Refresh
            </button>
          </div>
        </header>

        {errors.length > 0 ? (
          <div
            role="alert"
            className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-600 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-400"
          >
            Gagal memuat sebagian data. {errors.join(" · ")}
          </div>
        ) : null}

        {demoNote ? (
          <p className="rounded-xl border border-line bg-card px-4 py-3 text-xs leading-relaxed text-muted">
            {demoNote}
          </p>
        ) : null}

        {phase === "loading" ? (
          <div className="flex flex-col gap-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
              {Array.from({ length: 4 }, (_, index) => (
                <div key={index} className="rounded-xl border border-line bg-card p-4">
                  <SkeletonBlock className="h-3 w-24" />
                  <SkeletonBlock className="mt-3 h-7 w-20" />
                  <SkeletonBlock className="mt-2 h-3 w-36" />
                </div>
              ))}
            </div>
            <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
              <div className="h-72 rounded-xl border border-line bg-card" />
              <div className="h-72 rounded-xl border border-line bg-card" />
            </div>
          </div>
        ) : (
          <>
            <section aria-label="Ringkasan" className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <MetricCard
                label="Pipeline terakhir"
                value={latest ? resultLabel(latest.result) : "—"}
                sub={
                  latest && now != null
                    ? `build #${latest.number} · ${relativeTime(latest.timestamp, now)}`
                    : "Tidak ada build"
                }
                tone={latest ? resultTone(latest.result) : "neutral"}
              />
              <MetricCard
                label="Server health"
                value={health ? `CPU ${cpu}%` : "—"}
                sub={
                  health
                    ? `RAM ${health.ram.used.toFixed(1)} / ${health.ram.total.toFixed(1)} GB · uptime ${formatUptime(health.uptime)}`
                    : "Menunggu metrik"
                }
                tone={health ? pressureTone(cpu, 70, 90) : "neutral"}
              />
              <MetricCard
                label="Booking aktif"
                value={String(active)}
                sub={`${pending} menunggu persetujuan`}
                tone="neutral"
              />
              <MetricCard
                label="Error 24 jam"
                value={String(errorCount)}
                sub="login_failed + auto_cancel"
                tone={errorCount > 0 ? "danger" : "neutral"}
              />
            </section>

            <section className="grid grid-cols-1 gap-3 lg:grid-cols-2">
              <article className="min-w-0 rounded-xl border border-line bg-card p-4 shadow-card">
                <h2 className="text-sm font-medium text-ink">Riwayat build Jenkins</h2>
                {jenkinsSource === "demo" ? (
                  <p className="mt-1 text-xs text-muted">Contoh 10 build terakhir.</p>
                ) : null}
                {builds.length === 0 ? (
                  <p className="py-16 text-center text-sm text-muted">Tidak ada data build.</p>
                ) : (
                  <BuildChart builds={builds} />
                )}
              </article>

              <article className="rounded-xl border border-line bg-card p-4 shadow-card">
                <h2 className="text-sm font-medium text-ink">Utilisasi server</h2>
                <div className="mt-4 flex flex-col gap-4">
                  <Meter label="CPU" value={cpu} warnAt={70} dangerAt={90} />
                  <Meter label="RAM" value={ramPct} warnAt={70} dangerAt={90} />
                  <Meter label="Storage" value={storagePct} warnAt={60} dangerAt={85} />
                </div>
                <div className="mt-5 flex items-center justify-between border-t border-line pt-3 text-xs">
                  <span className="text-ink">Supabase DB</span>
                  <span className={`inline-flex items-center gap-1.5 font-medium ${TONE_TEXT[supabaseTone]}`}>
                    <span className={`size-1.5 rounded-full ${TONE_DOT[supabaseTone]}`} aria-hidden />
                    {configured ? (supabaseTone === "danger" ? "error" : "connected") : "demo"}
                  </span>
                </div>
              </article>
            </section>

            <section className="rounded-xl border border-line bg-card p-4 shadow-card">
              <div className="flex items-baseline justify-between gap-3">
                <h2 className="text-sm font-medium text-ink">Log aktivitas terbaru</h2>
                <p className="text-xs text-muted">8 entri terakhir</p>
              </div>
              {ops && ops.logs.length > 0 && now != null ? (
                <div className="mt-1" role="table" aria-label="Log aktivitas terbaru">
                  <div className="hidden grid-cols-[auto_minmax(0,1.4fr)_minmax(0,1fr)_auto_auto] gap-3 pt-3 text-xs text-muted sm:grid">
                    <span aria-hidden />
                    <span>Aksi</span>
                    <span>Sumber</span>
                    <span>Tingkat</span>
                    <span>Waktu</span>
                  </div>
                  {ops.logs.map((log) => (
                    <LogRow key={log.id} log={log} now={now} />
                  ))}
                </div>
              ) : (
                <p className="py-16 text-center text-sm text-muted">Tidak ada log.</p>
              )}
            </section>
          </>
        )}
      </div>
    </main>
  );
}
