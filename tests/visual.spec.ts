import path from "node:path";
import {
	type BrowserContext,
	test as base,
	chromium,
	expect,
	type Page,
} from "@playwright/test";
import type { Session, TabItem } from "../src/types/session";
import { seedSessions } from "./perf/harness";

/**
 * Committed visual baselines (docs/plans/2026-12-06-component-refactor.md
 * §8 R0): every refactor branch must pass them unchanged.
 *
 * Determinism: sessions are seeded straight into storage with fixed
 * createdAt values, the page clock starts at NOW before navigation, the browser
 * runs in en-US / UTC at a fixed viewport, animations are disabled and the
 * live window section (real tabs) is masked. Baselines are darwin-only
 * (fonts differ per OS); record them with
 *   pnpm build && pnpm exec playwright test --project=visual --update-snapshots=all
 */

// Elsewhere every shot would fail on a missing *-darwin.png baseline
base.skip(
	process.platform !== "darwin",
	"Visual baselines are recorded on macOS only (fonts differ per OS); run the visual project on macOS",
);

const VIEWPORT = { width: 1280, height: 800 };
// Sun, 6 Dec 2026 15:00 UTC
const NOW = Date.UTC(2026, 11, 6, 15, 0, 0);
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

interface VisualFixtures {
	context: BrowserContext;
	extensionId: string;
	page: Page;
}

