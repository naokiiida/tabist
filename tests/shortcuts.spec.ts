import type { Page } from "@playwright/test";
import { POPUP_ACTIONS } from "../src/commands/meta";
import type { Session } from "../src/types/session";
import {
	formatShortcut,
	formatShortcutFor,
	platformOf,
	type ShortcutPlatform,
} from "../src/utils/shortcut";
import { expect, test } from "./fixtures";
import { seedSessions } from "./perf/harness";

/**
 * Roadmap F2 (docs/plans/2026-12-06-ideas-roadmap.md §2): every surface shows
 * the user's own shortcuts from chrome.commands.getAll(), formatted for
 * their platform. Expectations are computed from what the page itself
 * reports (Playwright's profile keeps the manifest defaults, and
 * toggle_side_panel has none), never hardcoded.
 */

interface PageShortcuts {
	platform: ShortcutPlatform;
	/** Command name → shortcut as Chrome reports it ("" when unassigned) */
	shortcuts: Record<string, string>;
}

async function readShortcuts(page: Page): Promise<PageShortcuts> {
	const { platformName, commands } = await page.evaluate(async () => {
		const nav = navigator as Navigator & {
			userAgentData?: { platform?: string };
		};
		const all = await chrome.commands.getAll();
		return {
			platformName: nav.userAgentData?.platform || nav.platform || "",
			commands: all.map((c) => [c.name ?? "", c.shortcut ?? ""] as const),
		};
	});
	return {
		platform: platformOf(platformName),
		shortcuts: Object.fromEntries(commands),
	};
}

interface StubWindow {
	/** Command name → the shortcut the stub reports instead of Chrome's */
	__shortcuts: Record<string, string>;
	/** With `hold`, lets the held getAll() calls answer */
	__releaseShortcuts?: () => void;
}

/**
 * Before the page's scripts run, wraps chrome.commands.getAll() so commands
 * named in `overrides` report those shortcuts. The test can change them
 * later through `window.__shortcuts`. With `hold`, every read waits until
 * `window.__releaseShortcuts()` is called.
 */
async function stubShortcuts(
	page: Page,
	overrides: Record<string, string>,
	hold = false,
): Promise<void> {
	await page.addInitScript(
		([overrides, hold]) => {
			const w = window as unknown as StubWindow;
			w.__shortcuts = { ...overrides };
			const gate = hold
				? new Promise<void>((resolve) => {
						w.__releaseShortcuts = resolve;
					})
				: Promise.resolve();
			const commands = chrome.commands;
			const getAll = commands.getAll.bind(commands);
			commands.getAll = (async () => {
				await gate;
				return (await getAll()).map((c) =>
					c.name && c.name in w.__shortcuts
						? { ...c, shortcut: w.__shortcuts[c.name] }
						: c,
				);
			}) as typeof commands.getAll;
		},
		[overrides, hold] as const,
	);
}

test.describe("formatShortcutFor", () => {
	test("macOS: Chrome's text and glyph forms both read as glyphs", () => {
		expect(formatShortcutFor("Alt+Shift+P", "mac")).toBe("⌥⇧P");
		expect(formatShortcutFor("⇧⌥P", "mac")).toBe("⌥⇧P");
		expect(formatShortcutFor("⌥⇧P", "mac")).toBe("⌥⇧P");
		expect(formatShortcutFor("⌘⇧S", "mac")).toBe("⇧⌘S");
		// The manifest's "Ctrl" is ⌘ on macOS, "MacCtrl" the Control key
		expect(formatShortcutFor("Ctrl+Shift+S", "mac")).toBe("⇧⌘S");
		expect(formatShortcutFor("MacCtrl+Shift+S", "mac")).toBe("⌃⇧S");
		expect(formatShortcutFor("Command+K", "mac")).toBe("⌘K");
		expect(formatShortcutFor("Alt+Shift+Comma", "mac")).toBe("⌥⇧Comma");
	});

	test("elsewhere: both forms read as Chrome's text form", () => {
		expect(formatShortcutFor("Alt+Shift+P", "other")).toBe("Alt+Shift+P");
		expect(formatShortcutFor("shift+alt+p", "other")).toBe("Alt+Shift+P");
		expect(formatShortcutFor("⌥⇧P", "other")).toBe("Alt+Shift+P");
		expect(formatShortcutFor("Ctrl+Shift+S", "other")).toBe("Ctrl+Shift+S");
		expect(formatShortcutFor("Ctrl+Space", "other")).toBe("Ctrl+Space");
	});

	test("localized modifier names are kept, in Chrome's order", () => {
		// Chrome's text form names modifiers in the browser's language
		expect(formatShortcutFor("Strg+Umschalttaste+S", "other")).toBe(
			"Strg+Umschalttaste+S",
		);
		expect(formatShortcutFor("Alt+Umschalttaste+S", "other")).toBe(
			"Alt+Umschalttaste+S",
		);
		expect(formatShortcutFor("Ctrl+Mayús+S", "other")).toBe("Ctrl+Mayús+S");
		expect(formatShortcutFor("Strg++", "other")).toBe("Strg++");
		expect(formatShortcut("Strg+Umschalttaste+S", "text")).toBe(
			"Strg+Umschalttaste+S",
		);
		expect(formatShortcut("Strg+Alt+S", "glyph")).toBe("Strg+⌥S");
	});

	test("an unassigned shortcut is empty on every platform", () => {
		expect(formatShortcutFor("", "mac")).toBe("");
		expect(formatShortcutFor(" ", "other")).toBe("");
	});

	test("platform names", () => {
		expect(platformOf("macOS")).toBe("mac");
		expect(platformOf("MacIntel")).toBe("mac");
		expect(platformOf("Windows")).toBe("other");
		expect(platformOf("Win32")).toBe("other");
		expect(platformOf("Linux x86_64")).toBe("other");
		expect(platformOf("Chrome OS")).toBe("other");
		expect(platformOf("")).toBe("other");
	});

	test("an explicit form still writes the tokens as given", () => {
		expect(formatShortcut("Ctrl+K", "glyph")).toBe("⌃K");
		expect(formatShortcut("⌥⇧P", "text")).toBe("Alt+Shift+P");
	});
});

