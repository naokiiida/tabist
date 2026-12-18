import { expect, openSessionMenu, test } from "./fixtures";
import { readStoredSessions } from "./perf/harness";

test.describe("Index Tab Core Features", () => {
	test("multi-tab selection and floating batch action bar with export", async ({
		context,
		extensionId,
	}) => {
		// 1. Open mock tabs in the browser
		const page1 = await context.newPage();
		await page1.goto(
			"data:text/html,<title>Batch Target Alpha</title><h1>Alpha</h1>",
		);
		const page2 = await context.newPage();
		await page2.goto(
			"data:text/html,<title>Batch Target Beta</title><h1>Beta</h1>",
		);

		// 2. Open Timeline and save session
		const timelinePage = await context.newPage();
		await timelinePage.goto(
			`chrome-extension://${extensionId}/src/timeline/index.html`,
		);

		const saveBtn = timelinePage.locator(".btn-save");
		await saveBtn.click();

		const sessionCard = timelinePage.locator(".session-card").first();
		await expect(sessionCard).toBeVisible({ timeout: 5000 });

		// 3. Test individual tab checkbox selection in saved session
		const firstTabItem = sessionCard.locator(".tab-item").first();
		const firstCheckbox = firstTabItem.locator(".tab-checkbox");
		await firstCheckbox.check();

		// Floating batch action bar should appear
		const batchBar = timelinePage.locator(".batch-action-bar");
		await expect(batchBar).toBeVisible({ timeout: 3000 });
		const badge = batchBar.locator(".batch-count-badge");
		await expect(badge).toContainText("1 tab selected");

		// 4. Test "Select all tabs" in the session ⋯ menu
		await openSessionMenu(sessionCard);
		const selectAllBtn = sessionCard.locator(".btn-select-session");
		await expect(selectAllBtn).toBeVisible();
		await selectAllBtn.click();

		// All tabs in session selected, batch count updates
		const sessionTabsCount = await sessionCard.locator(".tab-item").count();
		await expect(badge).toContainText(`${sessionTabsCount} tabs selected`);
		await openSessionMenu(sessionCard);
		await expect(selectAllBtn).toHaveClass(/active/);
		await expect(selectAllBtn).toContainText("Deselect all tabs");
		// A click outside closes the menu (popover light dismiss)
		await timelinePage.mouse.click(2, 2);
		await expect(sessionCard.locator(".more-menu")).toHaveCount(0);

		// 5. Test Batch Export action
		const batchExportBtn = batchBar.locator(".btn-batch-export");
		await expect(batchExportBtn).toBeVisible();
		await batchExportBtn.click();
		await batchBar
			.locator(".batch-copy-item", { hasText: "Markdown table" })
			.click();

		// Toast feedback & clipboard output verification
		const globalToast = timelinePage.locator(".global-toast");
		await expect(globalToast).toBeVisible({ timeout: 3000 });
		await expect(globalToast).toContainText("Copied");

		const clipboardContent = await timelinePage.evaluate(() =>
			navigator.clipboard.readText(),
		);
		expect(clipboardContent).toContain("Batch Target Alpha");
		expect(clipboardContent).toContain("Batch Target Beta");
		expect(clipboardContent).toContain("| Title | URL |");

		// Batch bar should automatically dismiss after export
		await expect(batchBar).toBeHidden();
	});

	test("per-tab notes and starred favorites with persistence", async ({
		context,
		extensionId,
	}) => {
		// 1. Open mock tab and navigate to timeline
		const page = await context.newPage();
		await page.goto(
			"data:text/html,<title>Persistent Article</title><h1>Article</h1>",
		);

		const timelinePage = await context.newPage();
		await timelinePage.goto(
			`chrome-extension://${extensionId}/src/timeline/index.html`,
		);

		// 2. Save active window into session
		await timelinePage.locator(".btn-save").click();
		const sessionCard = timelinePage.locator(".session-card").first();
		await expect(sessionCard).toBeVisible({ timeout: 5000 });

		// 3. Toggle Star on Session (⋯ menu)
		await openSessionMenu(sessionCard);
		const sessionStarBtn = sessionCard.locator(".btn-star");
		await expect(sessionStarBtn).toBeVisible();
		await sessionStarBtn.click();

		// Session shows a star state icon & class
		await expect(sessionCard).toHaveClass(/is-starred/);
		await expect(sessionCard.locator(".state-star")).toBeVisible();
		await openSessionMenu(sessionCard);
		await expect(sessionStarBtn).toHaveClass(/active/);
		// A click outside closes the menu (popover light dismiss)
		await timelinePage.mouse.click(2, 2);
		await expect(sessionCard.locator(".more-menu")).toHaveCount(0);

		// 4. Toggle Star on Tab
		const targetTab = sessionCard.locator(".tab-item", {
			hasText: "Persistent Article",
		});
		await expect(targetTab).toBeVisible();

		// Row actions reveal on hover
		await targetTab.hover();
		const tabStarBtn = targetTab.locator(".btn-tab-star");
		await tabStarBtn.click();
		await expect(tabStarBtn).toHaveClass(/active/);

		// 5. Add inline note to Tab
		const tabNoteBtn = targetTab.locator(".btn-tab-note");
		await targetTab.hover();
		await tabNoteBtn.click();

		const noteInput = targetTab.locator(".tab-note-input");
		await expect(noteInput).toBeVisible();
		await expect(noteInput).toBeFocused();
		await noteInput.fill("Critical reference for research paper");
		await noteInput.press("Enter");

		// Verify note snippet appears
		const noteSnippet = targetTab.locator(".tab-note-snippet");
		await expect(noteSnippet).toBeVisible();
		await expect(noteSnippet.locator(".tab-note-text")).toHaveText(
			"Critical reference for research paper",
		);

		// 6. Verify persistence across page reload. Edits show at once and are
		// written in the background, so wait for the write before reloading.
		await expect
			.poll(async () =>
				(await readStoredSessions(timelinePage))
					.flatMap((s) => s.tabs)
					.some((t) => t.note === "Critical reference for research paper"),
			)
			.toBe(true);
		await timelinePage.reload();
		const reloadedCard = timelinePage.locator(".session-card").first();
		await expect(reloadedCard).toBeVisible({ timeout: 5000 });
		await expect(reloadedCard).toHaveClass(/is-starred/);

		const reloadedTab = reloadedCard.locator(".tab-item", {
			hasText: "Persistent Article",
		});
		await expect(reloadedTab.locator(".btn-tab-star")).toHaveClass(/active/);
		await expect(reloadedTab.locator(".tab-note-text")).toHaveText(
			"Critical reference for research paper",
		);
	});

	test("session color badges and visual border styling", async ({
		context,
		extensionId,
	}) => {
		// 1. Open mock tab and navigate to timeline
		const page = await context.newPage();
		await page.goto(
			"data:text/html,<title>Color Coded Window</title><h1>Color</h1>",
		);

		const timelinePage = await context.newPage();
		await timelinePage.goto(
			`chrome-extension://${extensionId}/src/timeline/index.html`,
		);

		await timelinePage.locator(".btn-save").click();
		const sessionCard = timelinePage.locator(".session-card").first();
		await expect(sessionCard).toBeVisible({ timeout: 5000 });

		// 2. Open color palette picker (⋯ menu)
		await openSessionMenu(sessionCard);
		const colorBtn = sessionCard.locator(".btn-color");
		await expect(colorBtn).toBeVisible();
		await colorBtn.click();

		const colorPicker = sessionCard.locator(".color-picker-dropdown");
		await expect(colorPicker).toBeVisible();

		// 3. Select "blue" color swatch
		const blueSwatch = colorPicker.locator('.color-swatch-btn[title="blue"]');
		await expect(blueSwatch).toBeVisible();
		await blueSwatch.click();

		// Color is shown as a small dot beside the title, not a left border
		await expect(sessionCard).toHaveAttribute("data-color", "blue");
		const groupBlue = await timelinePage.evaluate(() => {
			const probe = document.createElement("span");
			probe.style.color = "var(--group-blue)";
			document.body.append(probe);
			const color = getComputedStyle(probe).color;
			probe.remove();
			return color;
		});
		const dot = sessionCard.locator(
			".session-sticky-header .session-color-dot",
		);
		await expect(dot).toBeVisible();
		await expect(dot).toHaveClass(/dot-blue/);
		await expect(dot).toHaveCSS("background-color", groupBlue);
		await expect(sessionCard).toHaveCSS("border-left-width", "0px");

		// 4. Persistence across reload, once the background write has landed
		await expect
			.poll(async () =>
				(await readStoredSessions(timelinePage)).map((s) => s.color),
			)
			.toContain("blue");
		await timelinePage.reload();
		const persistedCard = timelinePage.locator(".session-card").first();
		await expect(persistedCard).toHaveAttribute("data-color", "blue");
		await expect(persistedCard.locator(".session-color-dot")).toHaveCSS(
			"background-color",
			groupBlue,
		);

		// Clearing the color removes the dot
		await openSessionMenu(persistedCard);
		await persistedCard.locator(".btn-color").click();
		await persistedCard.locator(".color-clear-btn").click();
		await expect(persistedCard).not.toHaveAttribute("data-color", /.*/);
		await expect(persistedCard.locator(".session-color-dot")).toHaveCount(0);
	});

	test("find duplicates view: detection, occurrence breakdown, and closing duplicate tabs", async ({
		context,
		extensionId,
	}) => {
		// 1. Open duplicate mock tabs
		const page1 = await context.newPage();
		await page1.goto(
			"data:text/html,<title>Duplicate Spec</title><h1>Duplicate Spec Content</h1>",
		);

		const page2 = await context.newPage();
		await page2.goto(
			"data:text/html,<title>Duplicate Spec</title><h1>Duplicate Spec Content</h1>",
		);

		// 2. Open Timeline
		const timelinePage = await context.newPage();
		await timelinePage.goto(
			`chrome-extension://${extensionId}/src/timeline/index.html`,
		);

		// 3. Verify the rail's Duplicates count
		const dedupBtn = timelinePage.locator(".nav-duplicates");
		await expect(dedupBtn).toBeVisible();
		const dedupBadge = dedupBtn.locator(".nav-badge");
		await expect(dedupBadge).toBeVisible({ timeout: 5000 });
		await expect(dedupBadge).toHaveText("1");
		// The rail item is the only way in: the header has no second badge
		await expect(
			timelinePage.locator(".top-header").getByRole("button", {
				name: /duplicate/i,
			}),
		).toHaveCount(0);

		// 4. Open the Duplicates view (in the feed's place)
		await dedupBtn.click();
		const view = timelinePage.locator(".duplicates-view");
		await expect(view).toBeVisible();
		await expect(view.locator("#duplicates-heading")).toHaveText("Duplicates");
		await expect(timelinePage.locator(".sessions-stream")).toBeHidden();

		// 5. Verify occurrence breakdown
		const groupCard = view.locator(".dup-group").first();
		await expect(groupCard).toBeVisible();
		await expect(groupCard.locator(".dup-group-title")).toHaveText(
			"Duplicate Spec",
		);
		await expect(groupCard.locator(".dup-occ")).toHaveCount(2);

		// 6. Close duplicate open tabs via bulk action button
		const closeTabsBtn = view.locator(".btn-bulk.btn-close-tabs");
		await expect(closeTabsBtn).toBeVisible();
		await closeTabsBtn.click();

		// The page's toast reports it, with an Undo
		const toast = timelinePage.locator(".global-toast");
		await expect(toast).toBeVisible({ timeout: 3000 });
		await expect(toast).toContainText("Closed 1 duplicate open tab");
		await expect(toast.locator(".toast-undo-btn")).toBeVisible();

		// Back to the feed
		await view.locator(".btn-dup-back").click();
		await expect(view).toHaveCount(0);
		await expect(timelinePage.locator(".sessions-stream")).toBeVisible();
	});

	test("pin Tabist as index tab from Options and Timeline with visual feedback", async ({
		context,
		extensionId,
	}) => {
		// 1. Test Pin Button on Options Page (Performance & Tabs section)
		const optionsPage = await context.newPage();
		await optionsPage.goto(
			`chrome-extension://${extensionId}/src/options/index.html`,
		);

		await optionsPage
			.locator(".nav-item", { hasText: "Performance & Tabs" })
			.click();

		const pinIndexBtn = optionsPage.locator(".btn-pin-index");
		await expect(pinIndexBtn).toBeVisible();
		await pinIndexBtn.click();

		const pinSuccess = optionsPage.locator(".test-status.status-success");
		await expect(pinSuccess).toBeVisible({ timeout: 3000 });
		await expect(pinSuccess).toHaveText(
			"Tabist Timeline pinned as your permanent index tab!",
		);

		// 2. Test Pin Button on Timeline Page
		const timelinePage = await context.newPage();
		await timelinePage.goto(
			`chrome-extension://${extensionId}/src/timeline/index.html`,
		);

		const footerPinBtn = timelinePage.locator(".footer-btn.btn-pin-tab");
		await expect(footerPinBtn).toBeVisible();
		await footerPinBtn.click();

		const toast = timelinePage.locator(".global-toast");
		await expect(toast).toBeVisible({ timeout: 3000 });
		await expect(toast).toContainText(
			"Tabist Timeline pinned as your permanent index tab!",
		);
		await expect(footerPinBtn).toBeHidden();
	});

	test("tab detachment buttons on active window tabs and session tabs", async ({
		context,
		extensionId,
	}) => {
		// 1. Open mock tab and navigate to timeline
		const page = await context.newPage();
		await page.goto(
			"data:text/html,<title>Detachable Resource</title><h1>Resource</h1>",
		);

		const timelinePage = await context.newPage();
		await timelinePage.goto(
			`chrome-extension://${extensionId}/src/timeline/index.html`,
		);

		// 2. Verify detachment button on active window tab
		const activeTabRow = timelinePage.locator(".active-tab-row", {
			hasText: "Detachable Resource",
		});
		await expect(activeTabRow).toBeVisible({ timeout: 5000 });

		const detachActiveBtn = activeTabRow.locator(".btn-detach-active-tab");
		await expect(detachActiveBtn).toBeVisible();
		await expect(detachActiveBtn).toHaveAttribute(
			"aria-label",
			"Move to new window",
		);

		// 3. Save session and verify detachment button on saved session tab
		await timelinePage.locator(".btn-save").click();
		const sessionCard = timelinePage.locator(".session-card").first();
		await expect(sessionCard).toBeVisible({ timeout: 5000 });

		const sessionTabItem = sessionCard.locator(".tab-item", {
			hasText: "Detachable Resource",
		});
		await expect(sessionTabItem).toBeVisible();

		const detachSessionBtn = sessionTabItem.locator(".btn-detach-tab");
		await expect(detachSessionBtn).toBeAttached();
		await expect(detachSessionBtn).toHaveAttribute(
			"aria-label",
			"Open in new window",
		);
	});
});
