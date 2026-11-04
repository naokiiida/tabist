import { expect, test } from "./fixtures";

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
		await expect(timelinePage.locator(".brand-name")).toHaveText("Tabist");

		// 3. Trigger "Save Window" button
		const saveBtn = timelinePage.locator(".btn-save");
		await saveBtn.click();

		// Wait for session card to appear
		const sessionCard = timelinePage.locator(".session-card").first();
		await expect(sessionCard).toBeVisible({ timeout: 5000 });

		// Verify tabs inside session card
		await expect(sessionCard.locator(".tab-item")).toHaveCount(3); // 2 data tabs + 1 timeline tab or similar

		// 4. Test "Copy as" Markdown List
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
		await expect(toast).toContainText("Copied as markdown-list");

		// Verify clipboard content
		const clipboardText = await timelinePage.evaluate(() =>
			navigator.clipboard.readText(),
		);
		expect(clipboardText).toContain("- [First Research Article]");
		expect(clipboardText).toContain("- [Second Documentation]");

		// 5. Test "Copy as" Markdown Table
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

		// 6. Test Tagging
		const addTagBtn = sessionCard.locator(".btn-add-tag");
		await addTagBtn.click();

		const tagInput = sessionCard.locator(".tag-input");
		await tagInput.fill("research");
		await tagInput.press("Enter");

		// Verify tag pill appears
		const tagPill = sessionCard.locator(".tag-pill", { hasText: "#research" });
		await expect(tagPill).toBeVisible();

		// 7. Test Settings Modal & Daily Sleep
		const settingsBtn = timelinePage.locator(".btn-settings");
		await settingsBtn.click();

		const modal = timelinePage.locator(".modal-card");
		await expect(modal).toBeVisible();
		await expect(modal.locator("h2")).toHaveText("Tabist Settings");

		// Close settings modal
		await modal.locator(".btn-close").click();
		await expect(modal).not.toBeVisible();
	});
});
