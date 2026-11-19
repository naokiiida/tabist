import type { Page } from "@playwright/test";
import type { Session } from "../src/types/session";
import { expect, test } from "./fixtures";
import { makeRealisticSessions } from "./perf/fixture";
import {
	installPerfProbes,
	measureInteraction,
	measureLoad,
	seedSessions,
} from "./perf/harness";
import {
	installStorageProbes,
	jsonBytes,
	readStorageIO,
	resetStorageIO,
} from "./perf/storage-io";

/**
 * UX budgets on data shaped like a real import (234 sessions / 2,477 tabs).
 * Budgets (ms, input → next paint): J1 first rows 200, J1b interactive 500,
 * J2 filter 100, J3 keystroke 50 / clear 100, J5 row actions 50. Machines
 * running the suite vary, so medians are checked against the budget times
 * PERF_SLACK (default 2). The full benchmark lives in tests/perf/bench.spec.ts.
 */
const SLACK = Number(process.env.PERF_SLACK ?? 2);
const RUNS = 5;

const median = (v: number[]) => [...v].sort((a, b) => a - b)[v.length >> 1];

async function openTimeline(
	page: Page,
	extensionId: string,
	data = makeRealisticSessions(),
) {
	await page.setViewportSize({ width: 1280, height: 900 });
	await installPerfProbes(page);
	await page.goto(`chrome-extension://${extensionId}/src/timeline/index.html`);
	await seedSessions(page, data);
	await page.reload();
	await page.waitForSelector(".session-card .tab-item");
}

