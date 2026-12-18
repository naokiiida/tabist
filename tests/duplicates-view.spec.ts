import type { BrowserContext, Locator, Page } from "@playwright/test";
import type { Session, TabItem } from "../src/types/session";
import { expect, test } from "./fixtures";
import { readStoredSessions, seedSessions } from "./perf/harness";

/**
 * The Duplicates view (IDEAS_2: "remove duplicates per link", "full-screen,
 * no popups"): one group per link across the open windows and the saved
 * sessions, "Keep one" per link and for every link, the bulk cleanups,
 * removal of single copies, every change undoable from the toast, and Esc /
 * Back to the view underneath.
 */

const TEST_ORIGIN = "https://tabist.test";
const pageUrl = (name: string) => `${TEST_ORIGIN}/${encodeURIComponent(name)}`;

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

function tab(id: string, name: string): TabItem {
	return { id, url: pageUrl(name), title: name };
}

const BASE = Date.now() - 3600_000;

/** `age` minutes old: a larger age is an older session */
function session(id: string, tabs: TabItem[], age: number): Session {
	const createdAt = BASE - age * 60_000;
	return {
		id,
		title: `Session ${id}`,
		createdAt,
		updatedAt: createdAt,
		tags: [],
		tabs,
	};
}

async function openTimeline(
	context: BrowserContext,
	extensionId: string,
	sessions: Session[],
): Promise<Page> {
	const page = await context.newPage();
	await page.goto(`chrome-extension://${extensionId}/src/timeline/index.html`);
	await seedSessions(page, sessions);
	await page.reload();
	await expect(page.locator(".session-card")).toHaveCount(sessions.length);
	return page;
}

/** Opens `name` in a new tab of the same window; resolves once loaded. */
async function openPage(context: BrowserContext, name: string) {
	const tabPage = await context.newPage();
	await tabPage.goto(pageUrl(name));
	await expect(tabPage).toHaveTitle(name);
	return tabPage;
}

const openCount = (page: Page, name: string) =>
	page.evaluate(
		async (url) => (await chrome.tabs.query({ url })).length,
		pageUrl(name),
	);

const tabIds = (sessions: Session[]) =>
	sessions.map((s) => [s.id, s.tabs.map((t) => t.id)]);

async function openView(page: Page): Promise<Locator> {
	await page.locator(".nav-duplicates").click();
	const view = page.locator(".duplicates-view");
	await expect(view).toBeVisible();
	return view;
}

const groupOf = (view: Locator, title: string) =>
	view.locator(".dup-group", {
		has: view.page().locator(".dup-group-title", { hasText: title }),
	});

