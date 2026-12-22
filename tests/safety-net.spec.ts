import type { BrowserContext, Locator, Page, Worker } from "@playwright/test";
import type { Session, Settings, TabItem } from "../src/types/session";
import { expect, openSessionMenu, test, useClassicPalette } from "./fixtures";
import { readStoredSessions, seedSessions } from "./perf/harness";

/**
 * Safety net for the component refactor (docs/plans/2026-12-06-component-
 * refactor.md §8 R0): behaviour the refactor must keep, plus the R0 fixes
 * D1 (drag reorder), D3 (Esc commits an inline edit), V2 (an Options change
 * saved a session) and V3 (the sleep alarm ignored a new time).
 */

const DAILY_SLEEP_ALARM = "tabist_daily_sleep_alarm";
const TEST_ORIGIN = "https://tabist.test";

function tab(id: string, extra: Partial<TabItem> = {}): TabItem {
	return {
		id,
		url: `${TEST_ORIGIN}/${id}`,
		title: `Tab ${id}`,
		...extra,
	};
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
	await page.goto(`chrome-extension://${extensionId}/src/timeline/index.html`);
	await seedSessions(page, sessions);
	await page.reload();
	await expect(page.locator(".session-card")).toHaveCount(sessions.length);
	return page;
}

async function storedTabIds(page: Page, sessionId: string) {
	const stored = await readStoredSessions(page);
	return stored.find((s) => s.id === sessionId)?.tabs.map((t) => t.id);
}

async function serviceWorker(context: BrowserContext): Promise<Worker> {
	return (
		context.serviceWorkers()[0] ?? (await context.waitForEvent("serviceworker"))
	);
}

/** The daily sleep alarm's next run as local "HH:MM", or null without one. */
async function sleepAlarmTime(sw: Worker): Promise<string | null> {
	return sw.evaluate(async (name) => {
		const alarm = await chrome.alarms.get(name);
		if (!alarm) return null;
		const d = new Date(alarm.scheduledTime);
		const pad = (n: number) => String(n).padStart(2, "0");
		return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
	}, DAILY_SLEEP_ALARM);
}

/**
 * Drags `source` onto `target` with DragEvents sharing one DataTransfer,
 * dropping on the upper or lower quarter of the target. Native drags in
 * headless Chromium start unreliably; these run the same handlers and bubble
 * the same way.
 */
async function dragRow(
	source: Locator,
	target: Locator,
	where: "before" | "after",
) {
	const targetHandle = await target.elementHandle();
	await source.evaluate(
		(src, { tgt, where }) => {
			if (!tgt) throw new Error("drop target not found");
			const dataTransfer = new DataTransfer();
			const rect = tgt.getBoundingClientRect();
			const clientX = rect.left + 60;
			const clientY =
				where === "before"
					? rect.top + rect.height / 4
					: rect.bottom - rect.height / 4;
			const fire = (el: Element, type: string) =>
				el.dispatchEvent(
					new DragEvent(type, {
						bubbles: true,
						cancelable: true,
						dataTransfer,
						clientX,
						clientY,
					}),
				);
			fire(src, "dragstart");
			fire(tgt, "dragenter");
			fire(tgt, "dragover");
			fire(tgt, "drop");
			fire(src, "dragend");
		},
		{ tgt: targetHandle, where },
	);
}

/** Lets in-flight writes and messages settle before a negative assertion. */
async function settle(page: Page, ms = 750) {
	await page.waitForTimeout(ms);
}

