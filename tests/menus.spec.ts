import type { BrowserContext, Locator, Page } from "@playwright/test";
import type { Session, TabItem } from "../src/types/session";
import { expect, openSessionMenu, test } from "./fixtures";
import { readStoredSessions, seedSessions } from "./perf/harness";

/**
 * Roadmap F5: the context menu (right-click, Shift+F10, the ContextMenu
 * key, press-and-drag) and MenuSurface on native popover + anchor
 * positioning. Right-clicks on links keep the browser's menu; every menu a
 * mouse press opens supports press, drag and release, and a drag released
 * off its items closes it (macOS).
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

const actionMenu = (page: Page) => page.locator(".action-menu[role='menu']");

/** A menu item of the context menu by its exact label */
const menuItem = (page: Page, label: string) =>
	actionMenu(page).getByRole("menuitem", { name: label, exact: true });

async function storedTab(page: Page, sessionId: string, tabId: string) {
	const stored = await readStoredSessions(page);
	return stored
		.find((s) => s.id === sessionId)
		?.tabs.find((t) => t.id === tabId);
}

async function center(locator: Locator) {
	const box = await locator.boundingBox();
	if (!box) throw new Error("not laid out");
	return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

test.describe("Context menu", () => {
	test("right-clicking a row opens the menu for that tab, in the top layer", async ({
		context,
		extensionId,
	}) => {
		const page = await openTimeline(context, extensionId, [
			session("s1", [tab("a"), tab("b")]),
		]);
		const row = page.locator(".tab-item[data-tab-id='b']");
		await row.click({ button: "right" });

		const menu = actionMenu(page);
		await expect(menu).toBeVisible();
		expect(await menu.evaluate((el) => el.matches(":popover-open"))).toBe(true);
		// Tab commands first, then the session's, then its colours
		await expect(menu.locator(".action-menu-label")).toHaveText([
			"Tab",
			"Session",
			"Color",
		]);
		await expect(menuItem(page, "Open in background")).toBeVisible();
		await expect(menuItem(page, "Restore session")).toBeVisible();
		await expect(
			menu.getByRole("menuitemradio", { name: "Blue" }),
		).toHaveAttribute("aria-checked", "false");
		// Opened by the mouse, the menu itself has focus (no item looks
		// picked); the arrow keys start at either end
		await expect(menu).toBeFocused();
		await page.keyboard.press("ArrowUp");
		await expect(
			menu.getByRole("menuitemradio", { name: "No color" }),
		).toBeFocused();

		// The tab item acts on the row that was clicked
		await menu.getByRole("menuitemcheckbox", { name: "Star tab" }).click();
		await expect(menu).toHaveCount(0);
		await expect(row).toHaveClass(/is-starred/);
		await expect(page.locator(".tab-item[data-tab-id='a']")).not.toHaveClass(
			/is-starred/,
		);
		await expect
			.poll(async () => (await storedTab(page, "s1", "b"))?.starred)
			.toBe(true);
	});

	test("the menu opens at the pointer and a colour is a radio item", async ({
		context,
		extensionId,
	}) => {
		const page = await openTimeline(context, extensionId, [
			session("s1", [tab("a")]),
		]);
		const card = page.locator(".session-card");
		const title = card.locator(".session-title");
		const point = await center(title);
		await page.mouse.click(point.x, point.y, { button: "right" });

		const menu = actionMenu(page);
		await expect(menu).toBeVisible();
		const box = await menu.boundingBox();
		expect(Math.abs((box?.x ?? 0) - point.x)).toBeLessThan(2);
		expect(Math.abs((box?.y ?? 0) - point.y)).toBeLessThan(2);
		// A session's menu has only the session's commands: no headings
		await expect(menuItem(page, "Open in background")).toHaveCount(0);
		await expect(menu.locator(".action-menu-label")).toHaveText(["Color"]);

		await menu.getByRole("menuitemradio", { name: "Green" }).click();
		await expect(card).toHaveAttribute("data-color", "green");

		await page.mouse.click(point.x, point.y, { button: "right" });
		await expect(
			menu.getByRole("menuitemradio", { name: "Green" }),
		).toHaveAttribute("aria-checked", "true");
	});

	test("Shift+F10 and the ContextMenu key open it on the focused row; Esc returns focus", async ({
		context,
		extensionId,
	}) => {
		const page = await openTimeline(context, extensionId, [
			session("s1", [tab("a"), tab("b")]),
		]);
		const link = page.locator(".tab-item[data-tab-id='a'] .tab-title");
		await link.focus();
		await page.keyboard.press("Shift+F10");

		const menu = actionMenu(page);
		await expect(menu).toBeVisible();
		// Keyboard opening focuses the first item; arrows move through items
		await expect(menuItem(page, "Open in background")).toBeFocused();
		await page.keyboard.press("ArrowDown");
		await expect(menuItem(page, "Open and switch to it")).toBeFocused();
		// Anchored under the focused element
		const linkBox = await link.boundingBox();
		const menuBox = await menu.boundingBox();
		expect(menuBox?.y ?? 0).toBeGreaterThanOrEqual(
			(linkBox?.y ?? 0) + (linkBox?.height ?? 0),
		);

		await page.keyboard.press("Escape");
		await expect(menu).toHaveCount(0);
		await expect(link).toBeFocused();

		await page.keyboard.press("ContextMenu");
		await expect(menu).toBeVisible();
		await expect(menuItem(page, "Open in background")).toBeFocused();
		await page.keyboard.press("Escape");
		await expect(menu).toHaveCount(0);
		await expect(link).toBeFocused();

		// Picking an item with the keyboard also hands focus back
		await page.keyboard.press("Shift+F10");
		await page.keyboard.press("End");
		// The colour radios come last and take part in roving focus
		await expect(
			actionMenu(page).getByRole("menuitemradio", { name: "No color" }),
		).toBeFocused();
		await page.keyboard.press("Home");
		await page.keyboard.press("ArrowDown");
		await page.keyboard.press("ArrowDown");
		await expect(
			menu.getByRole("menuitemcheckbox", { name: "Star tab" }),
		).toBeFocused();
		await page.keyboard.press("Enter");
		await expect(menu).toHaveCount(0);
		await expect(page.locator(".tab-item[data-tab-id='a']")).toHaveClass(
			/is-starred/,
		);
		await expect(link).toBeFocused();
	});

	test("press, drag onto an item and release selects it", async ({
		context,
		extensionId,
	}) => {
		const page = await openTimeline(context, extensionId, [
			session("s1", [tab("a"), tab("b")]),
		]);
		const row = page.locator(".tab-item[data-tab-id='a']");
		const start = await center(row.locator(".tab-url"));
		await page.mouse.move(start.x, start.y);
		await page.mouse.down({ button: "right" });

		const menu = actionMenu(page);
		await expect(menu).toBeVisible();
		const target = await center(
			menu.getByRole("menuitemcheckbox", { name: "Star tab" }),
		);
		await page.mouse.move(target.x, target.y, { steps: 5 });
		await page.mouse.up({ button: "right" });

		await expect(menu).toHaveCount(0);
		await expect(row).toHaveClass(/is-starred/);
	});

	test("a quick click keeps the menu open; a click outside closes it", async ({
		context,
		extensionId,
	}) => {
		const page = await openTimeline(context, extensionId, [
			session("s1", [tab("a")]),
		]);
		const row = page.locator(".tab-item[data-tab-id='a']");
		await row.click({ button: "right" });
		const menu = actionMenu(page);
		await expect(menu).toBeVisible();
		// Nothing was picked by the release
		await page.waitForTimeout(300);
		await expect(menu).toBeVisible();
		await expect(row).not.toHaveClass(/is-starred/);

		// Light dismiss
		await page.mouse.click(2, 2);
		await expect(menu).toHaveCount(0);
		await expect(row).not.toHaveClass(/is-starred/);
	});

	test("a release without a real drag on the item the menu opened over picks nothing", async ({
		context,
		extensionId,
	}) => {
		const tabs = Array.from({ length: 40 }, (_, i) => tab(`t${i}`));
		const page = await openTimeline(context, extensionId, [
			session("s1", tabs),
		]);
		// Too narrow and short for the menu on either side of the pointer:
		// it is clamped to the viewport's corner, over the pointer
		await page.setViewportSize({ width: 480, height: 720 });
		const rows = page.locator(".tab-item");
		const press = { x: 240, y: 340 };
		const onRow = () =>
			page.evaluate(
				({ x, y }) =>
					!!document.elementFromPoint(x, y)?.closest("[data-tab-id]"),
				press,
			);
		// Right after the resize the card may not have had its rendering
		// update yet (content-visibility: auto skips it), so hit-testing finds
		// the card itself for a frame or two
		await expect.poll(onRow).toBe(true);
		const menu = actionMenu(page);
		const itemAt = (point: { x: number; y: number }) =>
			page.evaluate(({ x, y }) => {
				const item = document
					.elementFromPoint(x, y)
					?.closest('[role^="menuitem"]');
				return item ? (item.textContent?.trim() ?? "") : null;
			}, point);

		// Held still past 250 ms, then released on the item under the press
		await page.mouse.move(press.x, press.y);
		await page.mouse.down({ button: "right" });
		await expect(menu).toBeVisible();
		const under = await itemAt(press);
		expect(under).not.toBeNull();
		await page.waitForTimeout(350);
		await page.mouse.up({ button: "right" });
		await page.waitForTimeout(100);
		await expect(menu).toBeVisible();
		await expect(rows).toHaveCount(40);
		await page.keyboard.press("Escape");
		await expect(menu).toHaveCount(0);

		// A quick move of under 4 px onto the next item is still a click.
		// The clamped menu does not move with the pointer: find two touching
		// items near the press and press 1 px above their border
		await page.mouse.down({ button: "right" });
		await expect(menu).toBeVisible();
		const border = await menu.evaluate((el, y) => {
			const rects = Array.from(
				el.querySelectorAll('[role^="menuitem"]'),
				(item) => item.getBoundingClientRect(),
			);
			const touching = rects
				.slice(1)
				.filter((r, i) => Math.abs(r.top - rects[i].bottom) < 0.5)
				.map((r) => r.top);
			return touching.sort((a, b) => Math.abs(a - y) - Math.abs(b - y))[0];
		}, press.y);
		await page.keyboard.press("Escape");
		await expect(menu).toHaveCount(0);
		await page.mouse.up({ button: "right" });
		const edge = { x: press.x, y: Math.floor(border) - 1 };
		await page.mouse.move(edge.x, edge.y);
		expect(
			await page.evaluate(
				({ x, y }) =>
					!!document.elementFromPoint(x, y)?.closest("[data-tab-id]"),
				edge,
			),
		).toBe(true);
		await page.mouse.down({ button: "right" });
		await page.mouse.move(edge.x, edge.y + 3);
		await page.mouse.up({ button: "right" });
		await expect(menu).toBeVisible();
		// Released on another item than the one pressed over
		const next = await itemAt({ x: edge.x, y: edge.y + 3 });
		expect(next).not.toBeNull();
		expect(next).not.toBe(await itemAt(edge));
		await page.waitForTimeout(300);
		await expect(menu).toBeVisible();
		await expect(rows).toHaveCount(40);
		await expect(page.locator(".tab-item.is-starred")).toHaveCount(0);
	});

	test("macOS Ctrl+click opens the menu at the pointer and can press-drag", async ({
		context,
		extensionId,
	}) => {
		// Only macOS turns Ctrl+click into a contextmenu event
		test.skip(process.platform !== "darwin", "macOS secondary click");
		const page = await openTimeline(context, extensionId, [
			session("s1", [tab("a"), tab("b")]),
		]);
		const row = page.locator(".tab-item[data-tab-id='a']");
		const point = await center(row.locator(".tab-url"));
		const menu = actionMenu(page);

		// A mouse opening (button 0, still held), not a keyboard one
		await page.keyboard.down("Control");
		await page.mouse.click(point.x, point.y);
		await page.keyboard.up("Control");
		await expect(menu).toBeVisible();
		const box = await menu.boundingBox();
		expect(Math.abs((box?.x ?? 0) - point.x)).toBeLessThan(2);
		expect(Math.abs((box?.y ?? 0) - point.y)).toBeLessThan(2);
		await expect(menu).toBeFocused();
		await page.keyboard.press("Escape");
		await expect(menu).toHaveCount(0);

		// Shift keeps the browser's menu, as with a right click
		const notPrevented = page.evaluate(
			() =>
				new Promise<boolean>((resolve) => {
					window.addEventListener(
						"contextmenu",
						(e) => setTimeout(() => resolve(!e.defaultPrevented)),
						{ once: true },
					);
				}),
		);
		await page.keyboard.down("Shift");
		await page.keyboard.down("Control");
		await page.mouse.click(point.x, point.y);
		await page.keyboard.up("Control");
		await page.keyboard.up("Shift");
		expect(await notPrevented).toBe(true);
		await expect(menu).toHaveCount(0);

		// Ctrl+press, drag onto an item and release selects it
		await page.mouse.move(point.x, point.y);
		await page.keyboard.down("Control");
		await page.mouse.down();
		await expect(menu).toBeVisible();
		const target = await center(
			menu.getByRole("menuitemcheckbox", { name: "Star tab" }),
		);
		await page.mouse.move(target.x, target.y, { steps: 5 });
		await page.mouse.up();
		await page.keyboard.up("Control");
		await expect(menu).toHaveCount(0);
		await expect(row).toHaveClass(/is-starred/);
	});

	test("Shift+right-click, text fields and live rows keep the browser's menu", async ({
		context,
		extensionId,
	}) => {
		const page = await openTimeline(context, extensionId, [
			session("s1", [tab("a")]),
		]);
		const notPrevented = page.evaluate(
			() =>
				new Promise<boolean>((resolve) => {
					window.addEventListener(
						"contextmenu",
						(e) => setTimeout(() => resolve(!e.defaultPrevented)),
						{ once: true },
					);
				}),
		);
		await page.keyboard.down("Shift");
		await page.locator(".tab-item[data-tab-id='a']").click({ button: "right" });
		await page.keyboard.up("Shift");
		expect(await notPrevented).toBe(true);
		await expect(actionMenu(page)).toHaveCount(0);

		// No commands target a live tab yet: nothing to offer
		const live = page.locator("[data-live-tab-id]").first();
		await expect(live).toBeVisible();
		await live.click({ button: "right" });
		await expect(actionMenu(page)).toHaveCount(0);
	});

	test("the ⋯ menu is a popover anchored under its button", async ({
		context,
		extensionId,
	}) => {
		const page = await openTimeline(context, extensionId, [
			session("s1", [tab("a")]),
		]);
		const card = page.locator(".session-card");
		await openSessionMenu(card);
		const menu = card.locator(".more-menu");
		expect(await menu.evaluate((el) => el.matches(":popover-open"))).toBe(true);
		// No backdrop element: light dismiss closes it
		await expect(card.locator(".menu-backdrop")).toHaveCount(0);

		// Same place as before: 4 px under the button, right edges aligned
		const button = await card.locator(".btn-more").boundingBox();
		const box = await menu.boundingBox();
		expect(Math.round(box?.y ?? 0)).toBe(
			Math.round((button?.y ?? 0) + (button?.height ?? 0) + 4),
		);
		expect(Math.round((box?.x ?? 0) + (box?.width ?? 0))).toBe(
			Math.round((button?.x ?? 0) + (button?.width ?? 0)),
		);

		// The button toggles it: pressing it again closes, not reopens
		await card.locator(".btn-more").click();
		await expect(menu).toHaveCount(0);
		await expect(card.locator(".btn-more")).toHaveAttribute(
			"aria-expanded",
			"false",
		);

		// Esc returns focus to the button
		await openSessionMenu(card);
		await page.keyboard.press("Escape");
		await expect(menu).toHaveCount(0);
		await expect(card.locator(".btn-more")).toBeFocused();

		// Opening the context menu closes the ⋯ menu
		await openSessionMenu(card);
		await card.locator(".tab-item").click({ button: "right" });
		await expect(actionMenu(page)).toBeVisible();
		await expect(menu).toHaveCount(0);
	});
});

test.describe("Copy split button on MenuSurface v2", () => {
	test("long-press on a card's Copy opens the menu at the pointer; drag-release picks a format", async ({
		context,
		extensionId,
	}) => {
		const page = await openTimeline(context, extensionId, [
			session("s1", [tab("a"), tab("b")]),
		]);
		const card = page.locator(".session-card");
		// The header actions are revealed on hover
		await card.locator(".session-sticky-header").hover();
		const primary = card.locator(".btn-copy-primary");
		await page.evaluate(() => navigator.clipboard.writeText("untouched"));

		const press = await center(primary);
		await page.mouse.move(press.x, press.y);
		await page.mouse.down();
		const menu = card.locator(".dropdown-menu[role='menu']");
		await expect(menu).toBeVisible();
		expect(await menu.evaluate((el) => el.matches(":popover-open"))).toBe(true);
		// A corner of the menu sits at the pointer (flipped to stay in view)
		const box = await menu.boundingBox();
		if (!box) throw new Error("menu not laid out");
		const near = (a: number, b: number) => Math.abs(a - b) <= 1;
		expect(near(box.x, press.x) || near(box.x + box.width, press.x)).toBe(true);
		expect(near(box.y, press.y) || near(box.y + box.height, press.y)).toBe(
			true,
		);
		// Holding opened the menu instead of copying
		expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
			"untouched",
		);

		// Drag onto a format (leaving the hover-revealed header) and release
		const json = await center(
			menu.getByRole("menuitem", { name: "JSON Data" }),
		);
		await page.mouse.move(json.x, json.y, { steps: 5 });
		await page.mouse.up();

		await expect(menu).toHaveCount(0);
		await expect(card.locator(".export-toast")).toContainText("Copied as json");
		const copied = JSON.parse(
			await page.evaluate(() => navigator.clipboard.readText()),
		);
		expect(copied.tabs.map((t: { url: string }) => t.url)).toEqual([
			`${TEST_ORIGIN}/a`,
			`${TEST_ORIGIN}/b`,
		]);
		await expect(primary.locator(".copy-format-chip")).toHaveText("JSON");
	});
});

