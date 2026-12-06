import type { Page } from "@playwright/test";
import {
	URL_BUDGET_STEP,
	urlBudgetForFeedWidth,
} from "../src/composables/useUrlBudget";
import type { TabItem } from "../src/types/session";
import { buildTabRows, splitParts } from "../src/utils/rows";
import { expect, test } from "./fixtures";
import { seedSessions } from "./perf/harness";

const ISSUE_URL = "https://github.com/tabist/tabist/issues/482";

test.describe("URL head/tail parts", () => {
	test("splitParts cuts a highlight that crosses the split in two", () => {
		expect(
			splitParts(
				[
					{ text: "github.com/tabi", match: false },
					{ text: "s/48", match: true },
					{ text: "2", match: false },
				],
				18,
			),
		).toEqual([
			[
				{ text: "github.com/tabi", match: false },
				{ text: "s/4", match: true },
			],
			[
				{ text: "8", match: true },
				{ text: "2", match: false },
			],
		]);
		expect(splitParts([{ text: "abc", match: false }], 3)).toEqual([
			[{ text: "abc", match: false }],
			[],
		]);
		expect(splitParts([{ text: "", match: false }], 0)).toEqual([
			[{ text: "", match: false }],
			[],
		]);
	});

	test("rows highlight the whole label, then split it at the head", () => {
		const tab: TabItem = { id: "t", url: ISSUE_URL, title: "Bug" };
		const [row] = buildTabRows([tab], { query: "issues/4", urlMaxLength: 48 });
		expect(row.urlHead).toEqual([
			{ text: "github.com/tabist/tabist/", match: false },
			{ text: "issues", match: true },
		]);
		expect(row.urlTail).toEqual([
			{ text: "/4", match: true },
			{ text: "82", match: false },
		]);
	});

	test("rows keep their parts arrays while the label is unchanged", () => {
		const tab: TabItem = { id: "t", url: ISSUE_URL, title: "Bug" };
		const first = buildTabRows([tab], { query: "", urlMaxLength: 48 });
		// Both budgets fit the whole label
		const wider = buildTabRows([tab], { query: "", urlMaxLength: 64 }, first);
		expect(wider[0].urlHead).toBe(first[0].urlHead);
		expect(wider[0].urlTail).toBe(first[0].urlTail);
		const narrow = buildTabRows([tab], { query: "", urlMaxLength: 16 }, first);
		expect(narrow[0].urlHead).not.toBe(first[0].urlHead);
		expect(narrow[0].urlHead.map((p) => p.text).join("")).toBe("github.com/…");
		expect(narrow[0].urlTail).toBe(first[0].urlTail);
	});

	test("the budget follows the feed width in steps", () => {
		const widths = [0, 200, 388, 640, 800, 1028, 1120, 4000];
		let last = 0;
		for (const width of widths) {
			const budget = urlBudgetForFeedWidth(width);
			expect(budget % URL_BUDGET_STEP, `${width}`).toBe(0);
			expect(budget, `${width}`).toBeGreaterThanOrEqual(16);
			expect(budget, `${width}`).toBeGreaterThanOrEqual(last);
			last = budget;
		}
		expect(urlBudgetForFeedWidth(1120)).toBe(64);
		expect(urlBudgetForFeedWidth(388)).toBe(16);
	});
});

const ISSUE_TAB: TabItem = {
	id: "t-issue",
	url: ISSUE_URL,
	title:
		"Middle ellipsis for long URL labels keeps the identifying tail visible in narrow windows",
};

async function openTimeline(
	page: Page,
	extensionId: string,
	tabs: TabItem[] = [ISSUE_TAB],
) {
	await page.goto(`chrome-extension://${extensionId}/src/timeline/index.html`);
	const now = Date.now();
	await seedSessions(page, [
		{
			id: "s-urls",
			title: "URLs",
			createdAt: now,
			updatedAt: now,
			tags: [],
			tabs,
		},
	]);
	await page.reload();
	return page.locator(`.tab-item[data-tab-id="${tabs[0].id}"] .tab-url`);
}

test("a narrow timeline keeps the URL tail whole and in view", async ({
	context,
	extensionId,
}) => {
	const page = await context.newPage();
	await page.setViewportSize({ width: 640, height: 800 });
	const url = await openTimeline(page, extensionId);

	const tail = url.locator(".url-tail");
	await expect(tail).toHaveText("/482");
	const box = await url.evaluate((el) => {
		const tailEl = el.querySelector(".url-tail") as HTMLElement;
		const outer = el.getBoundingClientRect();
		const inner = tailEl.getBoundingClientRect();
		return {
			tailScroll: tailEl.scrollWidth,
			tailClient: tailEl.clientWidth,
			outerRight: outer.right,
			innerRight: inner.right,
			innerLeft: inner.left,
			outerLeft: outer.left,
		};
	});
	expect(box.tailScroll).toBeLessThanOrEqual(box.tailClient);
	// Not clipped by the URL column either
	expect(box.innerLeft).toBeGreaterThanOrEqual(box.outerLeft);
	expect(box.innerRight).toBeLessThanOrEqual(box.outerRight + 0.5);
	await expect(url).toHaveAttribute("title", ISSUE_URL);
});