test.describe("Safety net: session card", () => {
	test("D1: dragging a row up within a session moves it before the target", async ({
		context,
		extensionId,
	}) => {
		const page = await openTimeline(context, extensionId, [
			session("s1", [tab("a"), tab("b"), tab("c"), tab("d")]),
		]);
		const rows = page.locator(".session-card .tab-item");
		await expect(rows).toHaveCount(4);

		await dragRow(rows.nth(3), rows.nth(0), "before");

		await expect
			.poll(() => storedTabIds(page, "s1"))
			.toEqual(["d", "a", "b", "c"]);
		await settle(page);
		expect(await storedTabIds(page, "s1")).toEqual(["d", "a", "b", "c"]);
		await expect(rows.locator(".tab-title")).toHaveText([
			"Tab d",
			"Tab a",
			"Tab b",
			"Tab c",
		]);
	});

	test("D1: dragging a row down within a session moves it after the target", async ({
		context,
		extensionId,
	}) => {
		const page = await openTimeline(context, extensionId, [
			session("s1", [tab("a"), tab("b"), tab("c"), tab("d")]),
		]);
		const rows = page.locator(".session-card .tab-item");
		await expect(rows).toHaveCount(4);

		await dragRow(rows.nth(0), rows.nth(1), "after");

		await expect
			.poll(() => storedTabIds(page, "s1"))
			.toEqual(["b", "a", "c", "d"]);
		await settle(page);
		expect(await storedTabIds(page, "s1")).toEqual(["b", "a", "c", "d"]);
	});

	test("D1: dragging a row onto a row of another session inserts it there", async ({
		context,
		extensionId,
	}) => {
		const page = await openTimeline(context, extensionId, [
			session("s1", [tab("a"), tab("b")], { createdAt: Date.now() - 1000 }),
			session("s2", [tab("c"), tab("d")], { createdAt: Date.now() - 2000 }),
		]);
		const source = page.locator(".session-card").nth(0).locator(".tab-item");
		const target = page.locator(".session-card").nth(1).locator(".tab-item");

		await dragRow(source.nth(0), target.nth(1), "before");

		await expect.poll(() => storedTabIds(page, "s2")).toEqual(["c", "a", "d"]);
		await settle(page);
		expect(await storedTabIds(page, "s2")).toEqual(["c", "a", "d"]);
		expect(await storedTabIds(page, "s1")).toEqual(["b"]);
	});

	test("D1: dropping on a session's list outside the rows appends to it", async ({
		context,
		extensionId,
	}) => {
		const page = await openTimeline(context, extensionId, [
			session("s1", [tab("a"), tab("b")], { createdAt: Date.now() - 1000 }),
			session("s2", [tab("c"), tab("d")], { createdAt: Date.now() - 2000 }),
		]);
		const source = page.locator(".session-card").nth(0).locator(".tab-item");
		const list = page.locator(".session-card").nth(1).locator(".tabs-list");

		await dragRow(source.nth(0), list, "after");

		await expect.poll(() => storedTabIds(page, "s2")).toEqual(["c", "d", "a"]);
		expect(await storedTabIds(page, "s1")).toEqual(["b"]);
	});

	test("D3: Esc in the title input discards the edit", async ({
		context,
		extensionId,
	}) => {
		const page = await openTimeline(context, extensionId, [
			session("s1", [tab("a")], { title: "Original title" }),
		]);
		const card = page.locator(".session-card").first();

		await card.locator(".session-title").dblclick();
		const input = card.locator(".title-input");
		await expect(input).toBeFocused();
		await input.fill("Edited but cancelled");
		await input.press("Escape");

		await expect(input).toHaveCount(0);
		await settle(page);
		await expect(card.locator(".session-title")).toHaveText("Original title");
		const [stored] = await readStoredSessions(page);
		expect(stored.title).toBe("Original title");
	});

	test("D3: Enter in the title input still commits the edit", async ({
		context,
		extensionId,
	}) => {
		const page = await openTimeline(context, extensionId, [
			session("s1", [tab("a")], { title: "Original title" }),
		]);
		const card = page.locator(".session-card").first();

		await card.locator(".session-title").dblclick();
		const input = card.locator(".title-input");
		await input.fill("Renamed");
		await input.press("Enter");

		await expect(card.locator(".session-title")).toHaveText("Renamed");
		await expect
			.poll(async () => (await readStoredSessions(page))[0]?.title)
			.toBe("Renamed");
	});

	test("D3: Esc in the tag input discards the tag", async ({
		context,
		extensionId,
	}) => {
		const page = await openTimeline(context, extensionId, [
			session("s1", [tab("a")], { tags: ["kept"] }),
		]);
		const card = page.locator(".session-card").first();

		await openSessionMenu(card);
		await card.locator(".btn-add-tag").click();
		const input = card.locator(".tag-input");
		await expect(input).toBeFocused();
		await input.fill("draft");
		await input.press("Escape");

		await expect(input).toHaveCount(0);
		await settle(page);
		await expect(card.locator(".tag-pill")).toHaveText(["#kept"]);
		const [stored] = await readStoredSessions(page);
		expect(stored.tags).toEqual(["kept"]);
	});

	test("more menu: Arrow keys, Home, End and Esc move focus", async ({
		context,
		extensionId,
	}) => {
		const page = await openTimeline(context, extensionId, [
			session("s1", [tab("a")]),
		]);
		const card = page.locator(".session-card").first();
		await openSessionMenu(card);

		const menu = card.locator(".more-menu");
		const items = menu.locator('[role="menuitem"]');
		const count = await items.count();
		expect(count).toBeGreaterThan(3);

		// Opened by the mouse, the menu itself has focus (no item looks
		// picked); ArrowDown reaches the first item
		await expect(menu).toBeFocused();
		await page.keyboard.press("ArrowDown");
		await expect(items.first()).toBeFocused();
		await page.keyboard.press("ArrowDown");
		await expect(items.nth(1)).toBeFocused();
		await page.keyboard.press("ArrowUp");
		await expect(items.first()).toBeFocused();
		// Wraps around both ways
		await page.keyboard.press("ArrowUp");
		await expect(items.last()).toBeFocused();
		await page.keyboard.press("ArrowDown");
		await expect(items.first()).toBeFocused();
		await page.keyboard.press("End");
		await expect(items.last()).toBeFocused();
		await page.keyboard.press("Home");
		await expect(items.first()).toBeFocused();

		// Esc closes the menu and returns focus to its button
		await page.keyboard.press("Escape");
		await expect(menu).toHaveCount(0);
		await expect(card.locator(".btn-more")).toBeFocused();
	});

	test("row Enter opens in the background; Shift+Enter opens and switches", async ({
		context,
		extensionId,
	}) => {
		await context.route(`${TEST_ORIGIN}/**`, (route) =>
			route.fulfill({
				contentType: "text/html",
				body: "<title>Test page</title>",
			}),
		);
		const page = await openTimeline(context, extensionId, [
			session("s1", [tab("enter"), tab("shift-enter")]),
		]);
		const rows = page.locator(".session-card .tab-item");

		const openedTab = (url: string) =>
			page.evaluate(async (u) => {
				const tabs = await chrome.tabs.query({});
				const t = tabs.find((x) => (x.pendingUrl ?? x.url) === u);
				return t ? { active: t.active } : null;
			}, url);

		await rows.nth(0).locator(".tab-title").focus();
		await page.keyboard.press("Enter");
		await expect
			.poll(() => openedTab(`${TEST_ORIGIN}/enter`))
			.toEqual({ active: false });
		await expect(rows.nth(0)).toHaveClass(/is-opened/);

		await rows.nth(1).locator(".tab-title").focus();
		await page.keyboard.press("Shift+Enter");
		await expect
			.poll(() => openedTab(`${TEST_ORIGIN}/shift-enter`))
			.toEqual({ active: true });
	});

	test("shift-click selects a range of rows", async ({
		context,
		extensionId,
	}) => {
		const page = await openTimeline(context, extensionId, [
			session("s1", [tab("a"), tab("b"), tab("c"), tab("d"), tab("e")]),
		]);
		const rows = page.locator(".session-card .tab-item");

		await rows.nth(1).locator(".tab-checkbox").click();
		await expect(rows.nth(1)).toHaveClass(/is-selected/);

		// Shift-click on the row body extends the selection from the last one
		await rows.nth(3).click({ modifiers: ["Shift"] });
		await expect(
			page.locator(".session-card .tab-item.is-selected"),
		).toHaveCount(3);
		for (const i of [1, 2, 3]) {
			await expect(rows.nth(i)).toHaveClass(/is-selected/);
		}
		await expect(page.locator(".batch-count-badge")).toContainText("3");

		// Shift-click on a checkbox extends it too
		await rows
			.nth(4)
			.locator(".tab-checkbox")
			.click({ modifiers: ["Shift"] });
		await expect(
			page.locator(".session-card .tab-item.is-selected"),
		).toHaveCount(4);
		await expect(rows.nth(0)).not.toHaveClass(/is-selected/);

		// Esc clears the selection
		await page.keyboard.press("Escape");
		await expect(
			page.locator(".session-card .tab-item.is-selected"),
		).toHaveCount(0);
	});

	test("D2: a tab id shared by two sessions is selected in one only", async ({
		context,
		extensionId,
	}) => {
		// Selection is keyed by (session, tab id) pair (fixed in roadmap F1)
		const page = await openTimeline(context, extensionId, [
			session("s1", [tab("shared"), tab("a")], {
				createdAt: Date.now() - 1000,
			}),
			session("s2", [tab("shared"), tab("b")], {
				createdAt: Date.now() - 2000,
			}),
		]);
		const first = page.locator(".session-card").nth(0).locator(".tab-item");
		const second = page.locator(".session-card").nth(1).locator(".tab-item");

		await first.nth(0).locator(".tab-checkbox").click();
		await expect(first.nth(0)).toHaveClass(/is-selected/);
		await expect(page.locator(".batch-count-badge")).toContainText("1");
		await expect(second.nth(0)).not.toHaveClass(/is-selected/, {
			timeout: 1000,
		});

		// Each copy toggles on its own
		await second.nth(0).locator(".tab-checkbox").click();
		await expect(second.nth(0)).toHaveClass(/is-selected/);
		await expect(page.locator(".batch-count-badge")).toContainText("2");
		await first.nth(0).locator(".tab-checkbox").click();
		await expect(first.nth(0)).not.toHaveClass(/is-selected/);
		await expect(second.nth(0)).toHaveClass(/is-selected/);
		await expect(page.locator(".batch-count-badge")).toContainText("1");
	});
});

