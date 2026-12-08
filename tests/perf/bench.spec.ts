import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { BrowserContext, Page } from "@playwright/test";
import type { Session } from "../../src/types/session";
import { expect, test } from "../fixtures";
import { makeRealisticSessions, REAL_SHAPE, STRESS_SHAPE } from "./fixture";
import {
	installPerfProbes,
	measureInteraction,
	measureLoad,
	percentile,
	seedSessions,
	throttleCpu,
	withTrace,
} from "./harness";

/**
 * Full UX benchmark (J1–J6), p50/p95 at 1× and 4× CPU, plus one trace per
 * journey. Opt-in, it takes minutes:
 *
 *   PERF_BENCH=1 PERF_OUT=/tmp/perf pnpm test tests/perf/bench.spec.ts
 *
 * PERF_SHAPE=stress doubles the data; TABIST_PERF_DATA=<gitignored .json>
 * measures a real export (Tabist backup array) instead of the fixture;
 * TABIST_DIST=<dir> measures another build.
 */
test.skip(!process.env.PERF_BENCH, "set PERF_BENCH=1 to run the benchmark");
test.setTimeout(1_800_000);

const OUT = process.env.PERF_OUT ?? path.resolve("test-results/perf");
const RUNS = Number(process.env.PERF_RUNS ?? 7);
const CPU = (process.env.PERF_CPU ?? "1,4").split(",").map(Number);

function loadData(): Session[] {
	if (process.env.TABIST_PERF_DATA) {
		return JSON.parse(readFileSync(process.env.TABIST_PERF_DATA, "utf8"));
	}
	return makeRealisticSessions(
		process.env.PERF_SHAPE === "stress" ? STRESS_SHAPE : REAL_SHAPE,
	);
}

type Results = Record<string, number[]>;

/** PERF_ONLY=J2,J5 runs just those journeys */
const want = (j: string) =>
	!process.env.PERF_ONLY || process.env.PERF_ONLY.split(",").includes(j);

const log = (...a: unknown[]) => {
	if (process.env.PERF_DEBUG)
		console.log(new Date().toISOString().slice(11, 19), ...a);
};

