//#region node_modules/.nitro/vite/services/ssr/assets/_tanstack-start-manifest_v-BJtu43v-.js
var tsrStartManifest = () => ({ routes: {
	__root__: {
		filePath: "/workspace/src/routes/__root.tsx",
		children: [
			"/",
			"/admin/monitoring",
			"/api/v1/health",
			"/api/v1/admin/jenkins/builds"
		],
		preloads: ["/assets/index-CzM8gYb0.js"],
		scripts: [{ attrs: {
			type: "module",
			async: !0,
			src: "/assets/index-CzM8gYb0.js"
		} }]
	},
	"/": {
		filePath: "/workspace/src/routes/index.tsx",
		children: void 0,
		preloads: ["/assets/routes-D3RMtBS5.js", "/assets/MonitoringDashboard-eG0KbLd9.js"]
	},
	"/admin/monitoring": {
		filePath: "/workspace/src/routes/admin/monitoring.tsx",
		children: void 0,
		preloads: ["/assets/monitoring-C4BUPAJM.js", "/assets/MonitoringDashboard-eG0KbLd9.js"]
	}
} });
//#endregion
export { tsrStartManifest };
