import { expect, test } from "./fixtures";

test.describe("Timeline Scrobbler (Google Photos style)", () => {
	test("displays scrobbler next to scrollbar, shows date bubble on hover/drag, and navigates timeline", async ({
		context,
		extensionId,
	}) => {
		const timelinePage = await context.newPage();
		await timelinePage.goto(
			`chrome-extension://${extensionId}/src/timeline/index.html`,
		);

		await expect(timelinePage.locator(".brand-name")).toHaveText("Tabist");

		// Seed sessions spanning Today, Yesterday, This Week, and Older months
		const now = Date.now();
		const oneDay = 24 * 60 * 60 * 1000;

		const mockSessions = [
			// Today session (multiple tabs to make height tall)
			{
				id: "s-today-1",
				title: "Morning Research",
				createdAt: now - 1000 * 60 * 10,
				windowId: 101,
				tabs: Array.from({ length: 6 }, (_, i) => ({
					id: `tab-today-${i}`,
					title: `Today Tab ${i + 1}`,
					url: `https://example.com/today/${i + 1}`,
					favIconUrl: "",
					pinned: false,
				})),
				tags: ["research"],
				pinned: false,
			},
			{
				id: "s-today-2",
				title: "Afternoon Work",
				createdAt: now - 1000 * 60 * 60 * 2,
				windowId: 102,
				tabs: Array.from({ length: 6 }, (_, i) => ({
					id: `tab-today-b-${i}`,
					title: `Work Tab ${i + 1}`,
					url: `https://example.com/work/${i + 1}`,
					favIconUrl: "",
					pinned: false,
				})),
				tags: ["work"],
				pinned: false,
			},
			// Yesterday session
			{
				id: "s-yesterday-1",
				title: "Yesterday Docs",
				createdAt: now - oneDay,
				windowId: 103,
				tabs: Array.from({ length: 6 }, (_, i) => ({
					id: `tab-yest-${i}`,
					title: `Yest Tab ${i + 1}`,
					url: `https://example.com/yest/${i + 1}`,
					favIconUrl: "",
					pinned: false,
				})),
				tags: ["docs"],
				pinned: false,
			},
			// Older session (e.g. 45 days ago)
			{
				id: "s-older-1",
				title: "Historical Deep Dive",
				createdAt: now - 45 * oneDay,
				windowId: 104,
				tabs: Array.from({ length: 8 }, (_, i) => ({
					id: `tab-older-${i}`,
					title: `Archive Tab ${i + 1}`,
					url: `https://example.com/archive/${i + 1}`,
					favIconUrl: "",
					pinned: false,
				})),
				tags: ["archive"],
				pinned: false,
			},
		];

		// Save mock sessions to chrome.storage.local
		await timelinePage.evaluate((sessionsToSave) => {
			return new Promise<void>((resolve) => {
				chrome.storage.local.set({ tabist_sessions: sessionsToSave }, () => {
					resolve();
				});
			});
		}, mockSessions);

		// Reload timeline to display seeded sessions
		await timelinePage.reload();

		// Verify sessions are rendered
		const sessionCards = timelinePage.locator(".session-card");
		await expect(sessionCards).toHaveCount(4);

		const debugInfo = await timelinePage.evaluate(() => {
			const groups = Array.from(
				document.querySelectorAll(".timeline-group"),
			).map((el) => ({
				id: el.id,
				offsetTop: (el as HTMLElement).offsetTop,
			}));
			const scrobblerEl = document.querySelector(".timeline-scrobbler");
			return {
				scrollHeight: document.documentElement.scrollHeight,
				clientHeight: window.innerHeight,
				groups,
				markersCount: document.querySelectorAll(".rail-marker").length,
				scrobblerHTML: scrobblerEl ? scrobblerEl.outerHTML : "not found",
			};
		});
		console.log("DEBUG INFO:", JSON.stringify(debugInfo, null, 2));

		// Verify Timeline Scrobbler is rendered and visible
		const scrobbler = timelinePage.locator(".timeline-scrobbler");
		await expect(scrobbler).toBeVisible();

		// Verify markers along the rail (e.g. Today, Yesterday, Month)
		const markers = scrobbler.locator(".rail-marker");
		await expect(markers).toHaveCount(3); // Today, Yesterday, Older Month

		// Verify the thumb handle exists
		const thumb = scrobbler.locator(".scrobbler-thumb");
		await expect(thumb).toBeVisible();

		// Hover over the rail
		const rail = scrobbler.locator(".scrobbler-rail");
		await rail.hover();

		// Verify Google Photos date bubble appears on hover
		const bubble = scrobbler.locator(".scrobbler-bubble");
		await expect(bubble).toBeVisible();
		await expect(bubble.locator(".bubble-title")).toContainText("Today");
		await expect(bubble.locator(".bubble-subtitle")).toContainText(
			"2 sessions",
		);

		// Click on the last marker (Older group)
		const lastMarker = markers.last();
		await lastMarker.click();

		// Wait a bit for smooth scroll to execute
		await timelinePage.waitForTimeout(400);

		// Verify scroll position moved down
		const scrollY = await timelinePage.evaluate(() => window.scrollY);
		expect(scrollY).toBeGreaterThan(100);

		// Hover near the bottom of the rail to preview older date
		const railBox = await rail.boundingBox();
		expect(railBox).not.toBeNull();
		if (railBox) {
			await timelinePage.mouse.move(
				railBox.x + railBox.width / 2,
				railBox.y + railBox.height - 10,
			);
			await expect(bubble).toBeVisible();
		}

		// Drag the thumb back up
		const thumbBox = await thumb.boundingBox();
		expect(thumbBox).not.toBeNull();
		if (thumbBox) {
			await timelinePage.mouse.move(
				thumbBox.x + thumbBox.width / 2,
				thumbBox.y + thumbBox.height / 2,
			);
			await timelinePage.mouse.down();
			await timelinePage.mouse.move(
				thumbBox.x + thumbBox.width / 2,
				(railBox?.y ?? 0) + 10,
				{
					steps: 5,
				},
			);
			await timelinePage.mouse.up();
		}

		// Verify scroll moved back towards top
		const updatedScrollY = await timelinePage.evaluate(() => window.scrollY);
		expect(updatedScrollY).toBeLessThan(scrollY);
	});
});
