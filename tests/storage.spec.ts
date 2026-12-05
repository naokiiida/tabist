import type { BrowserContext, Page, Worker } from "@playwright/test";
import type { Session } from "../src/types/session";
import { expect, launchExtension, test } from "./fixtures";
import { makeRealisticSessions, stripDataFavicons } from "./perf/fixture";
import { readStoredSessions, seedSessions } from "./perf/harness";
import {
	failNextSet,
	holdSets,
	installStorageProbes,
	readStorageIO,
	releaseSets,
} from "./perf/storage-io";

/**
 * Storage schema v2 (docs/plans/2026-11-19-per-session-storage.md §11.1):
 * migration from the v1 `tabist_sessions` array, Web Locks, index repair
 * and the rollback re-merge, driven through the real entry points (page
 * loads, the service worker, a browser restart).
 */

type Local = Record<string, unknown>;

const byNewest = (list: Session[]) =>
	[...list].sort((a, b) => b.createdAt - a.createdAt);
/** One session as v0.4.0 stores it: no `data:` favicons */
const stripped = (s: Session) => stripDataFavicons([s])[0];

function timelineUrl(extensionId: string) {
	return `chrome-extension://${extensionId}/src/timeline/index.html`;
}

async function readLocal(page: Page): Promise<Local> {
	return page.evaluate(() => chrome.storage.local.get(null));
}

/** Resolves once some context has written the v2 marker. */
async function waitForMarker(page: Page) {
	await expect
		.poll(async () =>
			page.evaluate(
				async () =>
					(await chrome.storage.local.get("tabist:schema"))["tabist:schema"],
			),
		)
		.toMatchObject({ version: 3 });
}

/** The v2 state a correct migration of `legacy` produces. */
function expectMigrated(local: Local, legacy: Session[]) {
	const expected = byNewest(stripDataFavicons(legacy));
	expect(local["tabist:index"]).toEqual(expected.map((s) => s.id));
	for (const s of expected) expect(local[`tabist:s:${s.id}`]).toEqual(s);
	const sessionKeys = Object.keys(local).filter((k) =>
		k.startsWith("tabist:s:"),
	);
	expect(sessionKeys).toHaveLength(legacy.length);
}

/**
 * Stops the extension service worker (as Chrome does when it idles) and
 * wakes it again with a message that touches no storage, so its next
 * storage call starts from a fresh ensureMigrated() memo.
 */
async function restartServiceWorker(
	context: BrowserContext,
	page: Page,
): Promise<Worker> {
	const cdp = await context.newCDPSession(page);
	await cdp.send("ServiceWorker.enable");
	await cdp.send("ServiceWorker.stopAllWorkers");
	await cdp.detach();
	await page.evaluate(() =>
		chrome.runtime.sendMessage({ action: "get_current_window" }),
	);
	const [sw] = context.serviceWorkers();
	return sw;
}

/** Records the keys of every chrome.storage.local.set the worker makes. */
async function countWorkerSets(sw: Worker) {
	await sw.evaluate(() => {
		const g = globalThis as unknown as { __sets: string[][] };
		g.__sets = [];
		const local = chrome.storage.local;
		const set = local.set.bind(local);
		Object.defineProperty(local, "set", {
			value: (items: Record<string, unknown>) => {
				g.__sets.push(Object.keys(items));
				return set(items);
			},
			configurable: true,
			writable: true,
		});
	});
	return () =>
		sw.evaluate(() => (globalThis as unknown as { __sets: string[][] }).__sets);
}

/** Makes the service worker run getSessions() (and so ensureMigrated()). */
async function touchFromWorker(page: Page) {
	const res = await page.evaluate(() =>
		chrome.runtime.sendMessage({
			action: "sync_karakeep",
			sessionId: "no-such-session",
		}),
	);
	expect(res).toMatchObject({ success: false, error: "Session not found" });
}

