import { i as __toESM } from "../_runtime.mjs";
import { n as demoErrorCount, r as demoLogs } from "./demo-wA1sz18j.mjs";
import { b as require_jsx_runtime, q as require_react } from "../_libs/@tanstack/react-router+[...].mjs";
import { i as Moon, n as Sun, r as RefreshCw } from "../_libs/lucide-react.mjs";
import { i as previewPathPrefix } from "./router-CAASbeOL.mjs";
import { a as Cell, i as Bar, n as YAxis, o as ResponsiveContainer, r as XAxis, s as Tooltip, t as BarChart } from "../_libs/recharts+[...].mjs";
//#region node_modules/.nitro/vite/services/ssr/assets/MonitoringDashboard-BC0Y6x8A.js
var import_react = /* @__PURE__ */ __toESM(require_react());
var import_jsx_runtime = require_jsx_runtime();
var ERROR_ACTIONS = /* @__PURE__ */ new Set(["login_failed", "auto_cancel_no_show"]);
var WARN_ACTIONS = /* @__PURE__ */ new Set(["cancel_booking", "reject_booking"]);
function apiPath(path) {
	if (typeof window === "undefined") return path;
	return `${previewPathPrefix(window.location.hostname, window.location.pathname) ?? ""}${path}`;
}
function relativeTime(then, now) {
	const sec = Math.max(0, Math.round((now - then) / 1e3));
	if (sec < 5) return "baru saja";
	if (sec < 60) return `${sec} dtk lalu`;
	const min = Math.floor(sec / 60);
	if (min < 60) return `${min} mnt lalu`;
	return `${Math.floor(min / 60)} j lalu`;
}
function formatUptime(seconds) {
	const total = Math.max(0, Math.round(seconds));
	const hours = Math.floor(total / 3600);
	if (hours >= 1) return `${hours} jam`;
	return `${Math.floor(total / 60)} mnt`;
}
function severityOf(action) {
	if (ERROR_ACTIONS.has(action)) return "error";
	if (WARN_ACTIONS.has(action)) return "warning";
	return "ok";
}
function toneOfSeverity(severity) {
	if (severity === "error") return "danger";
	if (severity === "warning") return "warn";
	return "ok";
}
function pressureTone(value, warnAt, dangerAt) {
	if (value >= dangerAt) return "danger";
	if (value >= warnAt) return "warn";
	return "ok";
}
function resultLabel(result) {
	if (result == null) return "RUNNING";
	return result;
}
function resultTone(result) {
	if (result === "SUCCESS") return "ok";
	if (result == null) return "warn";
	if (result === "NOT_BUILT") return "neutral";
	return "danger";
}
function percent(used, total) {
	if (total <= 0) return 0;
	return Math.round(Math.min(100, Math.max(0, used / total * 100)));
}
async function readJson(path) {
	try {
		const response = await fetch(apiPath(path), {
			credentials: "include",
			headers: { accept: "application/json" }
		});
		if (!response.ok) return {
			data: null,
			error: `HTTP ${response.status}`
		};
		return {
			data: await response.json(),
			error: null
		};
	} catch {
		return {
			data: null,
			error: "tidak terhubung"
		};
	}
}
async function loadOps() {
	{
		const now = Date.now();
		return {
			data: {
				source: "demo",
				active: 6,
				pending: 3,
				errors24h: demoErrorCount(now),
				logs: demoLogs(now)
			},
			error: null
		};
	}
}
var TONE_TEXT = {
	ok: "text-green-600 dark:text-green-400",
	warn: "text-yellow-600 dark:text-yellow-400",
	danger: "text-red-600 dark:text-red-400",
	neutral: "text-ink"
};
var TONE_STRIP = {
	ok: "bg-green-600",
	warn: "bg-yellow-500",
	danger: "bg-red-600",
	neutral: "bg-line"
};
var TONE_FILL = {
	ok: "bg-green-600",
	warn: "bg-yellow-500",
	danger: "bg-red-600",
	neutral: "bg-line"
};
var TONE_DOT = {
	ok: "bg-green-600",
	warn: "bg-yellow-500",
	danger: "bg-red-600",
	neutral: "bg-gray-400"
};
var TONE_BADGE = {
	ok: "bg-green-50 text-green-600 dark:bg-green-950/40 dark:text-green-400",
	warn: "bg-yellow-50 text-yellow-600 dark:bg-yellow-950/40 dark:text-yellow-400",
	danger: "bg-red-50 text-red-600 dark:bg-red-950/40 dark:text-red-400",
	neutral: "bg-gray-100 text-gray-500 dark:bg-white/10 dark:text-gray-300"
};
function MetricCard({ label, value, sub, tone }) {
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("article", {
		className: "relative overflow-hidden rounded-xl border border-line bg-card p-4 shadow-card",
		children: [
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
				className: `absolute inset-x-0 top-0 h-0.5 ${TONE_STRIP[tone]}`,
				"aria-hidden": true
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
				className: "text-xs text-muted",
				children: label
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
				className: `mt-2 text-metric font-medium tabular-nums ${TONE_TEXT[tone]}`,
				children: value
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
				className: "mt-1 text-xs text-muted",
				children: sub
			})
		]
	});
}
function Meter({ label, value, warnAt, dangerAt }) {
	const pct = Math.round(Math.min(100, Math.max(0, value)));
	const tone = pressureTone(pct, warnAt, dangerAt);
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
		className: "flex items-baseline justify-between gap-3 text-xs",
		children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
			className: "text-ink",
			children: label
		}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
			className: `font-medium tabular-nums ${TONE_TEXT[tone]}`,
			children: [pct, "%"]
		})]
	}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
		className: "mt-1.5 h-2 overflow-hidden rounded-full bg-track",
		role: "meter",
		"aria-valuenow": pct,
		"aria-valuemin": 0,
		"aria-valuemax": 100,
		"aria-label": label,
		children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
			className: `h-full rounded-full transition-[width] duration-200 ease-out motion-reduce:transition-none ${TONE_FILL[tone]}`,
			style: { width: `${pct}%` }
		})
	})] });
}
function StatusPill({ label, tone, pulse }) {
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
		className: `inline-flex h-8 items-center gap-1.5 rounded-full px-2.5 text-xs font-medium ${TONE_BADGE[tone]}`,
		children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
			className: "relative flex size-1.5",
			"aria-hidden": true,
			children: [pulse ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: "absolute inline-flex size-full animate-ping rounded-full bg-current opacity-50 motion-reduce:hidden" }) : null, /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: `relative size-1.5 rounded-full ${TONE_DOT[tone]}` })]
		}), label]
	});
}
function chartRows(builds) {
	return [...builds].sort((a, b) => a.number - b.number).map((build) => {
		const tone = resultTone(build.result);
		const fill = tone === "ok" ? "var(--ok)" : tone === "warn" ? "var(--warn)" : tone === "danger" ? "var(--danger)" : "var(--muted)";
		return {
			label: `#${build.number}`,
			seconds: Math.max(0, Math.round(build.duration / 1e3)),
			result: resultLabel(build.result),
			fill,
			description: build.description
		};
	});
}
function BuildChart({ builds }) {
	const rows = chartRows(builds);
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
		className: "mt-4",
		children: [
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
				className: "h-56 w-full min-w-0",
				children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(ResponsiveContainer, {
					width: "100%",
					height: "100%",
					children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(BarChart, {
						data: rows,
						margin: {
							top: 8,
							right: 4,
							left: 0,
							bottom: 0
						},
						children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)(XAxis, {
								dataKey: "label",
								tick: {
									fill: "var(--muted)",
									fontSize: 12
								},
								axisLine: { stroke: "var(--line)" },
								tickLine: false,
								interval: 0
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)(YAxis, {
								tick: {
									fill: "var(--muted)",
									fontSize: 12
								},
								axisLine: false,
								tickLine: false,
								allowDecimals: false,
								width: 36
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Tooltip, {
								cursor: { fill: "var(--track)" },
								content: ({ active, payload, label }) => {
									if (!active || !payload?.length) return null;
									const row = payload[0]?.payload;
									if (!row) return null;
									return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
										className: "rounded-lg border border-line bg-card px-3 py-2 text-xs shadow-card",
										children: [
											/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
												className: "font-medium text-ink",
												children: label
											}),
											/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", {
												className: "mt-0.5 tabular-nums text-muted",
												children: [
													row.result,
													" · ",
													row.seconds,
													" dtk"
												]
											}),
											row.description ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
												className: "mt-0.5 text-muted",
												children: row.description
											}) : null
										]
									});
								}
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Bar, {
								dataKey: "seconds",
								radius: [
									4,
									4,
									0,
									0
								],
								maxBarSize: 28,
								isAnimationActive: false,
								children: rows.map((row) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Cell, { fill: row.fill }, row.label))
							})
						]
					})
				})
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "mt-2 flex items-center gap-4 text-xs text-muted",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
						className: "inline-flex items-center gap-1.5",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
							className: "size-2 rounded-sm bg-green-600",
							"aria-hidden": true
						}), "Sukses"]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
						className: "inline-flex items-center gap-1.5",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
							className: "size-2 rounded-sm bg-red-600",
							"aria-hidden": true
						}), "Gagal"]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
						className: "ml-auto tabular-nums",
						children: "detik"
					})
				]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
				className: "sr-only",
				children: rows.map((row) => `${row.label} ${row.result} ${row.seconds} detik`).join(", ")
			})
		]
	});
}
function LogRow({ log, now }) {
	const severity = severityOf(log.action);
	const tone = toneOfSeverity(severity);
	const resource = log.resource_type ? `${log.resource_type} #${log.resource_id ?? "—"}` : log.ip_address ?? "—";
	const when = Number.isNaN(Date.parse(log.created_at)) ? "—" : relativeTime(Date.parse(log.created_at), now);
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
		className: "border-t border-line py-3",
		children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
			className: "flex items-start gap-3 sm:hidden",
			children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
				className: `mt-1.5 size-2 shrink-0 rounded-full ${TONE_DOT[tone]}`,
				"aria-hidden": true
			}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "min-w-0 flex-1",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "flex flex-wrap items-center gap-2",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
						className: "text-sm font-medium text-ink",
						children: log.action
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
						className: `rounded-full px-2 py-0.5 text-xs font-medium ${TONE_BADGE[tone]}`,
						children: severity
					})]
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "mt-1 flex items-baseline justify-between gap-3 text-xs text-muted",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
						className: "truncate",
						children: resource
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
						className: "shrink-0 tabular-nums",
						children: when
					})]
				})]
			})]
		}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
			className: "hidden grid-cols-[auto_minmax(0,1.4fr)_minmax(0,1fr)_auto_auto] items-center gap-3 sm:grid",
			children: [
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
					className: `size-2 rounded-full ${TONE_DOT[tone]}`,
					"aria-hidden": true
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
					className: "truncate text-sm font-medium text-ink",
					children: log.action
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
					className: "truncate text-xs text-muted",
					children: resource
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
					className: `rounded-full px-2 py-0.5 text-xs font-medium ${TONE_BADGE[tone]}`,
					children: severity
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
					className: "text-xs tabular-nums text-muted",
					children: when
				})
			]
		})]
	});
}
function SkeletonBlock({ className }) {
	return /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { className: `animate-pulse rounded-md bg-track ${className}` });
}
function useTheme() {
	const [dark, setDark] = (0, import_react.useState)(false);
	(0, import_react.useEffect)(() => {
		setDark(document.documentElement.classList.contains("dark"));
	}, []);
	const toggle = () => {
		const next = !document.documentElement.classList.contains("dark");
		document.documentElement.classList.toggle("dark", next);
		try {
			localStorage.setItem("monitoring-theme", next ? "dark" : "light");
		} catch {}
		setDark(next);
	};
	return {
		dark,
		toggle
	};
}
function MonitoringDashboard({ initial }) {
	const { dark, toggle } = useTheme();
	const [phase, setPhase] = (0, import_react.useState)("ready");
	const [refreshing, setRefreshing] = (0, import_react.useState)(false);
	const [now, setNow] = (0, import_react.useState)(initial.fetchedAt);
	const [fetchedAt, setFetchedAt] = (0, import_react.useState)(initial.fetchedAt);
	const [health, setHealth] = (0, import_react.useState)(initial.health);
	const [builds, setBuilds] = (0, import_react.useState)(initial.jenkins?.builds ?? []);
	const [jenkinsSource, setJenkinsSource] = (0, import_react.useState)(initial.jenkins?.source === "jenkins" ? "jenkins" : "demo");
	const [ops, setOps] = (0, import_react.useState)(initial.ops);
	const [errors, setErrors] = (0, import_react.useState)(initial.errors);
	const loadRef = (0, import_react.useRef)(async () => {});
	(0, import_react.useEffect)(() => {
		let cancelled = false;
		let seq = 0;
		const load = async (manual) => {
			const id = ++seq;
			if (manual) setRefreshing(true);
			const [healthResult, jenkinsResult, opsResult] = await Promise.all([
				readJson("/api/v1/health"),
				readJson("/api/v1/admin/jenkins/builds"),
				loadOps()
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
				opsResult.error ? `Supabase ${opsResult.error}` : null
			].filter((item) => Boolean(item));
			setErrors(nextErrors);
			setFetchedAt(Date.now());
			setPhase("ready");
			setRefreshing(false);
		};
		setNow(Date.now());
		loadRef.current = load;
		load(false);
		const poll = window.setInterval(() => void load(false), 3e4);
		const clock = window.setInterval(() => setNow(Date.now()), 1e3);
		return () => {
			cancelled = true;
			window.clearInterval(poll);
			window.clearInterval(clock);
		};
	}, []);
	const latest = [...builds].sort((a, b) => b.number - a.number)[0];
	const cpu = health ? Math.round(health.cpu) : 0;
	const ramPct = health ? percent(health.ram.used, health.ram.total) : 0;
	const storagePct = health ? percent(health.storage.used, health.storage.total) : 0;
	const active = ops?.active ?? 0;
	const pending = ops?.pending ?? 0;
	const errorCount = ops?.errors24h ?? 0;
	const configured = Boolean(null);
	const supabaseTone = !configured ? "neutral" : health?.db === "error" || errors.some((item) => item.startsWith("Supabase")) ? "danger" : "ok";
	const supabaseLabel = !configured ? "Supabase demo" : supabaseTone === "danger" ? "Supabase error" : "Supabase connected";
	const serverWarning = phase === "ready" && (!health || errors.some((item) => item.startsWith("Server")) || cpu >= 90 || ramPct >= 90 || configured && health.db === "error");
	const serverTone = phase !== "ready" ? "neutral" : serverWarning ? "warn" : "ok";
	const serverLabel = phase !== "ready" ? "Server …" : serverTone === "ok" ? "Server healthy" : "Server warning";
	const age = fetchedAt != null && now != null ? `diperbarui ${relativeTime(fetchedAt, now)}` : "memuat data…";
	const demoNote = phase === "ready" && (ops?.source === "demo" || jenkinsSource === "demo") ? ops?.source === "demo" && jenkinsSource === "demo" ? "Booking, log, dan riwayat build ditampilkan sebagai contoh. Kesehatan server dibaca langsung dari mesin ini." : ops?.source === "demo" ? "Booking dan log ditampilkan sebagai contoh sampai Supabase terhubung." : "Riwayat build ditampilkan sebagai contoh sampai Jenkins terhubung." : null;
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("main", {
		className: "min-h-screen bg-paper text-ink",
		children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { className: "h-1 bg-accent" }), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
			className: "mx-auto flex w-full max-w-6xl flex-col gap-4 px-4 py-5 sm:gap-5 sm:px-6 sm:py-8",
			children: [
				/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("header", {
					className: "flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "flex min-w-0 items-start gap-3",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
							className: "grid size-11 shrink-0 place-items-center overflow-hidden rounded-xl bg-accent font-display text-lg leading-none text-on-accent",
							"aria-hidden": true,
							children: "P"
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "min-w-0",
							children: [
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
									className: "text-xs tracking-widest text-muted uppercase",
									children: "Perpustakaan · operasi"
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h1", {
									className: "mt-1 text-3xl leading-tight font-medium text-ink sm:text-4xl",
									children: "System monitoring"
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", {
									className: "mt-1 text-sm text-muted",
									children: ["Booking ruangan perpustakaan · ", age]
								})
							]
						})]
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "flex flex-wrap items-center gap-2",
						children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)(StatusPill, {
								label: supabaseLabel,
								tone: supabaseTone,
								pulse: supabaseTone === "ok"
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)(StatusPill, {
								label: serverLabel,
								tone: serverTone,
								pulse: serverTone === "ok"
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
								type: "button",
								onClick: toggle,
								"aria-pressed": dark,
								"aria-label": dark ? "Mode terang" : "Mode gelap",
								className: "inline-flex size-11 items-center justify-center rounded-full border border-line bg-card text-ink",
								children: dark ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Sun, { className: "size-4" }) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Moon, { className: "size-4" })
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
								type: "button",
								onClick: () => void loadRef.current(true),
								className: "inline-flex h-11 items-center gap-2 rounded-full bg-accent px-4 text-sm font-medium text-on-accent transition-opacity duration-150 hover:opacity-90 disabled:opacity-60",
								disabled: refreshing,
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(RefreshCw, { className: `size-4 ${refreshing ? "animate-spin" : ""}` }), "Refresh"]
							})
						]
					})]
				}),
				errors.length > 0 ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					role: "alert",
					className: "rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-600 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-400",
					children: ["Gagal memuat sebagian data. ", errors.join(" · ")]
				}) : null,
				demoNote ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
					className: "rounded-xl border border-line bg-card px-4 py-3 text-xs leading-relaxed text-muted",
					children: demoNote
				}) : null,
				phase === "loading" ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "flex flex-col gap-4",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
						className: "grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4",
						children: Array.from({ length: 4 }, (_, index) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "rounded-xl border border-line bg-card p-4",
							children: [
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)(SkeletonBlock, { className: "h-3 w-24" }),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)(SkeletonBlock, { className: "mt-3 h-7 w-20" }),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)(SkeletonBlock, { className: "mt-2 h-3 w-36" })
							]
						}, index))
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "grid grid-cols-1 gap-3 lg:grid-cols-2",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { className: "h-72 rounded-xl border border-line bg-card" }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { className: "h-72 rounded-xl border border-line bg-card" })]
					})]
				}) : /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("section", {
						"aria-label": "Ringkasan",
						className: "grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4",
						children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)(MetricCard, {
								label: "Pipeline terakhir",
								value: latest ? resultLabel(latest.result) : "—",
								sub: latest && now != null ? `build #${latest.number} · ${relativeTime(latest.timestamp, now)}` : "Tidak ada build",
								tone: latest ? resultTone(latest.result) : "neutral"
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)(MetricCard, {
								label: "Server health",
								value: health ? `CPU ${cpu}%` : "—",
								sub: health ? `RAM ${health.ram.used.toFixed(1)} / ${health.ram.total.toFixed(1)} GB · uptime ${formatUptime(health.uptime)}` : "Menunggu metrik",
								tone: health ? pressureTone(cpu, 70, 90) : "neutral"
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)(MetricCard, {
								label: "Booking aktif",
								value: String(active),
								sub: `${pending} menunggu persetujuan`,
								tone: "neutral"
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)(MetricCard, {
								label: "Error 24 jam",
								value: String(errorCount),
								sub: "login_failed + auto_cancel",
								tone: errorCount > 0 ? "danger" : "neutral"
							})
						]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("section", {
						className: "grid grid-cols-1 gap-3 lg:grid-cols-2",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("article", {
							className: "min-w-0 rounded-xl border border-line bg-card p-4 shadow-card",
							children: [
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h2", {
									className: "text-sm font-medium text-ink",
									children: "Riwayat build Jenkins"
								}),
								jenkinsSource === "demo" ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
									className: "mt-1 text-xs text-muted",
									children: "Contoh 10 build terakhir."
								}) : null,
								builds.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
									className: "py-16 text-center text-sm text-muted",
									children: "Tidak ada data build."
								}) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)(BuildChart, { builds })
							]
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("article", {
							className: "rounded-xl border border-line bg-card p-4 shadow-card",
							children: [
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h2", {
									className: "text-sm font-medium text-ink",
									children: "Utilisasi server"
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "mt-4 flex flex-col gap-4",
									children: [
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Meter, {
											label: "CPU",
											value: cpu,
											warnAt: 70,
											dangerAt: 90
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Meter, {
											label: "RAM",
											value: ramPct,
											warnAt: 70,
											dangerAt: 90
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Meter, {
											label: "Storage",
											value: storagePct,
											warnAt: 60,
											dangerAt: 85
										})
									]
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "mt-5 flex items-center justify-between border-t border-line pt-3 text-xs",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
										className: "text-ink",
										children: "Supabase DB"
									}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
										className: `inline-flex items-center gap-1.5 font-medium ${TONE_TEXT[supabaseTone]}`,
										children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
											className: `size-1.5 rounded-full ${TONE_DOT[supabaseTone]}`,
											"aria-hidden": true
										}), configured ? supabaseTone === "danger" ? "error" : "connected" : "demo"]
									})]
								})
							]
						})]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("section", {
						className: "rounded-xl border border-line bg-card p-4 shadow-card",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "flex items-baseline justify-between gap-3",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h2", {
								className: "text-sm font-medium text-ink",
								children: "Log aktivitas terbaru"
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
								className: "text-xs text-muted",
								children: "8 entri terakhir"
							})]
						}), ops && ops.logs.length > 0 && now != null ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "mt-1",
							role: "table",
							"aria-label": "Log aktivitas terbaru",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "hidden grid-cols-[auto_minmax(0,1.4fr)_minmax(0,1fr)_auto_auto] gap-3 pt-3 text-xs text-muted sm:grid",
								children: [
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { "aria-hidden": true }),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "Aksi" }),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "Sumber" }),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "Tingkat" }),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "Waktu" })
								]
							}), ops.logs.map((log) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)(LogRow, {
								log,
								now
							}, log.id))]
						}) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
							className: "py-16 text-center text-sm text-muted",
							children: "Tidak ada log."
						})]
					})
				] })
			]
		})]
	});
}
//#endregion
export { MonitoringDashboard as t };