async function journeys(
	context: BrowserContext,
	page: Page,
	cpu: number,
	rec: (k: string, v: number) => void,
	trace: (name: string, fn: () => Promise<unknown>) => Promise<void>,
) {
	// Journey keys keep the old "Nightly Sleep" name so results still compare
	// with earlier runs; the rail shows it as "Nightly". Tag rows are left out
	// (a "nightly" tag would match too)
	const nav = (name: string) =>
		page.locator(".rail-nav .nav-item:not(.tag-item)", {
			hasText: name === "Nightly Sleep" ? "Nightly" : name,
		});

	log("J1", cpu);
	// J1 / J1b: open the index tab
	for (let r = 0; r < (want("J1") ? RUNS : 0); r++) {
		const load = await measureLoad(page);
		rec("J1 FMP (nav→rows painted)", load.fmp);
		rec("J1b interactive (no >50ms task)", load.interactive);
		rec("J1 long tasks (count)", load.longTasks.length);
		rec(
			"J1 longest task",
			Math.max(0, ...load.longTasks.map((t) => t.duration)),
		);
		for (const [k, v] of Object.entries(load.marks)) rec(`J1 mark ${k}`, v);
	}
	if (want("J1")) await trace("J1-load", () => measureLoad(page));

	log("J2", cpu);
	// J2: filter switches and back to All
	const filters = ["Starred", "Pinned", "Nightly Sleep"];
	const j2 = async (r: number) => {
		for (const f of filters) {
			log("  filter", f);
			const a = await measureInteraction(page, () => nav(f).click());
			rec(`J2 → ${f}`, a.latency);
			rec(`J2 → ${f} settled`, a.settled);
			const b = await measureInteraction(page, () => nav("Activity").click());
			rec("J2 → All", b.latency);
			rec("J2 → All settled", b.settled);
			if (b.inp) rec("J2 → All INP", b.inp);
		}
		// Tag filter and back
		const tag = page.locator(".tags-list-nav .tag-item").first();
		if (await tag.count()) {
			const a = await measureInteraction(page, () => tag.click());
			rec("J2 → tag", a.latency);
			const b = await measureInteraction(page, () => tag.click());
			rec("J2 tag → All", b.latency);
			rec("J2 tag → All settled", b.settled);
		}
		// Date range preset and clear
		await page.locator(".btn-date-toggle").click();
		const a = await measureInteraction(page, () =>
			page.locator(".date-preset").nth(2).click(),
		);
		rec("J2 → date range", a.latency);
		const b = await measureInteraction(page, () =>
			page.locator(".clear-date-btn").click(),
		);
		rec("J2 date → All", b.latency);
		rec("J2 date → All settled", b.settled);
		if (r === 0) await page.mouse.move(600, 10);
	};
	for (let r = 0; r < (want("J2") ? RUNS : 0); r++) await j2(r);
	if (want("J2"))
		await trace("J2-filter", async () => {
			await measureInteraction(page, () => nav("Starred").click());
			await measureInteraction(page, () => nav("Activity").click());
		});

	log("J3", cpu);
	// J3: search keystrokes and clear
	const input = page.locator("#main-search-input");
	const j3 = async () => {
		await input.click();
		for (const ch of ["r", "u", "s", "t"]) {
			const k = await measureInteraction(page, () => page.keyboard.press(ch), {
				trigger: "keydown",
			});
			rec("J3 keystroke", k.latency);
			rec("J3 keystroke settled", k.settled);
		}
		const c = await measureInteraction(page, () =>
			page.locator(".btn-clear-search").click(),
		);
		rec("J3 clear", c.latency);
		rec("J3 clear settled", c.settled);
	};
	for (let r = 0; r < (want("J3") ? RUNS : 0); r++) await j3();
	if (want("J3")) await trace("J3-search", j3);

	log("J4", cpu);
	// J4: wheel scroll and scrobbler drag; jank = frames longer than 16.7 ms
	const j4 = async () => {
		await page.evaluate(() => window.scrollTo(0, 0));
		await page.mouse.move(700, 450);
		const start = await page.evaluate(() => {
			const w = window as unknown as Record<string, unknown>;
			const ts: number[] = [];
			w.__frames = ts;
			const loop = (t: number) => {
				ts.push(t);
				if (w.__frames === ts) requestAnimationFrame(loop);
			};
			requestAnimationFrame(loop);
			return performance.now();
		});
		for (let i = 0; i < 60; i++) {
			await page.mouse.wheel(0, 240);
			await page.waitForTimeout(16);
		}
		// The scrubber is hidden at rest: its 24 px zone at the right edge
		// shows it
		const rail = page.locator(".scrobbler-track");
		const box = await rail.boundingBox();
		if (box) {
			const x = box.x + box.width - 12;
			await page.mouse.move(x, box.y);
			await page.mouse.down();
			for (let i = 0; i <= 40; i++) {
				await page.mouse.move(x, box.y + (box.height * i) / 40);
				await page.waitForTimeout(16);
			}
			await page.mouse.up();
		}
		const { frames, loaf } = await page.evaluate((t0) => {
			const w = window as unknown as Record<string, unknown>;
			const ts = w.__frames as number[];
			w.__frames = null;
			const p = w.__perf as { frames: { start: number; duration: number }[] };
			return {
				frames: ts.slice(1).map((t, i) => t - ts[i]),
				loaf: p.frames.filter((f) => f.start >= t0).length,
			};
		}, start);
		const slow = frames.filter((d) => d > 16.7 * 1.5).length;
		rec("J4 janky frames %", (100 * slow) / Math.max(1, frames.length));
		rec("J4 LoAF >50ms (count)", loaf);
		rec("J4 p95 frame interval", percentile(frames, 95));
	};
	for (let r = 0; r < (want("J4") ? Math.min(RUNS, 3) : 0); r++) await j4();
	if (want("J4")) await trace("J4-scroll", j4);
	await page.evaluate(() => window.scrollTo(0, 0));

	log("J5", cpu);
	// J5: open in background, select, star
	const row = (i: number) => page.locator(".session-card .tab-item").nth(i);
	// J5 measures interactions, not loading: start once every card has
	// mounted, or on a slow CPU a click can land while a mount slice moves
	// the rows under the pointer and open nothing
	await page
		.locator(".mount-spacer")
		.waitFor({ state: "detached", timeout: 120_000 });
	// Start without opened marks, so each open adds a badge
	await page.evaluate(() =>
		chrome.storage.session.remove("tabist_opened_tabs"),
	);
	await page
		.locator(".opened-indicator")
		.first()
		.waitFor({ state: "detached" });
	// Each measure watches the acted-on row only: on a slow CPU progressive
	// mounting can still be adding cards while J5 runs, so page-wide counts
	// drift and never settle on the expected value
	const rowSelector = (i: number) =>
		row(i).evaluate((e) => {
			const tabId = e.getAttribute("data-tab-id");
			const sessionId = e
				.closest("[data-session-id]")
				?.getAttribute("data-session-id");
			return `.session-card[data-session-id="${sessionId}"] .tab-item[data-tab-id="${tabId}"]`;
		});
	const j5 = async (i: number) => {
		const me = await rowSelector(i);
		log("  J5 row", i);
		const o = await measureInteraction(
			page,
			() => row(i).locator(".tab-title").click(),
			{ sel: `${me} .opened-indicator`, min: 1 },
		);
		rec("J5 open → badge", o.latency);
		log("  opened");
		const s = await measureInteraction(
			page,
			() => row(i).locator(".tab-checkbox").click(),
			{ sel: `${me}.is-selected`, min: 1 },
		);
		rec("J5 select", s.latency);
		log("  selected");
		await measureInteraction(
			page,
			() => row(i).locator(".tab-checkbox").click(),
			{
				sel: `${me}.is-selected`,
				min: 0,
				max: 0,
			},
		);
		// Toggle the star twice so every run starts from the same state
		// Watch this row only: on a slow CPU, progressive mounting can still be
		// adding cards (and their starred rows) while the star toggles, so a
		// page-wide count never settles on n ± 1
		const toggleStar = async () => {
			const { was, tabId, sessionId } = await row(i).evaluate((e) => ({
				was: e.classList.contains("is-starred"),
				tabId: e.getAttribute("data-tab-id"),
				sessionId: e
					.closest("[data-session-id]")
					?.getAttribute("data-session-id"),
			}));
			const starredRow = `.session-card[data-session-id="${sessionId}"] .tab-item[data-tab-id="${tabId}"].is-starred`;
			await row(i).hover();
			return measureInteraction(
				page,
				() => row(i).locator(".btn-tab-star").click(),
				was ? { sel: starredRow, min: 0, max: 0 } : { sel: starredRow, min: 1 },
			);
		};
		const st = await toggleStar();
		rec("J5 star → shown", st.latency);
		rec("J5 star settled", st.settled);
		log("  starred");
		await toggleStar();
		// Close the background tabs that were opened
		for (const p of context.pages())
			if (p !== page && p.url() !== "about:blank") await p.close();
	};
	for (let r = 0; r < (want("J5") ? RUNS : 0); r++) await j5(2 + r);
	if (want("J5")) await trace("J5-row", () => j5(1));

	log("J6", cpu);
	// J6: idle cost
	if (cpu === 1 && want("J6")) {
		const cdp = await context.newCDPSession(page);
		await cdp.send("Performance.enable");
		const m = async () =>
			Object.fromEntries(
				(await cdp.send("Performance.getMetrics")).metrics.map((x) => [
					x.name,
					x.value,
				]),
			);
		await page.waitForTimeout(1000);
		const a = await m();
		await page.waitForTimeout(10_000);
		const b = await m();
		rec("J6 idle 10s script ms", (b.ScriptDuration - a.ScriptDuration) * 1000);
		rec("J6 idle 10s task ms", (b.TaskDuration - a.TaskDuration) * 1000);
		await cdp.send("HeapProfiler.collectGarbage");
		await cdp.send("HeapProfiler.collectGarbage");
		const g = await m();
		rec("J6 heap after GC MB", g.JSHeapUsedSize / 1048576);
		rec("J6 DOM nodes", g.Nodes);
		await cdp.detach();
	}
}

