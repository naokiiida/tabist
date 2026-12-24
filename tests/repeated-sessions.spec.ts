import { type BrowserContext, test as unitTest } from "@playwright/test";
import type { Session, TabItem } from "../src/types/session";
import {
	findRepeatedSessions,
	findSameDayCopy,
	sessionContentKey,
} from "../src/utils/sessionRepeats";
import { expect, test } from "./fixtures";
import { readStoredSessions, seedSessions } from "./perf/harness";

/**
 * Repeated sessions: the same links and tags saved more than once on the
 * same local day (a held Alt+Shift+S stored 48 copies on 2026-12-21). The
 * Duplicates view removes them with an Undo, and saving a window whose
 * links a session of today already holds stores nothing.
 */

const TEST_ORIGIN = "https://tabist.test";
const pageUrl = (name: string) => `${TEST_ORIGIN}/${encodeURIComponent(name)}`;

function tab(id: string, name: string, extra: Partial<TabItem> = {}): TabItem {
	return { id, url: pageUrl(name), title: name, ...extra };
}

/** Noon of 2026-12-21 (local), plus `minutes` */
const at = (minutes: number, day = 21) =>
	new Date(2026, 11, day, 12, minutes).getTime();

function session(
	id: string,
	tabs: TabItem[],
	createdAt: number,
	extra: Partial<Session> = {},
): Session {
	return {
		id,
		title: `Session ${id}`,
		createdAt,
		updatedAt: createdAt,
		tags: [],
		tabs,
		...extra,
	};
}

const AB = () => [tab("a", "Alpha"), tab("b", "Beta")];
const ids = (list: readonly Session[]) => list.map((s) => s.id);

unitTest.describe("sessionRepeats", () => {
	unitTest("the content key ignores order, titles and hashes, not tags", () => {
		const one = session("1", AB(), at(0));
		const reordered = session(
			"2",
			[
				tab("x", "Beta", { title: "other" }),
				{ id: "y", url: `${pageUrl("Alpha")}#top`, title: "" },
			],
			at(1),
		);
		expect(sessionContentKey(reordered)).toBe(sessionContentKey(one));
		expect(sessionContentKey({ ...one, tags: ["sleep"] })).not.toBe(
			sessionContentKey(one),
		);
		expect(sessionContentKey({ tabs: [], tags: [] })).toBe("");
	});

	unitTest(
		"same links on the same day repeat; another day or a subset does not",
		() => {
			const sets = findRepeatedSessions([
				session("first", AB(), at(0)),
				session("second", AB(), at(1)),
				session("third", AB(), at(2)),
				session("next-day", AB(), at(0, 22)),
				session("subset", [tab("a", "Alpha")], at(3)),
			]);
			expect(sets).toHaveLength(1);
			expect(sets[0].day).toBe("2026-12-21");
			expect(sets[0].kept.id).toBe("first");
			expect(ids(sets[0].repeats)).toEqual(["second", "third"]);
		},
	);

	unitTest("annotated copies stay, and one of them is the copy kept", () => {
		const sets = findRepeatedSessions([
			session("plain-old", AB(), at(0)),
			session("starred", AB(), at(1), { starred: true }),
			session(
				"noted-tab",
				[tab("a", "Alpha", { note: "n" }), tab("b", "Beta")],
				at(2),
			),
			session("plain-new", AB(), at(3)),
		]);
		expect(sets[0].kept.id).toBe("starred");
		expect(ids(sets[0].annotated)).toEqual(["noted-tab"]);
		expect(ids(sets[0].repeats)).toEqual(["plain-old", "plain-new"]);
	});

	unitTest("a renamed copy is kept over an older plain one", () => {
		const [set] = findRepeatedSessions([
			session("plain", AB(), at(0)),
			session("named", AB(), at(1), { isExplicitlyNamed: true }),
		]);
		expect(set.kept.id).toBe("named");
		expect(ids(set.repeats)).toEqual(["plain"]);
	});

	unitTest("findSameDayCopy looks only at the given day", () => {
		const stored = [session("s", AB(), at(0))];
		const candidate = { tabs: AB().reverse(), tags: [] };
		expect(findSameDayCopy(stored, candidate, at(30))?.id).toBe("s");
		expect(findSameDayCopy(stored, candidate, at(0, 22))).toBeUndefined();
		expect(
			findSameDayCopy(stored, { tabs: AB(), tags: ["sleep"] }, at(30)),
		).toBeUndefined();
	});
});

