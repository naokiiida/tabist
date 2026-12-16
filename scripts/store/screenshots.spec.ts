import path from "node:path";
import {
	type BrowserContext,
	test as base,
	chromium,
	expect,
	type Page,
} from "@playwright/test";
import type { Session, TabItem } from "../../src/types/session";
import { seedSessions } from "../../tests/perf/harness";

/**
 * Chrome Web Store screenshots (1280x800 JPEG, no alpha) of the timeline with
 * seeded demo sessions. Unlike tests/visual.spec.ts nothing is masked: the live
 * window section (real tabs of this throwaway profile) is hidden instead.
 *
 *   pnpm build   # or TABIST_DIST=<dir> for a build elsewhere
 *   pnpm exec playwright test -c scripts/store/playwright.config.ts
 *
 * Output: store-screenshots/ (git-ignored).
 */

const VIEWPORT = { width: 1280, height: 800 };
const OUT = path.resolve(import.meta.dirname, "../../store-screenshots");
// Sun, 6 Dec 2026 15:00 UTC
const NOW = Date.UTC(2026, 11, 6, 15, 0, 0);
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

interface Fixtures {
	context: BrowserContext;
	extensionId: string;
	page: Page;
}

const test = base.extend<Fixtures>({
	// biome-ignore lint/correctness/noEmptyPattern: Playwright fixture pattern
	context: async ({}, use) => {
		const dist = path.resolve(
			process.env.TABIST_DIST ?? path.resolve(import.meta.dirname, "../../dist"),
		);
		const context = await chromium.launchPersistentContext("", {
			channel: "chromium",
			executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH,
			headless: process.env.HEADED !== "1",
			args: [
				`--disable-extensions-except=${dist}`,
				`--load-extension=${dist}`,
				"--hide-scrollbars",
			],
			viewport: VIEWPORT,
			deviceScaleFactor: 1,
			locale: "en-US",
			timezoneId: "UTC",
			colorScheme: "light",
			reducedMotion: "reduce",
		});
		await use(context);
		await context.close();
	},
	extensionId: async ({ context }, use) => {
		const sw =
			context.serviceWorkers()[0] ??
			(await context.waitForEvent("serviceworker"));
		await use(sw.url().split("/")[2]);
	},
	page: async ({ context }, use) => {
		const page = context.pages()[0] ?? (await context.newPage());
		// Run the clock (not frozen): see the page fixture in tests/visual.spec.ts
		await page.clock.install({ time: NOW });
		await use(page);
	},
});

function tabs(
	prefix: string,
	titles: string[],
	extra: Partial<TabItem>[] = [],
) {
	return titles.map(
		(title, i): TabItem => ({
			id: `${prefix}-${i}`,
			title,
			url: `https://${prefix}.example.com/${title.toLowerCase().replace(/\W+/g, "-")}`,
			...extra[i],
		}),
	);
}

function session(
	id: string,
	title: string,
	createdAt: number,
	sessionTabs: TabItem[],
	extra: Partial<Session> = {},
): Session {
	return {
		id,
		title,
		createdAt,
		updatedAt: createdAt,
		tags: [],
		tabs: sessionTabs,
		...extra,
	};
}

const SESSIONS: Session[] = [
	session(
		"pinned",
		"Reading list",
		NOW - 9 * DAY,
		tabs("read", ["Long read on browsers", "Weekly digest", "Design notes"]),
		{ pinned: true, tags: ["reading"] },
	),
	session(
		"morning",
		"Morning research",
		NOW - 2 * HOUR,
		tabs(
			"research",
			[
				"Vue reactivity in depth",
				"Manifest V3 service workers",
				"Tab groups API",
				"Content visibility",
				"Notes on session managers",
			],
			[
				{ starred: true },
				{ note: "Check the alarm limits" },
				{ groupTitle: "APIs", groupColor: "purple" },
				{},
				{},
			],
		),
		{ tags: ["research", "mv3"], color: "blue", starred: true },
	),
	session(
		"afternoon",
		"Afternoon work",
		NOW - 5 * HOUR,
		tabs("work", ["Issue tracker", "Pull request review", "CI dashboard"]),
		{ color: "green" },
	),
	session(
		"yesterday",
		"Yesterday docs",
		NOW - 26 * HOUR,
		tabs("docs", ["Shared guide", "API reference", "Changelog", "Style guide"]),
		{ tags: ["docs"] },
	),
	session(
		"nightly",
		"Nightly Archive - 2026-12-04 (Window 1)",
		NOW - 2 * DAY - 12 * HOUR,
		tabs("nightly", ["Forum thread", "Recipe", "Map"]),
		{ isNightly: true, tags: ["nightly", "daily-backup"] },
	),
];

const TAB_COUNT = SESSIONS.reduce((n, s) => n + s.tabs.length, 0);

async function openTimeline(page: Page, extensionId: string) {
	const url = `chrome-extension://${extensionId}/src/timeline/index.html`;
	await page.goto(url);
	await seedSessions(page, SESSIONS);
	await page.reload();
	await expect(page.locator(".session-card .tab-item")).toHaveCount(TAB_COUNT);
	await page.addStyleTag({ content: ".active-window-section{display:none!important}" });
	await page.mouse.move(0, VIEWPORT.height - 1);
}

async function shot(page: Page, name: string) {
	await page.screenshot({
		path: path.join(OUT, `${name}.jpg`),
		type: "jpeg",
		quality: 95,
	});
}

test("1 timeline (light)", async ({ page, extensionId }) => {
	await openTimeline(page, extensionId);
	await shot(page, "1-timeline-light");
});

test("2 timeline (dark)", async ({ page, extensionId }) => {
	await page.emulateMedia({ colorScheme: "dark" });
	await openTimeline(page, extensionId);
	await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
	await shot(page, "2-timeline-dark");
});

test("3 export formats", async ({ page, extensionId }) => {
	await openTimeline(page, extensionId);
	const card = page.locator(".session-card").nth(1);
	await card.locator(".session-sticky-header").hover();
	await card.locator(".btn-icon", { hasText: "Copy as" }).click();
	await expect(page.locator(".dropdown-item").first()).toBeVisible();
	await shot(page, "3-export-formats");
});

test("4 session actions", async ({ page, extensionId }) => {
	await openTimeline(page, extensionId);
	const card = page.locator(".session-card").nth(1);
	await card.locator(".session-sticky-header").hover();
	await card.locator(".btn-more").click();
	await expect(card.locator(".more-menu")).toBeVisible();
	await shot(page, "4-session-actions");
});

test("5 multi-select", async ({ page, extensionId }) => {
	await openTimeline(page, extensionId);
	const rows = page.locator(".session-card").nth(1).locator(".tab-item");
	await rows.nth(0).locator(".tab-checkbox").click();
	await rows
		.nth(2)
		.locator(".tab-checkbox")
		.click({ modifiers: ["Shift"] });
	await expect(page.locator(".batch-count-badge")).toContainText("3");
	await page.mouse.move(0, VIEWPORT.height - 1);
	await shot(page, "5-multi-select");
});
