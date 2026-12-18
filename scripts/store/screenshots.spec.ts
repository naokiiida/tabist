import path from "node:path";
import {
	type BrowserContext,
	test as base,
	chromium,
	expect,
	type Page,
} from "@playwright/test";
import type { Session, TabItem } from "../../src/types/session";
import { langLaunchOptions } from "../../tests/fixtures";
import { seedSessions } from "../../tests/perf/harness";

/**
 * Chrome Web Store screenshots (1280x800 JPEG, no alpha) of the timeline with
 * seeded demo sessions. Unlike tests/visual.spec.ts nothing is masked: the live
 * window section (real tabs of this throwaway profile) is hidden instead.
 *
 *   pnpm build   # or TABIST_DIST=<dir> for a build elsewhere
 *   pnpm exec playwright test -c scripts/store/playwright.config.ts
 *   TABIST_LANG=ja pnpm exec playwright test -c scripts/store/playwright.config.ts
 *
 * Output: store-screenshots/<lang>/ (git-ignored), en by default.
 */

const LANG = process.env.TABIST_LANG || "en";
const VIEWPORT = { width: 1280, height: 800 };
const OUT = path.resolve(import.meta.dirname, "../../store-screenshots", LANG);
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
			// The browser UI language picks the extension's locale
			...langLaunchOptions(LANG),
			headless: process.env.HEADED !== "1",
			args: [
				`--disable-extensions-except=${dist}`,
				`--load-extension=${dist}`,
				`--lang=${LANG}`,
				"--hide-scrollbars",
			],
			viewport: VIEWPORT,
			deviceScaleFactor: 1,
			locale: LANG,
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

// English text of each localised demo string, for URLs that stay the same
const ENGLISH = new Map<string, string>();

/** Demo text in the screenshot language. */
function L(en: string, ja: string): string {
	const text = LANG.startsWith("ja") ? ja : en;
	ENGLISH.set(text, en);
	return text;
}

function tabs(
	prefix: string,
	titles: string[],
	extra: Partial<TabItem>[] = [],
) {
	return titles.map(
		(title, i): TabItem => ({
			id: `${prefix}-${i}`,
			title,
			url: `https://${prefix}.example.com/${(ENGLISH.get(title) ?? title).toLowerCase().replace(/\W+/g, "-")}`,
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
		L("Reading list", "あとで読む"),
		NOW - 9 * DAY,
		tabs("read", [L("Long read on browsers", "ブラウザの歴史を読む"), L("Weekly digest", "週刊ダイジェスト"), L("Design notes", "デザインメモ")]),
		{ pinned: true, tags: ["reading"] },
	),
	session(
		"morning",
		L("Morning research", "午前のリサーチ"),
		NOW - 2 * HOUR,
		tabs(
			"research",
			[
				L("Vue reactivity in depth", "Vue のリアクティビティ詳解"),
				L("Manifest V3 service workers", "Manifest V3 の Service Worker"),
				L("Tab groups API", "タブグループ API"),
				L("Content visibility", "content-visibility の使い方"),
				L("Notes on session managers", "セッション管理ツールのメモ"),
			],
			[
				{ starred: true },
				{ note: L("Check the alarm limits", "アラームの制限を確認") },
				{ groupTitle: "APIs", groupColor: "purple" },
				{},
				{},
			],
		),
		{ tags: ["research", "mv3"], color: "blue", starred: true },
	),
	session(
		"afternoon",
		L("Afternoon work", "午後の作業"),
		NOW - 5 * HOUR,
		tabs("work", [L("Issue tracker", "課題トラッカー"), L("Pull request review", "プルリクエストのレビュー"), L("CI dashboard", "CI ダッシュボード")]),
		{ color: "green" },
	),
	session(
		"yesterday",
		L("Yesterday docs", "昨日のドキュメント"),
		NOW - 26 * HOUR,
		tabs("docs", [L("Shared guide", "共有ガイド"), L("API reference", "API リファレンス"), L("Changelog", "変更履歴"), L("Style guide", "スタイルガイド")]),
		{ tags: ["docs"] },
	),
	session(
		"nightly",
		L(
			"Nightly Archive - 2026-12-04 (Window 1)",
			"夜間スリープ - 2026-12-04 (ウィンドウ 1)",
		),
		NOW - 2 * DAY - 12 * HOUR,
		tabs("nightly", [L("Forum thread", "フォーラムのスレッド"), L("Recipe", "レシピ"), L("Map", "地図")]),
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
	await card.locator(".btn-copy-as").click();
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
