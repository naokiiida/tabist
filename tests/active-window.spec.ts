import { expect, test } from "./fixtures";

test.describe("Active window", () => {
	test("follows tab events without polling", async ({
		context,
		extensionId,
	}) => {
		const timelinePage = await context.newPage();
		await timelinePage.goto(
			`chrome-extension://${extensionId}/src/timeline/index.html`,
		);
		const rows = timelinePage.locator(".active-tab-row");

		// Count the index's chrome.tabs.query and chrome.windows.getAll calls
		// (its only reads of the open windows) from here on
		await timelinePage.evaluate(() => {
			const w = window as unknown as { __tabQueries: number };
			w.__tabQueries = 0;
			const query = chrome.tabs.query.bind(chrome.tabs);
			chrome.tabs.query = ((...args: Parameters<typeof query>) => {
				w.__tabQueries++;
				return query(...args);
			}) as typeof chrome.tabs.query;
			const getAll = chrome.windows.getAll.bind(chrome.windows);
			chrome.windows.getAll = ((...args: Parameters<typeof getAll>) => {
				w.__tabQueries++;
				return getAll(...args);
			}) as typeof chrome.windows.getAll;
		});
		const queries = () =>
			timelinePage.evaluate(
				() => (window as unknown as { __tabQueries: number }).__tabQueries,
			);

		// Opening, retitling and closing tabs show up promptly
		const page = await context.newPage();
		await page.goto("data:text/html,<title>Event Fixture</title><h1>x</h1>");
		const row = rows.filter({ hasText: "Event Fixture" });
		await expect(row).toHaveCount(1, { timeout: 2000 });

		await page.evaluate(() => {
			document.title = "Renamed Fixture";
		});
		await expect(rows.filter({ hasText: "Renamed Fixture" })).toHaveCount(1, {
			timeout: 2000,
		});

		await page.close();
		await expect(rows.filter({ hasText: "Renamed Fixture" })).toHaveCount(0, {
			timeout: 2000,
		});

		// Nothing happens while the browser is idle
		const settled = await queries();
		await timelinePage.waitForTimeout(3500);
		expect(await queries()).toBe(settled);
	});
});