test.describe("Duplicates view", () => {
	test.beforeEach(async ({ context }) => {
		await routeTestPages(context);
	});

	test("Keep one keeps the open tab, removes saved copies across sessions; Undo restores them", async ({
		context,
		extensionId,
	}) => {
		await openPage(context, "Alpha");
		const seeded = [
			session("s1", [tab("a1", "Alpha"), tab("b1", "Beta")], 0),
			session("s2", [tab("a2", "Alpha")], 10),
			session("s3", [tab("b3", "Beta"), tab("g3", "Gamma")], 20),
		];
		const page = await openTimeline(context, extensionId, seeded);

		// The rail item carries the count once it is taken
		await expect(page.locator(".nav-duplicates .nav-badge")).toHaveText("2");
		const view = await openView(page);
		await expect(page.locator(".nav-duplicates")).toHaveClass(/active/);
		await expect(view.locator(".dup-group")).toHaveCount(2);

		const alpha = groupOf(view, "Alpha");
		await expect(alpha.locator(".dup-occ")).toHaveCount(3);
		// The open tab is the copy kept; saved copies name session and date
		await expect(alpha.locator(".dup-occ.is-kept")).toHaveClass(/is-open/);
		await expect(alpha.locator(".dup-occ-source")).toHaveText([
			"This window",
			"Session s1",
			"Session s2",
		]);
		await expect(alpha.locator(".dup-occ-date")).toHaveCount(2);

		await alpha.locator(".btn-keep-one").click();
		const toast = page.locator(".global-toast");
		await expect(toast).toContainText(
			"Kept one copy: removed 2 saved copies (1 session emptied)",
		);
		await expect(alpha).toHaveCount(0);
		await expect(view.locator(".dup-group")).toHaveCount(1);
		// s2 held nothing else: deleted, not kept empty
		await expect
			.poll(async () => tabIds(await readStoredSessions(page)))
			.toEqual([
				["s1", ["b1"]],
				["s3", ["b3", "g3"]],
			]);
		expect(await openCount(page, "Alpha")).toBe(1);

		await toast.locator(".toast-undo-btn").click();
		await expect.poll(async () => readStoredSessions(page)).toEqual(seeded);
		await expect(groupOf(view, "Alpha").locator(".dup-occ")).toHaveCount(3);
		expect(await openCount(page, "Alpha")).toBe(1);
	});

	test("without an open tab, Keep one keeps the newest saved copy", async ({
		context,
		extensionId,
	}) => {
		const page = await openTimeline(context, extensionId, [
			session("old", [tab("b-old", "Beta"), tab("g", "Gamma")], 30),
			session("new", [tab("b-new", "Beta")], 0),
		]);
		const view = await openView(page);
		const beta = groupOf(view, "Beta");
		await expect(beta.locator(".dup-occ.is-kept .dup-occ-source")).toHaveText(
			"Session new",
		);

		await beta.locator(".btn-keep-one").click();
		await expect(page.locator(".global-toast")).toContainText(
			"Kept one copy: removed 1 saved copy",
		);
		await expect
			.poll(async () => tabIds(await readStoredSessions(page)))
			.toEqual([
				["new", ["b-new"]],
				["old", ["g"]],
			]);
		await expect(view.locator(".dup-empty")).toContainText("No duplicates");
	});

	test("closing open copies (one, or all extras) is undone by reopening them", async ({
		context,
		extensionId,
	}) => {
		await openPage(context, "Twice");
		await openPage(context, "Twice");
		const page = await openTimeline(context, extensionId, [
			session("s1", [tab("x", "Other")], 0),
		]);
		const view = await openView(page);
		const twice = groupOf(view, "Twice");
		await expect(twice.locator(".dup-occ")).toHaveCount(2);
		const toast = page.locator(".global-toast");

		// Bulk: close the extra open tabs
		const bulk = view.locator(".btn-bulk.btn-close-tabs");
		await expect(bulk.locator(".bulk-count")).toHaveText("1");
		await bulk.click();
		await expect(toast).toContainText("Closed 1 duplicate open tab");
		await expect.poll(() => openCount(page, "Twice")).toBe(1);
		await expect(twice).toHaveCount(0);
		await toast.locator(".toast-undo-btn").click();
		await expect.poll(() => openCount(page, "Twice")).toBe(2);
		await expect(twice.locator(".dup-occ")).toHaveCount(2);

		// One copy, from its row
		const row = twice.locator(".dup-occ").last();
		await row.hover();
		await row.locator(".btn-occ-remove").click();
		await expect(toast).toContainText("Tab closed");
		await expect.poll(() => openCount(page, "Twice")).toBe(1);
		await toast.locator(".toast-undo-btn").click();
		await expect.poll(() => openCount(page, "Twice")).toBe(2);
	});

	test("bulk: dedupe within each session, then keep one of every link; both undoable", async ({
		context,
		extensionId,
	}) => {
		const seeded = [
			session("s1", [tab("a1", "A"), tab("a1b", "A"), tab("b1", "B")], 0),
			session("s2", [tab("a2", "A"), tab("b2", "B")], 10),
			session("s3", [tab("c3", "C")], 20),
		];
		const page = await openTimeline(context, extensionId, seeded);
		const view = await openView(page);
		const toast = page.locator(".global-toast");
		await expect(view.locator(".dup-view-summary")).toHaveText(
			"2 links appear more than once · 3 saved copies to spare",
		);

		const within = view.locator(".btn-bulk.btn-clean-sessions");
		await expect(within.locator(".bulk-count")).toHaveText("1");
		await within.click();
		await expect(toast).toContainText(
			"Removed 1 duplicate tab across 1 session",
		);
		await expect
			.poll(async () => tabIds(await readStoredSessions(page)))
			.toEqual([
				["s1", ["a1", "b1"]],
				["s2", ["a2", "b2"]],
				["s3", ["c3"]],
			]);
		await toast.locator(".toast-undo-btn").click();
		await expect.poll(async () => readStoredSessions(page)).toEqual(seeded);

		const all = view.locator(".btn-bulk.btn-keep-all");
		await expect(all.locator(".bulk-count")).toHaveText("3");
		await all.click();
		await expect(toast).toContainText(
			"Kept one of 2 links: removed 3 saved copies (1 session emptied)",
		);
		// The newest session keeps its first copy of each link
		await expect
			.poll(async () => tabIds(await readStoredSessions(page)))
			.toEqual([
				["s1", ["a1", "b1"]],
				["s3", ["c3"]],
			]);
		await expect(view.locator(".dup-empty")).toBeVisible();
		await expect(view.locator(".dup-bulk-actions")).toHaveCount(0);

		await toast.locator(".toast-undo-btn").click();
		await expect.poll(async () => readStoredSessions(page)).toEqual(seeded);
		await expect(view.locator(".dup-group")).toHaveCount(2);
	});

	test("Esc and Back return to the view underneath, scrolled where it was; no scrubber", async ({
		context,
		extensionId,
	}) => {
		// Enough sessions to scroll, and one duplicated link
		const many = Array.from({ length: 40 }, (_, i) =>
			session(
				`m${i}`,
				Array.from({ length: 5 }, (_, j) =>
					tab(`m${i}-${j}`, `Page ${i}.${j}`),
				),
				i * 60,
			),
		);
		many[0].tabs.push(tab("dup-0", "Shared"));
		many[1].tabs.push(tab("dup-1", "Shared"));
		const page = await openTimeline(context, extensionId, many);
		const view = page.locator(".duplicates-view");
		const scrubber = page.locator(".timeline-scrobbler");
		await expect(scrubber).toBeVisible();

		await page.evaluate(() => window.scrollTo({ top: 600 }));
		await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(600);
		await page.locator(".nav-duplicates").click();
		await expect(view).toBeVisible();
		await expect(scrubber).toBeHidden();
		await expect(page.locator(".sessions-stream")).toBeHidden();
		await expect(page.locator("#duplicates-heading")).toBeFocused();
		expect(await page.evaluate(() => window.scrollY)).toBe(0);

		await page.keyboard.press("Escape");
		await expect(view).toHaveCount(0);
		await expect(page.locator(".sessions-stream")).toBeVisible();
		await expect(scrubber).toBeVisible();
		await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(600);

		// From Open Windows, by the rail; Back returns there
		const openWindows = page.locator(".rail-nav .nav-item", {
			hasText: "Open Windows",
		});
		await openWindows.click();
		await expect(openWindows).toHaveClass(/active/);
		await page.locator(".nav-duplicates").click();
		await expect(view).toBeVisible();
		await expect(openWindows).not.toHaveClass(/active/);
		await expect(page.locator(".active-window-section")).toHaveCount(0);
		await view.locator(".btn-dup-back").click();
		await expect(view).toHaveCount(0);
		await expect(openWindows).toHaveClass(/active/);
		await expect(page.locator(".active-window-section")).toBeVisible();

		// A search typed meanwhile shows the feed it filters
		await page.locator(".nav-duplicates").click();
		await expect(view).toBeVisible();
		await page.locator("#main-search-input").fill("Shared");
		await expect(view).toHaveCount(0);
		await expect(page.locator(".nav-duplicates")).not.toHaveClass(/active/);
	});

	test("empty state", async ({ context, extensionId }) => {
		const page = await openTimeline(context, extensionId, [
			session("s1", [tab("a", "One"), tab("b", "Two")], 0),
		]);
		await expect(page.locator(".nav-duplicates .nav-badge")).toHaveCount(0);
		const view = await openView(page);
		await expect(view.locator(".dup-empty")).toContainText("No duplicates");
		await expect(view.locator(".dup-group")).toHaveCount(0);
		await expect(view.locator(".dup-bulk-actions")).toHaveCount(0);
	});

	test("vim keys move over the copies; Delete removes one, u undoes; ? lists the view's keys", async ({
		context,
		extensionId,
	}) => {
		const page = await openTimeline(context, extensionId, [
			session("s1", [tab("a1", "A"), tab("b1", "B")], 0),
			session("s2", [tab("a2", "A"), tab("b2", "B")], 10),
			session("s3", [tab("a3", "A")], 20),
		]);
		const view = await openView(page);
		const stops = view.locator(".dup-occ a.tab-title");
		await expect(stops).toHaveCount(5);

		await page.keyboard.press("j");
		await expect(stops.nth(0)).toBeFocused();
		await page.keyboard.press("j");
		await expect(stops.nth(1)).toBeFocused();
		// Next link (group)
		await page.keyboard.press("Shift+J");
		await expect(stops.nth(3)).toBeFocused();
		await page.keyboard.press("Shift+K");
		await expect(stops.nth(0)).toBeFocused();
		await page.keyboard.press("j");

		// Delete removes the focused copy; the cursor moves on
		await page.keyboard.press("Delete");
		await expect(page.locator(".global-toast")).toContainText("Tab removed");
		await expect
			.poll(async () => tabIds(await readStoredSessions(page)))
			.toEqual([
				["s1", ["a1", "b1"]],
				["s2", ["b2"]],
				["s3", ["a3"]],
			]);
		await expect(stops).toHaveCount(4);
		await expect(stops.nth(1)).toBeFocused();

		await page.keyboard.press("u");
		await expect(stops).toHaveCount(5);

		// The cheat sheet opens over the view; its Esc closes it only
		await page.keyboard.press("?");
		const sheet = page.locator(".key-hints-dialog");
		await expect(sheet).toContainText("Back from Duplicates");
		await page.keyboard.press("Escape");
		await expect(sheet).toHaveCount(0);
		await expect(view).toBeVisible();
	});

	test("focus moves on when a removal takes its link: a pair, an open tab, Keep one, d d", async ({
		context,
		extensionId,
	}) => {
		await openPage(context, "Live");
		await openPage(context, "Live");
		const page = await openTimeline(context, extensionId, [
			session("s1", [tab("a1", "A"), tab("b1", "B"), tab("c1", "C")], 0),
			session("s2", [tab("a2", "A"), tab("b2", "B"), tab("c2", "C")], 10),
			session("s3", [tab("d3", "D")], 20),
			session("s4", [tab("d4", "D")], 30),
		]);
		const view = await openView(page);
		const stops = view.locator(".dup-occ a.tab-title");
		await expect(view.locator(".dup-group")).toHaveCount(5);

		// Delete on an open tab: the next copy takes the focus once it closed
		const live = groupOf(view, "Live");
		await live.locator(".dup-occ a.tab-title").first().focus();
		await page.keyboard.press("Delete");
		await expect(page.locator(".global-toast")).toContainText("Tab closed");
		await expect(live).toHaveCount(0);
		await expect(stops.first()).toBeFocused();

		// Delete on a copy of a pair: its link goes, the next link's first
		// copy takes the focus (links listed in scan order: A, B, C, D)
		await expect(view.locator(".dup-group-title")).toHaveText([
			"A",
			"B",
			"C",
			"D",
		]);
		await page.keyboard.press("Delete");
		await expect(view.locator(".dup-group-title")).toHaveText(["B", "C", "D"]);
		await expect(stops.first()).toBeFocused();

		// Keep one from the keyboard: focus goes to the next link
		await groupOf(view, "B").locator(".btn-keep-one").focus();
		await page.keyboard.press("Enter");
		await expect(view.locator(".dup-group-title")).toHaveText(["C", "D"]);
		await expect(stops.first()).toBeFocused();

		// d d on a copy of a pair (the feed's remove key) moves on the same way
		await page.keyboard.press("d");
		await page.keyboard.press("d");
		await expect(view.locator(".dup-group")).toHaveCount(1);
		await expect(stops.first()).toBeFocused();

		// The last link goes: the heading keeps the focus
		await view.locator(".btn-keep-one").focus();
		await page.keyboard.press("Enter");
		await expect(view.locator(".dup-empty")).toBeVisible();
		await expect(page.locator("#duplicates-heading")).toBeFocused();
	});

	test("Keep one link after link stacks into one Undo, with an earlier removal too", async ({
		context,
		extensionId,
	}) => {
		const seeded = [
			session("s1", [tab("a1", "A"), tab("b1", "B"), tab("c1", "C")], 0),
			session("s2", [tab("a2", "A"), tab("b2", "B"), tab("c2", "C")], 10),
			session("s3", [tab("c3", "C"), tab("x3", "X")], 20),
		];
		const page = await openTimeline(context, extensionId, seeded);
		const view = await openView(page);
		const toast = page.locator(".global-toast");

		// A single copy first (the feed's "Tab removed")
		const c = groupOf(view, "C");
		await c.locator(".dup-occ").last().hover();
		await c.locator(".dup-occ").last().locator(".btn-occ-remove").click();
		await expect(toast).toContainText("Tab removed");

		await groupOf(view, "A").locator(".btn-keep-one").click();
		await expect(toast).toContainText("Kept one copy: removed 1 saved copy");
		await expect(toast).toContainText("Undo reverts earlier changes too");
		await groupOf(view, "B").locator(".btn-keep-one").click();
		await expect(toast).toContainText("Kept one copy of 2 links");
		await expect
			.poll(async () => tabIds(await readStoredSessions(page)))
			.toEqual([
				["s1", ["a1", "b1", "c1"]],
				["s2", ["c2"]],
				["s3", ["x3"]],
			]);

		await toast.locator(".toast-undo-btn").click();
		await expect.poll(async () => readStoredSessions(page)).toEqual(seeded);
		await expect(view.locator(".dup-group")).toHaveCount(3);
	});

	test("Keep one leaves starred, noted and pinned-session copies, and says so", async ({
		context,
		extensionId,
	}) => {
		await openPage(context, "Alpha");
		const page = await openTimeline(context, extensionId, [
			{ ...session("pinned", [tab("a1", "Alpha")], 0), pinned: true },
			session(
				"marked",
				[{ ...tab("a2", "Alpha"), starred: true }, tab("x2", "X")],
				10,
			),
			session("plain", [tab("a3", "Alpha")], 20),
			session("noted", [{ ...tab("a4", "Alpha"), note: "keep me" }], 30),
		]);
		const view = await openView(page);
		const alpha = groupOf(view, "Alpha");
		await expect(alpha.locator(".dup-occ")).toHaveCount(5);
		// The rows show what Keep one leaves alone
		await expect(alpha.locator(".dup-occ-marks")).toHaveCount(3);
		await expect(view.locator(".btn-keep-all .bulk-count")).toHaveText("1");
		// Keep one says up front that annotated copies stay
		await expect(alpha.locator(".btn-keep-one")).toHaveAttribute(
			"data-tip",
			"Keep the open tab and any starred, noted or pinned copies; remove the rest",
		);
		await expect(alpha.locator(".dup-kept-note")).toHaveCount(0);

		await alpha.locator(".btn-keep-one").click();
		await expect(page.locator(".global-toast")).toContainText(
			"Kept one copy: removed 1 saved copy (1 session emptied; 3 starred, noted or pinned copies left)",
		);
		await expect
			.poll(async () => tabIds(await readStoredSessions(page)))
			.toEqual([
				["pinned", ["a1"]],
				["marked", ["a2", "x2"]],
				["noted", ["a4"]],
			]);
		// Nothing more for Keep one to do there; single removal still works
		await expect(alpha.locator(".dup-occ")).toHaveCount(4);
		await expect(alpha.locator(".btn-keep-one")).toBeDisabled();
		await expect(view.locator(".btn-keep-all")).toHaveCount(0);
		// ...and the link says which copies it kept on purpose
		await expect(alpha.locator(".dup-kept-note")).toHaveText(
			"Kept 3 annotated copies (starred, noted, pinned)",
		);

		// Undo brings the plain copy back: the note no longer applies
		await page.locator(".global-toast .toast-undo-btn").click();
		await expect(alpha.locator(".dup-occ")).toHaveCount(5);
		await expect(alpha.locator(".dup-kept-note")).toHaveCount(0);
	});

	test("Keep one without annotated copies shows no kept note", async ({
		context,
		extensionId,
	}) => {
		const page = await openTimeline(context, extensionId, [
			session("s1", [tab("a1", "Alpha"), tab("b1", "Beta")], 0),
			session(
				"s2",
				[tab("a2", "Alpha"), { ...tab("b2", "Beta"), starred: true }],
				10,
			),
			session("s3", [{ ...tab("b3", "Beta"), note: "n" }, tab("o3", "O")], 20),
		]);
		const view = await openView(page);
		await groupOf(view, "Alpha").locator(".btn-keep-one").click();
		await expect(groupOf(view, "Alpha")).toHaveCount(0);
		await expect(view.locator(".dup-kept-note")).toHaveCount(0);

		// Beta: the newest annotated copy (starred) is the one kept; the noted
		// one stays too
		const beta = groupOf(view, "Beta");
		await beta.locator(".btn-keep-one").click();
		await expect(beta.locator(".dup-occ")).toHaveCount(2);
		await expect(beta.locator(".dup-occ.is-kept")).toHaveAttribute(
			"data-tab-id",
			"b2",
		);
		await expect(beta.locator(".dup-kept-note")).toHaveText(
			"Kept 1 annotated copy (noted)",
		);
	});

	test("tabs that fail to close still leave the saved copies' Undo", async ({
		context,
		extensionId,
	}) => {
		await openPage(context, "Twice");
		await openPage(context, "Twice");
		const seeded = [session("s1", [tab("t1", "Twice"), tab("o1", "Other")], 0)];
		const page = await openTimeline(context, extensionId, seeded);
		const view = await openView(page);
		await page.evaluate(() => {
			chrome.tabs.remove = (() =>
				Promise.reject(
					new Error("Tabs cannot be edited right now"),
				)) as unknown as typeof chrome.tabs.remove;
		});

		await groupOf(view, "Twice").locator(".btn-keep-one").click();
		const toast = page.locator(".global-toast");
		await expect(toast).toContainText(
			"removed 1 saved copy (some tabs couldn't be closed)",
		);
		await expect
			.poll(async () => tabIds(await readStoredSessions(page)))
			.toEqual([["s1", ["o1"]]]);
		await toast.locator(".toast-undo-btn").click();
		await expect.poll(async () => readStoredSessions(page)).toEqual(seeded);
	});

	test("a selected tag is not shown as current under the view; picking it goes back", async ({
		context,
		extensionId,
	}) => {
		const page = await openTimeline(context, extensionId, [
			{ ...session("s1", [tab("a1", "A")], 0), tags: ["work"] },
			{ ...session("s2", [tab("a2", "A")], 10), tags: ["work"] },
		]);
		const work = page.locator(".tags-list-nav .tag-item", {
			hasText: "work",
		});
		await work.click();
		await expect(work).toHaveClass(/active/);
		const view = await openView(page);
		await expect(work).not.toHaveClass(/active/);

		await work.click();
		await expect(view).toHaveCount(0);
		await expect(work).toHaveClass(/active/);
		await expect(page.locator(".session-card")).toHaveCount(2);
	});
});