test.describe("Safety net: settings and the service worker", () => {
	test("V2: changing an Options setting saves no session", async ({
		context,
		extensionId,
	}) => {
		// A web tab the old save_window message would have archived
		await context.route(`${TEST_ORIGIN}/**`, (route) =>
			route.fulfill({ contentType: "text/html", body: "<title>Web</title>" }),
		);
		const web = await context.newPage();
		await web.goto(`${TEST_ORIGIN}/web`);

		const options = await context.newPage();
		await options.goto(
			`chrome-extension://${extensionId}/src/options/index.html`,
		);
		await expect(options.locator(".brand-name svg")).toHaveAccessibleName(
			"Tabist",
		);

		const timeInput = options.locator("#sleep-time-input");
		await timeInput.fill("05:45");
		await timeInput.dispatchEvent("change");
		// Another setting, saved through the same handler
		await options
			.getByText("Include and close pinned tabs", { exact: true })
			.click();

		await expect
			.poll(() =>
				options.evaluate(async () => {
					const { tabist_settings } =
						await chrome.storage.local.get("tabist_settings");
					const settings = tabist_settings as Partial<Settings> | undefined;
					return [settings?.scheduledSleepTime, settings?.includePinnedTabs];
				}),
			)
			.toEqual(["05:45", true]);
		await settle(options, 1500);
		expect(await readStoredSessions(options)).toEqual([]);
	});

	test("V3: changing the sleep time reschedules the daily alarm", async ({
		context,
		extensionId,
	}) => {
		const sw = await serviceWorker(context);
		const options = await context.newPage();
		await options.goto(
			`chrome-extension://${extensionId}/src/options/index.html`,
		);
		await expect(options.locator("#sleep-time-input")).toBeVisible();

		// The default 03:00 alarm from onInstalled
		await expect.poll(() => sleepAlarmTime(sw)).toBe("03:00");

		// Two hours from now, so the alarm never fires during the test
		const d = new Date(Date.now() + 2 * 60 * 60 * 1000);
		const pad = (n: number) => String(n).padStart(2, "0");
		const target = `${pad(d.getHours())}:${pad(d.getMinutes())}`;

		const timeInput = options.locator("#sleep-time-input");
		await timeInput.fill(target);
		await timeInput.dispatchEvent("change");
		await expect.poll(() => sleepAlarmTime(sw)).toBe(target);

		// Turning the routine off clears the alarm; on again restores it
		await options.getByText("Enable nightly sleep").click();
		await expect.poll(() => sleepAlarmTime(sw)).toBeNull();
		await options.getByText("Enable nightly sleep").click();
		await expect.poll(() => sleepAlarmTime(sw)).toBe(target);
	});
});