const test = base.extend<VisualFixtures>({
	// biome-ignore lint/correctness/noEmptyPattern: Playwright fixture pattern
	context: async ({}, use) => {
		const dist = path.resolve(
			process.env.TABIST_DIST ?? path.resolve(import.meta.dirname, "../dist"),
		);
		const context = await chromium.launchPersistentContext("", {
			channel: "chromium",
			executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH,
			headless: process.env.HEADED !== "1" && process.env.HEADED !== "true",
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
	// The profile's first tab, so the window always holds exactly one tab
	page: async ({ context }, use) => {
		const page = context.pages()[0] ?? (await context.newPage());
		// Start the clock at NOW and let it run. Do not freeze it with
		// setFixedTime: Vue's runtime-dom invoker stamps each event with
		// `e._vts = Date.now()` and skips a later listener on the propagation path
		// when `e._vts <= invoker.attached`. Under a frozen clock both equal NOW,
		// so only the first Vue listener on an event's path would run (e.g. a
		// row's @click behind a child's @click.prevent). A test runs for seconds,
		// so the minute-granularity dates the baselines render stay the same.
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

const SHARED_URL = "https://docs.example.com/shared-guide";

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
				"Shared guide",
				"Tab groups API",
				"Content visibility",
			],
			[
				{ starred: true },
				{ note: "Check the alarm limits" },
				{ url: SHARED_URL },
				{ groupTitle: "APIs", groupColor: "purple" },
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
		tabs(
			"docs",
			["Shared guide", "API reference", "Changelog", "Style guide"],
			[{ url: SHARED_URL }],
		),
		{ tags: ["docs"] },
	),
	session(
		"nightly",
		"Nightly Archive - 2026-12-04 (Window 1)",
		NOW - 2 * DAY - 12 * HOUR,
		tabs("nightly", ["Forum thread", "Recipe", "Map"]),
		{ isNightly: true, tags: ["nightly", "daily-backup"] },
	),
	session(
		"older",
		"Historical deep dive",
		NOW - 45 * DAY,
		tabs("archive", [
			"Archive index",
			"Old announcement",
			"Paper draft",
			"Benchmarks",
		]),
		{ tags: ["archive"] },
	),
];

const TAB_COUNT = SESSIONS.reduce((n, s) => n + s.tabs.length, 0);

const url = (extensionId: string, surface: string) =>
	`chrome-extension://${extensionId}/src/${surface}/index.html`;

async function openTimeline(page: Page, extensionId: string) {
	await page.goto(url(extensionId, "timeline"));
	await seedSessions(page, SESSIONS);
	await page.reload();
	await expect(page.locator(".session-card .tab-item")).toHaveCount(TAB_COUNT);
	// The window's only tab is this extension page, which it leaves out
	await expect(page.locator(".active-window-section")).toBeVisible();
	await expect(page.locator(".active-tab-row")).toHaveCount(0);
	await expect(page.locator(".nav-duplicates .nav-badge")).toHaveText("1");
	await page.mouse.move(0, VIEWPORT.height - 1);
}

/**
 * Viewport screenshot with what the page does not control left out. The
 * live window (real tabs) is masked, in the theme's elevated surface rather
 * than Playwright's default magenta, so baselines and diffs read like the
 * page. Favicons Chrome serves (`_favicon/`; for the demo URLs, its default
 * globe, which it renders in one of two shades from run to run) are hidden
 * by visual.css instead: a mask would be drawn over the sticky bars that
 * scroll over them, while hidden, rows show their own Globe fallback.
 */
async function shot(page: Page, name: string) {
	const maskColor = await page.evaluate(() =>
		getComputedStyle(document.documentElement)
			.getPropertyValue("--bg-surface-elevated")
			.trim(),
	);
	expect(maskColor).not.toBe("");
	await expect(page).toHaveScreenshot(name, {
		mask: [page.locator(".active-window-section")],
		maskColor,
		stylePath: path.resolve(import.meta.dirname, "visual.css"),
	});
}

test.describe("Visual: harness", () => {
	// Guards the clock fixture: a frozen Date.now makes Vue drop every listener
	// after the first on an event's path (see the page fixture).
	test("page clock starts at NOW and keeps running", async ({
		page,
		extensionId,
	}) => {
		await page.goto(url(extensionId, "timeline"));
		const [start, elapsed] = await page.evaluate(async () => {
			const t0 = Date.now();
			await new Promise((resolve) => setTimeout(resolve, 20));
			return [t0, Date.now() - t0];
		});
		expect(start).toBeGreaterThanOrEqual(NOW);
		expect(start).toBeLessThan(NOW + 60_000);
		expect(elapsed).toBeGreaterThan(0);
	});
});

test.describe("Visual: timeline", () => {
	test("light", async ({ page, extensionId }) => {
		await openTimeline(page, extensionId);
		await shot(page, "timeline-light.png");
	});

	test("dark", async ({ page, extensionId }) => {
		await page.emulateMedia({ colorScheme: "dark" });
		await openTimeline(page, extensionId);
		await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
		await shot(page, "timeline-dark.png");
	});

	test("with a selection", async ({ page, extensionId }) => {
		await openTimeline(page, extensionId);
		const rows = page.locator(".session-card").nth(1).locator(".tab-item");
		await rows.nth(0).locator(".tab-checkbox").click();
		await rows
			.nth(2)
			.locator(".tab-checkbox")
			.click({ modifiers: ["Shift"] });
		await expect(page.locator(".batch-count-badge")).toContainText("3");
		await page.mouse.move(0, VIEWPORT.height - 1);
		await shot(page, "timeline-selection.png");
	});

	test("date popover open", async ({ page, extensionId }) => {
		await openTimeline(page, extensionId);
		await page.locator(".btn-date-toggle").click();
		await expect(page.locator(".date-popover")).toBeVisible();
		await page.mouse.move(0, VIEWPORT.height - 1);
		await shot(page, "timeline-date-popover.png");
	});

	test("session header hovered", async ({ page, extensionId }) => {
		await openTimeline(page, extensionId);
		const header = page
			.locator(".session-card")
			.nth(1)
			.locator(".session-sticky-header");
		await header.hover({ position: { x: 8, y: 8 } });
		await expect(header.locator(".header-actions")).toHaveCSS("opacity", "1");
		await shot(page, "timeline-header-hover.png");
	});

	test("more menu open", async ({ page, extensionId }) => {
		await openTimeline(page, extensionId);
		const card = page.locator(".session-card").nth(1);
		await card.locator(".session-sticky-header").hover();
		await card.locator(".btn-more").click();
		await expect(card.locator(".more-menu")).toBeVisible();
		await shot(page, "timeline-more-menu.png");
	});

	test("copy-as menu open", async ({ page, extensionId }) => {
		await openTimeline(page, extensionId);
		const card = page.locator(".session-card").nth(1);
		await card.locator(".session-sticky-header").hover();
		await card.locator(".btn-icon", { hasText: "Copy as" }).click();
		await expect(page.locator(".dropdown-item").first()).toBeVisible();
		await shot(page, "timeline-copy-as-menu.png");
	});

	test("colour picker open", async ({ page, extensionId }) => {
		await openTimeline(page, extensionId);
		const card = page.locator(".session-card").nth(1);
		await card.locator(".session-sticky-header").hover();
		await card.locator(".btn-more").click();
		await card.locator(".btn-color").click();
		await expect(card.locator(".color-picker-dropdown")).toBeVisible();
		await shot(page, "timeline-color-picker.png");
	});

	// The scrubber is hidden at rest (the plain timeline shots): hovering its
	// zone at the right edge shows it, and a drag adds the day's counts
	test("scrobbler bubble while dragging", async ({ page, extensionId }) => {
		await openTimeline(page, extensionId);
		const railBox = await page.locator(".scrobbler-track").boundingBox();
		if (!railBox) throw new Error("scrubber not laid out");
		const x = VIEWPORT.width - 12;
		await page.mouse.move(x, railBox.y + railBox.height * 0.2);
		await page.mouse.down();
		await page.mouse.move(x, railBox.y + railBox.height * 0.6, { steps: 5 });
		await expect(page.locator(".bubble-subtitle")).toBeVisible();
		await expect(page.locator(".timeline-scrobbler")).toHaveClass(
			/is-dragging/,
		);
		await shot(page, "timeline-scrobbler-drag.png");
		await page.mouse.up();
	});

	for (const scheme of ["light", "dark"] as const) {
		test(`scrubber shown on hover (${scheme})`, async ({
			page,
			extensionId,
		}) => {
			await page.emulateMedia({ colorScheme: scheme });
			await openTimeline(page, extensionId);
			await expect(page.locator("html")).toHaveAttribute("data-theme", scheme);
			const railBox = await page.locator(".scrobbler-track").boundingBox();
			if (!railBox) throw new Error("scrubber not laid out");
			await page.mouse.move(
				VIEWPORT.width - 12,
				railBox.y + railBox.height * 0.4,
			);
			await expect(page.locator(".scrobbler-panel")).toHaveCSS(
				"visibility",
				"visible",
			);
			await expect(
				page.locator(".pointer-carrier .scrobbler-bubble"),
			).toBeVisible();
			await shot(page, `timeline-scrobbler-hover-${scheme}.png`);
		});
	}

	// Inline editors (session/InlineTextInput.vue): focused and selected on open
	test("session title editor open", async ({ page, extensionId }) => {
		await openTimeline(page, extensionId);
		const card = page.locator(".session-card").nth(1);
		await card.locator(".session-title").dblclick();
		await expect(card.locator(".title-input")).toBeFocused();
		await page.mouse.move(0, VIEWPORT.height - 1);
		await shot(page, "timeline-title-editor.png");
	});

	test("tag editor open", async ({ page, extensionId }) => {
		await openTimeline(page, extensionId);
		const card = page.locator(".session-card").nth(1);
		await card.locator(".session-sticky-header").hover();
		await card.locator(".btn-more").click();
		await card.locator(".btn-add-tag").click();
		await expect(card.locator(".tag-input")).toBeFocused();
		await page.mouse.move(0, VIEWPORT.height - 1);
		await shot(page, "timeline-tag-editor.png");
	});

	test("tab note editor open", async ({ page, extensionId }) => {
		await openTimeline(page, extensionId);
		const row = page
			.locator(".session-card")
			.nth(1)
			.locator(".tab-item")
			.nth(2);
		await row.hover();
		await row.locator(".btn-tab-note").click();
		await expect(row.locator(".tab-note-input")).toBeFocused();
		await page.mouse.move(0, VIEWPORT.height - 1);
		await shot(page, "timeline-note-editor.png");
	});

	test("duplicates view", async ({ page, extensionId }) => {
		await openTimeline(page, extensionId);
		await page.locator(".nav-duplicates").click();
		await expect(page.locator(".duplicates-view")).toBeVisible();
		await expect(page.locator(".dup-group")).toHaveCount(1);
		await page.mouse.move(0, VIEWPORT.height - 1);
		await shot(page, "timeline-duplicates-view.png");
	});
});

test.describe("Visual: options", () => {
	const SECTIONS = [
		["Nightly Sleep", "options-sleep.png"],
		["Karakeep Sync", "options-karakeep.png"],
		["Shortcuts & Omnibox", "options-shortcuts.png"],
		["Backup & Portability", "options-backup.png"],
		["Performance & Tabs", "options-performance.png"],
		["Appearance", "options-appearance.png"],
	] as const;

	for (const [label, name] of SECTIONS) {
		test(label, async ({ page, extensionId }) => {
			await page.goto(url(extensionId, "options"));
			await expect(page.locator(".brand-name svg")).toHaveAccessibleName(
				"Tabist",
			);
			await expect(page.locator("#sleep-time-input")).toHaveValue("03:00");
			await page.locator(".nav-item", { hasText: label }).click();
			await expect(page.locator(".nav-item.active")).toContainText(label);
			await page.mouse.move(VIEWPORT.width - 1, VIEWPORT.height - 1);
			await shot(page, name);
		});
	}
});

test.describe("Visual: popup and side panel", () => {
	test("popup", async ({ page, extensionId }) => {
		await page.setViewportSize({ width: 360, height: 600 });
		await page.goto(url(extensionId, "timeline"));
		await seedSessions(page, SESSIONS);
		await page.goto(url(extensionId, "popup"));
		await expect(page.locator(".brand-name svg")).toHaveAccessibleName(
			"Tabist",
		);
		await expect(page.locator(".popup-footer")).toHaveText(
			`${TAB_COUNT} tabs saved`,
		);
		await page.mouse.move(359, 599);
		await shot(page, "popup.png");
	});

	test("side panel", async ({ page, extensionId }) => {
		await page.setViewportSize({ width: 400, height: 800 });
		await page.goto(url(extensionId, "timeline"));
		await seedSessions(page, SESSIONS);
		await page.goto(url(extensionId, "sidepanel"));
		await expect(page.locator(".brand-title svg")).toHaveAccessibleName(
			"Tabist",
		);
		await expect(page.locator(".compact-card")).toHaveCount(SESSIONS.length);
		await page.mouse.move(399, 799);
		await shot(page, "sidepanel.png");
	});

	test("side panel with a query", async ({ page, extensionId }) => {
		await page.setViewportSize({ width: 400, height: 800 });
		await page.goto(url(extensionId, "timeline"));
		await seedSessions(page, SESSIONS);
		await page.goto(url(extensionId, "sidepanel"));
		await expect(page.locator(".compact-card")).toHaveCount(SESSIONS.length);
		const input = page.locator(".search-input");
		await input.fill("guide");
		await expect(page.locator(".btn-clear")).toBeVisible();
		await expect(input).toBeFocused();
		await page.mouse.move(399, 799);
		await shot(page, "sidepanel-search.png");
	});

	test("side panel header button hovered", async ({ page, extensionId }) => {
		await page.setViewportSize({ width: 400, height: 800 });
		await page.goto(url(extensionId, "timeline"));
		await seedSessions(page, SESSIONS);
		await page.goto(url(extensionId, "sidepanel"));
		await expect(page.locator(".compact-card")).toHaveCount(SESSIONS.length);
		await page.locator(".header-actions .btn-icon").first().hover();
		await shot(page, "sidepanel-header-hover.png");
	});
});
