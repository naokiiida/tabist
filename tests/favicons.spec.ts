import type { Page } from "@playwright/test";
import type { Session } from "../src/types/session";
import { parseImportData } from "../src/utils/importer";
import { expect, test } from "./fixtures";
import {
	makeRealisticSessions,
	REAL_SHAPE,
	stripDataFavicons,
} from "./perf/fixture";
import { readStoredSessions, seedSessions } from "./perf/harness";
import {
	installStorageProbes,
	readStorageIO,
	resetStorageIO,
} from "./perf/storage-io";

/**
 * v0.4.0 stops storing `data:` favicons (docs/plans/2026-11-19-per-session-
 * storage.md §15): not on save, not on import, and a one-shot v2 → v3
 * migration prunes the ones already stored.
 */

type Local = Record<string, unknown>;

const DATA_ICON = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAAB";

function timelineUrl(extensionId: string, query = "") {
	return `chrome-extension://${extensionId}/src/timeline/index.html${query}`;
}

async function readLocal(page: Page): Promise<Local> {
	return page.evaluate(() => chrome.storage.local.get(null));
}

async function schemaVersion(page: Page): Promise<number | undefined> {
	return page.evaluate(
		async () =>
			(
				(await chrome.storage.local.get("tabist:schema"))["tabist:schema"] as
					| { version: number }
					| undefined
			)?.version,
	);
}

async function waitForVersion(page: Page, version: number) {
	await expect.poll(() => schemaVersion(page)).toBe(version);
}

const sessionEntries = (local: Local) =>
	Object.entries(local).filter(([k]) => k.startsWith("tabist:s:"));

/** Every favIconUrl in the stored session keys. */
function storedIcons(local: Local): string[] {
	return sessionEntries(local).flatMap(([, s]) =>
		(s as Session).tabs.flatMap((t) => (t.favIconUrl ? [t.favIconUrl] : [])),
	);
}

/** Bytes of the v2 keys (session keys and the index). */
async function v2Bytes(page: Page): Promise<number> {
	return page.evaluate(async () => {
		const keys = (await chrome.storage.local.getKeys()).filter(
			(k) => k.startsWith("tabist:s:") || k === "tabist:index",
		);
		return chrome.storage.local.getBytesInUse(keys);
	});
}

/**
 * JSON with object keys sorted: chrome.storage hands objects back with
 * their keys in alphabetical order, so this is what "byte-identical" can
 * mean for a stored value. Unlike toEqual, it tells a missing key from one
 * holding undefined, and -0 from 0.
 */
function canonical(value: unknown): string {
	return JSON.stringify(value, (_, v) =>
		v && typeof v === "object" && !Array.isArray(v)
			? Object.fromEntries(
					Object.keys(v)
						.sort()
						.map((k) => [k, v[k]]),
				)
			: v,
	);
}

/** Each session key holds exactly `expected`'s session. */
function expectSessionsJson(local: Local, expected: Session[]) {
	const entries = sessionEntries(local);
	expect(entries).toHaveLength(expected.length);
	for (const s of expected)
		expect(canonical(local[`tabist:s:${s.id}`])).toBe(canonical(s));
}

test.describe("favicons are not stored as data: URIs", () => {
	test("saving a window stores no data: icons", async ({
		context,
		extensionId,
	}) => {
		const web = await context.newPage();
		await web.goto("data:text/html,<title>Favicon tab</title>");
		const page = await context.newPage();
		await page.goto(timelineUrl(extensionId));
		await waitForVersion(page, 3);

		// The test pages have no icons of their own: give every tab in the
		// worker's view of the window an inline one
		const [sw] = context.serviceWorkers();
		await sw.evaluate((icon) => {
			const windows = chrome.windows;
			const get = windows.getLastFocused.bind(windows);
			Object.defineProperty(windows, "getLastFocused", {
				value: async (opts: chrome.windows.QueryOptions) => {
					const win = await get(opts);
					for (const t of win.tabs ?? []) t.favIconUrl = icon;
					return win;
				},
				configurable: true,
				writable: true,
			});
		}, DATA_ICON);

		const res = await page.evaluate(
			() =>
				chrome.runtime.sendMessage({ action: "save_window" }) as Promise<{
					success: boolean;
					session?: Session;
				}>,
		);
		expect(res.success).toBe(true);
		const local = await readLocal(page);
		const saved = local[`tabist:s:${res.session?.id}`] as Session;
		expect(saved.tabs.length).toBeGreaterThan(0);
		for (const t of saved.tabs) expect(t).not.toHaveProperty("favIconUrl");
		expect(storedIcons(local)).not.toContainEqual(
			expect.stringMatching(/^data:/),
		);
	});

	test("import drops data: icons in every format and keeps http ones", () => {
		const tabs = [
			{ url: "https://a.example/", title: "A", favIconUrl: DATA_ICON },
			{
				url: "https://b.example/",
				title: "B",
				favIconUrl: "https://b.example/favicon.ico",
			},
			{ url: "https://c.example/", title: "C" },
		];
		const inputs = [
			{ export: [{ title: "Tablerone", tabs }] },
			[{ id: "n", title: "Native", createdAt: 1, updatedAt: 1, tabs }],
			{ title: "Single", tabs },
		];
		for (const input of inputs) {
			const { sessions } = parseImportData(JSON.stringify(input));
			expect(sessions[0].tabs.map((t) => t.favIconUrl)).toEqual([
				undefined,
				"https://b.example/favicon.ico",
				undefined,
			]);
			// Nothing left to serialize either
			expect(JSON.stringify(sessions)).not.toContain("data:");
		}
	});

	test("duplicate groups from saved sessions still show an icon", async ({
		context,
		extensionId,
	}) => {
		const now = Date.now();
		const sessions: Session[] = [0, 1].map((i) => ({
			id: `dup-${i}`,
			title: `Dup ${i}`,
			createdAt: now - i * 60_000,
			updatedAt: now - i * 60_000,
			tags: [],
			// Stored the v0.4.0 way: no favIconUrl at all
			tabs: [{ id: `dup-${i}-0`, url: "https://example.com/dup", title: "D" }],
		}));
		const page = await context.newPage();
		await page.goto(timelineUrl(extensionId));
		await seedSessions(page, sessions);
		await page.reload();
		await page.locator(".session-card .tab-item").first().waitFor();
		await page.locator(".btn-find-duplicates").click();
		const icon = page.locator(".duplicate-group-card .group-favicon");
		await expect(icon).toHaveCount(1);
		await expect(icon).toHaveAttribute(
			"src",
			`chrome-extension://${extensionId}/_favicon/?pageUrl=${encodeURIComponent("https://example.com/dup")}&size=32`,
		);
	});
});

