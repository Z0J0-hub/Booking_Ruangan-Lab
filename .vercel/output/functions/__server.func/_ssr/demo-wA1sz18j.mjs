//#region node_modules/.nitro/vite/services/ssr/assets/demo-wA1sz18j.js
var ERROR_ACTIONS = /* @__PURE__ */ new Set(["login_failed", "auto_cancel_no_show"]);
var LOG_TEMPLATES = [
	{
		action: "check_in",
		resource_type: "booking",
		resource_id: "1048",
		ip_address: null,
		minutesAgo: 3
	},
	{
		action: "approve_booking",
		resource_type: "booking",
		resource_id: "1047",
		ip_address: null,
		minutesAgo: 14
	},
	{
		action: "login_failed",
		resource_type: null,
		resource_id: null,
		ip_address: "182.253.12.44",
		minutesAgo: 22
	},
	{
		action: "create_booking",
		resource_type: "booking",
		resource_id: "1049",
		ip_address: null,
		minutesAgo: 41
	},
	{
		action: "cancel_booking",
		resource_type: "booking",
		resource_id: "1033",
		ip_address: null,
		minutesAgo: 55
	},
	{
		action: "reject_booking",
		resource_type: "booking",
		resource_id: "1030",
		ip_address: null,
		minutesAgo: 78
	},
	{
		action: "auto_cancel_no_show",
		resource_type: "booking",
		resource_id: "1028",
		ip_address: null,
		minutesAgo: 140
	},
	{
		action: "check_in",
		resource_type: "booking",
		resource_id: "1022",
		ip_address: null,
		minutesAgo: 200
	}
];
function demoLogs(now = Date.now()) {
	return LOG_TEMPLATES.map((row, index) => ({
		id: `demo-${index + 1}`,
		action: row.action,
		resource_type: row.resource_type,
		resource_id: row.resource_id,
		ip_address: row.ip_address,
		created_at: (/* @__PURE__ */ new Date(now - row.minutesAgo * 6e4)).toISOString()
	}));
}
function demoErrorCount(now = Date.now()) {
	const cutoff = now - 864e5;
	return demoLogs(now).filter((row) => ERROR_ACTIONS.has(row.action) && Date.parse(row.created_at) >= cutoff).length;
}
var DEMO_RESULTS = [
	"SUCCESS",
	"SUCCESS",
	"FAILURE",
	"SUCCESS",
	"SUCCESS",
	"UNSTABLE",
	"SUCCESS",
	"SUCCESS",
	"FAILURE",
	"SUCCESS"
];
/** Newest first, matching the Jenkins API order. */
function demoBuilds(now = Date.now()) {
	return DEMO_RESULTS.map((result, index) => ({
		number: 48 - index,
		result,
		timestamp: now - (index * 47 + 12) * 6e4,
		duration: (52 + index * 17 % 95) * 1e3,
		description: result === "SUCCESS" ? "lint + test" : "npm test"
	}));
}
//#endregion
export { demoErrorCount as n, demoLogs as r, demoBuilds as t };
