import { t as __exportAll } from "./rolldown-runtime-D7D4PA-g.mjs";
import { t as demoBuilds } from "./demo-wA1sz18j.mjs";
//#region node_modules/.nitro/vite/services/ssr/assets/jenkins.server-BxFOin6C.js
var jenkins_server_exports = /* @__PURE__ */ __exportAll({
	getJenkinsBuilds: () => getJenkinsBuilds,
	jenkinsResponse: () => jenkinsResponse,
	rejectIfNotAdmin: () => rejectIfNotAdmin
});
var RESULTS = /* @__PURE__ */ new Set([
	"SUCCESS",
	"FAILURE",
	"UNSTABLE",
	"NOT_BUILT"
]);
function json(body, status = 200) {
	return new Response(JSON.stringify(body), {
		status,
		headers: {
			"content-type": "application/json; charset=utf-8",
			"cache-control": "no-store"
		}
	});
}
/**
* Optional admin gate. Set ADMIN_API_TOKEN on the server to require
* `Authorization: Bearer <token>`. Unset (this preview) leaves the route open
* so the monitoring page can read it. Jenkins credentials stay server-side.
*/
function rejectIfNotAdmin(request) {
	const token = process.env.ADMIN_API_TOKEN?.trim();
	if (!token) return null;
	if ((request.headers.get("authorization") ?? "") === `Bearer ${token}`) return null;
	return json({ error: "unauthorized" }, 401);
}
function parseResult(value) {
	if (value == null) return null;
	if (typeof value === "string" && RESULTS.has(value)) return value;
	return null;
}
function asNumber(value) {
	const n = typeof value === "number" ? value : Number(value);
	return Number.isFinite(n) ? n : 0;
}
function normalize(raw) {
	const record = raw && typeof raw === "object" ? raw : {};
	const list = Array.isArray(record.builds) ? record.builds : [];
	const builds = [];
	for (const item of list) {
		if (!item || typeof item !== "object") continue;
		const row = item;
		builds.push({
			number: Math.round(asNumber(row.number)),
			result: parseResult(row.result),
			timestamp: Math.round(asNumber(row.timestamp)),
			duration: Math.max(0, Math.round(asNumber(row.duration))),
			description: typeof row.description === "string" ? row.description : ""
		});
	}
	return builds.slice(0, 10);
}
async function getJenkinsBuilds() {
	const base = process.env.JENKINS_URL?.trim().replace(/\/$/, "") ?? "";
	const job = (process.env.JENKINS_JOB || process.env.JOB_NAME || "").trim();
	const user = process.env.JENKINS_USER?.trim() ?? "";
	const token = process.env.JENKINS_TOKEN?.trim() ?? "";
	if (!base || !job || !user || !token) return {
		builds: demoBuilds(),
		source: "demo"
	};
	const url = `${base}/job/${job.split("/").filter(Boolean).map(encodeURIComponent).join("/job/")}/api/json?tree=${encodeURIComponent("builds[number,result,timestamp,duration,description]{0,10}")}`;
	const auth = Buffer.from(`${user}:${token}`).toString("base64");
	const response = await fetch(url, {
		headers: {
			Authorization: `Basic ${auth}`,
			Accept: "application/json"
		},
		signal: AbortSignal.timeout(8e3)
	});
	if (!response.ok) throw new Error(`Jenkins HTTP ${response.status}`);
	return {
		builds: normalize(await response.json()),
		source: "jenkins"
	};
}
function jenkinsResponse(result) {
	return result.then((body) => json(body)).catch(() => json({
		builds: [],
		source: "jenkins"
	}, 502));
}
//#endregion
export { rejectIfNotAdmin as i, jenkinsResponse as n, jenkins_server_exports as r, getJenkinsBuilds as t };
