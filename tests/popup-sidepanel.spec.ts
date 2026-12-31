import type { BrowserContext, Page } from "@playwright/test";
import type { Session, TabItem } from "../src/types/session";
import { formatShortcutFor, platformOf } from "../src/utils/shortcut";
import { expect, test } from "./fixtures";
import { seedSessions } from "./perf/harness";

/**
 * Behaviour rewired by refactor/popup-sidepanel (docs/plans/2026-12-06-
 * component-refactor.md §5E): PanelHeader's v-model:query and action events,
 * sendAction replies in the side panel, and the popup's hover hints.
 */

const TEST_ORIGIN = "https://tabist.test";

function tab(id: string, title: string): TabItem {
	return { id, url: `${TEST_ORIGIN}/${id}`, title };
}

function session(id: string, title: string, tabs: TabItem[]): Session {
	const createdAt = Date.now() - 60_000;
	return { id, title, createdAt, updatedAt: createdAt, tags: [], tabs };
}

const SESSIONS = [
	session("s1", "Kyoto travel", [tab("t1", "Ramen guide")]),
	session("s2", "Rust release", [tab("t2", "Release notes")]),
	session("s3", "Vue composables", [tab("t3", "Composable guide")]),
];

/** Opens the side panel (as a tab) showing `SESSIONS`, and collects its console. */
async function openPanel(
	context: BrowserContext,
	extensionId: string,
): Promise<{ panel: Page; consoleLines: string[] }> {
	const panel = await context.newPage();
	const consoleLines: string[] = [];
	panel.on("console", (msg) => consoleLines.push(msg.text()));
	await panel.goto(
		`chrome-extension://${extensionId}/src/sidepanel/index.html`,
	);
	await seedSessions(panel, SESSIONS);
	await panel.reload();
	await expect(panel.locator(".compact-card")).toHaveCount(SESSIONS.length);
	return { panel, consoleLines };
}

/**
 * The side panel's header tooltips, as the page should write them: the
 * shortcut chrome.commands.getAll() reports in the page, formatted for the
 * page's platform ("Save window (⌥⇧S)" on macOS, "(Alt+Shift+S)" elsewhere).
 */
async function shortcutTitles(
	page: Page,
): Promise<(title: string, command: string) => string> {
	const { platformName, shortcuts } = await page.evaluate(async () => {
		const nav = navigator as Navigator & {
			userAgentData?: { platform?: string };
		};
		const all = await chrome.commands.getAll();
		return {
			platformName: nav.userAgentData?.platform || nav.platform || "",
			shortcuts: Object.fromEntries(
				all.map((c) => [c.name ?? "", c.shortcut ?? ""]),
			),
		};
	});
	const platform = platformOf(platformName);
	return (title, command) => {
		const keys = formatShortcutFor(shortcuts[command] ?? "", platform);
		return keys ? `${title} (${keys})` : title;
	};
}

test.describe("side panel", () => {
	test("the header search filters the cards and its clear button resets it", async ({
		context,
		extensionId,
	}) => {
		const { panel } = await openPanel(context, extensionId);
		const input = panel.locator(".search-input");
		const cards = panel.locator(".compact-card");

		await expect(panel.locator(".btn-clear")).toHaveCount(0);
		await input.fill("guide");
		await expect(cards).toHaveCount(2);
		await input.fill("rust");
		await expect(cards).toHaveCount(1);
		await expect(cards.first()).toContainText("Rust release");
		await expect(panel.locator(".stats-bar")).toContainText("1 session");

		await panel.locator(".btn-clear").click();
		await expect(input).toHaveValue("");
		await expect(cards).toHaveCount(SESSIONS.length);
		await expect(panel.locator(".btn-clear")).toHaveCount(0);
	});

	test("a window that could not be saved says why, in the panel and the popup", async ({
		context,
		extensionId,
	}) => {
		const failSaves = (page: Page) =>
			page.evaluate(() => {
				Object.assign(chrome.runtime, {
					sendMessage: async () => ({
						success: false,
						error: "Error: QUOTA_BYTES quota exceeded",
					}),
				});
			});
		const { panel } = await openPanel(context, extensionId);
		const titleFor = await shortcutTitles(panel);
		await failSaves(panel);
		await panel.getByTitle(titleFor("Save window", "save_window")).click();
		await expect(panel.locator(".status-banner[role='alert']")).toHaveText(
			"Couldn't save: browser storage is full",
		);

		const popup = await context.newPage();
		await popup.goto(`chrome-extension://${extensionId}/src/popup/index.html`);
		await failSaves(popup);
		await popup.locator(".btn-sleep").click();
		await expect(popup.locator(".status-banner[role='alert']")).toHaveText(
			"Couldn't save: browser storage is full",
		);
	});

	test("header buttons run their actions and report replies without lastError warnings", async ({
		context,
		extensionId,
	}) => {
		const { panel, consoleLines } = await openPanel(context, extensionId);
		const banner = panel.locator(".status-banner");
		const titleFor = await shortcutTitles(panel);

		// The window holds the profile's about:blank tab, so Save keeps a session
		await panel.getByTitle(titleFor("Save window", "save_window")).click();
		await expect(banner).toContainText("Window saved!");
		await expect(panel.locator(".compact-card")).toHaveCount(
			SESSIONS.length + 1,
		);

		await panel.getByTitle("Discard inactive tabs (reclaim RAM)").click();
		await expect(banner).toContainText(/Reclaimed \d+ tabs!/);
		await expect(banner).toBeHidden({ timeout: 5000 });

		const timelinePage = context.waitForEvent("page");
		await panel
			.getByTitle(titleFor("Open timeline tab", "open_timeline"))
			.click();
		await expect(await timelinePage).toHaveURL(/\/src\/timeline\/index\.html/);

		const optionsPage = context.waitForEvent("page");
		await panel.getByTitle("Settings").click();
		await expect(await optionsPage).toHaveURL(/\/src\/options\/index\.html/);

		expect(
			consoleLines.filter((line) =>
				line.includes("Unchecked runtime.lastError"),
			),
		).toEqual([]);
	});
});

test.describe("popup", () => {
	test("hovering an action shows its description in the footer", async ({
		context,
		extensionId,
	}) => {
		const popup = await context.newPage();
		await popup.goto(`chrome-extension://${extensionId}/src/popup/index.html`);
		const footer = popup.locator(".popup-footer");
		await expect(footer).toHaveText(/\d+ tabs saved/);
		await expect(footer).not.toHaveClass(/is-hint/);

		await popup.locator(".action-btn.btn-save").hover();
		await expect(footer).toHaveClass(/is-hint/);
		await expect(footer).toHaveText("Keep these tabs as a session");

		await popup.locator(".action-btn.btn-timeline").hover();
		await expect(footer).toHaveText("Browse, search and restore sessions");

		await popup.mouse.move(0, 0);
		await expect(footer).not.toHaveClass(/is-hint/);
		await expect(footer).toHaveText(/\d+ tabs saved/);
	});
});