test.describe("pruning stored data: favicons (schema v2 → v3)", () => {
	test("a v0.3.0 store is pruned once: icons only, v1 backup untouched", async ({
		context,
		extensionId,
	}) => {
		const data = makeRealisticSessions({ sessions: 30, tabs: 300 });
		const page = await context.newPage();
		await installStorageProbes(page);
		await page.goto(timelineUrl(extensionId));
		await seedSessions(page, data, { schema: 2, legacy: true });
		const before = await readLocal(page);
		expect(storedIcons(before).some((u) => u.startsWith("data:"))).toBe(true);

		await page.reload();
		await waitForVersion(page, 3);
		await page.locator(".session-card .tab-item").first().waitFor();
		const after = await readLocal(page);

		expectSessionsJson(after, stripDataFavicons(data));
		expect(storedIcons(after).some((u) => u.startsWith("data:"))).toBe(false);
		// http icons stay
		expect(storedIcons(after).length).toBeGreaterThan(0);
		// Everything else as it was: index, v1 backup, the marker but its version
		expect(after["tabist:index"]).toEqual(before["tabist:index"]);
		expect(canonical(after.tabist_sessions)).toBe(
			canonical(before.tabist_sessions),
		);
		expect(after["tabist:schema"]).toEqual({
			...(before["tabist:schema"] as object),
			version: 3,
		});

		// Idempotent: the next load writes nothing
		await page.reload();
		await page.locator(".session-card .tab-item").first().waitFor();
		await resetStorageIO(page);
		await page.reload();
		await page.locator(".session-card .tab-item").first().waitFor();
		await page.waitForTimeout(300);
		expect((await readStorageIO(page)).sets).toEqual([]);
		expect(await readLocal(page)).toEqual(after);
	});

	test("an interrupted prune resumes and finishes the job", async ({
		context,
		extensionId,
	}) => {
		const data = makeRealisticSessions({ sessions: 80, tabs: 600 });
		const seeder = await context.newPage();
		await seeder.goto(timelineUrl(extensionId));
		await seedSessions(seeder, data, { schema: 2, legacy: true });

		// A page whose session writes fail from the third on, as if killed
		// mid-prune (its own retries fail at the same point)
		const broken = await context.newPage();
		await broken.addInitScript(() => {
			const local = chrome.storage.local;
			const set = local.set.bind(local);
			let n = 0;
			Object.defineProperty(local, "set", {
				value: (items: Record<string, unknown>) => {
					const writesSessions = Object.keys(items).some((k) =>
						k.startsWith("tabist:s:"),
					);
					if (writesSessions && ++n >= 3)
						return Promise.reject(new Error("killed"));
					return set(items);
				},
				configurable: true,
				writable: true,
			});
		});
		await broken.goto(timelineUrl(extensionId));
		await expect(broken.locator(".empty-state.load-error")).toBeVisible();
		const half = await readLocal(broken);
		expect(half["tabist:schema"]).toMatchObject({ version: 2 });
		const icons = storedIcons(half);
		// Two chunks done, the rest still to go
		expect(icons.some((u) => u.startsWith("data:"))).toBe(true);
		const pruned = sessionEntries(half).filter(
			([, s]) =>
				!(s as Session).tabs.some((t) => t.favIconUrl?.startsWith("data:")),
		);
		expect(pruned.length).toBeGreaterThan(0);
		await broken.close();

		// The next context to touch storage picks it up
		await seeder.reload();
		await waitForVersion(seeder, 3);
		const done = await readLocal(seeder);
		expectSessionsJson(done, stripDataFavicons(data));
		expect(canonical(done.tabist_sessions)).toBe(canonical(data));
	});

	test("a rollback re-merge never brings data: icons back", async ({
		context,
		extensionId,
	}) => {
		const data = makeRealisticSessions({ sessions: 12, tabs: 120 });
		const page = await context.newPage();
		await page.goto(timelineUrl(extensionId));
		await seedSessions(page, data, { schema: 2, legacy: true });
		const [a, b] = [...data].sort((x, y) => y.createdAt - x.createdAt);
		const later = Date.now() + 60_000;
		const withIcon = (s: Session, title: string, updatedAt: number) => ({
			...s,
			title,
			updatedAt,
			tabs: s.tabs.map((t) => ({ ...t, favIconUrl: DATA_ICON })),
		});

		// Rolled back from v0.3.0 to v0.2.x before ever pruning: a edited
		const v02 = data.map((s) =>
			s.id === a.id ? withIcon(s, "edited in v0.2", later) : s,
		);
		await page.evaluate(
			(list) => chrome.storage.local.set({ tabist_sessions: list }),
			v02,
		);
		await page.reload();
		await waitForVersion(page, 3);
		let stored = new Map(
			(await readStoredSessions(page)).map((s) => [s.id, s]),
		);
		expect(stored.get(a.id)?.title).toBe("edited in v0.2");
		// Pruning kept every updatedAt, so the merge saw only the real edit
		for (const s of data)
			expect(stored.get(s.id)?.updatedAt).toBe(
				s.id === a.id ? later : s.updatedAt,
			);
		expect(storedIcons(await readLocal(page)).join()).not.toContain("data:");

		// Rolled back again after the prune (v3): b edited, with icons
		const again = v02.map((s) =>
			s.id === b.id ? withIcon(s, "edited again", later + 5) : s,
		);
		await page.evaluate(
			(list) => chrome.storage.local.set({ tabist_sessions: list }),
			again,
		);
		await page.reload();
		await expect
			.poll(
				async () =>
					(await readStoredSessions(page)).find((s) => s.id === b.id)?.title,
			)
			.toBe("edited again");
		stored = new Map((await readStoredSessions(page)).map((s) => [s.id, s]));
		expect(stored.get(b.id)?.tabs.map((t) => t.favIconUrl)).toEqual(
			b.tabs.map(() => undefined),
		);
		const local = await readLocal(page);
		expect(storedIcons(local).join()).not.toContain("data:");
		// The v1 key holds what v0.2.x wrote, icons and all
		expect(local.tabist_sessions).toEqual(again);
	});

	/**
	 * Storage and time budget on a real-shaped history (plan §1: 81% of
	 * the bytes are data: icons). The prune runs in the page that first
	 * touches storage; its marks bracket the whole job.
	 */
	test("pruning REAL_SHAPE shrinks it ~5x, quickly", async ({
		context,
		extensionId,
	}) => {
		const data = makeRealisticSessions(REAL_SHAPE);
		const page = await context.newPage();
		await page.goto(timelineUrl(extensionId, "?perf=1"));
		const times: number[] = [];
		let before = 0;
		let after = 0;
		for (let i = 0; i < 3; i++) {
			await seedSessions(page, data, { schema: 2 });
			before = await page.evaluate(() =>
				chrome.storage.local.getBytesInUse(null),
			);
			await page.reload();
			await page.waitForSelector(".session-card .tab-item");
			const ms = await page.evaluate(async () => {
				const mark = (n: string) =>
					performance.getEntriesByName(`tabist:${n}`)[0]?.startTime;
				for (let t = 0; t < 100 && mark("prune-end") === undefined; t++)
					await new Promise((r) => setTimeout(r, 50));
				return (mark("prune-end") ?? Number.NaN) - mark("prune-start");
			});
			times.push(ms);
			after = await page.evaluate(() =>
				chrome.storage.local.getBytesInUse(null),
			);
		}
		expect(await schemaVersion(page)).toBe(3);
		const v2 = await v2Bytes(page);
		const median = [...times].sort((x, y) => x - y)[1];
		console.log("prune REAL_SHAPE", {
			before,
			after,
			v2,
			ratio: +(after / before).toFixed(3),
			ms: times.map(Math.round),
		});
		test
			.info()
			.annotations.push(
				{ type: "prune.bytes", description: `${before} → ${after}` },
				{ type: "prune.ms", description: String(Math.round(median)) },
			);
		expect(after / before).toBeLessThan(0.25);
		// Measured ~125 ms
		expect(median).toBeLessThan(250);
	});
});