test.describe("storage migration (v1 → v2)", () => {
	test("an empty install writes an empty index and the marker", async ({
		context,
		extensionId,
	}) => {
		const page = await context.newPage();
		await page.goto(timelineUrl(extensionId));
		// The service worker migrates on install
		await waitForMarker(page);
		let local = await readLocal(page);
		expect(local["tabist:index"]).toEqual([]);
		expect(local["tabist:schema"]).toMatchObject({ version: 3, legacy: null });
		expect(local).not.toHaveProperty("tabist_sessions");

		// So does a page that finds nothing at all
		await seedSessions(page, [], { format: "v1" });
		await page.evaluate(() => chrome.storage.local.remove("tabist_sessions"));
		await page.reload();
		await waitForMarker(page);
		local = await readLocal(page);
		expect(local["tabist:index"]).toEqual([]);
		expect(local).not.toHaveProperty("tabist_sessions");
		await expect(page.locator(".session-card")).toHaveCount(0);
	});

	test("a v1-only store migrates with content, order and count intact, twice", async ({
		context,
		extensionId,
	}) => {
		const legacy = makeRealisticSessions();
		const page = await context.newPage();
		await page.goto(timelineUrl(extensionId));
		await seedSessions(page, legacy, { format: "v1" });
		await page.reload();
		await waitForMarker(page);
		await page.locator(".session-card .tab-item").first().waitFor();

		const first = await readLocal(page);
		expectMigrated(first, legacy);
		// The v1 key is a frozen backup: never written
		expect(first.tabist_sessions).toEqual(legacy);
		const bytes = await page.evaluate(() =>
			chrome.storage.local.getBytesInUse("tabist_sessions"),
		);
		expect(first["tabist:schema"]).toMatchObject({
			version: 3,
			legacy: {
				count: legacy.length,
				bytes,
				maxUpdatedAt: Math.max(...legacy.map((s) => s.updatedAt)),
			},
		});
		expect(await readStoredSessions(page)).toEqual(
			byNewest(stripDataFavicons(legacy)),
		);

		// Idempotent: loading again changes nothing...
		await page.reload();
		await page.locator(".session-card .tab-item").first().waitFor();
		expect(await readLocal(page)).toEqual(first);

		// ...and so does rerunning the migration itself from the v1 key
		await page.evaluate(() => chrome.storage.local.remove("tabist:schema"));
		await page.reload();
		await waitForMarker(page);
		const second = await readLocal(page);
		const { "tabist:schema": m1, ...rest1 } = first;
		const { "tabist:schema": m2, ...rest2 } = second;
		expect(rest2).toEqual(rest1);
		expect({ ...(m2 as object), migratedAt: 0 }).toEqual({
			...(m1 as object),
			migratedAt: 0,
		});
	});

	test("an interrupted migration completes when the service worker restarts", async ({
		context,
		extensionId,
	}) => {
		const legacy = makeRealisticSessions({ sessions: 20, tabs: 200 });
		const page = await context.newPage();
		await page.goto(`chrome-extension://${extensionId}/src/options/index.html`);
		await seedSessions(page, legacy, { format: "v1" });
		// Killed mid-way: some session keys written, no index, no marker
		await page.evaluate(
			async (partial) => {
				const items: Record<string, unknown> = {};
				for (const s of partial) items[`tabist:s:${s.id}`] = s;
				await chrome.storage.local.set(items);
			},
			legacy.slice(0, 7),
		);

		await restartServiceWorker(context, page);
		await touchFromWorker(page);
		await waitForMarker(page);
		expectMigrated(await readLocal(page), legacy);
	});

	test("a rerun keeps an existing session key unless the v1 copy is newer", async ({
		context,
		extensionId,
	}) => {
		const legacy = makeRealisticSessions({ sessions: 6, tabs: 30 });
		const [a, b] = legacy;
		const page = await context.newPage();
		await page.goto(timelineUrl(extensionId));
		await seedSessions(page, legacy, { format: "v1" });
		// No marker, but keys exist: a newer copy of a, an older copy of b
		const keptA = {
			...a,
			title: "edited after migration",
			updatedAt: a.updatedAt + 1000,
		};
		await page.evaluate((items) => chrome.storage.local.set(items), {
			[`tabist:s:${a.id}`]: keptA,
			[`tabist:s:${b.id}`]: {
				...b,
				title: "stale",
				updatedAt: b.updatedAt - 1000,
			},
		});
		await page.reload();
		await waitForMarker(page);
		const stored = new Map(
			(await readStoredSessions(page)).map((s) => [s.id, s]),
		);
		expect(stored.get(a.id)).toEqual(stripped(keptA));
		expect(stored.get(b.id)).toEqual(stripped(b));
		expect(stored.size).toBe(legacy.length);
	});

	test("the service worker and two pages migrating at once write it once", async ({
		context,
		extensionId,
	}) => {
		const legacy = makeRealisticSessions();
		const timeline = await context.newPage();
		await installStorageProbes(timeline);
		await timeline.goto(timelineUrl(extensionId));
		const panel = await context.newPage();
		await installStorageProbes(panel);
		await panel.goto(
			`chrome-extension://${extensionId}/src/sidepanel/index.html`,
		);
		// Wakes the service worker; loads nothing from session storage itself
		const messenger = await context.newPage();
		await messenger.goto(
			`chrome-extension://${extensionId}/src/options/index.html`,
		);
		await seedSessions(timeline, legacy, { format: "v1" });

		const sw = await restartServiceWorker(context, messenger);
		const workerSets = await countWorkerSets(sw);
		await Promise.all([
			timeline.reload(),
			panel.reload(),
			touchFromWorker(messenger),
		]);
		await waitForMarker(panel);
		await timeline.locator(".session-card .tab-item").first().waitFor();
		await panel.locator(".compact-card").first().waitFor();

		const sets = [
			...(await readStorageIO(timeline)).sets.map((c) => c.keys),
			...(await readStorageIO(panel)).sets.map((c) => c.keys),
			...(await workerSets()),
		];
		const writing = (key: string) => sets.filter((k) => k.includes(key));
		expect(writing("tabist:index"), "session keys + index").toHaveLength(1);
		expect(writing("tabist:schema"), "marker").toHaveLength(1);
		expect(writing("tabist:index")[0]).toHaveLength(legacy.length + 1);
		expectMigrated(await readLocal(panel), legacy);
	});

	test("re-upgrading after a rollback merges v0.2.x edits by updatedAt", async ({
		context,
		extensionId,
	}) => {
		const legacy = makeRealisticSessions({ sessions: 12, tabs: 120 });
		const page = await context.newPage();
		await installStorageProbes(page);
		await page.goto(timelineUrl(extensionId));
		await seedSessions(page, legacy, { format: "v1" });
		await page.reload();
		await waitForMarker(page);

		const [a, b, c] = byNewest(legacy);
		const later = Date.now() + 60_000;
		// Under v0.3: b edited (newest copy), c deleted
		await page.evaluate(
			async ({ b, c, later }) => {
				const { "tabist:index": ids } =
					await chrome.storage.local.get("tabist:index");
				await chrome.storage.local.set({
					[`tabist:s:${b.id}`]: {
						...b,
						title: "edited in v0.3",
						updatedAt: later,
					},
					"tabist:index": (ids as string[]).filter((id) => id !== c.id),
				});
				await chrome.storage.local.remove(`tabist:s:${c.id}`);
			},
			{ b, c, later },
		);
		// Rolled back to v0.2.x, which edits the v1 key: a and b retitled
		// (b with an older updatedAt than the v0.3 edit) and a new session
		const fresh: Session = {
			...legacy[legacy.length - 1],
			id: "made-in-v0.2",
			title: "made in v0.2",
			createdAt: later - 1000,
			updatedAt: later - 1000,
		};
		const rolledBack = [
			fresh,
			...legacy.map((s) =>
				s.id === a.id
					? { ...s, title: "edited in v0.2", updatedAt: later + 5 }
					: s.id === b.id
						? { ...s, title: "stale v0.2 edit", updatedAt: later - 5 }
						: s,
			),
		];
		await page.evaluate(
			(list) => chrome.storage.local.set({ tabist_sessions: list }),
			rolledBack,
		);

		// Back on v0.3
		await page.reload();
		await expect
			.poll(async () =>
				(await readStoredSessions(page)).some((s) => s.id === fresh.id),
			)
			.toBe(true);
		const stored = new Map(
			(await readStoredSessions(page)).map((s) => [s.id, s]),
		);
		expect(stored.get(a.id)?.title).toBe("edited in v0.2");
		expect(stored.get(b.id)?.title).toBe("edited in v0.3");
		// Deleted under v0.3 but still in the v1 key: restored, not lost
		expect(stored.get(c.id)).toEqual(stripped(c));
		expect(stored.size).toBe(legacy.length + 1);
		expect([...stored.keys()]).toEqual(
			byNewest([...stored.values()]).map((s) => s.id),
		);
		// The v1 key is still untouched by v0.3
		const local = await readLocal(page);
		expect(local.tabist_sessions).toEqual(rolledBack);

		// The new fingerprint is recorded, so the next load merges nothing
		await page.reload();
		await page.locator(".session-card .tab-item").first().waitFor();
		await page.waitForTimeout(300);
		expect((await readStorageIO(page)).sets).toEqual([]);
	});

	test("Options writes a v1 snapshot for rolling back", async ({
		context,
		extensionId,
	}) => {
		const sessions = makeRealisticSessions({ sessions: 8, tabs: 60 });
		const page = await context.newPage();
		await page.goto(`chrome-extension://${extensionId}/src/options/index.html`);
		await seedSessions(page, sessions);
		await page.reload();
		await page.locator(".nav-item", { hasText: "Backup" }).click();
		await page.locator(".dev-tools summary").click();
		page.once("dialog", (d) => d.accept());
		await page.locator(".btn-legacy-snapshot").click();
		await expect(page.locator(".legacy-snapshot-status")).toContainText(
			"8 sessions",
		);
		const local = await readLocal(page);
		expect(local.tabist_sessions).toEqual(byNewest(sessions));
		const bytes = await page.evaluate(() =>
			chrome.storage.local.getBytesInUse("tabist_sessions"),
		);
		expect(local["tabist:schema"]).toMatchObject({
			legacy: { count: sessions.length, bytes },
		});
	});
});

