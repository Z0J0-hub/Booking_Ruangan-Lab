import { readFile } from "node:fs/promises";
import { statfs } from "node:fs/promises";
import os from "node:os";
import type { HealthPayload } from "./types";

function round1(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * 10) / 10;
}

function sampleCpu(ms = 100): Promise<number> {
  const snap = () =>
    os.cpus().map((cpu) => {
      const times = cpu.times;
      const total = times.user + times.nice + times.sys + times.idle + times.irq;
      return { idle: times.idle, total };
    });

  const first = snap();
  return new Promise((resolve) => {
    setTimeout(() => {
      const second = snap();
      let idle = 0;
      let total = 0;
      const count = Math.min(first.length, second.length);
      for (let i = 0; i < count; i += 1) {
        idle += second[i].idle - first[i].idle;
        total += second[i].total - first[i].total;
      }
      if (total <= 0) {
        resolve(0);
        return;
      }
      const pct = (1 - idle / total) * 100;
      resolve(Math.round(Math.min(100, Math.max(0, pct))));
    }, ms);
  });
}

async function memoryGb(): Promise<{ used: number; total: number }> {
  const totalBytes = os.totalmem();
  let available = os.freemem();
  try {
    const text = await readFile("/proc/meminfo", "utf8");
    const match = /^MemAvailable:\s+(\d+)\s+kB/m.exec(text);
    if (match) available = Number(match[1]) * 1024;
  } catch {
    // freemem is the fallback when meminfo is unreadable
  }
  const used = Math.max(0, totalBytes - available);
  const gb = 1024 ** 3;
  return { used: round1(used / gb), total: round1(totalBytes / gb) };
}

async function storageGb(): Promise<{ used: number; total: number }> {
  try {
    const stats = await statfs("/");
    const total = Number(stats.blocks) * Number(stats.bsize);
    const free = Number(stats.bavail) * Number(stats.bsize);
    const used = Math.max(0, total - free);
    const gb = 1024 ** 3;
    return { used: round1(used / gb), total: round1(total / gb) };
  } catch {
    return { used: 0, total: 0 };
  }
}

function supabaseProbeTarget(): { url: string; key: string } | null {
  const env = import.meta.env;
  const url = (process.env.SUPABASE_URL || env.VITE_SUPABASE_URL || "").trim();
  const key = (
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_ANON_KEY ||
    env.VITE_SUPABASE_ANON_KEY ||
    ""
  ).trim();
  if (!url || !key) return null;
  return { url: url.replace(/\/$/, ""), key };
}

async function probeDb(): Promise<"connected" | "error"> {
  const target = supabaseProbeTarget();
  // Unconfigured is not a failed connection — the page labels that state itself.
  if (!target) return "connected";
  try {
    const response = await fetch(`${target.url}/rest/v1/bookings?select=id&limit=1`, {
      headers: {
        apikey: target.key,
        Authorization: `Bearer ${target.key}`,
        Accept: "application/json",
      },
      signal: AbortSignal.timeout(4000),
    });
    return response.ok ? "connected" : "error";
  } catch {
    return "error";
  }
}

export async function getHealth(): Promise<HealthPayload> {
  const [cpu, ram, storage, db] = await Promise.all([
    sampleCpu(100),
    memoryGb(),
    storageGb(),
    probeDb(),
  ]);
  return {
    cpu,
    ram,
    storage,
    uptime: Math.round(os.uptime()),
    db,
  };
}