/**
 * Computed styles of the rules App.vue once shared globally between the
 * saved cards and the live window rows (plan §6, I6; now each component's
 * scoped copy), on a saved card and on the live window rows. A moved rule
 * that loses or gains specificity changes one of these values.
 */
const PROBE_PROPS = [
	"display",
	"position",
	"box-sizing",
	"width",
	"height",
	"min-width",
	"padding",
	"margin",
	"border",
	"border-radius",
	"background-color",
	"color",
	"font-size",
	"font-weight",
	"line-height",
	"gap",
	"align-items",
	"justify-content",
	"flex",
	"opacity",
	"cursor",
	"overflow",
	"white-space",
	"text-overflow",
	"transition",
] as const;

// Sizes that depend on text metrics are left out, so the probe holds on
// every platform
const FIT_CONTENT = new Set([".btn-action", ".tab-body", ".link-btn"]);

async function probe(page: Page, selector: string, scope: string) {
	return page.evaluate(
		({ selector, scope, props, fitContent }) => {
			const el = document.querySelector(`${scope} ${selector}`.trim());
			if (!el) return null;
			const cs = getComputedStyle(el);
			const out: Record<string, string> = {};
			for (const p of props) {
				if (fitContent && (p === "width" || p === "height")) continue;
				out[p] = cs.getPropertyValue(p);
			}
			return out;
		},
		{
			selector,
			scope,
			props: [...PROBE_PROPS],
			fitContent: FIT_CONTENT.has(selector),
		},
	);
}