test.describe("storage rollback snapshot", () => {
	test("the v0.2 backup merges same-size v0.2 edits instead of overwriting them", async ({
		context,
		extensionId,
	}) => {
		const legacy = makeRealisticSessions({ sessions: 8, tabs: 60 });
		const page = await context.newPage();
		await page.goto(timelineUrl(extensionId));
		await seedSessions(page, legacy, { format: "v1" });
		await page.reload();
		await waitForMarker(page);

		// A v0.2.x edit that keeps the v1 key's byte size: one ASCII character
		// of a URL swapped and a later updatedAt. Storage sizes numbers by
		// their shortest form (trailing zeros shorten it), so pick an
		// updatedAt that leaves the size as it was.
		const target = legacy[2];
		const url = target.tabs[0].url;
		const edit = (updatedAt: number): Session => ({
			...target,
			tabs: [
				{
					...target.tabs[0],
					url: `${url.slice(0, -1)}${url.endsWith("x") ? "y" : "x"}`,
				},
				...target.tabs.slice(1),
			],
			updatedAt,
		});
		const size = () =>
			page.evaluate(() =>
				chrome.storage.local.getBytesInUse("tabist_sessions"),
			);
		const before = await size();
		// Same number of trailing zeros: step by the last non-zero digit's place
		const step = 10 ** (/0*$/.exec(String(target.updatedAt))?.[0].length ?? 0);
		let edited = edit(target.updatedAt + step);
		for (let m = 1; m < 10; m++) {
			edited = edit(target.updatedAt + m * step);
			await page.evaluate(
				(list) => chrome.storage.local.set({ tabist_sessions: list }),
				legacy.map((s) => (s.id === target.id ? edited : s)),
			);
			if ((await size()) === before) break;
		}
		expect(await size()).toBe(before);

		const options = await context.newPage();
		await options.goto(
			`chrome-extension://${extensionId}/src/options/index.html`,
		);
		await options.locator(".nav-item", { hasText: "Backup" }).click();
		await options.locator(".dev-tools summary").click();
		options.once("dialog", (d) => d.accept());
		await options.locator(".btn-legacy-snapshot").click();
		await expect(options.locator(".legacy-snapshot-status")).toContainText(
			"8 sessions",
		);

		const local = await readLocal(options);
		expect(local[`tabist:s:${target.id}`]).toEqual(stripped(edited));
		expect(
			(local.tabist_sessions as Session[]).find((s) => s.id === target.id),
		).toEqual(stripped(edited));
	});
});

