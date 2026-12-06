import { n as demoErrorCount, r as demoLogs } from "./demo-wA1sz18j.mjs";
import { n as TSS_SERVER_FUNCTION, t as createServerFn } from "./ssr.mjs";
//#region node_modules/.nitro/vite/services/ssr/assets/snapshot-dU-Vm5PY.js
var createServerRpc = (serverFnMeta, splitImportFn) => {
	const url = "/_serverFn/" + serverFnMeta.id;
	return Object.assign(splitImportFn, {
		url,
		serverFnMeta,
		[TSS_SERVER_FUNCTION]: true
	});
};
function supabaseTarget() {
	const url = (process.env.SUPABASE_URL || "").trim().replace(/\/$/, "");
	const key = (process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY || "").trim();
	if (!url || !key) return null;
	return {
		url,
		key
	};
}
function countFrom(response) {
	const range = response.headers.get("content-range") ?? "";
	const total = Number(range.split("/")[1]);
	return Number.isFinite(total) ? total : 0;
}
async function liveOps(now) {
	const target = supabaseTarget();
	if (!target) return {
		data: null,
		error: null
	};
	const headers = {
		apikey: target.key,
		Authorization: `Bearer ${target.key}`,
		Accept: "application/json",
		Prefer: "count=exact"
	};
	const since = (/* @__PURE__ */ new Date(now - 864e5)).toISOString();
	const countUrl = (query) => fetch(`${target.url}/rest/v1/${query}`, { headers: {
		...headers,
		Range: "0-0"
	} });
	try {
		const [active, pending, errors, logs] = await Promise.all([
			countUrl("bookings?select=id&status=eq.in_progress"),
			countUrl("bookings?select=id&status=eq.pending"),
			countUrl(`audit_logs?select=id&action=in.(login_failed,auto_cancel_no_show)&created_at=gte.${encodeURIComponent(since)}`),
			fetch(`${target.url}/rest/v1/audit_logs?select=id,action,resource_type,resource_id,ip_address,created_at&order=created_at.desc&limit=8`, { headers })
		]);
		if (![
			active,
			pending,
			errors,
			logs
		].every((response) => response.ok)) return {
			data: null,
			error: "HTTP error"
		};
		const parsed = (await logs.json()).map((row) => ({
			id: String(row.id ?? ""),
			action: String(row.action ?? ""),
			resource_type: row.resource_type == null ? null : String(row.resource_type),
			resource_id: row.resource_id == null ? null : String(row.resource_id),
			ip_address: row.ip_address == null ? null : String(row.ip_address),
			created_at: String(row.created_at ?? "")
		}));
		return {
			data: {
				source: "supabase",
				active: countFrom(active),
				pending: countFrom(pending),
				errors24h: countFrom(errors),
				logs: parsed
			},
			error: null
		};
	} catch {
		return {
			data: null,
			error: "tidak terhubung"
		};
	}
}
var loadMonitoringSnapshot_createServerFn_handler = createServerRpc({
	id: "1b03be5ff2b2b65d89f758913455beb6d9b55de2e50b0f3c4214ae2a168012b5",
	name: "loadMonitoringSnapshot",
	filename: "src/lib/monitoring/snapshot.ts"
}, (opts) => loadMonitoringSnapshot.__executeServer(opts));
var loadMonitoringSnapshot = createServerFn({ method: "GET" }).handler(loadMonitoringSnapshot_createServerFn_handler, async () => {
	const now = Date.now();
	const errors = [];
	let health = null;
	let jenkins = null;
	const { getHealth } = await import("./health.server-B89_G_B0.mjs").then((n) => n.n);
	const { getJenkinsBuilds } = await import("./jenkins.server-BxFOin6C.mjs").then((n) => n.r);
	const [healthResult, jenkinsResult, opsResult] = await Promise.all([
		getHealth().then((value) => ({
			ok: true,
			value
		}), () => ({
			ok: false,
			value: null
		})),
		getJenkinsBuilds().then((value) => ({
			ok: true,
			value
		}), () => ({
			ok: false,
			value: null
		})),
		liveOps(now)
	]);
	if (healthResult.ok) health = healthResult.value;
	else errors.push("Server health tidak terhubung");
	if (jenkinsResult.ok) jenkins = jenkinsResult.value;
	else errors.push("Jenkins tidak terhubung");
	let ops;
	if (opsResult.data) ops = opsResult.data;
	else if (supabaseTarget()) {
		errors.push(`Supabase ${opsResult.error ?? "gagal"}`);
		ops = {
			source: "supabase",
			active: 0,
			pending: 0,
			errors24h: 0,
			logs: []
		};
	} else ops = {
		source: "demo",
		active: 6,
		pending: 3,
		errors24h: demoErrorCount(now),
		logs: demoLogs(now)
	};
	return {
		health,
		jenkins,
		ops,
		fetchedAt: now,
		errors
	};
});
//#endregion
export { loadMonitoringSnapshot_createServerFn_handler };
