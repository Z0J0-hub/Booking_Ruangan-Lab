import { t as __exportAll } from "./rolldown-runtime-D7D4PA-g.mjs";
import { readFile, statfs } from "node:fs/promises";
import os from "node:os";
//#region node_modules/.nitro/vite/services/ssr/assets/health.server-B89_G_B0.js
var health_server_exports = /* @__PURE__ */ __exportAll({ getHealth: () => getHealth });
function round1(value) {
	if (!Number.isFinite(value)) return 0;
	return Math.round(value * 10) / 10;
}
function sampleCpu(ms = 100) {
	const snap = () => os.cpus().map((cpu) => {
		const times = cpu.times;
		const total = times.user + times.nice + times.sys + times.idle + times.irq;
		return {
			idle: times.idle,
			total
		};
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
async function memoryGb() {
	const totalBytes = os.totalmem();
	let available = os.freemem();
	try {
		const text = await readFile("/proc/meminfo", "utf8");
		const match = /^MemAvailable:\s+(\d+)\s+kB/m.exec(text);
		if (match) available = Number(match[1]) * 1024;
	} catch {}
	const used = Math.max(0, totalBytes - available);
	const gb = 1024 ** 3;
	return {
		used: round1(used / gb),
		total: round1(totalBytes / gb)
	};
}
async function storageGb() {
	try {
		const stats = await statfs("/");
		const total = Number(stats.blocks) * Number(stats.bsize);
		const free = Number(stats.bavail) * Number(stats.bsize);
		const used = Math.max(0, total - free);
		const gb = 1024 ** 3;
		return {
			used: round1(used / gb),
			total: round1(total / gb)
		};
	} catch {
		return {
			used: 0,
			total: 0
		};
	}
}
function supabaseProbeTarget() {
	const env = {
		"BASE_URL": "/",
		"DEV": false,
		"MODE": "production",
		"PROD": true,
		"SSR": true,
		"TSS_DEV_SERVER": "false",
		"TSS_DEV_SSR_STYLES_BASEPATH": "/",
		"TSS_DEV_SSR_STYLES_ENABLED": "true",
		"TSS_DISABLE_CSRF_MIDDLEWARE_WARNING": "false",
		"TSS_INLINE_CSS_ENABLED": "false",
		"TSS_ROUTER_BASEPATH": "",
		"TSS_SERVER_FN_BASE": "/_serverFn/",
		"VITE_AUTH_ENABLED": "false",
		"VITE_DEV_SERVER_HOST": "0.0.0.0"
	};
	const url = (process.env.SUPABASE_URL || env.VITE_SUPABASE_URL || "").trim();
	const key = (process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY || env.VITE_SUPABASE_ANON_KEY || "").trim();
	if (!url || !key) return null;
	return {
		url: url.replace(/\/$/, ""),
		key
	};
}
async function probeDb() {
	const target = supabaseProbeTarget();
	if (!target) return "connected";
	try {
		return (await fetch(`${target.url}/rest/v1/bookings?select=id&limit=1`, {
			headers: {
				apikey: target.key,
				Authorization: `Bearer ${target.key}`,
				Accept: "application/json"
			},
			signal: AbortSignal.timeout(4e3)
		})).ok ? "connected" : "error";
	} catch {
		return "error";
	}
}
async function getHealth() {
	const [cpu, ram, storage, db] = await Promise.all([
		sampleCpu(100),
		memoryGb(),
		storageGb(),
		probeDb()
	]);
	return {
		cpu,
		ram,
		storage,
		uptime: Math.round(os.uptime()),
		db
	};
}
//#endregion
export { health_server_exports as n, getHealth as t };