test.describe("storage repair", () => {
	test("orphan keys return on startup and dangling ids are pruned", async () => {
		const profile = test.info().outputPath("profile");
		const sessions = makeRealisticSessions({ sessions: 10, tabs: 80 });
		const ordered = byNewest(sessions);
		const orphan = ordered[3];

		let { context, extensionId } = await launchExtension(profile);
		try {
			const page = await context.newPage();
			await page.goto(timelineUrl(extensionId));
			// Let the install-time migration and repair finish first
			await waitForMarker(page);
			await seedSessions(page, sessions);
			// A create that lost its index entry, and an index entry whose
			// session key is gone
			await page.evaluate(async (orphanId) => {
				const { "tabist:index": ids } =
					await chrome.storage.local.get("tabist:index");
				await chrome.storage.local.set({
					"tabist:index": [
						"dangling-id",
						...(ids as string[]).filter((id) => id !== orphanId),
					],
				});
			}, orphan.id);

			// A page skips the dangling id and prunes it; the orphan stays hidden
			await page.reload();
			await expect(page.locator(".session-card")).toHaveCount(
				sessions.length - 1,
			);
			await expect
				.poll(async () =>
					page.evaluate(
						async () =>
							(await chrome.storage.local.get("tabist:index"))[
								"tabist:index"
							] as string[],
					),
				)
				.toEqual(ordered.filter((s) => s !== orphan).map((s) => s.id));
		} finally {
			await context.close();
		}

		// The service worker restores the orphan in place on browser startup
		({ context, extensionId } = await launchExtension(profile));
		try {
			const page = await context.newPage();
			await page.goto(timelineUrl(extensionId));
			await expect
				.poll(async () => (await readStoredSessions(page)).map((s) => s.id))
				.toEqual(ordered.map((s) => s.id));
			await page.reload();
			await expect(page.locator(".session-card")).toHaveCount(sessions.length);
		} finally {
			await context.close();
		}
	});
});