/** Serves every test URL as a page titled after its path. */
async function routeTestPages(context: BrowserContext) {
	await context.route(`${TEST_ORIGIN}/**`, (route) => {
		const name = decodeURIComponent(
			new URL(route.request().url()).pathname.slice(1),
		);
		return route.fulfill({
			contentType: "text/html",
			body: `<title>${name}</title><p>${name}`,
		});
	});
}

test.describe("Repeated sessions", () => {
	test("the Duplicates view removes repeats per day and all at once; Undo restores them", async ({
		context,
		extensionId,
	}) => {
		const seeded = [
			session("ab-1", AB(), at(0)),
			session("ab-2", AB(), at(1)),
			session("ab-3", AB(), at(2)),
			session("g-1", [tab("g", "Gamma")], at(0, 20)),
			session("g-2", [tab("g", "Gamma")], at(5, 20)),
			session("g-star", [tab("g", "Gamma")], at(9, 20), { starred: true }),
		];
		const page = await context.newPage();
		await page.goto(
			`chrome-extension://${extensionId}/src/timeline/index.html`,
		);
		await seedSessions(page, seeded);
		await page.reload();
		await expect(page.locator(".session-card")).toHaveCount(seeded.length);

		await page.locator(".nav-duplicates").click();
		const view = page.locator(".duplicates-view");
		const rows = view.locator(".dup-repeated-row");
		// Newest day first; the starred Gamma copy is kept, both others go
		await expect(rows).toHaveCount(2);
		await expect(rows.nth(0)).toContainText("Mon, Dec 21");
		await expect(rows.nth(0)).toContainText("2 extra copies");
		await expect(rows.nth(1)).toContainText("Session g-star");
		const bulk = view.locator(".btn-remove-repeated");
		await expect(bulk.locator(".bulk-count")).toHaveText("4");

		// One day's set
		await rows.nth(0).locator(".btn-repeated-keep").click();
		const toast = page.locator(".global-toast");
		await expect(toast).toContainText("Removed 2 repeated sessions");
		await expect
			.poll(async () => ids(await readStoredSessions(page)).sort())
			.toEqual(["ab-1", "g-1", "g-2", "g-star"]);
		await expect(rows).toHaveCount(1);
		await toast.locator(".toast-undo-btn").click();
		await expect
			.poll(async () => ids(await readStoredSessions(page)).sort())
			.toEqual(ids(seeded).sort());

		// Every set at once
		await expect(bulk.locator(".bulk-count")).toHaveText("4");
		await bulk.click();
		await expect(toast).toContainText("Removed 4 repeated sessions");
		await expect
			.poll(async () => ids(await readStoredSessions(page)).sort())
			.toEqual(["ab-1", "g-star"]);
		await expect(view.locator(".dup-repeated")).toHaveCount(0);
		await expect(bulk).toHaveCount(0);
	});

	test("saving a window whose links were saved today stores no new session", async ({
		context,
		extensionId,
	}) => {
		await routeTestPages(context);
		for (const name of ["Alpha", "Beta"]) {
			const tabPage = await context.newPage();
			await tabPage.goto(pageUrl(name));
			await expect(tabPage).toHaveTitle(name);
		}
		const page = await context.newPage();
		await page.goto(
			`chrome-extension://${extensionId}/src/timeline/index.html`,
		);
		await seedSessions(page, []);

		const save = () =>
			page.evaluate(async (url) => {
				const [tab] = await chrome.tabs.query({ url });
				return chrome.runtime.sendMessage({
					action: "save_window",
					windowId: tab.windowId,
				}) as Promise<{
					success: boolean;
					repeated?: boolean;
					session?: { id: string };
				}>;
			}, pageUrl("Alpha"));

		const first = await save();
		expect(first.success).toBe(true);
		expect(first.repeated).toBe(false);
		const second = await save();
		expect(second.success).toBe(true);
		expect(second.repeated).toBe(true);
		expect(second.session?.id).toBe(first.session?.id);
		expect(ids(await readStoredSessions(page))).toEqual([first.session?.id]);
	});
});