test("UX benchmark", async ({ context, extensionId }) => {
	mkdirSync(path.join(OUT, "traces"), { recursive: true });
	const sessions = loadData();
	const label = process.env.LABEL ?? "run";
	const page = await context.newPage();
	await page.setViewportSize({ width: 1280, height: 900 });
	await installPerfProbes(page);
	await page.goto(`chrome-extension://${extensionId}/src/timeline/index.html`);
	await seedSessions(page, sessions);
	const storage = await page.evaluate(async () => {
		// The two reads getSessions() makes: the index, then every session key
		const t = performance.now();
		const { "tabist:index": ids = [] } =
			await chrome.storage.local.get("tabist:index");
		const r = await chrome.storage.local.get(
			(ids as string[]).map((id) => `tabist:s:${id}`),
		);
		const read = performance.now() - t;
		return { read, bytes: JSON.stringify(r).length };
	});
	const all: Record<string, Results> = {};
	for (const cpu of CPU) {
		const results: Results = {};
		all[`${cpu}x`] = results;
		const rec = (k: string, v: number) => {
			results[k] ??= [];
			results[k].push(v);
		};
		const cdp = await context.newCDPSession(page);
		await throttleCpu(cdp, cpu);
		await page.reload();
		await page.waitForSelector(".session-card .tab-item");
		// A fixed busy loop, to confirm the throttling holds for each journey
		const probe = () =>
			page.evaluate(() => {
				const t = performance.now();
				let x = 0;
				for (let i = 0; i < 3e6; i++) x += Math.sqrt(i);
				return performance.now() - t + x * 0;
			});
		rec("cpu probe ms", await probe());
		await journeys(context, page, cpu, rec, async (name, fn) => {
			await withTrace(
				context,
				page,
				path.join(OUT, "traces", `${label}-${cpu}x-${name}.json`),
				fn,
			);
			// Tracing resets CPU throttling
			await throttleCpu(cdp, cpu);
			rec("cpu probe ms", await probe());
		});
		await throttleCpu(cdp, 1);
		await cdp.detach();
	}
	const tabs = sessions.reduce((n, s) => n + s.tabs.length, 0);
	const summary: Record<
		string,
		Record<string, { p50: number; p95: number; n: number }>
	> = {};
	for (const [cpu, results] of Object.entries(all)) {
		summary[cpu] = {};
		for (const [k, v] of Object.entries(results)) {
			summary[cpu][k] = {
				p50: percentile(v, 50),
				p95: percentile(v, 95),
				n: v.length,
			};
		}
	}
	const report = {
		label,
		sessions: sessions.length,
		tabs,
		storage,
		summary,
		raw: all,
	};
	writeFileSync(
		path.join(OUT, `${label}.json`),
		JSON.stringify(report, null, 2),
	);
	console.log(
		`\n=== ${label}: ${sessions.length} sessions / ${tabs} tabs, storage ${(storage.bytes / 1e6).toFixed(2)} MB read ${storage.read.toFixed(0)} ms ===`,
	);
	for (const [cpu, rows] of Object.entries(summary)) {
		console.log(`--- CPU ${cpu}`);
		for (const [k, v] of Object.entries(rows)) {
			console.log(
				`${k.padEnd(36)} p50 ${v.p50.toFixed(1).padStart(8)}  p95 ${v.p95.toFixed(1).padStart(8)}  (n=${v.n})`,
			);
		}
	}
	expect(tabs).toBeGreaterThan(0);
});