test.describe("storage reads", () => {
	test("a key that holds no session leaves the index once, and stays", async ({
		context,
		extensionId,
	}) => {
		const sessions = makeRealisticSessions({ sessions: 5, tabs: 20 });
		const broken = byNewest(sessions)[1];
		const page = await context.newPage();
		await installStorageProbes(page);
		await page.goto(timelineUrl(extensionId));
		await seedSessions(page, sessions);
		await page.evaluate(
			(id) => chrome.storage.local.set({ [`tabist:s:${id}`]: "not a session" }),
			broken.id,
		);
		await page.reload();
		await expect(page.locator(".session-card")).toHaveCount(4);
		await expect
			.poll(async () =>
				page.evaluate(
					async () =>
						(await chrome.storage.local.get("tabist:index"))[
							"tabist:index"
						] as string[],
				),
			)
			.not.toContain(broken.id);
		// The raw value is kept, and the next load has nothing to prune
		expect((await readLocal(page))[`tabist:s:${broken.id}`]).toBe(
			"not a session",
		);
		await page.reload();
		await expect(page.locator(".session-card")).toHaveCount(4);
		await page.waitForTimeout(300);
		expect((await readStorageIO(page)).sets).toEqual([]);
	});

	test("a failed read shows an error, not an empty history or backup", async ({
		context,
		extensionId,
	}) => {
		const failIndexReads = () => {
			const local = chrome.storage.local;
			const get = local.get.bind(local);
			Object.defineProperty(local, "get", {
				value: (keys?: unknown) => {
					const list = typeof keys === "string" ? [keys] : keys;
					if (Array.isArray(list) && list.includes("tabist:index"))
						return Promise.reject(new Error("IO error: disk unreadable"));
					return (get as (k?: unknown) => Promise<unknown>)(keys);
				},
				configurable: true,
				writable: true,
			});
		};
		const seeder = await context.newPage();
		await seeder.goto(timelineUrl(extensionId));
		await seedSessions(
			seeder,
			makeRealisticSessions({ sessions: 5, tabs: 20 }),
		);

		const timeline = await context.newPage();
		await timeline.addInitScript(failIndexReads);
		await timeline.goto(timelineUrl(extensionId));
		const error = timeline.locator(".empty-state.load-error");
		await expect(error).toBeVisible();
		await expect(error).toContainText("disk unreadable");
		await expect(timeline.locator(".global-toast.is-error")).toContainText(
			"Couldn't load sessions",
		);
		await expect(timeline.getByText("No saved sessions yet")).toHaveCount(0);

		const panel = await context.newPage();
		await panel.addInitScript(failIndexReads);
		await panel.goto(
			`chrome-extension://${extensionId}/src/sidepanel/index.html`,
		);
		await expect(panel.locator(".empty-panel.load-error")).toContainText(
			"Couldn't load sessions",
		);

		const options = await context.newPage();
		await options.addInitScript(failIndexReads);
		await options.goto(
			`chrome-extension://${extensionId}/src/options/index.html`,
		);
		let downloaded = false;
		options.on("download", () => {
			downloaded = true;
		});
		await options.locator(".nav-item", { hasText: "Backup" }).click();
		const dialog = options.waitForEvent("dialog");
		await options.locator(".btn-backup", { hasText: "Export" }).click();
		const d = await dialog;
		expect(d.message()).toContain("Export failed");
		await d.accept();
		await options.waitForTimeout(300);
		expect(downloaded).toBe(false);
	});
});

