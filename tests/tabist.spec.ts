import { expect, openSessionMenu, test } from "./fixtures";

test.describe("Tabist Extension E2E", () => {
	test("saves window tabs, renders timeline, copies formats, and tests sleep", async ({
		context,
		extensionId,
	}) => {
		// 1. Open two mock tabs in the browser
		const page1 = await context.newPage();
		await page1.goto(
			"data:text/html,<title>First Research Article</title><h1>First Research</h1>",
		);

		const page2 = await context.newPage();
		await page2.goto(
			"data:text/html,<title>Second Documentation</title><h1>Second Doc</h1>",
		);

		// 2. Open Tabist Timeline page
		const timelinePage = await context.newPage();
		await timelinePage.goto(
			`chrome-extension://${extensionId}/src/timeline/index.html`,
		);

		// Verify Timeline page title and brand
		await expect(timelinePage.locator(".brand-name svg")).toHaveAccessibleName(
			"Tabist",
		);

		// 3. Trigger "Save Window" button
		const saveBtn = timelinePage.locator(".btn-save");
		await saveBtn.click();

		// Wait for session card to appear
		const sessionCard = timelinePage.locator(".session-card").first();
		await expect(sessionCard).toBeVisible({ timeout: 5000 });

		// Verify tabs inside session card
		await expect(sessionCard.locator(".tab-item")).toHaveCount(3); // 2 data tabs + 1 timeline tab or similar

		// 4. Test "Copy as" Markdown List (header actions reveal on hover)
		await sessionCard.locator(".session-sticky-header").hover();
		const copyAsBtn = sessionCard.locator(".btn-icon", { hasText: "Copy as" });
		await copyAsBtn.click();

		// Click "Markdown List"
		const mdListItem = timelinePage.locator(".dropdown-item", {
			hasText: "Markdown List",
		});
		await mdListItem.click();

		// Check toast feedback
		const toast = sessionCard.locator(".export-toast");
		await expect(toast).toBeVisible({ timeout: 3000 });
		await expect(toast).toContainText("Copied as Markdown list");

		// Verify clipboard content
		const clipboardText = await timelinePage.evaluate(() =>
			navigator.clipboard.readText(),
		);
		expect(clipboardText).toContain("- [First Research Article]");
		expect(clipboardText).toContain("- [Second Documentation]");

		// 5. Test "Copy as" Markdown Table
		await sessionCard.locator(".session-sticky-header").hover();
		await copyAsBtn.click();
		const mdTableItem = timelinePage.locator(".dropdown-item", {
			hasText: "Markdown Table",
		});
		await mdTableItem.click();

		const tableClipboard = await timelinePage.evaluate(() =>
			navigator.clipboard.readText(),
		);
		expect(tableClipboard).toContain("| Title | URL |");
		expect(tableClipboard).toContain("| First Research Article |");

		// 6. Test Tagging (⋯ menu)
		await openSessionMenu(sessionCard);
		const addTagBtn = sessionCard.locator(".btn-add-tag");
		await addTagBtn.click();

		const tagInput = sessionCard.locator(".tag-input");
		await tagInput.fill("research");
		await tagInput.press("Enter");

		// Verify tag pill appears
		const tagPill = sessionCard.locator(".tag-pill", { hasText: "#research" });
		await expect(tagPill).toBeVisible();

		// 7. Test "Reclaim RAM" action button
		const discardBtn = timelinePage.locator(".btn-discard");
		await expect(discardBtn).toBeVisible();
		await discardBtn.click();
		const ramToast = timelinePage.locator(".global-toast");
		await expect(ramToast).toBeVisible({ timeout: 5000 });
		await expect(ramToast).toContainText("Reclaimed memory");

		// 8. Test Dedicated Options Page
		const optionsPage = await context.newPage();
		await optionsPage.goto(
			`chrome-extension://${extensionId}/src/options/index.html`,
		);
		await expect(optionsPage.locator(".brand-name svg")).toHaveAccessibleName(
			"Tabist",
		);
		await expect(optionsPage.locator(".section-title")).toContainText(
			"Nightly Sleep",
		);

		// Switch to Shortcuts tab
		await optionsPage
			.locator(".nav-item", { hasText: "Shortcuts & Omnibox" })
			.click();
		await expect(optionsPage.locator(".section-title")).toContainText(
			"Shortcuts & Omnibox",
		);

		// Switch to Performance tab
		await optionsPage
			.locator(".nav-item", { hasText: "Performance & Tabs" })
			.click();
		await expect(optionsPage.locator(".section-title")).toContainText(
			"Performance & Tabs",
		);

		// 9. Test Native Side Panel Page
		const sidePanelPage = await context.newPage();
		await sidePanelPage.goto(
			`chrome-extension://${extensionId}/src/sidepanel/index.html`,
		);
		await expect(
			sidePanelPage.locator(".brand-title svg"),
		).toHaveAccessibleName("Tabist");
		const compactCard = sidePanelPage.locator(".compact-card").first();
		await expect(compactCard).toBeVisible({ timeout: 5000 });
		await expect(compactCard.locator(".btn-restore")).toBeVisible();
	});
});
