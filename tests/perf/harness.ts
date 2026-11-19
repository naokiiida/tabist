import { writeFileSync } from "node:fs";
import type { BrowserContext, CDPSession, Page } from "@playwright/test";
import type { Session } from "../../src/types/session";

/**
 * In-page probes for UX metrics, installed before any app script runs.
 * Everything is measured from the page's own clock (performance.now(), whose
 * origin is navigation start) so Playwright's IPC overhead never counts.
 */
function installProbes() {
	type Entry = PerformanceEntry & Record<string, unknown>;
	const w = window as unknown as { __perf: Record<string, unknown> };
	const longTasks: { start: number; duration: number }[] = [];
	const frames: { start: number; duration: number; blocking: number }[] = [];
	const events: Record<string, number | string>[] = [];
	const paints: Record<string, number> = {};
	const inputs: { type: string; ts: number }[] = [];
	const observe = (type: string, fn: (e: Entry) => void, extra = {}) => {
		try {
			new PerformanceObserver((list) => {
				for (const e of list.getEntries()) fn(e as Entry);
			}).observe({ type, buffered: true, ...extra } as PerformanceObserverInit);
		} catch {
			// entry type not supported in this browser
		}
	};
	observe("longtask", (e) =>
		longTasks.push({ start: e.startTime, duration: e.duration }),
	);
	observe("long-animation-frame", (e) =>
		frames.push({
			start: e.startTime,
			duration: e.duration,
			blocking: e.blockingDuration as number,
		}),
	);
	observe(
		"event",
		(e) =>
			events.push({
				name: e.name,
				start: e.startTime,
				duration: e.duration,
				processing: (e.processingEnd as number) - (e.processingStart as number),
			}),
		{ durationThreshold: 16 },
	);
	observe("paint", (e) => {
		paints[e.name] = e.startTime;
	});
	observe("largest-contentful-paint", (e) => {
		paints.lcp = e.startTime;
	});
	for (const type of ["pointerdown", "click", "keydown", "input"]) {
		addEventListener(
			type,
			(e) => {
				inputs.push({ type, ts: e.timeStamp });
			},
			{ capture: true },
		);
	}

	/**
	 * Resolves just after the first paint in which `sel` matches [min, max]
	 * nodes. With `trigger`, only frames after that input event count and
	 * `input` is its timestamp.
	 */
	function frameWhen(
		sel: string,
		min = 1,
		max = Number.POSITIVE_INFINITY,
		trigger?: string,
	) {
		const from = inputs.length;
		return new Promise<{
			frame: number;
			painted: number;
			count: number;
			input?: number;
		}>((resolve) => {
			const tick = () => {
				const input = trigger
					? inputs.slice(from).find((i) => i.type === trigger)
					: undefined;
				const count =
					trigger && !input ? -1 : document.querySelectorAll(sel).length;
				if (count >= min && count <= max) {
					const frame = performance.now();
					// A message posted from rAF is delivered after that frame paints
					const ch = new MessageChannel();
					ch.port1.onmessage = () =>
						resolve({
							frame,
							painted: performance.now(),
							count,
							input: input?.ts,
						});
					ch.port2.postMessage(0);
				} else requestAnimationFrame(tick);
			};
			requestAnimationFrame(tick);
		});
	}

	// First frame showing a screenful of saved rows (FMP for the index tab)
	const fmp = frameWhen(".session-card .tab-item", 25);

	w.__perf = {
		longTasks,
		frames,
		events,
		paints,
		fmp,
		frameWhen,
	};
}

export async function installPerfProbes(page: Page) {
	await page.addInitScript(installProbes);
}

export type StorageFormat = "v1" | "v2";

export interface SeedOptions {
	format?: StorageFormat;
	/**
	 * v2 only: the marker's version. 3 (the default, steady state) leaves the
	 * sessions as given; 2 is a v0.3.0 store, whose `data:` favicons the
	 * next storage access prunes.
	 */
	schema?: number;
	/**
	 * v2 only: also keep `sessions` as the frozen v1 `tabist_sessions` backup,
	 * with its fingerprint in the marker, as the v1 → v2 migration leaves it.
	 */
	legacy?: boolean;
}