/** Resolves with whether the next `contextmenu` event kept the browser's menu */
function nextContextMenuIsNative(page: Page): Promise<boolean> {
	return page.evaluate(
		() =>
			new Promise<boolean>((resolve) => {
				window.addEventListener(
					"contextmenu",
					(e) => setTimeout(() => resolve(!e.defaultPrevented)),
					{ once: true },
				);
			}),
	);
}

test.describe("Right-click: native on links", () => {
	test("a link keeps the browser's menu; the row and the header open Tabist's", async ({
		context,
		extensionId,
	}) => {
		const page = await openTimeline(context, extensionId, [
			session("s1", [tab("a"), tab("b")]),
		]);
		const row = page.locator(".tab-item[data-tab-id='a']");
		const link = row.locator("a.tab-title");
		const menu = actionMenu(page);

		// On the title link: Copy link address, Open in new window…
		let native = nextContextMenuIsNative(page);
		await link.click({ button: "right" });
		expect(await native).toBe(true);
		await expect(menu).toHaveCount(0);

		// On the row's URL and background: Tabist's menu for that tab
		native = nextContextMenuIsNative(page);
		await row.locator(".tab-url").click({ button: "right" });
		expect(await native).toBe(false);
		await expect(menuItem(page, "Open in background")).toBeVisible();
		await page.keyboard.press("Escape");
		await expect(menu).toHaveCount(0);

		const linkBox = await link.boundingBox();
		if (!linkBox) throw new Error("row not laid out");
		// Right of the title, on the row itself
		await page.mouse.click(
			linkBox.x + linkBox.width + 40,
			linkBox.y + linkBox.height / 2,
			{ button: "right" },
		);
		await expect(menuItem(page, "Open in background")).toBeVisible();
		await page.keyboard.press("Escape");
		await expect(menu).toHaveCount(0);

		// The session header: the session's menu
		await page
			.locator(".session-card .session-title")
			.click({ button: "right" });
		await expect(menuItem(page, "Restore session")).toBeVisible();
		await expect(menuItem(page, "Open in background")).toHaveCount(0);
		await page.keyboard.press("Escape");
		await expect(menu).toHaveCount(0);

		// From the keyboard, focus on the link still opens Tabist's menu
		await link.focus();
		await page.keyboard.press("Shift+F10");
		await expect(menuItem(page, "Open in background")).toBeFocused();
		await page.keyboard.press("Escape");
		await expect(link).toBeFocused();
		await page.keyboard.press(".");
		await expect(menuItem(page, "Open in background")).toBeFocused();
		await page.keyboard.press("Escape");
		await expect(menu).toHaveCount(0);
	});
});