test.describe("storage writes", () => {
	// Lost update (plan §1, §11.1): with a single key, a star toggle that
	// read before the service worker saved a window wrote the old array over
	// the new session. Holding the timeline's set until the SW has written
	// makes that interleaving happen every run; per-session keys keep both.
	test("save_window and a star toggle racing both persist", async ({
		context,
		extensionId,
	}) => {
		const data = makeRealisticSessions({ sessions: 10, tabs: 300 });
		// A tab the service worker will save (it skips extension pages)
		const web = await context.newPage();
		await web.goto("data:text/html,<title>Racing tab</title>");
		const timeline = await context.newPage();
		await installStorageProbes(timeline);
		await timeline.goto(timelineUrl(extensionId));
		await seedSessions(timeline, data);
		await timeline.reload();
		const row = timeline.locator(".session-card .tab-item").first();
		await row.waitFor();

		// 1. The timeline reads its session and its write is held back
		await holdSets(timeline);
		await row.hover();
		await row.locator(".btn-tab-star").click();
		await expect.poll(async () => (await readStorageIO(timeline)).held).toBe(1);

		// 2. Meanwhile the service worker saves the window and finishes
		const saved = await timeline.evaluate(
			() =>
				chrome.runtime.sendMessage({ action: "save_window" }) as Promise<{
					success: boolean;
					session?: Session;
				}>,
		);
		expect(saved.success).toBe(true);
		expect((await readStoredSessions(timeline)).map((s) => s.id)).toContain(
			saved.session?.id,
		);

		// 3. The timeline's write lands last
		await releaseSets(timeline);
		await expect
			.poll(async () => {
				const { sets } = await readStorageIO(timeline);
				return sets.length > 0 && sets.every((c) => c.end !== undefined);
			})
			.toBe(true);

		const stored = await readStoredSessions(timeline);
		const seeded = new Map(
			data.flatMap((s) => s.tabs).map((t) => [t.id, !!t.starred]),
		);
		const toggled = stored
			.flatMap((s) => s.tabs)
			.filter((t) => seeded.has(t.id) && seeded.get(t.id) !== !!t.starred);
		expect(toggled.length, "the star toggle persisted").toBe(1);
		expect(
			stored.map((s) => s.id),
			"the session saved by the service worker persisted",
		).toContain(saved.session?.id);
	});

	test("a failed write shows an error toast and reverts the change", async ({
		context,
		extensionId,
	}) => {
		const timeline = await context.newPage();
		await installStorageProbes(timeline);
		await timeline.goto(timelineUrl(extensionId));
		await seedSessions(
			timeline,
			makeRealisticSessions({ sessions: 10, tabs: 300 }),
		);
		await timeline.reload();
		const row = timeline.locator(".session-card .tab-item").first();
		await row.waitFor();
		const wasStarred = await row.evaluate((e) =>
			e.classList.contains("is-starred"),
		);

		await failNextSet(timeline);
		await row.hover();
		await row.locator(".btn-tab-star").click();

		const toast = timeline.locator(".global-toast.is-error");
		await expect(toast).toBeVisible();
		await expect(toast).toContainText("storage is full");
		await expect(toast).toHaveAttribute("role", "alert");
		// The optimistic star is rolled back to what storage holds
		await expect(row).toHaveClass(
			wasStarred ? /is-starred/ : /^(?!.*is-starred)/,
		);
	});
});