/**
 * Replaces all extension storage with `sessions`. "v2" (the default, steady
 * state) writes per-session keys, the index and the schema marker; "v1"
 * writes only the legacy `tabist_sessions` array, so the next storage access
 * migrates it. Runs under the app's migrate and index locks so an in-flight
 * migration or repair can't interleave with the seed. `page` must be an
 * extension page; reload it (or open a new one) to read the seed.
 */
export async function seedSessions(
	page: Page,
	sessions: Session[],
	{ format = "v2", schema = 3, legacy = false }: SeedOptions = {},
) {
	await page.evaluate(
		async ({ data, format, schema, legacy }) => {
			await navigator.locks.request("tabist:migrate", () =>
				navigator.locks.request("tabist:index", async () => {
					const local = chrome.storage.local;
					await local.clear();
					await chrome.storage.session.clear();
					if (format === "v1") {
						await local.set({ tabist_sessions: data });
						return;
					}
					const sorted = [...data].sort((a, b) => b.createdAt - a.createdAt);
					const items: Record<string, unknown> = {
						"tabist:index": sorted.map((s) => s.id),
					};
					for (const s of sorted) items[`tabist:s:${s.id}`] = s;
					await local.set(items);
					let fingerprint = null;
					if (legacy) {
						// The same fingerprint migrate.ts records
						await local.set({ tabist_sessions: data });
						const digest = await crypto.subtle.digest(
							"SHA-256",
							new TextEncoder().encode(JSON.stringify(data)),
						);
						fingerprint = {
							count: data.length,
							bytes: await local.getBytesInUse("tabist_sessions"),
							maxUpdatedAt: Math.max(
								0,
								...data.map((s) => s.updatedAt ?? s.createdAt),
							),
							sha256: Array.from(new Uint8Array(digest), (b) =>
								b.toString(16).padStart(2, "0"),
							).join(""),
						};
					}
					await local.set({
						"tabist:schema": {
							version: schema,
							migratedAt: Date.now(),
							legacy: fingerprint,
						},
					});
				}),
			);
		},
		{ data: sessions, format, schema, legacy },
	);
}

/** Every stored session in index order (v2), read straight from storage. */
export async function readStoredSessions(page: Page): Promise<Session[]> {
	return page.evaluate(async () => {
		const { "tabist:index": ids = [] } =
			await chrome.storage.local.get("tabist:index");
		const keys = (ids as string[]).map((id) => `tabist:s:${id}`);
		const rows = keys.length ? await chrome.storage.local.get(keys) : {};
		return keys.flatMap((k) => (rows[k] ? [rows[k] as Session] : []));
	});
}

export interface LoadResult {
	/** navigation start → first painted frame with a screenful of rows */
	fmp: number;
	/** navigation start → end of the last >50 ms long task (≥ fmp) */
	interactive: number;
	longTasks: { start: number; duration: number }[];
	fcp: number | undefined;
	lcp: number | undefined;
	marks: Record<string, number>;
}

/** Reloads the page and reports FMP and time-to-interactive. */
export async function measureLoad(
	page: Page,
	quietMs = 1500,
): Promise<LoadResult> {
	await page.reload({ waitUntil: "commit" });
	return page.evaluate(async (quiet) => {
		const p = (window as unknown as { __perf: Record<string, unknown> })
			.__perf as {
			fmp: Promise<{ painted: number }>;
			longTasks: { start: number; duration: number }[];
			paints: Record<string, number>;
		};
		const { painted } = await p.fmp;
		// Wait for a quiet window with no long task before calling it interactive
		let seen = -1;
		while (seen !== p.longTasks.length) {
			seen = p.longTasks.length;
			await new Promise((r) => setTimeout(r, quiet));
		}
		const lastEnd = Math.max(
			0,
			...p.longTasks.map((t) => t.start + t.duration),
		);
		const marks: Record<string, number> = {};
		for (const m of performance.getEntriesByType("mark"))
			marks[m.name] = m.startTime;
		return {
			fmp: painted,
			interactive: Math.max(painted, lastEnd),
			longTasks: p.longTasks.slice(),
			fcp: p.paints["first-contentful-paint"],
			lcp: p.paints.lcp,
			marks,
		};
	}, quietMs);
}