test("resizing the window refits the labels", async ({
	context,
	extensionId,
}) => {
	const page = await context.newPage();
	await page.setViewportSize({ width: 1400, height: 800 });
	const url = await openTimeline(page, extensionId);
	const head = url.locator(".url-head");
	await expect(head).toHaveText("github.com/tabist/tabist/issues");
	await expect(url.locator(".url-tail")).toHaveText("/482");

	await page.setViewportSize({ width: 640, height: 800 });
	await expect(head).toHaveText("github.com/…");
	await expect(url.locator(".url-tail")).toHaveText("/482");

	await page.setViewportSize({ width: 1400, height: 800 });
	await expect(head).toHaveText("github.com/tabist/tabist/issues");
});

test("a search highlights across the head and the tail", async ({
	context,
	extensionId,
}) => {
	const page = await context.newPage();
	await page.setViewportSize({ width: 1400, height: 800 });
	const url = await openTimeline(page, extensionId);
	await page.locator("#main-search-input").fill("issues/48");
	await expect(url.locator(".url-head mark")).toHaveText("issues");
	await expect(url.locator(".url-tail mark")).toHaveText("/48");
	await expect(url).toHaveText("github.com/tabist/tabist/issues/482");
});

test("a long title leaves the URL column its width, host and tail in view", async ({
	context,
	extensionId,
}) => {
	const page = await context.newPage();
	// Feed 748px: budget 40, so the tails below are long next to the head
	await page.setViewportSize({ width: 1000, height: 800 });
	const longTitle = `${"A very long page title that keeps going ".repeat(3)}and on`;
	const tabs: TabItem[] = [
		{
			id: "t-slug",
			url: "https://medium.com/engineering/how-we-reduced-our-memory-footprint-by-ninety-percent-in-production",
			title: longTitle,
		},
		{
			id: "t-video",
			url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
			title: longTitle,
		},
		{ id: "t-issue", url: ISSUE_URL, title: longTitle },
	];
	await openTimeline(page, extensionId, tabs);
	expect(longTitle.length).toBeGreaterThanOrEqual(120);

	for (const { id } of tabs) {
		const url = page.locator(`.tab-item[data-tab-id="${id}"] .tab-url`);
		await expect(url.locator(".url-tail")).toBeVisible();
		const box = await url.evaluate((el) => {
			const head = el.querySelector(".url-head") as HTMLElement;
			const tail = el.querySelector(".url-tail") as HTMLElement;
			const body = el.parentElement as HTMLElement;
			const outer = el.getBoundingClientRect();
			return {
				headWidth: head.getBoundingClientRect().width,
				headText: head.textContent ?? "",
				tailRight: tail.getBoundingClientRect().right,
				tailScroll: tail.scrollWidth,
				tailClient: tail.clientWidth,
				outerRight: outer.right,
				urlWidth: outer.width,
				bodyWidth: body.getBoundingClientRect().width,
			};
		});
		// The title gives way: the column keeps the width the budget assumed
		expect(box.urlWidth, id).toBeGreaterThan(80);
		expect(box.urlWidth, id).toBeLessThanOrEqual(box.bodyWidth * 0.45 + 0.5);
		// The host stays, and the tail is neither cut nor clipped
		expect(box.headWidth, id).toBeGreaterThan(0);
		expect(box.headText, id).toMatch(/^(medium|youtube|github)\.com/);
		expect(box.tailScroll, id).toBeLessThanOrEqual(box.tailClient);
		expect(box.tailRight, id).toBeLessThanOrEqual(box.outerRight + 0.5);
	}
	await expect(
		page.locator('.tab-item[data-tab-id="t-video"] .url-tail'),
	).toContainText("dQw4w9WgXcQ");
});

test("open-window rows label a URL at the saved rows' budget", async ({
	context,
	extensionId,
}) => {
	// The open tab gets the saved tab's title, so only the budget could
	// make the two labels differ
	await context.route("https://github.com/**", (route) =>
		route.fulfill({
			contentType: "text/html",
			body: `<title>${ISSUE_TAB.title}</title>`,
		}),
	);
	const page = await context.newPage();
	await page.setViewportSize({ width: 640, height: 800 });
	const saved = await openTimeline(page, extensionId);
	// Opened by Playwright, so the route above serves it
	const opened = await context.newPage();
	await opened.goto(ISSUE_URL);
	await page.bringToFront();
	const liveRow = page.locator(
		".active-window-section.is-host .active-tab-row",
		{ has: page.locator(`.tab-title[href="${ISSUE_URL}"]`) },
	);
	await expect(liveRow.locator(".tab-title")).toHaveText(ISSUE_TAB.title);
	const live = liveRow.locator(".tab-url");

	// Budget 16: both cut the head alike (the shortener's default 48 would
	// show the whole URL here)
	await expect(saved.locator(".url-head")).toHaveText("github.com/…");
	await expect(live.locator(".url-head")).toHaveText("github.com/…");
	await expect(live.locator(".url-tail")).toHaveText("/482");

	await page.setViewportSize({ width: 1400, height: 800 });
	await expect(saved).toHaveText("github.com/tabist/tabist/issues/482");
	await expect(live).toHaveText("github.com/tabist/tabist/issues/482");
});
