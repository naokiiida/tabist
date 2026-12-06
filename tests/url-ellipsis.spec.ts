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

async function openTimeline(page: Page, extensionId: string) {
	await page.goto(`chrome-extension://${extensionId}/src/timeline/index.html`);
	const now = Date.now();
	await seedSessions(page, [
		{
			id: "s-urls",
			title: "URLs",
			createdAt: now,
			updatedAt: now,
			tags: [],
			tabs: [
				{
					id: "t-issue",
					url: ISSUE_URL,
					title:
						"Middle ellipsis for long URL labels keeps the identifying tail visible in narrow windows",
				},
			],
		},
	]);
	await page.reload();
	return page.locator('.tab-item[data-tab-id="t-issue"] .tab-url');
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
