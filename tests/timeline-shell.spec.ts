import type { BrowserContext, Page } from "@playwright/test";
import type { Session, TabItem } from "../src/types/session";
import { expect, test, useClassicPalette } from "./fixtures";
import { readStoredSessions, seedSessions } from "./perf/harness";

/**
 * The timeline shell after its split into components
 * (docs/plans/2026-12-06-component-refactor.md §5 A): behaviour that moved
 * into ViewNav, TagNav, SearchBar, DateFilterPopover, LiveWindowSection,
 * SessionFeed, FeedEmptyState, BatchActionBar and ToastHost, and the scoped
 * rules that moved with it (rule 0.4), probed in the states they style.
 */

const TEST_ORIGIN = "https://tabist.test";

function tab(id: string, extra: Partial<TabItem> = {}): TabItem {
	return { id, url: `${TEST_ORIGIN}/${id}`, title: `Tab ${id}`, ...extra };
}

function session(
	id: string,
	tabs: TabItem[],
	extra: Partial<Session> = {},
): Session {
	const createdAt = Date.now() - 60_000;
	return {
		id,
		title: `Session ${id}`,
		createdAt,
		updatedAt: createdAt,
		tags: [],
		tabs,
		...extra,
	};
}

/** Opens the index tab showing `sessions` (seeded straight into storage). */
async function openTimeline(
	context: BrowserContext,
	extensionId: string,
	sessions: Session[],
): Promise<Page> {
	const page = await context.newPage();
	await page.emulateMedia({
		colorScheme: "light",
		reducedMotion: "no-preference",
	});
	await page.goto(`chrome-extension://${extensionId}/src/timeline/index.html`);
	await seedSessions(page, sessions);
	await useClassicPalette(page);
	await page.reload();
	await expect(page.locator(".session-card")).toHaveCount(sessions.length);
	return page;
}

/** Opens a plain page in the same window, so the live window has a row. */
async function openLiveTab(context: BrowserContext, title: string) {
	const page = await context.newPage();
	await page.goto(`data:text/html,<title>${title}</title><p>live`);
	return page;
}

const PROBE_PROPS = [
	"display",
	"position",
	"opacity",
	"color",
	"background-color",
	"font-size",
	"font-weight",
	"padding",
	"margin",
	"border",
	"border-radius",
	"gap",
	"min-width",
	"max-height",
	"overflow-y",
	"bottom",
	"top",
	"z-index",
] as const;

async function probe(page: Page, selector: string) {
	return page.evaluate(
		({ selector, props }) => {
			const el = document.querySelector(selector);
			if (!el) return null;
			const cs = getComputedStyle(el);
			return Object.fromEntries(props.map((p) => [p, cs.getPropertyValue(p)]));
		},
		{ selector, props: [...PROBE_PROPS] },
	);
}

