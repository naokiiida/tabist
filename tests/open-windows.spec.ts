import type { BrowserContext, Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { readStoredSessions } from "./perf/harness";

/**
 * Open Windows (roadmap F6): every normal window of the profile, live, one
 * section per window. This window comes first and expanded on the feed and
 * in the view; other windows only in the view, collapsed, named after their
 * tabs, each with its own Save / Sleep / Reclaim and selectable rows.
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

async function openTimeline(
	context: BrowserContext,
	extensionId: string,
): Promise<Page> {
	const page = await context.newPage();
	await page.emulateMedia({
		colorScheme: "light",
		reducedMotion: "no-preference",
	});
	await page.goto(`chrome-extension://${extensionId}/src/timeline/index.html`);
	await expect(page.locator(".active-window-section.is-host")).toBeVisible();
	return page;
}

/** Opens a second normal window holding `names`, unfocused; returns its id. */
async function openSecondWindow(page: Page, names: string[]): Promise<number> {
	return page.evaluate(async (urls) => {
		const win = await chrome.windows.create({ url: urls, focused: false });
		return win?.id as number;
	}, names.map(pageUrl));
}

const nav = (page: Page, name: string) =>
	page.locator(".rail-nav .nav-item", { hasText: name });

const sectionOf = (page: Page, windowId: number) =>
	page.locator(`.active-window-section[data-window-id="${windowId}"]`);

test.describe("Open Windows", () => {
	test.beforeEach(async ({ context }) => {
		await routeTestPages(context);
	});

	test("lists every window; others start collapsed and save their own tabs", async ({
		context,
		extensionId,
	}) => {
		const page = await openTimeline(context, extensionId);
		const host = page.locator(".active-window-section.is-host");
		await expect(host.locator(".section-heading")).toHaveText("This window");

		const windowId = await openSecondWindow(page, ["Second A", "Second B"]);
		const second = sectionOf(page, windowId);

		// The feed shows this window only
		await expect(page.locator(".active-window-section")).toHaveCount(1);
		await expect(second).toHaveCount(0);

		// Open Windows lists both, this window first
		await nav(page, "Open Windows").click();
		await expect(page.locator(".view-title")).toHaveText("Open Windows");
		const sections = page.locator(".active-window-section");
		await expect(sections).toHaveCount(2);
		await expect(sections.first()).toHaveClass(/is-host/);
		await expect(second).not.toHaveClass(/is-host/);

		// Named after its tabs, with its count; collapsed, rows not rendered
		await expect(second.locator(".section-heading")).toHaveText("tabist.test");
		await expect(second.locator(".active-badge")).toHaveText("2 open");
		await expect(second).toHaveClass(/is-collapsed/);
		await expect(second.locator(".active-tab-row")).toHaveCount(0);

		// The rail counts the tabs of every window
		const badge = nav(page, "Open Windows").locator(".nav-badge");
		const total = await page.evaluate(async () => {
			const own = chrome.runtime.id;
			const tabs = await chrome.tabs.query({ windowType: "normal" });
			return tabs.filter((t) => t.url && !t.url.includes(own)).length;
		});
		await expect(badge).toHaveText(String(total));

		// Expand shows its rows, URL split into head and tail. (A background
		// tab of a new window may not load, so rows are matched by URL)
		await second.locator(".collapse-btn").click();
		await expect(second).not.toHaveClass(/is-collapsed/);
		const rows = second.locator(".active-tab-row");
		await expect(rows).toHaveCount(2);
		await expect(rows.first().locator(".tab-title")).toHaveText("Second A");
		await expect(rows.nth(1).locator(".tab-title")).toHaveAttribute(
			"href",
			pageUrl("Second B"),
		);
		await expect(rows.first().locator(".tab-url .url-head")).toContainText(
			"tabist.test",
		);
		await second.locator(".collapse-btn").click();
		await expect(rows).toHaveCount(0);

		// Save acts on that window, not the one hosting the index tab. Saved
		// while the host is the last focused window: without a windowId the
		// worker would save that one, so only the section's windowId saves
		// these tabs
		const focus = await page.evaluate(async () => ({
			host: (await chrome.windows.getCurrent()).id,
			last: (await chrome.windows.getLastFocused()).id,
		}));
		expect(focus.last).toBe(focus.host);
		await second.locator(".btn-save").click();
		await expect(page.locator(".global-toast")).toContainText("Window saved");
		await expect
			.poll(async () =>
				(await readStoredSessions(page)).map((s) => s.tabs.map((t) => t.url)),
			)
			.toEqual([[pageUrl("Second A"), pageUrl("Second B")]]);

		// The browser's focused window is marked
		await expect(second.locator(".focused-indicator")).toHaveCount(0);
		await page.evaluate(
			(id) => chrome.windows.update(id, { focused: true }),
			windowId,
		);
		await expect(second).toHaveClass(/is-focused/);
		await expect(second.locator(".focused-indicator")).toHaveText("focused");

		// Closing the window removes its section
		await page.evaluate((id) => chrome.windows.remove(id), windowId);
		await expect(second).toHaveCount(0);
		await expect(sections).toHaveCount(1);
	});

	test("batch delete closes the selected tabs of another window", async ({
		context,
		extensionId,
	}) => {
		const page = await openTimeline(context, extensionId);
		const windowId = await openSecondWindow(page, ["Keep me", "Close me"]);
		await nav(page, "Open Windows").click();
		const second = sectionOf(page, windowId);
		await second.locator(".collapse-btn").click();
		const rows = second.locator(".active-tab-row");
		await expect(rows).toHaveCount(2);
		const closeMe = rows.filter({
			has: page.locator(`a.tab-title[href="${pageUrl("Close me")}"]`),
		});

		await closeMe.locator(".tab-checkbox").click();
		await expect(closeMe).toHaveClass(/is-selected/);
		await expect(page.locator(".batch-count-badge")).toHaveText(
			"1 tab selected",
		);
		await page.locator(".btn-batch-delete").click();

		await expect(rows).toHaveCount(1);
		await expect(rows.first().locator(".tab-title")).toHaveText("Keep me");
		const urls = await page.evaluate(
			async (id) =>
				(await chrome.tabs.query({ windowId: id })).map((t) => t.url),
			windowId,
		);
		expect(urls).toEqual([pageUrl("Keep me")]);
		await expect(page.locator(".batch-action-bar")).toBeHidden();
	});

	test("the dedup tool finds a URL open in two windows", async ({
		context,
		extensionId,
	}) => {
		const here = await context.newPage();
		await here.goto(pageUrl("Twice open"));
		const page = await openTimeline(context, extensionId);
		const windowId = await openSecondWindow(page, ["Twice open", "Other"]);
		await nav(page, "Open Windows").click();
		await expect(sectionOf(page, windowId).locator(".active-badge")).toHaveText(
			"2 open",
		);

		await page.locator(".btn-find-duplicates").click();
		const group = page.locator(".duplicate-group-card", {
			hasText: "Twice open",
		});
		await expect(group.locator(".occurrence-item")).toHaveCount(2);
		await expect(group.locator(".occ-badge")).toContainText([
			"This window",
			"tabist.test",
		]);

		await page.locator(".btn-bulk.btn-close-tabs").click();
		await expect(page.locator(".modal-toast")).toContainText(
			"Closed 1 duplicate open tab",
		);
		await expect
			.poll(() =>
				page.evaluate(
					async (url) => (await chrome.tabs.query({ url })).length,
					pageUrl("Twice open"),
				),
			)
			.toBe(1);
	});

	test("follows windows opening, closing and their tabs without polling", async ({
		context,
		extensionId,
	}) => {
		const page = await openTimeline(context, extensionId);
		await nav(page, "Open Windows").click();
		await expect(page.locator(".active-window-section")).toHaveCount(1);

		// Count chrome.tabs.query and chrome.windows.getAll calls from here on
		await page.evaluate(() => {
			const w = window as unknown as { __reads: number };
			w.__reads = 0;
			const query = chrome.tabs.query.bind(chrome.tabs);
			chrome.tabs.query = ((...args: Parameters<typeof query>) => {
				w.__reads++;
				return query(...args);
			}) as typeof chrome.tabs.query;
			const getAll = chrome.windows.getAll.bind(chrome.windows);
			chrome.windows.getAll = ((...args: Parameters<typeof getAll>) => {
				w.__reads++;
				return getAll(...args);
			}) as typeof chrome.windows.getAll;
		});
		const reads = () =>
			page.evaluate(() => (window as unknown as { __reads: number }).__reads);

		const windowId = await openSecondWindow(page, ["Live window"]);
		const second = sectionOf(page, windowId);
		await expect(second.locator(".active-badge")).toHaveText("1 open");
		await expect(second.locator(".section-heading")).toHaveText("Live window");

		// A tab opened there is counted there only
		await page.evaluate(
			({ id, url }) => chrome.tabs.create({ windowId: id, url, active: false }),
			{ id: windowId, url: pageUrl("Added later") },
		);
		await expect(second.locator(".active-badge")).toHaveText("2 open");
		await expect(
			page.locator(".active-window-section.is-host .active-tab-row", {
				hasText: "Added later",
			}),
		).toHaveCount(0);

		await page.evaluate((id) => chrome.windows.remove(id), windowId);
		await expect(second).toHaveCount(0);

		// Nothing happens while the browser is idle
		const settled = await reads();
		await page.waitForTimeout(3500);
		expect(await reads()).toBe(settled);
	});
});