test.describe("Safety net: shared timeline styles (I6)", () => {
	test("computed styles of the shared rules stay put", async ({
		context,
		extensionId,
	}) => {
		const page = await context.newPage();
		await page.emulateMedia({
			colorScheme: "light",
			reducedMotion: "no-preference",
		});
		await page.goto(
			`chrome-extension://${extensionId}/src/timeline/index.html`,
		);
		await seedSessions(page, [
			session("s1", [tab("alpha"), tab("beta", { title: "Other row" })]),
		]);
		await useClassicPalette(page);
		await page.reload();
		await expect(page.locator(".session-card .tab-item")).toHaveCount(2);
		await expect(page.locator(".active-tab-row").first()).toBeVisible();
		// Row actions and favicons are built once the card is near the screen
		await expect(
			page.locator(".session-card .btn-tab-action").first(),
		).toBeAttached();
		await page.mouse.move(0, 0);

		const card = ".session-card";
		const live = ".active-window-section";
		const result: Record<string, unknown> = {};
		for (const sel of [
			".btn-action",
			".btn-action.btn-icon-only",
			".collapse-btn",
			".tab-checkbox-wrapper",
			".tab-leading",
			".tab-favicon",
			".tab-body",
			".btn-tab-action",
		]) {
			result[`card ${sel}`] = await probe(page, sel, card);
		}
		for (const sel of [
			".btn-action",
			".btn-action.btn-icon-only",
			".collapse-btn",
			".tab-checkbox-wrapper",
			".tab-leading",
			".tab-body",
			".btn-tab-action",
		]) {
			result[`live ${sel}`] = await probe(
				page,
				sel,
				`${live} .active-tab-row`,
			).then((r) => r ?? probe(page, sel, live));
		}

		// A row hidden by the search
		await page.locator(".search-input").fill("Other row");
		await expect(page.locator(".tab-item.is-filtered-out")).toHaveCount(1);
		result["card .is-filtered-out"] = await probe(
			page,
			".tab-item.is-filtered-out",
			card,
		);
		await page.locator(".btn-clear-search").click();

		// The nightly empty state links to Settings
		await page
			.locator(".rail-nav .nav-text", { hasText: /^Nightly sleep$/ })
			.click();
		await expect(page.locator(".empty-state .link-btn")).toBeVisible();
		result[".link-btn"] = await probe(page, ".link-btn", ".empty-state");

		expect(result).toEqual(I6_EXPECTED);
	});

	// The live window's copies of `.btn-action:hover` and `.btn-save:hover`
	// have equal specificity, so `.btn-save` wins only by coming later in
	// LiveWindowSection's style block; a reorder fails here
	test("live window header controls keep their rest and hover styles", async ({
		context,
		extensionId,
	}) => {
		const page = await context.newPage();
		await page.emulateMedia({
			colorScheme: "light",
			reducedMotion: "no-preference",
		});
		await page.goto(
			`chrome-extension://${extensionId}/src/timeline/index.html`,
		);
		await useClassicPalette(page);
		await page.reload();
		await expect(page.locator(".active-window-section")).toBeVisible();

		const result: Record<string, unknown> = {};
		for (const sel of [
			".collapse-btn",
			".btn-save",
			".btn-sleep",
			".btn-discard",
		]) {
			const target = page.locator(`.active-window-header ${sel}`);
			await page.mouse.move(0, 0);
			result[`${sel} rest`] = await target.evaluate(hoverProbe);
			await target.hover();
			result[`${sel} hover`] = await target.evaluate(hoverProbe);
		}

		expect(result).toEqual(LIVE_HEADER_EXPECTED);
	});
});

function hoverProbe(el: Element) {
	const cs = getComputedStyle(el);
	const out: Record<string, string> = {};
	for (const p of ["background-color", "color", "padding", "margin", "filter"])
		out[p] = cs.getPropertyValue(p);
	return out;
}

// Recorded on cc72906 (before the I6 rules moved into scoped styles), light
// theme
const LIVE_HEADER_EXPECTED: Record<string, unknown> = {
	".collapse-btn rest": {
		"background-color": "rgba(0, 0, 0, 0)",
		color: "rgb(100, 116, 139)",
		padding: "1px 6px",
		margin: "0px",
		filter: "none",
	},
	".collapse-btn hover": {
		"background-color": "rgb(241, 245, 249)",
		color: "rgb(15, 23, 42)",
		padding: "1px 6px",
		margin: "0px",
		filter: "none",
	},
	".btn-save rest": {
		"background-color": "rgb(3, 105, 161)",
		color: "rgb(255, 255, 255)",
		padding: "5px 10px",
		margin: "0px",
		filter: "none",
	},
	".btn-save hover": {
		"background-color": "rgb(3, 105, 161)",
		color: "rgb(255, 255, 255)",
		padding: "5px 10px",
		margin: "0px",
		filter: "brightness(1.1)",
	},
	".btn-sleep rest": {
		"background-color": "rgba(0, 0, 0, 0)",
		color: "rgb(51, 65, 85)",
		padding: "5px 10px",
		margin: "0px 0px 0px 6px",
		filter: "none",
	},
	".btn-sleep hover": {
		"background-color": "rgb(241, 245, 249)",
		color: "rgb(15, 23, 42)",
		padding: "5px 10px",
		margin: "0px 0px 0px 6px",
		filter: "none",
	},
	".btn-discard rest": {
		"background-color": "rgba(0, 0, 0, 0)",
		color: "rgb(51, 65, 85)",
		padding: "5px 7px",
		margin: "0px",
		filter: "none",
	},
	".btn-discard hover": {
		"background-color": "rgb(241, 245, 249)",
		color: "rgb(15, 23, 42)",
		padding: "5px 7px",
		margin: "0px",
		filter: "none",
	},
};