test.describe("Press, drag and release on every menu", () => {
	/** Presses at the centre of `trigger`; the menu opens while it is held */
	async function press(page: Page, trigger: Locator) {
		const point = await center(trigger);
		await page.mouse.move(point.x, point.y);
		await page.mouse.down();
		return point;
	}

	/** Drags the held button onto the centre of `target` and releases it */
	async function releaseOn(page: Page, target: Locator) {
		const point = await center(target);
		await page.mouse.move(point.x, point.y, { steps: 5 });
		await page.mouse.up();
	}

	test("⋯ More actions: press, drag onto an item, release picks it", async ({
		context,
		extensionId,
	}) => {
		const page = await openTimeline(context, extensionId, [
			session("s1", [tab("a")]),
		]);
		const card = page.locator(".session-card");
		await card.locator(".session-sticky-header").hover();
		await press(page, card.locator(".btn-more"));
		const menu = card.locator(".more-menu");
		await expect(menu).toBeVisible();
		await releaseOn(page, menu.getByRole("menuitem", { name: "Pin to top" }));

		await expect(menu).toHaveCount(0);
		await expect(card).toHaveClass(/is-pinned/);
		// The release's click did not reopen it
		await page.waitForTimeout(100);
		await expect(menu).toHaveCount(0);
	});

	test("⋯ More actions: a drag released off the items closes the menu", async ({
		context,
		extensionId,
	}) => {
		const page = await openTimeline(context, extensionId, [
			session("s1", [tab("a")]),
		]);
		const card = page.locator(".session-card");
		const button = card.locator(".btn-more");
		const menu = card.locator(".more-menu");
		const header = card.locator(".session-sticky-header");

		// Released outside the menu
		await header.hover();
		await press(page, button);
		await expect(menu).toBeVisible();
		await page.mouse.move(2, 2, { steps: 5 });
		await page.mouse.up();
		await expect(menu).toHaveCount(0);
		await expect(button).toBeFocused();
		await expect(button).toHaveAttribute("aria-expanded", "false");
		await expect(card).not.toHaveClass(/is-pinned|is-starred/);

		// Released on a separator
		await header.hover();
		await press(page, button);
		await expect(menu).toBeVisible();
		await releaseOn(page, menu.locator(".menu-separator"));
		await expect(menu).toHaveCount(0);

		// Dragged into the menu and back onto its button: closed, not reopened
		await header.hover();
		const start = await press(page, button);
		await expect(menu).toBeVisible();
		const item = await center(menu.getByRole("menuitem", { name: "Rename" }));
		await page.mouse.move(item.x, item.y, { steps: 5 });
		await page.mouse.move(start.x, start.y, { steps: 5 });
		await page.mouse.up();
		await expect(menu).toHaveCount(0);
		await page.waitForTimeout(100);
		await expect(menu).toHaveCount(0);
		await expect(card.locator(".title-input")).toHaveCount(0);

		// A quick click leaves it open, as before. Opened by the mouse, the
		// menu itself has focus (no item looks picked); the arrows reach them
		await header.hover();
		await button.click();
		await expect(menu).toBeVisible();
		await expect(menu).toBeFocused();
		await page.waitForTimeout(300);
		await expect(menu).toBeVisible();
		await page.keyboard.press("ArrowDown");
		await expect(menu.getByRole("menuitem").first()).toBeFocused();
		await button.click();
		await expect(menu).toHaveCount(0);

		// So does a press held still and released on the button
		await header.hover();
		await press(page, button);
		await expect(menu).toBeVisible();
		await page.waitForTimeout(350);
		await page.mouse.up();
		await page.waitForTimeout(100);
		await expect(menu).toBeVisible();
		// Enter on the button still toggles it
		await button.focus();
		await page.keyboard.press("Enter");
		await expect(menu).toHaveCount(0);
		await page.keyboard.press("Enter");
		await expect(menu).toBeVisible();
		await expect(menu.getByRole("menuitem").first()).toBeFocused();
		await page.keyboard.press("Escape");
		await expect(menu).toHaveCount(0);
	});

	test("a press that wanders off the trigger, reaches no item and is released on it keeps the menu open", async ({
		context,
		extensionId,
	}) => {
		const page = await openTimeline(context, extensionId, [
			session("s1", [tab("a")], { color: "green" }),
		]);
		const card = page.locator(".session-card");
		const header = card.locator(".session-sticky-header");
		const button = card.locator(".btn-more");
		const menu = card.locator(".more-menu");

		// ⋯: held, dragged left along the header (not onto the menu), back
		await header.hover();
		const start = await press(page, button);
		await expect(menu).toBeVisible();
		await page.mouse.move(start.x - 60, start.y, { steps: 5 });
		await page.waitForTimeout(300);
		await page.mouse.move(start.x, start.y, { steps: 5 });
		await page.mouse.up();
		await page.waitForTimeout(100);
		await expect(menu).toBeVisible();
		await expect(button).toHaveAttribute("aria-expanded", "true");
		// It behaves like a click-opened menu: an item click picks it
		await menu.getByRole("menuitem", { name: "Pin to top" }).click();
		await expect(menu).toHaveCount(0);
		await expect(card).toHaveClass(/is-pinned/);

		// The colour dot: off it onto the title, back, released
		const dot = card.locator(".session-color-dot");
		const colorMenu = page.locator(".color-menu[role='menu']");
		const dotAt = await press(page, dot);
		await expect(colorMenu).toBeVisible();
		await page.mouse.move(dotAt.x + 30, dotAt.y, { steps: 5 });
		await page.mouse.move(dotAt.x, dotAt.y, { steps: 5 });
		await page.mouse.up();
		await page.waitForTimeout(100);
		await expect(colorMenu).toBeVisible();
		await page.keyboard.press("Escape");
		await expect(colorMenu).toHaveCount(0);
		await expect(card).toHaveAttribute("data-color", "green");
	});

	test("a fast flick off the trigger and back closes ⋯ and the colour menu", async ({
		context,
		extensionId,
	}) => {
		const page = await openTimeline(context, extensionId, [
			session("s1", [tab("a")], { color: "green" }),
		]);
		const card = page.locator(".session-card");

		// ⋯: one move event onto an item, one back onto the button
		const button = card.locator(".btn-more");
		const menu = card.locator(".more-menu");
		await card.locator(".session-sticky-header").hover();
		const start = await press(page, button);
		await expect(menu).toBeVisible();
		const item = await center(menu.getByRole("menuitem", { name: "Rename" }));
		await page.mouse.move(item.x, item.y);
		await page.mouse.move(start.x, start.y);
		await page.mouse.up();
		await expect(menu).toHaveCount(0);
		await page.waitForTimeout(100);
		await expect(menu).toHaveCount(0);
		await expect(button).toBeFocused();
		await expect(card.locator(".title-input")).toHaveCount(0);

		// The colour dot (about 10 px wide: the first move is already off it)
		const dot = card.locator(".session-color-dot");
		const colorMenu = page.locator(".color-menu[role='menu']");
		const dotAt = await press(page, dot);
		await expect(colorMenu).toBeVisible();
		const swatch = await center(colorMenu.getByRole("menuitemradio").first());
		await page.mouse.move(swatch.x, swatch.y);
		await page.mouse.move(dotAt.x, dotAt.y);
		await page.mouse.up();
		await expect(colorMenu).toHaveCount(0);
		await page.waitForTimeout(100);
		await expect(colorMenu).toHaveCount(0);
		await expect(card).toHaveAttribute("data-color", "green");
	});

	test("Export (Copy as): press the chevron, drag onto a format, release copies it", async ({
		context,
		extensionId,
	}) => {
		const page = await openTimeline(context, extensionId, [
			session("s1", [tab("a"), tab("b")]),
		]);
		const card = page.locator(".session-card");
		const chevron = card.locator(".btn-copy-as");
		const menu = card.locator(".dropdown-menu[role='menu']");
		await page.evaluate(() => navigator.clipboard.writeText("untouched"));

		// Released outside: closed, nothing copied
		await card.locator(".session-sticky-header").hover();
		await press(page, chevron);
		await expect(menu).toBeVisible();
		await page.mouse.move(2, 2, { steps: 5 });
		await page.mouse.up();
		await expect(menu).toHaveCount(0);
		await expect(chevron).toBeFocused();
		expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
			"untouched",
		);

		// Onto a format: copied in it
		await card.locator(".session-sticky-header").hover();
		await press(page, chevron);
		await expect(menu).toBeVisible();
		await releaseOn(page, menu.getByRole("menuitem", { name: "JSON Data" }));
		await expect(menu).toHaveCount(0);
		await expect(card.locator(".export-toast")).toContainText("Copied as json");
		const copied = JSON.parse(
			await page.evaluate(() => navigator.clipboard.readText()),
		);
		expect(copied.tabs.map((t: { url: string }) => t.url)).toEqual([
			`${TEST_ORIGIN}/a`,
			`${TEST_ORIGIN}/b`,
		]);
	});

	test("batch bar: Move and Copy menus press-drag; a drag off them closes", async ({
		context,
		extensionId,
	}) => {
		const page = await openTimeline(context, extensionId, [
			session("s1", [tab("a"), tab("b")]),
		]);
		await page.locator(".session-card .tab-checkbox").first().check();
		const bar = page.locator(".batch-action-bar");
		await expect(bar).toBeVisible();
		// hover() waits out the bar's slide-up
		const move = bar.locator(".btn-batch-move");
		await move.hover();
		const barMenu = page.locator(".batch-move-menu");

		// Copy: the chevron, dragged off the menu
		await press(page, bar.locator(".btn-copy-as"));
		await expect(barMenu).toBeVisible();
		await page.mouse.move(2, 2, { steps: 5 });
		await page.mouse.up();
		await expect(barMenu).toHaveCount(0);
		await expect(bar).toBeVisible();

		// Move: onto "New session"
		await press(page, move);
		await expect(barMenu).toBeVisible();
		await releaseOn(
			page,
			barMenu.getByRole("menuitem", { name: "New session" }),
		);
		await expect(bar).toHaveCount(0);
		await expect
			.poll(async () => (await readStoredSessions(page)).length)
			.toBe(2);
	});

	test("Enter on the Copy-as chevron and on Move focuses the first item", async ({
		context,
		extensionId,
	}) => {
		const page = await openTimeline(context, extensionId, [
			session("s1", [tab("a"), tab("b")]),
		]);
		const card = page.locator(".session-card");
		const chevron = card.locator(".btn-copy-as");
		const menu = card.locator(".dropdown-menu[role='menu']");
		await card.locator(".session-sticky-header").hover();
		await chevron.focus();
		await page.keyboard.press("Enter");
		await expect(menu).toBeVisible();
		await expect(menu.getByRole("menuitem").first()).toBeFocused();
		await page.keyboard.press("ArrowDown");
		await expect(menu.getByRole("menuitem").nth(1)).toBeFocused();
		await page.keyboard.press("Escape");
		await expect(menu).toHaveCount(0);
		// A mouse click leaves the focus on the chevron, as before
		await chevron.click();
		await expect(menu).toBeVisible();
		await expect(chevron).toBeFocused();
		await chevron.click();
		await expect(menu).toHaveCount(0);

		await page.locator(".session-card .tab-checkbox").first().check();
		const move = page.locator(".batch-action-bar .btn-batch-move");
		await move.hover();
		await move.focus();
		await page.keyboard.press("Enter");
		const moveMenu = page.locator(".batch-move-menu");
		await expect(moveMenu).toBeVisible();
		await expect(
			moveMenu.getByRole("menuitem", { name: "New session" }),
		).toBeFocused();
		await page.keyboard.press("Enter");
		await expect(page.locator(".batch-action-bar")).toHaveCount(0);
		await expect
			.poll(async () => (await readStoredSessions(page)).length)
			.toBe(2);
	});

	test("colour dot and context menu: a drag released off the items closes them", async ({
		context,
		extensionId,
	}) => {
		const page = await openTimeline(context, extensionId, [
			session("s1", [tab("a")], { color: "green" }),
		]);
		const card = page.locator(".session-card");
		const dot = card.locator(".session-color-dot");
		const colorMenu = page.locator(".color-menu[role='menu']");
		await press(page, dot);
		await expect(colorMenu).toBeVisible();
		await page.mouse.move(2, 2, { steps: 5 });
		await page.mouse.up();
		await expect(colorMenu).toHaveCount(0);
		await expect(dot).toBeFocused();
		await expect(card).toHaveAttribute("data-color", "green");

		// The context menu: released on a group's heading
		const menu = actionMenu(page);
		const start = await center(card.locator(".tab-url"));
		await page.mouse.move(start.x, start.y);
		await page.mouse.down({ button: "right" });
		await expect(menu).toBeVisible();
		const heading = await center(
			menu.locator(".action-menu-label", { hasText: "Session" }),
		);
		await page.mouse.move(heading.x, heading.y, { steps: 5 });
		await page.mouse.up({ button: "right" });
		await expect(menu).toHaveCount(0);
		await expect(card.locator(".tab-item.is-starred")).toHaveCount(0);
	});
});