test.describe("live shortcuts", () => {
	test("popup badges show the shortcuts Chrome reports", async ({
		context,
		extensionId,
	}) => {
		const popup = await context.newPage();
		await popup.goto(`chrome-extension://${extensionId}/src/popup/index.html`);
		const { platform, shortcuts } = await readShortcuts(popup);

		for (const a of POPUP_ACTIONS) {
			const row = popup.locator(".action-row", {
				has: popup.locator(`.${a.className}`),
			});
			const badge = row.locator(".shortcut-badge");
			const link = row.locator(".shortcut-set-link");
			// The side panel's own command, else Tabist's toggle_side_panel
			// when the browser doesn't list it
			const names: string[] = !a.chromeCommand
				? []
				: a.chromeCommand === "_execute_side_panel"
					? [a.chromeCommand, "toggle_side_panel"]
					: [a.chromeCommand];
			const listed = names.filter((n) => n in shortcuts);
			const raw = listed.map((n) => shortcuts[n]).find(Boolean) ?? "";

			if (listed.length === 0) {
				await expect(badge).toHaveCount(0);
				await expect(link).toHaveCount(0);
			} else if (raw) {
				await expect(badge).toHaveText(formatShortcutFor(raw, platform));
				await expect(link).toHaveCount(0);
			} else {
				await expect(badge).toHaveCount(0);
				await expect(link).toHaveText("Set shortcut");
			}
		}
		// Save and Sleep have manifest defaults
		expect(shortcuts.save_window).not.toBe("");
		await expect(popup.locator(".btn-save .shortcut-badge")).toHaveText(
			formatShortcutFor(shortcuts.save_window, platform),
		);
	});

	test("popup: an unassigned command offers to set one instead of a badge", async ({
		context,
		extensionId,
	}) => {
		const popup = await context.newPage();
		// As if the user removed Save's shortcut and the browser listed the
		// side panel's with Alt+Shift+P; record the tab the link opens
		await popup.addInitScript(() => {
			const commands = chrome.commands;
			const getAll = commands.getAll.bind(commands);
			commands.getAll = (async () => [
				...(await getAll())
					.filter((c) => c.name !== "_execute_side_panel")
					.map((c) => (c.name === "save_window" ? { ...c, shortcut: "" } : c)),
				{
					name: "_execute_side_panel",
					description: "",
					shortcut: "Alt+Shift+P",
				},
			]) as typeof commands.getAll;
			const opened: string[] = [];
			const w = window as unknown as { opened: string[] };
			w.opened = opened;
			chrome.tabs.create = ((props: chrome.tabs.CreateProperties) => {
				opened.push(props.url ?? "");
				return Promise.resolve({});
			}) as unknown as typeof chrome.tabs.create;
			window.close = () => {};
		});
		await popup.goto(`chrome-extension://${extensionId}/src/popup/index.html`);

		const row = popup.locator(".action-row", {
			has: popup.locator(".btn-save"),
		});
		const link = row.locator(".shortcut-set-link");
		await expect(link).toHaveText("Set shortcut");
		await expect(row.locator(".shortcut-badge")).toHaveCount(0);
		// The others keep their badges; the side panel's, though Chrome's
		// text form, is written for the platform
		const { platform } = await readShortcuts(popup);
		await expect(popup.locator(".btn-sleep .shortcut-badge")).not.toBeEmpty();
		await expect(popup.locator(".btn-sidepanel .shortcut-badge")).toHaveText(
			formatShortcutFor("Alt+Shift+P", platform),
		);
		await expect(popup.locator(".shortcut-set-link")).toHaveCount(1);

		await link.click();
		await expect
			.poll(() =>
				popup.evaluate(
					() => (window as unknown as { opened: string[] }).opened,
				),
			)
			.toEqual(["chrome://extensions/shortcuts"]);
	});

	test("side panel tooltips name the shortcuts and toasts carry no emoji", async ({
		context,
		extensionId,
	}) => {
		const panel = await context.newPage();
		// Not the manifest defaults: a changed Save, a removed Sleep and a
		// German browser's Open Timeline
		await stubShortcuts(panel, {
			save_window: "⌃⇧K",
			sleep_window: "",
			open_timeline: "Strg+Umschalttaste+O",
		});
		await panel.goto(
			`chrome-extension://${extensionId}/src/sidepanel/index.html`,
		);
		const buttons = panel.locator(".header-actions .btn-icon");
		// Written for the platform, as the popup's badges are ("⌃⇧K" on
		// macOS, "Ctrl+Shift+K" elsewhere)
		const { platform } = await readShortcuts(panel);

		await expect(buttons.nth(0)).toHaveAttribute(
			"title",
			`Save Window (${formatShortcutFor("⌃⇧K", platform)})`,
		);
		await expect(buttons.nth(1)).toHaveAttribute("title", "Sleep Window");
		await expect(buttons.nth(3)).toHaveAttribute(
			"title",
			`Open Timeline Tab (${formatShortcutFor("Strg+Umschalttaste+O", platform)})`,
		);

		// The profile's about:blank tab gives Save something to keep
		await buttons.nth(0).click();
		await expect(panel.locator(".status-banner")).toHaveText("Window saved!");
	});

	test("side panel rows show the Globe only for a favicon that fails", async ({
		context,
		extensionId,
	}) => {
		const panel = await context.newPage();
		await panel.goto(
			`chrome-extension://${extensionId}/src/sidepanel/index.html`,
		);
		const session: Session = {
			id: "fav",
			title: "Favicons",
			createdAt: Date.now() - 60_000,
			updatedAt: Date.now() - 60_000,
			tags: [],
			tabs: [
				{ id: "ok", url: "https://example.com/", title: "Loads" },
				// No URL: the favicon request fails
				{ id: "bad", url: "", title: "Fails" },
			],
		};
		await seedSessions(panel, [session]);
		await panel.reload();
		await panel.locator(".compact-card .card-top").click();

		const rows = panel.locator(".tab-row");
		await expect(rows).toHaveCount(2);
		await expect(rows.nth(0).locator(".tab-fav")).toHaveCount(1);
		await expect(rows.nth(0).locator(".tab-fallback")).toHaveCount(0);
		await expect(rows.nth(1).locator(".tab-fallback")).toHaveCount(1);
		await expect(rows.nth(1).locator(".tab-fav")).toHaveCount(0);
	});

	test("timeline hints use the user's Save and Sleep shortcuts", async ({
		context,
		extensionId,
	}) => {
		const page = await context.newPage();
		// Not the manifest defaults: a changed Save and a removed Sleep
		await stubShortcuts(page, { save_window: "⌃⇧K", sleep_window: "" });
		await page.goto(
			`chrome-extension://${extensionId}/src/timeline/index.html`,
		);
		await seedSessions(page, []);
		await page.reload();
		const { platform } = await readShortcuts(page);
		const save = formatShortcutFor("⌃⇧K", platform);

		// The unassigned Sleep has no hint at all
		await expect(page.locator(".empty-state kbd")).toHaveText([save]);

		const live = page.locator(".active-window-section");
		await expect(live.locator(".btn-save")).toHaveAttribute(
			"data-tip",
			`Save these tabs as a session (${save})`,
		);
		await expect(live.locator(".btn-sleep")).toHaveAttribute(
			"data-tip",
			"Save, close these tabs and start fresh",
		);
	});

	test("a changed shortcut shows when the page regains focus or visibility", async ({
		context,
		extensionId,
	}) => {
		const popup = await context.newPage();
		await stubShortcuts(popup, { save_window: "⌃⇧K" });
		await popup.goto(`chrome-extension://${extensionId}/src/popup/index.html`);
		const { platform } = await readShortcuts(popup);
		const badge = popup.locator(".btn-save .shortcut-badge");
		const saveRow = popup.locator(".action-row", {
			has: popup.locator(".btn-save"),
		});
		await expect(badge).toHaveText(formatShortcutFor("⌃⇧K", platform));

		// Back from chrome://extensions/shortcuts with Save removed
		await popup.evaluate(() => {
			(window as unknown as StubWindow).__shortcuts.save_window = "";
			window.dispatchEvent(new Event("focus"));
		});
		await expect(badge).toHaveCount(0);
		await expect(saveRow.locator(".shortcut-set-link")).toHaveText(
			"Set shortcut",
		);

		// ... and, in a tab that becomes visible again, set to another key
		await popup.evaluate(() => {
			(window as unknown as StubWindow).__shortcuts.save_window = "⌃⇧J";
			Object.defineProperty(document, "visibilityState", {
				configurable: true,
				get: () => "visible",
			});
			document.dispatchEvent(new Event("visibilitychange"));
		});
		await expect(badge).toHaveText(formatShortcutFor("⌃⇧J", platform));
		await expect(saveRow.locator(".shortcut-set-link")).toHaveCount(0);
	});

	test("no shortcut shows until the browser has answered", async ({
		context,
		extensionId,
	}) => {
		const popup = await context.newPage();
		await stubShortcuts(popup, {}, true);
		await popup.goto(`chrome-extension://${extensionId}/src/popup/index.html`);
		await expect(popup.locator(".btn-save")).toBeVisible();
		// No manifest default in the meantime, nor a "Set shortcut" link
		await expect(popup.locator(".shortcut-badge")).toHaveCount(0);
		await expect(popup.locator(".shortcut-set-link")).toHaveCount(0);

		await popup.evaluate(() =>
			(window as unknown as StubWindow).__releaseShortcuts?.(),
		);
		const { platform, shortcuts } = await readShortcuts(popup);
		await expect(popup.locator(".btn-save .shortcut-badge")).toHaveText(
			formatShortcutFor(shortcuts.save_window, platform),
		);

		const options = await context.newPage();
		await stubShortcuts(options, {}, true);
		await options.goto(
			`chrome-extension://${extensionId}/src/options/index.html`,
		);
		await options
			.locator(".nav-item", { hasText: "Shortcuts & Omnibox" })
			.click();
		await expect(
			options.locator(".action-footer .btn-action", {
				hasText: "Customize Shortcuts",
			}),
		).toBeVisible();
		await expect(options.locator(".shortcut-row[data-command]")).toHaveCount(0);

		await options.evaluate(() =>
			(window as unknown as StubWindow).__releaseShortcuts?.(),
		);
		await expect(
			options.locator('.shortcut-row[data-command="save_window"] kbd'),
		).toHaveText(formatShortcutFor(shortcuts.save_window, platform));
	});

	test("options list every manifest command, unassigned ones as Not set", async ({
		context,
		extensionId,
	}) => {
		const page = await context.newPage();
		await page.goto(`chrome-extension://${extensionId}/src/options/index.html`);
		await page.locator(".nav-item", { hasText: "Shortcuts & Omnibox" }).click();
		const { platform, shortcuts } = await readShortcuts(page);

		const rows = page.locator(".shortcut-row[data-command]");
		// Every manifest command, then the omnibox row
		await expect(rows).toHaveCount(Object.keys(shortcuts).length + 1);
		await expect(rows.last()).toHaveAttribute("data-command", "omnibox");

		for (const [name, raw] of Object.entries(shortcuts)) {
			const keys = page.locator(
				`.shortcut-row[data-command="${name}"] .shortcut-keys`,
			);
			if (raw) {
				await expect(keys.locator("kbd")).toHaveText(
					formatShortcutFor(raw, platform),
				);
			} else {
				await expect(keys.locator(".shortcut-unset")).toHaveText("Not set");
				await expect(keys.locator(".shortcut-set-link")).toHaveText(
					"Set shortcut",
				);
			}
		}

		// Unassigned in the manifest, so Playwright's profile has none
		expect(shortcuts.toggle_side_panel).toBe("");
		await expect(
			page.locator('.shortcut-row[data-command="toggle_side_panel"]'),
		).toContainText("Not set");
	});
});