// Recorded on v0.7.0 + the R0 fixes, light theme
const I6_EXPECTED: Record<string, unknown> = {
	"card .btn-action": {
		display: "flex",
		position: "relative",
		"box-sizing": "border-box",
		"min-width": "auto",
		padding: "4px 8px",
		margin: "0px",
		border: "0px none rgb(3, 105, 161)",
		"border-radius": "6px",
		"background-color": "rgba(0, 0, 0, 0)",
		color: "rgb(3, 105, 161)",
		"font-size": "12px",
		"font-weight": "500",
		"line-height": "normal",
		gap: "5px",
		"align-items": "center",
		"justify-content": "normal",
		flex: "0 1 auto",
		opacity: "1",
		cursor: "pointer",
		overflow: "visible",
		"white-space": "normal",
		"text-overflow": "clip",
		transition: "background 0.12s, color 0.12s",
	},
	"card .btn-action.btn-icon-only": {
		display: "flex",
		position: "relative",
		"box-sizing": "border-box",
		width: "27px",
		height: "23px",
		"min-width": "auto",
		padding: "5px 7px",
		margin: "0px",
		border: "0px none rgb(51, 65, 85)",
		"border-radius": "6px",
		"background-color": "rgba(0, 0, 0, 0)",
		color: "rgb(51, 65, 85)",
		"font-size": "12px",
		"font-weight": "500",
		"line-height": "normal",
		gap: "5px",
		"align-items": "center",
		"justify-content": "normal",
		flex: "0 1 auto",
		opacity: "1",
		cursor: "pointer",
		overflow: "visible",
		"white-space": "normal",
		"text-overflow": "clip",
		transition: "background 0.12s, color 0.12s",
	},
	"card .collapse-btn": {
		display: "flex",
		position: "static",
		"box-sizing": "border-box",
		width: "24px",
		height: "24px",
		"min-width": "auto",
		padding: "1px 6px",
		margin: "0px",
		border: "0px none rgb(100, 116, 139)",
		"border-radius": "4px",
		"background-color": "rgba(0, 0, 0, 0)",
		color: "rgb(100, 116, 139)",
		"font-size": "13.3333px",
		"font-weight": "400",
		"line-height": "normal",
		gap: "normal",
		"align-items": "center",
		"justify-content": "center",
		flex: "0 0 auto",
		opacity: "1",
		cursor: "pointer",
		overflow: "visible",
		"white-space": "normal",
		"text-overflow": "clip",
		transition: "all",
	},
	"card .tab-checkbox-wrapper": {
		display: "flex",
		position: "static",
		"box-sizing": "border-box",
		width: "20px",
		height: "20px",
		"min-width": "auto",
		padding: "0px",
		margin: "0px",
		border: "0px none rgb(15, 23, 42)",
		"border-radius": "0px",
		"background-color": "rgba(0, 0, 0, 0)",
		color: "rgb(15, 23, 42)",
		"font-size": "12px",
		"font-weight": "400",
		"line-height": "normal",
		gap: "normal",
		"align-items": "center",
		"justify-content": "center",
		flex: "0 0 auto",
		opacity: "0",
		cursor: "pointer",
		overflow: "visible",
		"white-space": "normal",
		"text-overflow": "clip",
		transition: "opacity 0.12s",
	},
	"card .tab-leading": {
		display: "flex",
		position: "relative",
		"box-sizing": "border-box",
		width: "16px",
		height: "16px",
		"min-width": "auto",
		padding: "0px",
		margin: "0px",
		border: "0px none rgb(15, 23, 42)",
		"border-radius": "0px",
		"background-color": "rgba(0, 0, 0, 0)",
		color: "rgb(15, 23, 42)",
		"font-size": "12px",
		"font-weight": "400",
		"line-height": "normal",
		gap: "normal",
		"align-items": "center",
		"justify-content": "center",
		flex: "0 0 auto",
		opacity: "1",
		cursor: "pointer",
		overflow: "visible",
		"white-space": "normal",
		"text-overflow": "clip",
		transition: "all",
	},
	"card .tab-favicon": {
		display: "block",
		position: "relative",
		"box-sizing": "border-box",
		width: "16px",
		height: "16px",
		"min-width": "auto",
		padding: "0px",
		margin: "0px",
		border: "0px none rgb(15, 23, 42)",
		"border-radius": "2px",
		"background-color": "rgb(255, 255, 255)",
		color: "rgb(15, 23, 42)",
		"font-size": "12px",
		"font-weight": "400",
		"line-height": "normal",
		gap: "normal",
		"align-items": "normal",
		"justify-content": "normal",
		flex: "0 1 auto",
		opacity: "1",
		cursor: "pointer",
		overflow: "clip",
		"white-space": "normal",
		"text-overflow": "clip",
		transition: "all",
	},
	"card .tab-body": {
		display: "flex",
		position: "static",
		"box-sizing": "border-box",
		"min-width": "0px",
		padding: "0px",
		margin: "0px",
		border: "0px none rgb(15, 23, 42)",
		"border-radius": "0px",
		"background-color": "rgba(0, 0, 0, 0)",
		color: "rgb(15, 23, 42)",
		"font-size": "12px",
		"font-weight": "400",
		"line-height": "normal",
		gap: "10px",
		"align-items": "baseline",
		"justify-content": "normal",
		flex: "1 1 0%",
		opacity: "1",
		cursor: "pointer",
		overflow: "visible",
		"white-space": "normal",
		"text-overflow": "clip",
		transition: "all",
	},
	"card .btn-tab-action": {
		display: "flex",
		position: "relative",
		"box-sizing": "border-box",
		width: "24px",
		height: "24px",
		"min-width": "auto",
		padding: "1px 6px",
		margin: "0px",
		border: "0px none rgb(100, 116, 139)",
		"border-radius": "4px",
		"background-color": "rgba(0, 0, 0, 0)",
		color: "rgb(100, 116, 139)",
		"font-size": "13.3333px",
		"font-weight": "400",
		"line-height": "normal",
		gap: "normal",
		"align-items": "center",
		"justify-content": "center",
		flex: "0 1 auto",
		opacity: "0",
		cursor: "pointer",
		overflow: "visible",
		"white-space": "normal",
		"text-overflow": "clip",
		transition: "opacity 0.12s, background 0.12s",
	},
	"live .btn-action": {
		display: "flex",
		position: "relative",
		"box-sizing": "border-box",
		"min-width": "auto",
		padding: "5px 10px",
		margin: "0px",
		border: "0px none rgb(255, 255, 255)",
		"border-radius": "6px",
		"background-color": "rgb(3, 105, 161)",
		color: "rgb(255, 255, 255)",
		"font-size": "12px",
		"font-weight": "500",
		"line-height": "normal",
		gap: "6px",
		"align-items": "center",
		"justify-content": "normal",
		flex: "0 1 auto",
		opacity: "1",
		cursor: "pointer",
		overflow: "visible",
		"white-space": "normal",
		"text-overflow": "clip",
		transition: "all",
	},
	"live .btn-action.btn-icon-only": {
		display: "flex",
		position: "relative",
		"box-sizing": "border-box",
		width: "27px",
		height: "23px",
		"min-width": "auto",
		padding: "5px 7px",
		margin: "0px",
		border: "0px none rgb(51, 65, 85)",
		"border-radius": "6px",
		"background-color": "rgba(0, 0, 0, 0)",
		color: "rgb(51, 65, 85)",
		"font-size": "12px",
		"font-weight": "500",
		"line-height": "normal",
		gap: "6px",
		"align-items": "center",
		"justify-content": "normal",
		flex: "0 1 auto",
		opacity: "1",
		cursor: "pointer",
		overflow: "visible",
		"white-space": "normal",
		"text-overflow": "clip",
		transition: "all",
	},
	"live .collapse-btn": {
		display: "flex",
		position: "static",
		"box-sizing": "border-box",
		width: "22px",
		height: "22px",
		"min-width": "auto",
		padding: "1px 6px",
		margin: "0px",
		border: "0px none rgb(100, 116, 139)",
		"border-radius": "4px",
		"background-color": "rgba(0, 0, 0, 0)",
		color: "rgb(100, 116, 139)",
		"font-size": "13.3333px",
		"font-weight": "400",
		"line-height": "normal",
		gap: "normal",
		"align-items": "center",
		"justify-content": "center",
		flex: "0 0 auto",
		opacity: "1",
		cursor: "pointer",
		overflow: "visible",
		"white-space": "normal",
		"text-overflow": "clip",
		transition: "all",
	},
	"live .tab-checkbox-wrapper": {
		display: "flex",
		position: "static",
		"box-sizing": "border-box",
		width: "20px",
		height: "20px",
		"min-width": "auto",
		padding: "0px",
		margin: "0px",
		border: "0px none rgb(15, 23, 42)",
		"border-radius": "0px",
		"background-color": "rgba(0, 0, 0, 0)",
		color: "rgb(15, 23, 42)",
		"font-size": "12px",
		"font-weight": "400",
		"line-height": "normal",
		gap: "normal",
		"align-items": "center",
		"justify-content": "center",
		flex: "0 0 auto",
		opacity: "0",
		cursor: "pointer",
		overflow: "visible",
		"white-space": "normal",
		"text-overflow": "clip",
		transition: "opacity 0.12s",
	},
	"live .tab-leading": {
		display: "flex",
		position: "static",
		"box-sizing": "border-box",
		width: "16px",
		height: "16px",
		"min-width": "auto",
		padding: "0px",
		margin: "0px",
		border: "0px none rgb(15, 23, 42)",
		"border-radius": "0px",
		"background-color": "rgba(0, 0, 0, 0)",
		color: "rgb(15, 23, 42)",
		"font-size": "12px",
		"font-weight": "400",
		"line-height": "normal",
		gap: "normal",
		"align-items": "center",
		"justify-content": "center",
		flex: "0 0 auto",
		opacity: "1",
		cursor: "pointer",
		overflow: "visible",
		"white-space": "normal",
		"text-overflow": "clip",
		transition: "all",
	},
	"live .tab-body": {
		display: "flex",
		position: "static",
		"box-sizing": "border-box",
		"min-width": "0px",
		padding: "0px",
		margin: "0px",
		border: "0px none rgb(15, 23, 42)",
		"border-radius": "0px",
		"background-color": "rgba(0, 0, 0, 0)",
		color: "rgb(15, 23, 42)",
		"font-size": "12px",
		"font-weight": "400",
		"line-height": "normal",
		gap: "10px",
		"align-items": "baseline",
		"justify-content": "normal",
		flex: "1 1 0%",
		opacity: "1",
		cursor: "pointer",
		overflow: "visible",
		"white-space": "normal",
		"text-overflow": "clip",
		transition: "all",
	},
	"live .btn-tab-action": {
		display: "flex",
		position: "relative",
		"box-sizing": "border-box",
		width: "24px",
		height: "24px",
		"min-width": "auto",
		padding: "1px 6px",
		margin: "0px",
		border: "0px none rgb(100, 116, 139)",
		"border-radius": "4px",
		"background-color": "rgba(0, 0, 0, 0)",
		color: "rgb(100, 116, 139)",
		"font-size": "13.3333px",
		"font-weight": "400",
		"line-height": "normal",
		gap: "normal",
		"align-items": "center",
		"justify-content": "center",
		flex: "0 1 auto",
		opacity: "0",
		cursor: "pointer",
		overflow: "visible",
		"white-space": "normal",
		"text-overflow": "clip",
		transition: "all",
	},
	"card .is-filtered-out": {
		display: "none",
		position: "relative",
		"box-sizing": "border-box",
		width: "auto",
		height: "auto",
		"min-width": "0px",
		padding: "3px 12px 3px 4px",
		margin: "0px 8px 0px 0px",
		border: "0px none rgb(15, 23, 42)",
		"border-radius": "6px",
		"background-color": "rgba(0, 0, 0, 0)",
		color: "rgb(15, 23, 42)",
		"font-size": "12px",
		"font-weight": "400",
		"line-height": "normal",
		gap: "8px",
		"align-items": "center",
		"justify-content": "normal",
		flex: "0 1 auto",
		opacity: "1",
		cursor: "pointer",
		overflow: "visible",
		"white-space": "normal",
		"text-overflow": "clip",
		transition: "background 0.1s",
	},
	".link-btn": {
		display: "inline-block",
		position: "static",
		"box-sizing": "border-box",
		"min-width": "0px",
		padding: "0px",
		margin: "0px",
		border: "0px none rgb(3, 105, 161)",
		"border-radius": "0px",
		"background-color": "rgba(0, 0, 0, 0)",
		color: "rgb(3, 105, 161)",
		"font-size": "13px",
		"font-weight": "400",
		"line-height": "20.8px",
		gap: "normal",
		"align-items": "normal",
		"justify-content": "normal",
		flex: "0 1 auto",
		opacity: "1",
		cursor: "pointer",
		overflow: "visible",
		"white-space": "normal",
		"text-overflow": "clip",
		transition: "all",
	},
};
