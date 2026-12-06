import { expect, test } from "./fixtures";
import { seedSessions } from "./perf/harness";

test("row labels drop tracking params once the lazy catalogs load", async ({
	context,
	extensionId,
}) => {
	const page = await context.newPage();
	await page.goto(`chrome-extension://${extensionId}/src/timeline/index.html`);
	const now = Date.now();
	await seedSessions(page, [
		{
			id: "s-labels",
			title: "Labels",
			createdAt: now,
			updatedAt: now,
			tags: [],
			tabs: [
				{
					id: "t-1",
					url: "https://shop.example/item?gclid=1&utm_medium=x&sku=42",
					title: "Item",
				},
				{
					id: "t-2",
					url: "https://www.google.com/url?q=https://example.com/page%3Fid%3D3&sa=D&usg=x",
					title: "Redirect",
				},
			],
		},
	]);
	await page.reload();
	const rows = page.locator(".session-card .tab-item .tab-url");
	await expect(rows.nth(0)).toHaveText("shop.example/item?sku=42");
	await expect(rows.nth(1)).toHaveText("example.com/page?id=3");
});