export interface InteractionResult {
	/** trigger input timestamp → first paint where `sel` matched */
	latency: number;
	/** Event Timing duration (the INP candidate), when ≥16 ms */
	inp: number | undefined;
	/** trigger input → end of the last long task it caused */
	settled: number;
	count: number;
}

/**
 * Runs `act` (real input through Playwright) and measures from the `trigger`
 * input event's timestamp to the first painted frame where `sel` matches
 * [min, max] nodes; with the default `sel` that is simply the next paint.
 */
export async function measureInteraction(
	page: Page,
	act: () => Promise<void>,
	{
		sel = "body",
		min = 1,
		max = Number.POSITIVE_INFINITY,
		trigger = "click",
		quietMs = 400,
	}: {
		sel?: string;
		min?: number;
		max?: number;
		trigger?: string;
		quietMs?: number;
	} = {},
): Promise<InteractionResult> {
	await page.evaluate(
		([s, lo, hi, trig]) => {
			const w = window as unknown as Record<string, unknown>;
			const p = w.__perf as {
				frameWhen: (...a: unknown[]) => Promise<unknown>;
				events: unknown[];
				longTasks: unknown[];
			};
			p.events.length = 0;
			w.__ltFrom = p.longTasks.length;
			w.__pending = p.frameWhen(s, lo, hi ?? Number.POSITIVE_INFINITY, trig);
		},
		[sel, min, Number.isFinite(max) ? max : null, trigger] as const,
	);
	await act();
	return page.evaluate(async (quiet) => {
		const w = window as unknown as Record<string, unknown>;
		const p = w.__perf as {
			events: { duration: number }[];
			longTasks: { start: number; duration: number }[];
		};
		const r = (await w.__pending) as {
			painted: number;
			count: number;
			input: number;
		};
		let seen = -1;
		while (seen !== p.longTasks.length) {
			seen = p.longTasks.length;
			await new Promise((res) => setTimeout(res, quiet));
		}
		const tasks = p.longTasks.slice(w.__ltFrom as number);
		const lastEnd = Math.max(0, ...tasks.map((t) => t.start + t.duration));
		const inp = p.events.length
			? Math.max(...p.events.map((e) => e.duration))
			: undefined;
		return {
			latency: r.painted - r.input,
			inp,
			settled: Math.max(r.painted, lastEnd) - r.input,
			count: r.count,
		};
	}, quietMs);
}

export async function throttleCpu(cdp: CDPSession, rate: number) {
	await cdp.send("Emulation.setCPUThrottlingRate", { rate });
}

export const TRACE_CATEGORIES = [
	"devtools.timeline",
	"v8.execute",
	"disabled-by-default-devtools.timeline",
	"disabled-by-default-devtools.timeline.frame",
	"blink.user_timing",
	"loading",
	"latencyInfo",
	"disabled-by-default-v8.cpu_profiler",
];

/** Records a Chrome trace (open in DevTools Performance or Perfetto). */
export async function withTrace<T>(
	context: BrowserContext,
	page: Page,
	file: string,
	fn: () => Promise<T>,
): Promise<T> {
	const cdp = await context.newCDPSession(page);
	const chunks: unknown[] = [];
	cdp.on("Tracing.dataCollected", (e) => chunks.push(...e.value));
	const done = new Promise<void>((r) =>
		cdp.once("Tracing.tracingComplete", () => r()),
	);
	await cdp.send("Tracing.start", {
		transferMode: "ReportEvents",
		traceConfig: { includedCategories: TRACE_CATEGORIES },
	});
	try {
		return await fn();
	} finally {
		await cdp.send("Tracing.end");
		await done;
		writeFileSync(file, JSON.stringify({ traceEvents: chunks }));
		await cdp.detach();
	}
}

export function percentile(values: number[], p: number): number {
	const s = values.filter(Number.isFinite).sort((a, b) => a - b);
	if (!s.length) return Number.NaN;
	return s[Math.min(s.length - 1, Math.ceil((p / 100) * s.length) - 1)];
}