test.describe("Timeline shell", () => {
	test("batch menus leave Esc and Tab to the page; arrows move focus", async ({
		context,
		extensionId,
	}) => {
		const page = await openTimeline(context, extensionId, [
			session("s1", [tab("a"), tab("b")]),
		]);
		const bar = page.locator(".batch-action-bar");

		await page.locator(".session-card .tab-checkbox").first().check();
		await expect(bar).toBeVisible();

		// Copy menu: a role=menu with arrow-key focus (MenuSurface)
		await page.locator(".btn-batch-export").click();
		const copyMenu = page.locator(".batch-move-menu[role='menu']");
		await expect(copyMenu).toBeVisible();
		await expect(page.locator(".btn-batch-export")).toHaveAttribute(
			"aria-expanded",
			"true",
		);
		const items = page.locator(".batch-copy-item");
		await items.first().focus();
		await page.keyboard.press("ArrowDown");
		await expect(items.nth(1)).toBeFocused();
		await page.keyboard.press("End");
		await expect(items.last()).toBeFocused();

		// Tab moves focus on without closing the menu
		await page.keyboard.press("Tab");
		await expect(copyMenu).toBeVisible();

		// One Esc clears the selection, closing the bar and its menu
		await page.keyboard.press("Escape");
		await expect(bar).toHaveCount(0);
		await expect(
			page.locator(".session-card .tab-checkbox:checked"),
		).toHaveCount(0);

		// The next selection starts with both menus closed
		await page.locator(".session-card .tab-checkbox").first().check();
		await expect(bar).toBeVisible();
		await expect(page.locator(".batch-move-menu")).toHaveCount(0);
	});

	test("batch Move menu moves the selection into a new session", async ({
		context,
		extensionId,
	}) => {
		const page = await openTimeline(context, extensionId, [
			session("s1", [tab("a"), tab("b")]),
		]);
		await page.locator(".session-card .tab-checkbox").first().check();

		await page.locator(".btn-batch-move").click();
		const menu = page.locator(".batch-move-menu");
		await expect(menu).toBeVisible();
		await expect(menu).toHaveAttribute("role", "menu");
		await expect(menu.locator(".move-menu-item")).toHaveCount(2);
		// The menu toggles from its button
		await page.locator(".btn-batch-move").click();
		await expect(menu).toHaveCount(0);
		await page.locator(".btn-batch-move").click();

		await menu.locator(".move-menu-item", { hasText: "New session" }).click();
		await expect(page.locator(".batch-action-bar")).toHaveCount(0);
		await expect
			.poll(async () => (await readStoredSessions(page)).length)
			.toBe(2);
		await expect(page.locator(".session-card")).toHaveCount(2);
	});

	test("live window: ids on the section and rows; collapse survives a search", async ({
		context,
		extensionId,
	}) => {
		const page = await openTimeline(context, extensionId, [
			session("s1", [tab("a")]),
		]);
		await openLiveTab(context, "Live Shell Fixture");
		await page.bringToFront();

		const section = page.locator(".active-window-section");
		const row = page.locator(".active-tab-row", {
			hasText: "Live Shell Fixture",
		});
		await expect(row).toHaveCount(1);
		const { windowId, tabId } = await page.evaluate(async () => {
			const [t] = await chrome.tabs.query({ title: "Live Shell Fixture" });
			return { windowId: t.windowId, tabId: t.id };
		});
		await expect(section).toHaveAttribute("data-window-id", String(windowId));
		await expect(row).toHaveAttribute("data-live-tab-id", String(tabId));

		// Collapse, hide the section with a search, then show it again
		await section.locator(".collapse-btn").click();
		await expect(section).toHaveClass(/is-collapsed/);
		await expect(page.locator(".active-tab-row")).toHaveCount(0);
		await page.locator("#main-search-input").fill("Tab a");
		await expect(section).toHaveCount(0);
		await page.locator(".btn-clear-search").click();
		await expect(section).toHaveClass(/is-collapsed/);

		// The Open Windows view shows it too; other views hide it
		await page.locator(".rail-nav .nav-item", { hasText: "Starred" }).click();
		await expect(section).toHaveCount(0);
		await page
			.locator(".rail-nav .nav-item", { hasText: "Open Windows" })
			.click();
		await expect(section).toBeVisible();
		await expect(page.locator(".sessions-stream")).toBeHidden();
	});

	test("live window: a click while tabs are selected toggles the row", async ({
		context,
		extensionId,
	}) => {
		const page = await openTimeline(context, extensionId, [
			session("s1", [tab("a")]),
		]);
		await openLiveTab(context, "Live Select Fixture");
		await page.bringToFront();
		const row = page.locator(".active-tab-row", {
			hasText: "Live Select Fixture",
		});
		await expect(row).toHaveCount(1);

		await page.locator(".session-card .tab-checkbox").first().check();
		await expect(page.locator(".batch-count-badge")).toHaveText(
			"1 tab selected",
		);
		await row.locator(".tab-title").click();
		await expect(row).toHaveClass(/is-selected/);
		await expect(page.locator(".batch-count-badge")).toHaveText(
			"2 tabs selected",
		);
		await row.locator(".tab-checkbox").click();
		await expect(row).not.toHaveClass(/is-selected/);
	});

	test("date popover closes on a preset, its backdrop and Esc", async ({
		context,
		extensionId,
	}) => {
		const page = await openTimeline(context, extensionId, [
			session("s1", [tab("a")]),
		]);
		const toggle = page.locator(".btn-date-toggle");
		const popover = page.locator(".date-popover");

		await toggle.click();
		await expect(popover).toBeVisible();
		await expect(toggle).toHaveAttribute("aria-expanded", "true");
		// The header's backdrop-filter confines the fixed backdrop to the
		// header, so click its top-left corner
		await page
			.locator(".date-popover-backdrop")
			.click({ position: { x: 5, y: 5 } });
		await expect(popover).toHaveCount(0);

		await toggle.click();
		await page.locator(".date-preset").first().focus();
		await page.keyboard.press("Escape");
		await expect(popover).toHaveCount(0);

		await toggle.click();
		await page.locator(".date-preset", { hasText: "Today" }).click();
		await expect(popover).toHaveCount(0);
		await expect(page.locator(".date-chip")).toContainText("Today");
		await expect(toggle).toHaveClass(/active/);
		await page.locator(".date-chip .clear-date-btn").click();
		await expect(page.locator(".date-chip")).toHaveCount(0);
	});

	test("mod+K focuses the search; tags filter, collapse and toggle", async ({
		context,
		extensionId,
	}) => {
		const page = await openTimeline(context, extensionId, [
			session("s1", [tab("a")], { tags: ["red", "green", "blue"] }),
			session("s2", [tab("b")], { tags: ["red", "cyan", "magenta"] }),
		]);

		await page.keyboard.press("ControlOrMeta+k");
		await expect(page.locator("#main-search-input")).toBeFocused();

		// Most used first; a filter field past four tags
		const tags = page.locator(".tags-list-nav .tag-item");
		await expect(tags).toHaveCount(5);
		await expect(tags.first()).toContainText("red");
		await expect(tags.first().locator(".nav-badge")).toHaveText("2");
		await page.locator(".tag-search-input").fill("ma");
		await expect(tags).toHaveCount(1);
		await page.locator(".tag-search-input").fill("zz");
		await expect(page.locator(".tags-empty")).toHaveText("No matching tags");
		await page.locator(".tag-search-clear").click();
		await expect(tags).toHaveCount(5);

		// Picking a tag filters the feed; picking it again clears it
		await tags.filter({ hasText: "cyan" }).click();
		await expect(tags.filter({ hasText: "cyan" })).toHaveClass(/active/);
		await expect(page.locator(".session-card:visible")).toHaveCount(1);
		await expect(
			page.locator(".rail-nav .nav-item", { hasText: "Activity" }),
		).not.toHaveClass(/active/);
		await tags.filter({ hasText: "cyan" }).click();
		await expect(page.locator(".session-card:visible")).toHaveCount(2);

		// A view drops the tag filter
		await tags.filter({ hasText: "cyan" }).click();
		await page.locator(".rail-nav .nav-item", { hasText: "Activity" }).click();
		await expect(tags.filter({ hasText: "cyan" })).not.toHaveClass(/active/);
		await expect(page.locator(".session-card:visible")).toHaveCount(2);

		// The section collapses
		const header = page.locator(".rail-section-header");
		await header.click();
		await expect(header).toHaveAttribute("aria-expanded", "false");
		await expect(tags).toHaveCount(0);
		await header.click();
		await expect(tags).toHaveCount(5);
	});

	test("empty states: shortcut hints, nightly settings link, no matches", async ({
		context,
		extensionId,
	}) => {
		const page = await context.newPage();
		await page.goto(
			`chrome-extension://${extensionId}/src/timeline/index.html`,
		);
		await seedSessions(page, []);
		await page.reload();

		const empty = page.locator(".empty-state");
		await expect(empty.locator("h2")).toHaveText("No saved sessions yet");
		await expect(empty.locator("kbd")).toHaveText(["⌥⇧S", "⌥⇧Z"]);

		// The label, not the row's middle: the sleep time chip sits there
		await page
			.locator(".rail-nav .nav-text", { hasText: /^Nightly sleep$/ })
			.click();
		await expect(empty.locator("h2")).toHaveText("No nightly sessions yet");
		await expect(empty.locator(".link-btn")).toHaveText("Settings");

		await page.locator(".rail-nav .nav-item", { hasText: "Activity" }).click();
		await page.locator("#main-search-input").fill("nothing here");
		await expect(empty.locator("h2")).toHaveText("No matches");
	});

	test("moved rules still style their markup in the states they cover", async ({
		context,
		extensionId,
	}) => {
		const page = await openTimeline(context, extensionId, [
			session("s1", [tab("a"), tab("b")], {
				tags: ["one", "two", "three", "four", "five"],
			}),
		]);
		await openLiveTab(context, "Live Probe Fixture");
		await page.bringToFront();
		const liveRow = page.locator(".active-tab-row", {
			hasText: "Live Probe Fixture",
		});
		await expect(liveRow).toHaveCount(1);
		await page.mouse.move(0, 0);

		const result: Record<string, unknown> = {};
		const at = async (name: string, selector: string) => {
			result[name] = await probe(page, selector);
		};

		await at("rail item", ".rail-nav .nav-item");
		await at("rail active item", ".rail-nav .nav-item.active");
		await at("tag section header", ".rail-section-header");
		await at("tag item", ".tags-list-nav .tag-item");
		await at("tag search", ".tag-search-input");
		await at("rail footer", ".rail-footer");
		await at("footer icon", ".footer-icon-btn.btn-settings");
		await at("footer stats", ".footer-stats");
		await at("search bar", ".search-bar");
		await at("search kbd", ".search-kbd");
		await at("date toggle", ".btn-date-toggle");
		await at("live section", ".active-window-section");
		await at("live header", ".active-window-section .section-sticky-header");
		await at("live save", ".active-window-section .btn-save");
		await at("live sleep", ".active-window-section .btn-sleep");
		await at("live row", ".active-tab-row");
		await at("live row title", ".active-tab-row .tab-title");
		await at("live row action", ".active-tab-row .btn-tab-action");
		await at("live row checkbox", ".active-tab-row .tab-checkbox-wrapper");
		await at("feed", ".sessions-stream");
		await at("group header", ".group-milestone-header");
		await at("group count", ".group-count");

		// Hover: row actions, checkbox and title colour
		await liveRow.hover();
		await page.waitForTimeout(300); // checkbox opacity transition
		await at("hovered live row", ".active-tab-row:hover");
		await at(
			"hovered live row action",
			".active-tab-row:hover .btn-tab-action",
		);
		await at(
			"hovered live row checkbox",
			".active-tab-row:hover .tab-checkbox-wrapper",
		);
		await at("hovered live row title", ".active-tab-row:hover .tab-title");
		await page.mouse.move(0, 0);

		// Open: date popover
		await page.locator(".btn-date-toggle").click();
		await at("date popover", ".date-popover");
		await at("date preset", ".date-preset");
		await at("date preset active", ".date-preset.active");
		await at("date input", ".native-date-input");
		await page.keyboard.press("Escape");

		// Selection: the bar, its buttons and open menus
		await page.locator(".session-card .tab-checkbox").first().check();
		await expect(page.locator(".batch-action-bar")).toBeVisible();
		await page.waitForTimeout(400); // slide-up transition
		await at("batch bar", ".batch-action-bar");
		await at("batch badge", ".batch-count-badge");
		await at("batch button", ".btn-batch-move");
		await at("batch close", ".btn-batch-close");
		await at(
			"live list while selecting",
			".active-tabs-list.selection-active .tab-checkbox-wrapper",
		);
		await page.locator(".btn-batch-move").click();
		await at("move menu", ".batch-move-menu");
		await at("move menu item", ".move-menu-item");
		await at("move menu divider", ".move-menu-divider");
		await at("move session count", ".move-session-count");
		await page.locator(".btn-batch-move").click();
		await page.locator(".btn-batch-export").click();
		await at("copy menu", ".batch-move-menu");
		await page.keyboard.press("Escape");

		// Toast
		await page.locator(".active-window-section .btn-discard").click();
		await expect(page.locator(".global-toast")).toBeVisible();
		await page.waitForTimeout(400); // fade transition
		await at("toast", ".global-toast");
		await at("toast check", ".global-toast .toast-check");

		expect(result).toEqual(EXPECTED);
	});
});