test.describe("perf budgets", () => {
	test.describe.configure({ timeout: 180_000 });

	test("J1: first rows paint and the page is interactive", async ({
		context,
		extensionId,
	}) => {
		const page = await context.newPage();
		await openTimeline(page, extensionId);
		const fmp: number[] = [];
		const interactive: number[] = [];
		for (let i = 0; i < RUNS; i++) {
			const r = await measureLoad(page, 800);
			fmp.push(r.fmp);
			interactive.push(r.interactive);
		}
		console.log(`J1 fmp ${median(fmp)} interactive ${median(interactive)}`);
		expect(median(fmp)).toBeLessThan(200 * SLACK);
		expect(median(interactive)).toBeLessThan(500 * SLACK);
	});

	test("J2/J3/J5: filters, search and row actions", async ({
		context,
		extensionId,
	}) => {
		const page = await context.newPage();
		await openTimeline(page, extensionId);
		// Let the idle-time mount finish so this measures the steady state
		await page.waitForFunction(() => !document.querySelector(".mount-spacer"));
		const nav = (name: string) =>
			page.locator(".rail-nav .nav-item", { hasText: name });
		const toFilter: number[] = [];
		const toAll: number[] = [];
		const keys: number[] = [];
		const clears: number[] = [];
		const select: number[] = [];
		const star: number[] = [];
		const row = page.locator(".session-card .tab-item").nth(3);
		const stars = ".session-card .tab-item.is-starred";
		for (let i = 0; i < RUNS; i++) {
			for (const f of ["Starred", "Nightly Sleep"]) {
				toFilter.push(
					(await measureInteraction(page, () => nav(f).click())).latency,
				);
				toAll.push(
					(await measureInteraction(page, () => nav("Activity").click()))
						.latency,
				);
			}
			await page.locator("#main-search-input").click();
			for (const ch of ["r", "u"]) {
				keys.push(
					(
						await measureInteraction(page, () => page.keyboard.press(ch), {
							trigger: "keydown",
						})
					).latency,
				);
			}
			clears.push(
				(
					await measureInteraction(page, () =>
						page.locator(".btn-clear-search").click(),
					)
				).latency,
			);
			select.push(
				(
					await measureInteraction(
						page,
						() => row.locator(".tab-checkbox").click(),
						{ sel: ".tab-item.is-selected", min: 1 },
					)
				).latency,
			);
			await row.locator(".tab-checkbox").click();
			await row.hover();
			const n = await page.locator(stars).count();
			const was = await row.evaluate((e) => e.classList.contains("is-starred"));
			star.push(
				(
					await measureInteraction(
						page,
						() => row.locator(".btn-tab-star").click(),
						was
							? { sel: stars, min: 0, max: n - 1 }
							: { sel: stars, min: n + 1 },
					)
				).latency,
			);
		}
		const report = {
			toFilter: median(toFilter),
			toAll: median(toAll),
			keystroke: median(keys),
			clear: median(clears),
			select: median(select),
			star: median(star),
		};
		console.log("J2/J3/J5", report);
		expect(report.toFilter).toBeLessThan(100 * SLACK);
		expect(report.toAll).toBeLessThan(100 * SLACK);
		expect(report.keystroke).toBeLessThan(50 * SLACK);
		expect(report.clear).toBeLessThan(100 * SLACK);
		expect(report.select).toBeLessThan(50 * SLACK);
		expect(report.star).toBeLessThan(50 * SLACK);
	});

	/**
	 * Baseline for the storage rework (docs/plans/2026-11-19-per-session-
	 * storage.md §11.3): what one star toggle in the timeline costs in
	 * chrome.storage I/O today, and how long until a second surface (the side
	 * panel) hears about it. Recorded, not budgeted; PR 2 turns these into
	 * budgets once writes are per session.
	 */
	test("storage I/O per star toggle (baseline)", async ({
		context,
		extensionId,
	}) => {
		const data = makeRealisticSessions();
		const timeline = await context.newPage();
		await installStorageProbes(timeline);
		await openTimeline(timeline, extensionId, data);
		const panel = await context.newPage();
		await installStorageProbes(panel);
		await panel.goto(
			`chrome-extension://${extensionId}/src/sidepanel/index.html`,
		);
		await panel.locator(".compact-card").first().waitFor();

		const row = timeline.locator(".session-card .tab-item").nth(3);
		const runs: {
			setCalls: number;
			setKeys: string[];
			setBytes: number;
			getBytes: number;
			removeCalls: number;
			setMs: number;
			changeBytes: number;
			clickToChangeMs: number;
		}[] = [];
		for (let i = 0; i < RUNS; i++) {
			await resetStorageIO(timeline);
			await resetStorageIO(panel);
			await row.hover();
			await row.locator(".btn-tab-star").click();
			await expect
				.poll(async () => (await readStorageIO(panel)).changes.length)
				.toBeGreaterThan(0);
			// Let any follow-up write land before reading the counters
			await timeline.waitForTimeout(300);
			const t = await readStorageIO(timeline);
			const p = await readStorageIO(panel);
			const click = t.clicks.at(-1) ?? Number.NaN;
			const change = p.changes.find((c) => c.area === "local");
			runs.push({
				setCalls: t.sets.length,
				setKeys: [...new Set(t.sets.flatMap((c) => c.keys))],
				setBytes: t.sets.reduce((n, c) => n + c.bytes, 0),
				getBytes: t.gets.reduce((n, c) => n + c.bytes, 0),
				removeCalls: t.removes.length,
				setMs: t.sets.reduce((n, c) => n + ((c.end ?? c.start) - c.start), 0),
				changeBytes: change?.bytes ?? 0,
				clickToChangeMs: (change?.at ?? Number.NaN) - click,
			});
		}

		// The session that was toggled, for the per-session budget in PR 2
		const stored = await timeline.evaluate(
			async () =>
				(await chrome.storage.local.get("tabist_sessions"))
					.tabist_sessions as Session[],
		);
		const seeded = new Map(data.map((s) => [s.id, s.updatedAt]));
		const target = stored.find((s) => seeded.get(s.id) !== s.updatedAt);

		const last = runs[runs.length - 1];
		const report = {
			sessions: data.length,
			totalBytes: jsonBytes(data),
			targetSessionBytes: target ? jsonBytes(target) : Number.NaN,
			setCalls: last.setCalls,
			setKeys: last.setKeys.join(","),
			setBytes: median(runs.map((r) => r.setBytes)),
			getBytes: median(runs.map((r) => r.getBytes)),
			removeCalls: last.removeCalls,
			setMs: median(runs.map((r) => r.setMs)),
			panelChangeBytes: median(runs.map((r) => r.changeBytes)),
			clickToPanelChangeMs: median(runs.map((r) => r.clickToChangeMs)),
		};
		console.log("storage I/O per star toggle", report);
		for (const [type, value] of Object.entries(report)) {
			test.info().annotations.push({
				type: `storage.${type}`,
				description: String(
					typeof value === "number" ? Math.round(value * 10) / 10 : value,
				),
			});
		}
		// Sanity only; budgets arrive with per-session keys (PR 2)
		expect(report.setCalls).toBeGreaterThan(0);
		expect(report.setBytes).toBeGreaterThan(0);
		expect(report.panelChangeBytes).toBeGreaterThan(0);
		expect(report.clickToPanelChangeMs).toBeGreaterThan(0);
	});
});
