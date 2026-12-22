import { expect, test } from "./fixtures";
import { seedSessions } from "./perf/harness";

test.describe("Native Extension UI & Features", () => {
	test("renders dedicated options page and updates preferences", async ({
		context,
		extensionId,
	}) => {
		const optionsPage = await context.newPage();
		await optionsPage.goto(
			`chrome-extension://${extensionId}/src/options/index.html`,
		);

		await expect(optionsPage.locator(".brand-name svg")).toHaveAccessibleName(
			"Tabist",
		);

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
		// The first row is Save with the shortcut Chrome reports, written for
		// the page's platform
		const { formatShortcutFor, platformOf } = await import(
			"../src/utils/shortcut"
		);
		const save = await optionsPage.evaluate(async () => {
			const nav = navigator as Navigator & {
				userAgentData?: { platform?: string };
			};
			const all = await chrome.commands.getAll();
			return {
				platform: nav.userAgentData?.platform || nav.platform || "",
				shortcut: all.find((c) => c.name === "save_window")?.shortcut ?? "",
			};
		});
		await expect(optionsPage.locator(".shortcut-keys").first()).toHaveText(
			formatShortcutFor(save.shortcut, platformOf(save.platform)),
		);
		await expect(
			optionsPage.locator(
				'.shortcut-row[data-command="toggle_side_panel"] .shortcut-keys',
			),
		).toContainText("Not set");

		// Switch to Backup tab
		const backupNav = optionsPage.locator(".nav-item", {
			hasText: "Backup & Portability",
		});
		await backupNav.click();
		await expect(optionsPage.locator(".backup-card")).toHaveCount(3);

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
		// Leave it the window's only savable tab, so the new session is named
		// after it (deriveSessionTitle: one tab -> its title)
		for (const p of context.pages()) {
			if (p.url() === "about:blank") await p.close();
		}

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

		await expect(
			sidePanelPage.locator(".brand-title svg"),
		).toHaveAccessibleName("Tabist");
		await expect(sidePanelPage.locator(".compact-card").first()).toBeVisible({
			timeout: 5000,
		});

		// Test search filtering in side panel
		const searchInput = sidePanelPage.locator(".search-input");
		await searchInput.fill("AI Agents");
		await expect(sidePanelPage.locator(".card-title")).toHaveText(
			"AI Agents Research",
		);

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

		await expect(popupPage.locator(".brand-name svg")).toHaveAccessibleName(
			"Tabist",
		);
		const sidePanelBtn = popupPage.locator(".btn-sidepanel");
		await expect(sidePanelBtn).toBeVisible();
		// Badges show the shortcuts Chrome reports, for the page's platform.
		// The side panel's falls back to toggle_side_panel when the browser
		// doesn't list _execute_side_panel, and offers a link when unassigned
		const { formatShortcutFor, platformOf } = await import(
			"../src/utils/shortcut"
		);
		const keys = await popupPage.evaluate(async () => {
			const nav = navigator as Navigator & {
				userAgentData?: { platform?: string };
			};
			const all = await chrome.commands.getAll();
			const find = (name: string) => all.find((c) => c.name === name);
			return {
				platform: nav.userAgentData?.platform || nav.platform || "",
				save: find("save_window")?.shortcut ?? "",
				panel:
					find("_execute_side_panel")?.shortcut ||
					find("toggle_side_panel")?.shortcut ||
					"",
			};
		});
		const platform = platformOf(keys.platform);
		await expect(popupPage.locator(".btn-save .shortcut-badge")).toHaveText(
			formatShortcutFor(keys.save, platform),
		);
		if (keys.panel) {
			await expect(sidePanelBtn.locator(".shortcut-badge")).toHaveText(
				formatShortcutFor(keys.panel, platform),
			);
		} else {
			await expect(sidePanelBtn.locator(".shortcut-badge")).toHaveCount(0);
			await expect(
				popupPage
					.locator(".action-row", { has: sidePanelBtn })
					.locator(".shortcut-set-link"),
			).toHaveText("Set shortcut");
		}

		// Trigger open side panel action without throwing
		await sidePanelBtn.click();
	});

	test("renders Better History 3-zone layout with sticky left rail, active window inspector, and theme switcher", async ({
		context,
		extensionId,
	}) => {
		const timelinePage = await context.newPage();
		await timelinePage.goto(
			`chrome-extension://${extensionId}/src/timeline/index.html`,
		);

		// Verify Brand & Left Rail
		await expect(
			timelinePage.locator(".left-rail .brand-name svg"),
		).toHaveAccessibleName("Tabist");
		const navItems = timelinePage.locator(".left-rail .nav-item");
		await expect(navItems.first()).toContainText("Activity");

		// Verify bottom-sticky settings button on left rail
		const settingsBtn = timelinePage.locator(".left-rail .btn-settings");
		await expect(settingsBtn).toBeVisible();

		// Verify the live window section (this window) & contextual action buttons
		const activeSection = timelinePage.locator(".active-window-section");
		await expect(activeSection).toBeVisible();
		await expect(activeSection).toHaveClass(/is-host/);
		await expect(activeSection.locator(".section-heading")).toHaveText(
			"This window",
		);
		await expect(activeSection.locator(".btn-save")).toBeVisible();
		await expect(activeSection.locator(".btn-sleep")).toBeVisible();
		await expect(activeSection.locator(".btn-discard")).toBeVisible();

		// Test theme toggle on left rail footer
		const themeBtn = timelinePage.locator(".theme-toggle-btn");
		await expect(themeBtn).toBeVisible();
		const initialTheme = await timelinePage.evaluate(() =>
			document.documentElement.getAttribute("data-theme"),
		);

		await themeBtn.click();
		const toggledTheme = await timelinePage.evaluate(() =>
			document.documentElement.getAttribute("data-theme"),
		);
		expect(toggledTheme).not.toBe(initialTheme);

		// Toggle back
		await themeBtn.click();
		const revertedTheme = await timelinePage.evaluate(() =>
			document.documentElement.getAttribute("data-theme"),
		);
		expect(revertedTheme).toBe(initialTheme);

		// Test Date Picker Popover in top header
		const dateToggle = timelinePage.locator(".btn-date-toggle");
		await dateToggle.click();
		const datePopover = timelinePage.locator(".date-popover");
		await expect(datePopover).toBeVisible();
		await timelinePage.locator(".date-preset", { hasText: "Today" }).click();
		await expect(datePopover).toBeHidden();
	});

	test("side panel cards keep full height when sessions overflow", async ({
		context,
		extensionId,
	}) => {
		const sidePanelPage = await context.newPage();
		await sidePanelPage.setViewportSize({ width: 380, height: 800 });
		await sidePanelPage.goto(
			`chrome-extension://${extensionId}/src/sidepanel/index.html`,
		);

		// Seed enough sessions to overflow the scroll container
		await seedSessions(
			sidePanelPage,
			Array.from({ length: 200 }, (_, i) => ({
				id: `overflow-${i}`,
				title: `Overflow Session ${i}`,
				createdAt: Date.now() - i * 3_600_000,
				updatedAt: Date.now(),
				tags: [],
				tabs: [{ id: `t-${i}`, url: "https://example.com", title: "Tab" }],
			})),
		);
		await sidePanelPage.reload();

		const firstCard = sidePanelPage.locator(".compact-card").first();
		await expect(firstCard).toBeVisible();
		const box = await firstCard.boundingBox();
		expect(box?.height ?? 0).toBeGreaterThan(30);
		await expect(firstCard.locator(".card-title")).toBeVisible();
	});
});
