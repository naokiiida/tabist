import type { Page } from "@playwright/test";
import type { Session } from "../src/types/session";
import { expect, test } from "./fixtures";
import {
	makeRealisticSessions,
	REAL_SHAPE,
	STRESS_SHAPE,
} from "./perf/fixture";
import {
	installPerfProbes,
	measureInteraction,
	measureLoad,
	readStoredSessions,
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
 * PERF_SLACK (default 2). Storage I/O and migration budgets follow at the
 * end. The full benchmark lives in tests/perf/bench.spec.ts.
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
		// Journey keys keep the old "Nightly Sleep" name so results still compare
		// with earlier runs; the rail shows it as "Nightly". Tag rows are left out
		// (a "nightly" tag would match too)
		const nav = (name: string) =>
			page.locator(".rail-nav .nav-item:not(.tag-item)", {
				hasText: name === "Nightly Sleep" ? "Nightly" : name,
			});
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
	 * Storage budgets per star toggle (docs/plans/2026-11-19-per-session-
	 * storage.md §11.3): the timeline reads and writes only the toggled
	 * session's key, the side panel hears only about that session, and does
	 * so within a frame or two. Byte budgets are exact (no SLACK); times get
	 * SLACK like the UX budgets.
	 */
	test("storage I/O per star toggle", async ({ context, extensionId }) => {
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
			getCalls: number;
			getBytes: number;
			removeCalls: number;
			setMs: number;
			changeKeys: string[];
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
			// Let any follow-up read or write land before reading the counters
			await timeline.waitForTimeout(300);
			const t = await readStorageIO(timeline);
			const p = await readStorageIO(panel);
			const click = t.clicks.at(-1) ?? Number.NaN;
			const change = p.changes.find((c) => c.area === "local");
			runs.push({
				setCalls: t.sets.length,
				setKeys: [...new Set(t.sets.flatMap((c) => c.keys))],
				setBytes: t.sets.reduce((n, c) => n + c.bytes, 0),
				getCalls: t.gets.length,
				getBytes: t.gets.reduce((n, c) => n + c.bytes, 0),
				removeCalls: t.removes.length,
				setMs: t.sets.reduce((n, c) => n + ((c.end ?? c.start) - c.start), 0),
				changeKeys: change?.keys ?? [],
				changeBytes: change?.bytes ?? 0,
				clickToChangeMs: (change?.at ?? Number.NaN) - click,
			});
		}

		// The session that was toggled
		const stored = await readStoredSessions(timeline);
		const seeded = new Map(data.map((s) => [s.id, s.updatedAt]));
		const target = stored.find((s) => seeded.get(s.id) !== s.updatedAt);
		expect(target, "the toggled session was found").toBeTruthy();
		const targetKey = `tabist:s:${target?.id}`;
		const targetBytes = jsonBytes(target);

		const report = {
			sessions: data.length,
			totalBytes: jsonBytes(data),
			targetSessionBytes: targetBytes,
			setCalls: Math.max(...runs.map((r) => r.setCalls)),
			setKeys: [...new Set(runs.flatMap((r) => r.setKeys))].join(","),
			setBytes: Math.max(...runs.map((r) => r.setBytes)),
			getCalls: Math.max(...runs.map((r) => r.getCalls)),
			getBytes: Math.max(...runs.map((r) => r.getBytes)),
			removeCalls: Math.max(...runs.map((r) => r.removeCalls)),
			setMs: median(runs.map((r) => r.setMs)),
			panelChangeKeys: [...new Set(runs.flatMap((r) => r.changeKeys))].join(
				",",
			),
			panelChangeBytes: Math.max(...runs.map((r) => r.changeBytes)),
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
		// Writes: one set of the toggled session's key, nothing else
		expect(report.setCalls).toBe(1);
		expect(report.setKeys).toBe(targetKey);
		expect(report.setBytes).toBeLessThanOrEqual(targetBytes + 1024);
		expect(report.removeCalls).toBe(0);
		// Reads: the toggled session once, never the whole list again
		expect(report.getBytes).toBeLessThanOrEqual(targetBytes + 1024);
		// The side panel hears about that session only: its old and new value
		// plus the event's own keys
		expect(report.panelChangeKeys).toBe(targetKey);
		expect(report.panelChangeBytes).toBeLessThanOrEqual(2 * targetBytes + 256);
		expect(report.clickToPanelChangeMs).toBeLessThan(30 * SLACK);
	});

	/**
	 * Multi-session writes (§11.3, last row): a bulk delete spanning N
	 * sessions is one set (the trimmed sessions and the shortened index) and
	 * one remove (the emptied sessions), not one write per session, and its
	 * undo puts everything back. Removing duplicates across sessions is one
	 * set as well.
	 */
	test("storage I/O per bulk delete and dedup across sessions", async ({
		context,
		extensionId,
	}) => {
		const base = Date.now() - 3600_000;
		// Newest first: a 1-tab session (emptied), three trimmed, one untouched
		const sizes = [1, 2, 3, 2, 2];
		const data: Session[] = sizes.map((n, i) => ({
			id: `bulk-${i}`,
			title: `Bulk ${i}`,
			createdAt: base - i * 60_000,
			updatedAt: base - i * 60_000,
			tags: [],
			tabs: Array.from({ length: n }, (_, j) => ({
				id: `bulk-${i}-${j}`,
				url: `https://example.com/bulk/${i}/${j}`,
				title: `Bulk ${i}.${j}`,
			})),
		}));
		const page = await context.newPage();
		await installStorageProbes(page);
		await openTimeline(page, extensionId, data);
		const cards = page.locator(".session-card");
		await expect(cards).toHaveCount(data.length);

		// Pick one tab in each of the first four sessions
		for (let i = 0; i < 4; i++) {
			const row = cards
				.nth(i)
				.locator(".tab-item")
				.nth(i === 2 ? 1 : 0);
			await row.hover();
			await row.locator(".tab-checkbox").click();
		}
		await expect(page.locator(".batch-count-badge")).toContainText(
			"4 tabs selected",
		);
		await resetStorageIO(page);
		await page.locator(".btn-batch-delete").click();
		await expect(cards).toHaveCount(data.length - 1);
		await page.waitForTimeout(300);
		let io = await readStorageIO(page);
		const bulk = { sets: io.sets.length, removes: io.removes.length };
		console.log("storage I/O per bulk delete", bulk);
		test.info().annotations.push({
			type: "storage.bulkDelete",
			description: `${bulk.sets} set, ${bulk.removes} remove`,
		});
		expect(io.sets).toHaveLength(1);
		expect(io.sets[0].keys.sort()).toEqual(
			[
				"tabist:index",
				"tabist:s:bulk-1",
				"tabist:s:bulk-2",
				"tabist:s:bulk-3",
			].sort(),
		);
		expect(io.removes).toHaveLength(1);
		expect(io.removes[0].keys).toEqual(["tabist:s:bulk-0"]);
		let stored = await readStoredSessions(page);
		expect(stored.map((s) => s.id)).toEqual([
			"bulk-1",
			"bulk-2",
			"bulk-3",
			"bulk-4",
		]);
		expect(stored.map((s) => s.tabs.map((t) => t.id))).toEqual([
			["bulk-1-1"],
			["bulk-2-0", "bulk-2-2"],
			["bulk-3-1"],
			["bulk-4-0", "bulk-4-1"],
		]);

		// Undo writes the four sessions back as they were
		await page.locator(".toast-undo-btn").click();
		await expect(cards).toHaveCount(data.length);
		await expect.poll(async () => readStoredSessions(page)).toEqual([...data]);

		// Duplicates inside three sessions, removed in one set
		const dupes = structuredClone(data).map((s, i) => {
			if (i < 3) s.tabs.push({ ...s.tabs[0], id: `${s.tabs[0].id}-dupe` });
			return s;
		});
		await seedSessions(page, dupes);
		await page.reload();
		await expect(cards).toHaveCount(data.length);
		await page.locator(".btn-find-duplicates").click();
		const view = page.locator(".duplicates-view");
		await resetStorageIO(page);
		await view.locator(".btn-bulk.btn-clean-sessions").click();
		await expect(page.locator(".global-toast")).toContainText(
			"Removed 3 duplicate tabs across 3 sessions",
		);
		await page.waitForTimeout(300);
		io = await readStorageIO(page);
		const dedup = { sets: io.sets.length, removes: io.removes.length };
		console.log("storage I/O per dedup", dedup);
		test.info().annotations.push({
			type: "storage.dedup",
			description: `${dedup.sets} set, ${dedup.removes} remove`,
		});
		expect(io.sets).toHaveLength(1);
		expect(io.sets[0].keys.sort()).toEqual([
			"tabist:s:bulk-0",
			"tabist:s:bulk-1",
			"tabist:s:bulk-2",
		]);
		expect(io.removes).toHaveLength(0);
		stored = await readStoredSessions(page);
		expect(stored.map((s) => s.tabs)).toEqual(data.map((s) => s.tabs));
	});

	/**
	 * Migration time (§11.3): the page's v1 → v2 migration, from the v1 read
	 * to the last write, on a real-shaped and a twice as large history. The
	 * plan's draft budgets were 300 / 600 ms; measured ~90 / ~170 ms, so they
	 * are halved.
	 */
	for (const [name, shape, budget] of [
		["REAL_SHAPE", REAL_SHAPE, 150],
		["STRESS_SHAPE", STRESS_SHAPE, 300],
	] as const) {
		test(`migration of ${name}`, async ({ context, extensionId }) => {
			const data = makeRealisticSessions(shape);
			const page = await context.newPage();
			const url = `chrome-extension://${extensionId}/src/timeline/index.html?perf=1`;
			await page.goto(url);
			const times: number[] = [];
			for (let i = 0; i < 3; i++) {
				await seedSessions(page, data, { format: "v1" });
				await page.reload();
				await page.waitForSelector(".session-card .tab-item");
				const ms = await page.evaluate(async () => {
					const mark = (n: string) =>
						performance.getEntriesByName(`tabist:${n}`)[0]?.startTime;
					for (let t = 0; t < 100 && mark("migrate-end") === undefined; t++)
						await new Promise((r) => setTimeout(r, 50));
					return (mark("migrate-end") ?? Number.NaN) - mark("migrate-start");
				});
				times.push(ms);
			}
			const stored = await readStoredSessions(page);
			expect(stored).toHaveLength(data.length);
			console.log(`migration ${name}`, times.map(Math.round));
			test.info().annotations.push({
				type: `migration.${name}`,
				description: String(Math.round(median(times))),
			});
			expect(median(times)).toBeLessThan(budget * SLACK);
		});
	}
});