test.describe("service worker session reads", () => {
	/** Records the keys of every chrome.storage.local.get the worker makes. */
	async function recordWorkerGets(sw: Worker) {
		await sw.evaluate(() => {
			const g = globalThis as unknown as { __gets: string[][] };
			g.__gets = [];
			const local = chrome.storage.local;
			const get = local.get.bind(local);
			Object.defineProperty(local, "get", {
				value: (keys?: string | string[] | null) => {
					g.__gets.push(
						keys == null ? ["<all>"] : Array.isArray(keys) ? keys : [keys],
					);
					return get(keys as string);
				},
				configurable: true,
				writable: true,
			});
		});
		return () =>
			sw.evaluate(
				() => (globalThis as unknown as { __gets: string[][] }).__gets,
			);
	}

	/** Three sessions of two tabs each, at `${base}?s=<session>&t=<tab>` */
	function sessionsAt(base: string): Session[] {
		const now = Date.now();
		return [0, 1, 2].map((i) => ({
			id: `sw-${i}`,
			title: `SW ${i}`,
			createdAt: now - i * 60_000,
			updatedAt: now - i * 60_000,
			tags: [],
			tabs: [0, 1].map((j) => ({
				id: `sw-${i}-${j}`,
				url: `${base}?s=${i}&t=${j}`,
				title: `SW ${i}.${j}`,
			})),
		}));
	}

	test("restore_session reads only the restored session", async ({
		context,
		extensionId,
	}) => {
		const page = await context.newPage();
		await page.goto(timelineUrl(extensionId));
		await waitForMarker(page);
		// Pages of the extension itself, so the restored tabs load offline
		await seedSessions(
			page,
			sessionsAt(`chrome-extension://${extensionId}/src/options/index.html`),
		);
		const [sw] = context.serviceWorkers();
		const gets = await recordWorkerGets(sw);

		const res = await page.evaluate(() =>
			chrome.runtime.sendMessage({
				action: "restore_session",
				sessionId: "sw-1",
				newWindow: true,
			}),
		);
		expect(res).toEqual({ success: true });
		await expect
			.poll(() =>
				page.evaluate(async () =>
					(await chrome.tabs.query({}))
						.map((t) => t.pendingUrl || t.url || "")
						.filter((u) => u.includes("?s="))
						.map((u) => u.split("?")[1])
						.sort(),
				),
			)
			.toEqual(["s=1&t=0", "s=1&t=1"]);
		const read = (await gets()).flat();
		expect(read).toContain("tabist:s:sw-1");
		expect(read).not.toContain("tabist:index");
		expect(read).not.toContain("tabist:s:sw-0");

		const missing = await page.evaluate(() =>
			chrome.runtime.sendMessage({
				action: "restore_session",
				sessionId: "no-such-session",
			}),
		);
		expect(missing).toEqual({ success: false });
	});

	test("sync_karakeep syncs the requested session", async ({
		context,
		extensionId,
	}) => {
		const page = await context.newPage();
		await page.goto(timelineUrl(extensionId));
		await waitForMarker(page);
		await seedSessions(page, sessionsAt("https://example.com/page"));
		await page.evaluate(() =>
			chrome.storage.local.set({
				tabist_settings: {
					karakeepEnabled: true,
					karakeepApiUrl: "https://karakeep.example.com",
					karakeepApiKey: "test-key",
					karakeepListName: "tabist",
				},
			}),
		);
		const [sw] = context.serviceWorkers();
		const gets = await recordWorkerGets(sw);
		// A fake Karakeep that records the bookmarked URLs
		await sw.evaluate(() => {
			const g = globalThis as unknown as { __bookmarked: string[] };
			g.__bookmarked = [];
			const json = (body: unknown, status = 200) =>
				new Response(JSON.stringify(body), {
					status,
					headers: { "Content-Type": "application/json" },
				});
			globalThis.fetch = async (input, init) => {
				const url = String(input);
				const method = init?.method ?? "GET";
				const body = init?.body ? JSON.parse(String(init.body)) : {};
				if (url.endsWith("/api/v1/lists") && method === "GET")
					return json({ lists: [] });
				if (url.endsWith("/api/v1/lists"))
					return json({ id: "list-root", name: body.name }, 201);
				if (url.endsWith("/api/v1/bookmarks")) {
					g.__bookmarked.push(body.url);
					return json({ id: `bm-${g.__bookmarked.length}` }, 201);
				}
				return json({});
			};
		});

		const res = await page.evaluate(() =>
			chrome.runtime.sendMessage({
				action: "sync_karakeep",
				sessionId: "sw-2",
			}),
		);
		expect(res).toMatchObject({ success: true, syncedCount: 2 });
		const bookmarked = await sw.evaluate(
			() => (globalThis as unknown as { __bookmarked: string[] }).__bookmarked,
		);
		expect(bookmarked.map((u) => u.split("?")[1]).sort()).toEqual([
			"s=2&t=0",
			"s=2&t=1",
		]);
		const read = (await gets()).flat();
		expect(read).toContain("tabist:s:sw-2");
		expect(read).not.toContain("tabist:index");
	});

	test("karakeepAutoSync=false skips auto-sync on save_window but allows manual sync_karakeep", async ({
		context,
		extensionId,
	}) => {
		const page = await context.newPage();
		await page.goto(timelineUrl(extensionId));
		await waitForMarker(page);

		// Open a real tab in the same window so save_window has a valid tab to save
		const tabPage = await context.newPage();
		await tabPage.setContent("<title>Test Tab</title>");

		await page.evaluate(() =>
			chrome.storage.local.set({
				tabist_settings: {
					karakeepEnabled: true,
					karakeepAutoSync: false,
					karakeepApiUrl: "https://karakeep.example.com",
					karakeepApiKey: "test-key",
					karakeepListName: "tabist",
				},
			}),
		);

		const [sw] = context.serviceWorkers();
		await sw.evaluate(() => {
			const g = globalThis as unknown as { __karakeepCalls: string[] };
			g.__karakeepCalls = [];
			const json = (body: unknown, status = 200) =>
				new Response(JSON.stringify(body), {
					status,
					headers: { "Content-Type": "application/json" },
				});
			globalThis.fetch = async (input, init) => {
				const url = String(input);
				g.__karakeepCalls.push(url);
				const method = init?.method ?? "GET";
				const body = init?.body ? JSON.parse(String(init.body)) : {};
				if (url.endsWith("/api/v1/lists") && method === "GET")
					return json({ lists: [] });
				if (url.endsWith("/api/v1/lists"))
					return json({ id: "list-root", name: body.name }, 201);
				if (url.endsWith("/api/v1/bookmarks")) return json({ id: "bm-1" }, 201);
				return json({});
			};
		});

		const saveRes = await page.evaluate(() =>
			chrome.runtime.sendMessage({ action: "save_window", closeTabs: false }),
		);
		expect(saveRes).toMatchObject({ success: true });

		// Wait briefly for any fire-and-forget sync to run if it were triggered
		await page.waitForTimeout(150);
		const callsAfterSave = await sw.evaluate(
			() =>
				(globalThis as unknown as { __karakeepCalls: string[] })
					.__karakeepCalls,
		);
		expect(callsAfterSave).toEqual([]);

		// Manual sync still works
		const sessionId = (saveRes as { session: { id: string } }).session.id;
		const manualRes = await page.evaluate(
			(id) =>
				chrome.runtime.sendMessage({
					action: "sync_karakeep",
					sessionId: id,
				}),
			sessionId,
		);
		expect(manualRes).toMatchObject({ success: true });
		const callsAfterManual = await sw.evaluate(
			() =>
				(globalThis as unknown as { __karakeepCalls: string[] })
					.__karakeepCalls,
		);
		expect(callsAfterManual.length).toBeGreaterThan(0);
	});
});