// Recorded on main (v0.8.0, before the split), light theme
const EXPECTED: Record<string, unknown> = {
	"rail item": {
		display: "flex",
		position: "static",
		opacity: "1",
		color: "rgb(3, 105, 161)",
		"background-color": "rgba(2, 132, 199, 0.1)",
		"font-size": "13px",
		"font-weight": "600",
		padding: "7px 10px",
		margin: "0px",
		border: "0px none rgb(3, 105, 161)",
		"border-radius": "6px",
		gap: "10px",
		"min-width": "auto",
		"max-height": "none",
		"overflow-y": "visible",
		bottom: "auto",
		top: "auto",
		"z-index": "auto",
	},
	"rail active item": {
		display: "flex",
		position: "static",
		opacity: "1",
		color: "rgb(3, 105, 161)",
		"background-color": "rgba(2, 132, 199, 0.1)",
		"font-size": "13px",
		"font-weight": "600",
		padding: "7px 10px",
		margin: "0px",
		border: "0px none rgb(3, 105, 161)",
		"border-radius": "6px",
		gap: "10px",
		"min-width": "auto",
		"max-height": "none",
		"overflow-y": "visible",
		bottom: "auto",
		top: "auto",
		"z-index": "auto",
	},
	"tag section header": {
		display: "flex",
		position: "static",
		opacity: "1",
		color: "rgb(100, 116, 139)",
		"background-color": "rgba(0, 0, 0, 0)",
		"font-size": "11px",
		"font-weight": "600",
		padding: "4px 10px 6px",
		margin: "18px 0px 0px",
		border: "0px none rgb(100, 116, 139)",
		"border-radius": "0px",
		gap: "4px",
		"min-width": "auto",
		"max-height": "none",
		"overflow-y": "visible",
		bottom: "auto",
		top: "auto",
		"z-index": "auto",
	},
	"tag item": {
		display: "flex",
		position: "static",
		opacity: "1",
		color: "rgb(51, 65, 85)",
		"background-color": "rgba(0, 0, 0, 0)",
		"font-size": "12px",
		"font-weight": "500",
		padding: "5px 10px",
		margin: "0px",
		border: "0px none rgb(51, 65, 85)",
		"border-radius": "6px",
		gap: "10px",
		"min-width": "auto",
		"max-height": "none",
		"overflow-y": "visible",
		bottom: "auto",
		top: "auto",
		"z-index": "auto",
	},
	"tag search": {
		display: "inline-block",
		position: "static",
		opacity: "1",
		color: "rgb(15, 23, 42)",
		"background-color": "rgb(248, 250, 252)",
		"font-size": "11px",
		"font-weight": "400",
		padding: "4px 20px 4px 24px",
		margin: "0px",
		border: "1px solid rgb(237, 242, 247)",
		"border-radius": "6px",
		gap: "normal",
		"min-width": "0px",
		"max-height": "none",
		"overflow-y": "clip",
		bottom: "auto",
		top: "auto",
		"z-index": "auto",
	},
	"rail footer": {
		display: "flex",
		position: "static",
		opacity: "1",
		color: "rgb(15, 23, 42)",
		"background-color": "rgb(248, 250, 252)",
		"font-size": "12px",
		"font-weight": "400",
		padding: "8px 10px 10px",
		margin: "0px",
		border: "0px none rgb(15, 23, 42)",
		"border-radius": "0px",
		gap: "4px",
		"min-width": "auto",
		"max-height": "none",
		"overflow-y": "visible",
		bottom: "auto",
		top: "auto",
		"z-index": "auto",
	},
	"footer icon": {
		display: "flex",
		position: "relative",
		opacity: "1",
		color: "rgb(100, 116, 139)",
		"background-color": "rgba(0, 0, 0, 0)",
		"font-size": "13.3333px",
		"font-weight": "400",
		padding: "1px 6px",
		margin: "0px",
		border: "0px none rgb(100, 116, 139)",
		"border-radius": "6px",
		gap: "normal",
		"min-width": "auto",
		"max-height": "none",
		"overflow-y": "visible",
		bottom: "0px",
		top: "0px",
		"z-index": "auto",
	},
	"footer stats": {
		display: "block",
		position: "static",
		opacity: "1",
		color: "rgb(100, 116, 139)",
		"background-color": "rgba(0, 0, 0, 0)",
		"font-size": "11px",
		"font-weight": "400",
		padding: "0px",
		margin: "0px 0px 0px 27px",
		border: "0px none rgb(100, 116, 139)",
		"border-radius": "0px",
		gap: "normal",
		"min-width": "auto",
		"max-height": "none",
		"overflow-y": "visible",
		bottom: "auto",
		top: "auto",
		"z-index": "auto",
	},
	"search bar": {
		display: "flex",
		position: "relative",
		opacity: "1",
		color: "rgb(15, 23, 42)",
		"background-color": "rgb(248, 250, 252)",
		"font-size": "12px",
		"font-weight": "400",
		padding: "0px 4px 0px 32px",
		margin: "0px",
		border: "1px solid rgb(226, 232, 240)",
		"border-radius": "10px",
		gap: "6px",
		"min-width": "auto",
		"max-height": "none",
		"overflow-y": "visible",
		bottom: "0px",
		top: "0px",
		"z-index": "auto",
	},
	"search kbd": {
		display: "block",
		position: "static",
		opacity: "1",
		color: "rgb(100, 116, 139)",
		"background-color": "rgb(241, 245, 249)",
		"font-size": "10px",
		"font-weight": "400",
		padding: "1px 4px",
		margin: "0px",
		border: "1px solid rgb(237, 242, 247)",
		"border-radius": "4px",
		gap: "normal",
		"min-width": "auto",
		"max-height": "none",
		"overflow-y": "visible",
		bottom: "auto",
		top: "auto",
		"z-index": "auto",
	},
	"date toggle": {
		display: "flex",
		position: "relative",
		opacity: "1",
		color: "rgb(100, 116, 139)",
		"background-color": "rgba(0, 0, 0, 0)",
		"font-size": "13.3333px",
		"font-weight": "400",
		padding: "1px 6px",
		margin: "0px",
		border: "0px none rgb(100, 116, 139)",
		"border-radius": "6px",
		gap: "normal",
		"min-width": "auto",
		"max-height": "none",
		"overflow-y": "visible",
		bottom: "0px",
		top: "0px",
		"z-index": "auto",
	},
	"live section": {
		display: "flex",
		position: "static",
		opacity: "1",
		color: "rgb(15, 23, 42)",
		"background-color": "rgb(248, 250, 252)",
		"font-size": "12px",
		"font-weight": "400",
		padding: "0px 0px 6px",
		margin: "4px 16px 24px",
		border: "0px none rgb(15, 23, 42)",
		"border-radius": "10px",
		gap: "normal",
		"min-width": "auto",
		"max-height": "none",
		"overflow-y": "visible",
		bottom: "auto",
		top: "auto",
		"z-index": "auto",
	},
	"live header": {
		display: "flex",
		position: "sticky",
		opacity: "1",
		color: "rgb(15, 23, 42)",
		"background-color": "rgb(248, 250, 252)",
		"font-size": "12px",
		"font-weight": "400",
		padding: "8px 12px 8px 8px",
		margin: "0px",
		border: "0px none rgb(15, 23, 42)",
		"border-radius": "10px",
		gap: "12px",
		"min-width": "auto",
		"max-height": "none",
		"overflow-y": "visible",
		bottom: "auto",
		top: "56px",
		"z-index": "15",
	},
	"live save": {
		display: "flex",
		position: "relative",
		opacity: "1",
		color: "rgb(255, 255, 255)",
		"background-color": "rgb(3, 105, 161)",
		"font-size": "12px",
		"font-weight": "500",
		padding: "5px 10px",
		margin: "0px",
		border: "0px none rgb(255, 255, 255)",
		"border-radius": "6px",
		gap: "6px",
		"min-width": "auto",
		"max-height": "none",
		"overflow-y": "visible",
		bottom: "0px",
		top: "0px",
		"z-index": "auto",
	},
	"live sleep": {
		display: "flex",
		position: "relative",
		opacity: "1",
		color: "rgb(51, 65, 85)",
		"background-color": "rgba(0, 0, 0, 0)",
		"font-size": "12px",
		"font-weight": "500",
		padding: "5px 10px",
		margin: "0px 0px 0px 6px",
		border: "0px none rgb(51, 65, 85)",
		"border-radius": "6px",
		gap: "6px",
		"min-width": "auto",
		"max-height": "none",
		"overflow-y": "visible",
		bottom: "0px",
		top: "0px",
		"z-index": "auto",
	},
	"live row": {
		display: "flex",
		position: "static",
		opacity: "1",
		color: "rgb(15, 23, 42)",
		"background-color": "rgba(0, 0, 0, 0)",
		"font-size": "12px",
		"font-weight": "400",
		padding: "3px 12px 3px 8px",
		margin: "0px 6px",
		border: "0px none rgb(15, 23, 42)",
		"border-radius": "6px",
		gap: "8px",
		"min-width": "auto",
		"max-height": "none",
		"overflow-y": "visible",
		bottom: "auto",
		top: "auto",
		"z-index": "auto",
	},
	"live row title": {
		display: "block",
		position: "static",
		opacity: "1",
		color: "rgb(15, 23, 42)",
		"background-color": "rgba(0, 0, 0, 0)",
		"font-size": "13px",
		"font-weight": "400",
		padding: "0px",
		margin: "0px",
		border: "0px none rgb(15, 23, 42)",
		"border-radius": "0px",
		gap: "normal",
		"min-width": "0px",
		"max-height": "none",
		"overflow-y": "hidden",
		bottom: "auto",
		top: "auto",
		"z-index": "auto",
	},
	"live row action": {
		display: "flex",
		position: "relative",
		opacity: "0",
		color: "rgb(100, 116, 139)",
		"background-color": "rgba(0, 0, 0, 0)",
		"font-size": "13.3333px",
		"font-weight": "400",
		padding: "1px 6px",
		margin: "0px",
		border: "0px none rgb(100, 116, 139)",
		"border-radius": "4px",
		gap: "normal",
		"min-width": "auto",
		"max-height": "none",
		"overflow-y": "visible",
		bottom: "0px",
		top: "0px",
		"z-index": "auto",
	},
	"live row checkbox": {
		display: "flex",
		position: "static",
		opacity: "0",
		color: "rgb(15, 23, 42)",
		"background-color": "rgba(0, 0, 0, 0)",
		"font-size": "12px",
		"font-weight": "400",
		padding: "0px",
		margin: "0px",
		border: "0px none rgb(15, 23, 42)",
		"border-radius": "0px",
		gap: "normal",
		"min-width": "auto",
		"max-height": "none",
		"overflow-y": "visible",
		bottom: "auto",
		top: "auto",
		"z-index": "auto",
	},
	feed: {
		display: "flex",
		position: "static",
		opacity: "1",
		color: "rgb(15, 23, 42)",
		"background-color": "rgba(0, 0, 0, 0)",
		"font-size": "12px",
		"font-weight": "400",
		padding: "0px 0px 0px 13px",
		margin: "0px",
		border: "0px none rgb(15, 23, 42)",
		"border-radius": "0px",
		gap: "normal",
		"min-width": "auto",
		"max-height": "none",
		"overflow-y": "visible",
		bottom: "auto",
		top: "auto",
		"z-index": "auto",
	},
	"group header": {
		display: "flex",
		position: "static",
		opacity: "1",
		color: "rgb(51, 65, 85)",
		"background-color": "rgba(0, 0, 0, 0)",
		"font-size": "11px",
		"font-weight": "700",
		padding: "10px 24px 6px 3px",
		margin: "0px",
		border: "0px none rgb(51, 65, 85)",
		"border-radius": "0px",
		gap: "8px",
		"min-width": "0px",
		"max-height": "none",
		"overflow-y": "visible",
		bottom: "auto",
		top: "auto",
		"z-index": "auto",
	},
	"group count": {
		display: "block",
		position: "static",
		opacity: "1",
		color: "rgb(100, 116, 139)",
		"background-color": "rgba(0, 0, 0, 0)",
		"font-size": "11px",
		"font-weight": "500",
		padding: "0px",
		margin: "0px",
		border: "0px none rgb(100, 116, 139)",
		"border-radius": "0px",
		gap: "normal",
		"min-width": "auto",
		"max-height": "none",
		"overflow-y": "visible",
		bottom: "auto",
		top: "auto",
		"z-index": "auto",
	},
	"hovered live row": {
		display: "flex",
		position: "static",
		opacity: "1",
		color: "rgb(15, 23, 42)",
		"background-color": "rgb(241, 245, 249)",
		"font-size": "12px",
		"font-weight": "400",
		padding: "3px 12px 3px 8px",
		margin: "0px 6px",
		border: "0px none rgb(15, 23, 42)",
		"border-radius": "6px",
		gap: "8px",
		"min-width": "auto",
		"max-height": "none",
		"overflow-y": "visible",
		bottom: "auto",
		top: "auto",
		"z-index": "auto",
	},
	"hovered live row action": {
		display: "flex",
		position: "relative",
		opacity: "1",
		color: "rgb(100, 116, 139)",
		"background-color": "rgba(0, 0, 0, 0)",
		"font-size": "13.3333px",
		"font-weight": "400",
		padding: "1px 6px",
		margin: "0px",
		border: "0px none rgb(100, 116, 139)",
		"border-radius": "4px",
		gap: "normal",
		"min-width": "auto",
		"max-height": "none",
		"overflow-y": "visible",
		bottom: "0px",
		top: "0px",
		"z-index": "auto",
	},
	"hovered live row checkbox": {
		display: "flex",
		position: "static",
		opacity: "1",
		color: "rgb(15, 23, 42)",
		"background-color": "rgba(0, 0, 0, 0)",
		"font-size": "12px",
		"font-weight": "400",
		padding: "0px",
		margin: "0px",
		border: "0px none rgb(15, 23, 42)",
		"border-radius": "0px",
		gap: "normal",
		"min-width": "auto",
		"max-height": "none",
		"overflow-y": "visible",
		bottom: "auto",
		top: "auto",
		"z-index": "auto",
	},
	"hovered live row title": {
		display: "block",
		position: "static",
		opacity: "1",
		color: "rgb(3, 105, 161)",
		"background-color": "rgba(0, 0, 0, 0)",
		"font-size": "13px",
		"font-weight": "400",
		padding: "0px",
		margin: "0px",
		border: "0px none rgb(3, 105, 161)",
		"border-radius": "0px",
		gap: "normal",
		"min-width": "0px",
		"max-height": "none",
		"overflow-y": "hidden",
		bottom: "auto",
		top: "auto",
		"z-index": "auto",
	},
	"date popover": {
		display: "flex",
		position: "absolute",
		opacity: "1",
		color: "rgb(15, 23, 42)",
		"background-color": "rgb(255, 255, 255)",
		"font-size": "12px",
		"font-weight": "400",
		padding: "4px",
		margin: "0px",
		border: "1px solid rgb(226, 232, 240)",
		"border-radius": "10px",
		gap: "normal",
		"min-width": "0px",
		"max-height": "none",
		"overflow-y": "visible",
		bottom: "-227px",
		top: "36px",
		"z-index": "100",
	},
	"date preset": {
		display: "block",
		position: "static",
		opacity: "1",
		color: "rgb(3, 105, 161)",
		"background-color": "rgba(0, 0, 0, 0)",
		"font-size": "12px",
		"font-weight": "600",
		padding: "6px 10px",
		margin: "0px",
		border: "0px none rgb(3, 105, 161)",
		"border-radius": "6px",
		gap: "normal",
		"min-width": "auto",
		"max-height": "none",
		"overflow-y": "visible",
		bottom: "auto",
		top: "auto",
		"z-index": "auto",
	},
	"date preset active": {
		display: "block",
		position: "static",
		opacity: "1",
		color: "rgb(3, 105, 161)",
		"background-color": "rgba(0, 0, 0, 0)",
		"font-size": "12px",
		"font-weight": "600",
		padding: "6px 10px",
		margin: "0px",
		border: "0px none rgb(3, 105, 161)",
		"border-radius": "6px",
		gap: "normal",
		"min-width": "auto",
		"max-height": "none",
		"overflow-y": "visible",
		bottom: "auto",
		top: "auto",
		"z-index": "auto",
	},
	"date input": {
		display: "block",
		position: "static",
		opacity: "1",
		color: "rgb(15, 23, 42)",
		"background-color": "rgb(248, 250, 252)",
		"font-size": "11px",
		"font-weight": "400",
		padding: "3px 4px",
		margin: "0px",
		border: "1px solid rgb(226, 232, 240)",
		"border-radius": "4px",
		gap: "normal",
		"min-width": "auto",
		"max-height": "none",
		"overflow-y": "clip",
		bottom: "auto",
		top: "auto",
		"z-index": "auto",
	},
	"batch bar": {
		display: "flex",
		position: "fixed",
		opacity: "1",
		color: "rgb(15, 23, 42)",
		"background-color": "rgba(255, 255, 255, 0.88)",
		"font-size": "12px",
		"font-weight": "400",
		padding: "8px 16px 8px 20px",
		margin: "0px",
		border: "1px solid rgb(226, 232, 240)",
		"border-radius": "9999px",
		gap: "16px",
		"min-width": "0px",
		"max-height": "none",
		"overflow-y": "visible",
		bottom: "28px",
		top: "646px",
		"z-index": "100",
	},
	"batch badge": {
		display: "flex",
		position: "static",
		opacity: "1",
		color: "rgb(15, 23, 42)",
		"background-color": "rgba(0, 0, 0, 0)",
		"font-size": "13px",
		"font-weight": "600",
		padding: "0px",
		margin: "0px",
		border: "0px none rgb(15, 23, 42)",
		"border-radius": "0px",
		gap: "8px",
		"min-width": "auto",
		"max-height": "none",
		"overflow-y": "visible",
		bottom: "auto",
		top: "auto",
		"z-index": "auto",
	},
	"batch button": {
		display: "inline-flex",
		position: "static",
		opacity: "1",
		color: "rgb(15, 23, 42)",
		"background-color": "rgb(241, 245, 249)",
		"font-size": "12px",
		"font-weight": "500",
		padding: "6px 12px",
		margin: "0px",
		border: "1px solid rgb(237, 242, 247)",
		"border-radius": "9999px",
		gap: "6px",
		"min-width": "0px",
		"max-height": "none",
		"overflow-y": "visible",
		bottom: "auto",
		top: "auto",
		"z-index": "auto",
	},
	"batch close": {
		display: "flex",
		position: "relative",
		opacity: "1",
		color: "rgb(100, 116, 139)",
		"background-color": "rgba(0, 0, 0, 0)",
		"font-size": "13.3333px",
		"font-weight": "400",
		padding: "1px 6px",
		margin: "0px",
		border: "1px solid rgba(0, 0, 0, 0)",
		"border-radius": "50%",
		gap: "normal",
		"min-width": "auto",
		"max-height": "none",
		"overflow-y": "visible",
		bottom: "0px",
		top: "0px",
		"z-index": "auto",
	},
	"live list while selecting": {
		display: "flex",
		position: "static",
		opacity: "1",
		color: "rgb(15, 23, 42)",
		"background-color": "rgba(0, 0, 0, 0)",
		"font-size": "12px",
		"font-weight": "400",
		padding: "0px",
		margin: "0px",
		border: "0px none rgb(15, 23, 42)",
		"border-radius": "0px",
		gap: "normal",
		"min-width": "auto",
		"max-height": "none",
		"overflow-y": "visible",
		bottom: "auto",
		top: "auto",
		"z-index": "auto",
	},
	"move menu": {
		display: "flex",
		position: "absolute",
		opacity: "1",
		color: "rgb(15, 23, 42)",
		"background-color": "rgb(241, 245, 249)",
		"font-size": "12px",
		"font-weight": "400",
		padding: "4px",
		margin: "0px",
		border: "1px solid rgb(226, 232, 240)",
		"border-radius": "10px",
		gap: "2px",
		"min-width": "200px",
		"max-height": "260px",
		"overflow-y": "auto",
		bottom: "36px",
		top: "-87px",
		"z-index": "101",
	},
	"move menu item": {
		display: "flex",
		position: "static",
		opacity: "1",
		color: "rgb(15, 23, 42)",
		"background-color": "rgba(0, 0, 0, 0)",
		"font-size": "12px",
		"font-weight": "400",
		padding: "7px 10px",
		margin: "0px",
		border: "0px none rgb(15, 23, 42)",
		"border-radius": "6px",
		gap: "8px",
		"min-width": "auto",
		"max-height": "none",
		"overflow-y": "visible",
		bottom: "auto",
		top: "auto",
		"z-index": "auto",
	},
	"move menu divider": {
		display: "block",
		position: "static",
		opacity: "1",
		color: "rgb(15, 23, 42)",
		"background-color": "rgb(237, 242, 247)",
		"font-size": "12px",
		"font-weight": "400",
		padding: "0px",
		margin: "4px 0px",
		border: "0px none rgb(15, 23, 42)",
		"border-radius": "0px",
		gap: "normal",
		"min-width": "auto",
		"max-height": "none",
		"overflow-y": "visible",
		bottom: "auto",
		top: "auto",
		"z-index": "auto",
	},
	"move session count": {
		display: "block",
		position: "static",
		opacity: "1",
		color: "rgb(100, 116, 139)",
		"background-color": "rgba(0, 0, 0, 0)",
		"font-size": "11px",
		"font-weight": "400",
		padding: "0px",
		margin: "0px",
		border: "0px none rgb(100, 116, 139)",
		"border-radius": "0px",
		gap: "normal",
		"min-width": "auto",
		"max-height": "none",
		"overflow-y": "visible",
		bottom: "auto",
		top: "auto",
		"z-index": "auto",
	},
	"copy menu": {
		display: "flex",
		position: "absolute",
		opacity: "1",
		color: "rgb(15, 23, 42)",
		"background-color": "rgb(241, 245, 249)",
		"font-size": "12px",
		"font-weight": "400",
		padding: "4px",
		margin: "0px",
		border: "1px solid rgb(226, 232, 240)",
		"border-radius": "10px",
		gap: "2px",
		"min-width": "200px",
		"max-height": "260px",
		"overflow-y": "auto",
		bottom: "36px",
		top: "-136px",
		"z-index": "101",
	},
	toast: {
		display: "flex",
		position: "fixed",
		opacity: "1",
		color: "rgb(248, 250, 252)",
		"background-color": "rgb(15, 23, 42)",
		"font-size": "13px",
		"font-weight": "500",
		padding: "8px 10px 8px 14px",
		margin: "0px",
		border: "0px none rgb(248, 250, 252)",
		"border-radius": "10px",
		gap: "8px",
		"min-width": "0px",
		"max-height": "none",
		"overflow-y": "visible",
		bottom: "24px",
		// Roadmap F4 dropped the "⚡" from this toast: without the emoji glyph
		// its line box, and so the toast, is 5px shorter
		top: "664px",
		"z-index": "999",
	},
	"toast check": {
		display: "block",
		position: "static",
		opacity: "1",
		color: "rgb(16, 185, 129)",
		"background-color": "rgba(0, 0, 0, 0)",
		"font-size": "13px",
		"font-weight": "500",
		padding: "0px",
		margin: "0px",
		border: "0px none rgb(16, 185, 129)",
		"border-radius": "0px",
		gap: "normal",
		"min-width": "auto",
		"max-height": "none",
		"overflow-y": "hidden",
		bottom: "auto",
		top: "auto",
		"z-index": "auto",
	},
};
