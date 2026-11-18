import { expect, openSessionMenu, test } from "./fixtures";

test.describe("Minimal index UI", () => {
	test("one-line tab rows with shortened URLs and background open", async ({
		context,
		extensionId,
	}) => {
		const page = await context.newPage();
		await page.goto(
			"data:text/html,<title>Shortened URL Fixture</title><h1>Fixture</h1>",
		);

		const timelinePage = await context.newPage();
		await timelinePage.goto(
			`chrome-extension://${extensionId}/src/timeline/index.html`,
		);
		await timelinePage.locator(".btn-save").click();
		const sessionCard = timelinePage.locator(".session-card").first();
		await expect(sessionCard).toBeVisible({ timeout: 5000 });

		// No per-row timestamp, URL rendered inline next to the title
		await expect(sessionCard.locator(".tab-time")).toHaveCount(0);
		const row = sessionCard.locator(".tab-item", {
			hasText: "Shortened URL Fixture",
		});
		await expect(row.locator(".tab-url")).toBeVisible();
		const rowBox = await row.boundingBox();
		expect(rowBox?.height ?? 99).toBeLessThan(40);

		// Clicking a tab opens it in the background and dims the row
		const before = context.pages().length;
		await row.locator(".tab-title").click();
		await expect.poll(() => context.pages().length).toBe(before + 1);
		await expect(row).toHaveClass(/is-opened/);
		const activeUrl = await timelinePage.evaluate(async () => {
			const [t] = await chrome.tabs.query({
				active: true,
				currentWindow: true,
			});
			return t?.url ?? "";
		});
		expect(activeUrl).toContain("/src/timeline/index.html");
	});

	test("removing a tab and deleting a session can be undone", async ({
		context,
		extensionId,
	}) => {
		const page = await context.newPage();
		await page.goto("data:text/html,<title>Undo Me</title><h1>Undo</h1>");
		const timelinePage = await context.newPage();
		await timelinePage.goto(
			`chrome-extension://${extensionId}/src/timeline/index.html`,
		);
		await timelinePage.locator(".btn-save").click();
		const sessionCard = timelinePage.locator(".session-card").first();
		await expect(sessionCard).toBeVisible({ timeout: 5000 });

		const row = sessionCard.locator(".tab-item", { hasText: "Undo Me" });
		await row.hover();
		await row.locator(".btn-remove-tab").click();
		await expect(row).toHaveCount(0);

		const toast = timelinePage.locator(".global-toast");
		await expect(toast).toContainText("Tab removed");
		await toast.locator(".toast-undo-btn").click();
		await expect(
			sessionCard.locator(".tab-item", { hasText: "Undo Me" }),
		).toBeVisible();

		// Consecutive removals stack into one undo
		const rows = sessionCard.locator(".tab-item");
		const before = await rows.count();
		for (let i = 0; i < 2; i++) {
			await rows.first().hover();
			await rows.first().locator(".btn-remove-tab").click();
		}
		await expect(toast).toContainText("2 tabs removed");
		await toast.locator(".toast-undo-btn").click();
		await expect(rows).toHaveCount(before);

		// Header actions (incl. Restore) take no space at rest and appear on hover
		const actions = sessionCard.locator(".header-actions");
		await timelinePage.mouse.move(0, 0);
		await expect(actions).toHaveCSS("opacity", "0");
		await expect(actions).toHaveCSS("position", "absolute");
		await sessionCard.locator(".session-sticky-header").hover();
		await expect(actions).toHaveCSS("opacity", "1");

		// Delete session without a confirm() dialog, then undo
		await openSessionMenu(sessionCard);
		await sessionCard.locator(".btn-delete").click();
		await expect(timelinePage.locator(".session-card")).toHaveCount(0);
		await timelinePage.locator(".toast-undo-btn").click();
		await expect(timelinePage.locator(".session-card")).toHaveCount(1);
	});

	test("search shows only matching tabs with highlight; date range chip", async ({
		context,
		extensionId,
	}) => {
		const p1 = await context.newPage();
		await p1.goto("data:text/html,<title>Alpha Needle Page</title>");
		const p2 = await context.newPage();
		await p2.goto("data:text/html,<title>Beta Haystack Page</title>");

		const timelinePage = await context.newPage();
		await timelinePage.goto(
			`chrome-extension://${extensionId}/src/timeline/index.html`,
		);
		await timelinePage.locator(".btn-save").click();
		const sessionCard = timelinePage.locator(".session-card").first();
		await expect(sessionCard).toBeVisible({ timeout: 5000 });

		await timelinePage.locator(".search-input").fill("needle");
		await expect(sessionCard.locator(".tab-item")).toHaveCount(1);
		await expect(sessionCard.locator(".tab-item mark").first()).toHaveText(
			/needle/i,
		);
		await expect(sessionCard.locator(".meta-count")).toContainText("1 of");
		// Save / Sleep / Reclaim live only in the active window block,
		// which steps aside while searching
		await expect(timelinePage.locator(".active-window-section")).toHaveCount(0);
		await timelinePage.locator(".search-input").fill("");

		// Date range: "Last 7 days" keeps today's session; "Last month" hides it
		await timelinePage.locator(".btn-date-toggle").click();
		await timelinePage
			.locator(".date-preset", { hasText: "Last 7 days" })
			.click();
		await expect(timelinePage.locator(".date-chip")).toContainText(
			"Last 7 days",
		);
		await expect(timelinePage.locator(".session-card")).toHaveCount(1);

		await timelinePage.locator(".btn-date-toggle").click();
		await timelinePage
			.locator(".date-preset", { hasText: "Last month" })
			.click();
		await expect(timelinePage.locator(".session-card")).toHaveCount(0);
		await timelinePage.locator(".date-chip .clear-date-btn").click();
		await expect(timelinePage.locator(".session-card")).toHaveCount(1);
	});
});
