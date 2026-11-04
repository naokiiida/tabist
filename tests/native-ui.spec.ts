import { expect, test } from "./fixtures";

test.describe("Native Extension UI & Features", () => {
	test("renders dedicated options page and updates preferences", async ({
		context,
		extensionId,
	}) => {
		const optionsPage = await context.newPage();
		await optionsPage.goto(
			`chrome-extension://${extensionId}/src/options/index.html`,
		);

		await expect(optionsPage.locator(".brand-name")).toHaveText("Tabist");

		// Test time input change
		const timeInput = optionsPage.locator("#sleep-time-input");
		await timeInput.fill("04:30");
		await timeInput.dispatchEvent("change");

		// Switch to Karakeep tab
		const karakeepNav = optionsPage.locator(".nav-item", {
			hasText: "Karakeep Sync",
		});
		await karakeepNav.click();
		await expect(optionsPage.locator(".section-title")).toContainText(
			"Karakeep",
		);

		// Switch to Shortcuts tab
		const shortcutsNav = optionsPage.locator(".nav-item", {
			hasText: "Shortcuts & Omnibox",
		});
		await shortcutsNav.click();
		await expect(optionsPage.locator(".shortcuts-table")).toBeVisible();
		await expect(optionsPage.locator(".shortcut-keys").first()).toContainText(
			"Alt",
		);

		// Switch to Backup tab
		const backupNav = optionsPage.locator(".nav-item", {
			hasText: "Backup & Portability",
		});
		await backupNav.click();
		await expect(optionsPage.locator(".backup-card")).toHaveCount(2);

		// Switch to Performance tab
		const perfNav = optionsPage.locator(".nav-item", {
			hasText: "Performance & Tabs",
		});
		await perfNav.click();
		await expect(optionsPage.locator(".btn-discard")).toBeVisible();
	});

	test("renders side panel companion view and searches sessions", async ({
		context,
		extensionId,
	}) => {
		// Open mock tab and save session via timeline first
		const page = await context.newPage();
		await page.goto(
			"data:text/html,<title>AI Agents Research</title><h1>Agents</h1>",
		);

		const timelinePage = await context.newPage();
		await timelinePage.goto(
			`chrome-extension://${extensionId}/src/timeline/index.html`,
		);
		await timelinePage.locator(".btn-save").click();
		await expect(timelinePage.locator(".session-card").first()).toBeVisible({
			timeout: 5000,
		});

		// Open side panel
		const sidePanelPage = await context.newPage();
		await sidePanelPage.goto(
			`chrome-extension://${extensionId}/src/sidepanel/index.html`,
		);

		await expect(sidePanelPage.locator(".brand-title")).toHaveText("Tabist");
		await expect(sidePanelPage.locator(".compact-card").first()).toBeVisible({
			timeout: 5000,
		});

		// Test search filtering in side panel
		const searchInput = sidePanelPage.locator(".search-input");
		await searchInput.fill("AI Agents");
		await expect(sidePanelPage.locator(".card-title")).toContainText("Window");

		await searchInput.fill("NonExistentTermXYZ");
		await expect(sidePanelPage.locator(".empty-panel")).toBeVisible();

		await searchInput.fill("");
		await expect(sidePanelPage.locator(".compact-card").first()).toBeVisible();
	});

	test("renders popup menu and handles open side panel action", async ({
		context,
		extensionId,
	}) => {
		const popupPage = await context.newPage();
		await popupPage.goto(
			`chrome-extension://${extensionId}/src/popup/index.html`,
		);

		await expect(popupPage.locator(".brand-name")).toHaveText("Tabist");
		const sidePanelBtn = popupPage.locator(".btn-sidepanel");
		await expect(sidePanelBtn).toBeVisible();
		await expect(sidePanelBtn.locator(".shortcut-badge")).toHaveText("⌥⇧P");

		// Trigger open side panel action without throwing
		await sidePanelBtn.click();
	});
});
