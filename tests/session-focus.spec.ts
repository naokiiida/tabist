import type { BrowserContext, Locator, Page } from "@playwright/test";
import { KEYMAP_KEY } from "../src/storage/preferences";
import type { Session, TabItem } from "../src/types/session";
import { expect, test } from "./fixtures";
import { readStoredSessions, seedSessions } from "./perf/harness";

/**
 * The session cursor (IDEAS_2): a click on a card's header or background,
 * or `h` from one of its rows, focuses the session, which tints only then
 * (never on hover); the session commands and `dd` act on it. And "show
 * full session" from a filtered view: the card's "show all", the context
 * menu, the ⋯ menu and `f`.
 */

const TEST_ORIGIN = "https://tabist.test";

function tab(id: string, title = `Tab ${id}`): TabItem {
	return { id, url: `${TEST_ORIGIN}/${id}`, title };
}

/** Sessions an hour apart, the first newest (the feed's order) */
function sessions(...specs: [id: string, tabs: TabItem[]][]): Session[] {
	const now = Date.now();
	return specs.map(([id, tabs], i) => {
		const createdAt = now - 60_000 - i * 3_600_000;
		return {
			id,
			title: `Session ${id}`,
			createdAt,
			updatedAt: createdAt,
			tags: [],
			tabs,
		};
	});
}

const plain = (...ids: string[]) => ids.map((id) => tab(id));

async function openTimeline(
	context: BrowserContext,
	extensionId: string,
	data: Session[],
	keymap?: unknown,
): Promise<Page> {
	const page = await context.newPage();
	await page.goto(`chrome-extension://${extensionId}/src/timeline/index.html`);
	await seedSessions(page, data);
	if (keymap !== undefined) {
		await page.evaluate(
			([key, value]) => chrome.storage.local.set({ [key]: value }),
			[KEYMAP_KEY, keymap] as const,
		);
	}
	await page.reload();
	await expect(page.locator(".session-card")).toHaveCount(data.length);
	if (keymap === undefined) await waitForVimKeys(page);
	return page;
}

/** The vim layer is installed once the stored switch is read: `?` answers */
async function waitForVimKeys(page: Page) {
	const sheet = page.locator(".key-hints-dialog");
	await expect(async () => {
		await page.keyboard.press("?");
		await expect(sheet).toBeVisible({ timeout: 200 });
	}).toPass();
	await page.keyboard.press("Escape");
	await expect(sheet).toHaveCount(0);
}

const card = (page: Page, sessionId: string) =>
	page.locator(`.session-card[data-session-id="${sessionId}"]`);
const head = (page: Page, sessionId: string) =>
	card(page, sessionId).locator(".session-sticky-header");
const row = (page: Page, tabId: string) =>
	page.locator(`.session-card .tab-item[data-tab-id="${tabId}"] a.tab-title`);
const item = (page: Page, tabId: string) =>
	page.locator(`.session-card .tab-item[data-tab-id="${tabId}"]`);

const actionMenu = (page: Page) => page.locator(".action-menu[role='menu']");
const menuItem = (page: Page, label: string) =>
	actionMenu(page).getByRole("menuitem", { name: label, exact: true });

/** The background colours that show a session's tint: header, rows */
async function tint(page: Page, sessionId: string) {
	return card(page, sessionId).evaluate((el) => {
		const bg = (sel: string) => {
			const node = el.querySelector(sel);
			return node ? getComputedStyle(node).backgroundImage : "";
		};
		const list = el.querySelector(".tabs-list");
		return {
			header: bg(".session-sticky-header"),
			rows: list ? getComputedStyle(list).backgroundColor : "",
		};
	});
}

async function storedIds(page: Page) {
	return (await readStoredSessions(page)).map((s) => s.id);
}

async function rectTop(locator: Locator) {
	const box = await locator.boundingBox();
	if (!box) throw new Error("not laid out");
	return box.y;
}

test.describe("the session cursor", () => {
	test("a click on the header or the card's background focuses the session; only focus tints it", async ({
		context,
		extensionId,
	}) => {
		const page = await openTimeline(
			context,
			extensionId,
			sessions(["s1", plain("a", "b")], ["s2", plain("c")]),
		);
		// Named, and a group of its own (WCAG 4.1.2)
		await expect(
			page.getByRole("group", { name: "Session s1", exact: true }),
		).toBeVisible();

		const rest = await tint(page, "s1");
		const rest2 = await tint(page, "s2");
		// Hovering never tints
		await head(page, "s1").hover();
		expect(await tint(page, "s1")).toEqual(rest);
		await item(page, "b").hover();
		expect(await tint(page, "s1")).toEqual(rest);

		// A click on the header's title (not a control)
		await card(page, "s1").locator(".session-title").click();
		await expect(head(page, "s1")).toBeFocused();
		const focused = await tint(page, "s1");
		expect(focused.header).not.toBe(rest.header);
		expect(focused.rows).not.toBe(rest.rows);
		// The other card stays as it was
		expect(await tint(page, "s2")).toEqual(rest2);

		// A row with the cursor does not tint its session
		await row(page, "a").focus();
		expect(await tint(page, "s1")).toEqual(rest);

		// The card's background (below its rows) focuses the session too
		const box = await card(page, "s2").boundingBox();
		if (!box) throw new Error("not laid out");
		await page.mouse.click(box.x + box.width / 2, box.y + box.height - 4);
		await expect(head(page, "s2")).toBeFocused();

		// A click on a header control is the control's
		await head(page, "s1").hover();
		await card(page, "s1").locator(".collapse-btn").click();
		await expect(card(page, "s1").locator(".collapse-btn")).toBeFocused();
	});

	test("dd deletes the focused session with undo; the cursor goes on to the next session", async ({
		context,
		extensionId,
	}) => {
		const page = await openTimeline(
			context,
			extensionId,
			sessions(["s1", plain("a")], ["s2", plain("b", "c")], ["s3", plain("d")]),
		);
		await card(page, "s2").locator(".session-title").click();
		await expect(head(page, "s2")).toBeFocused();
		await page.keyboard.press("d");
		await page.keyboard.press("d");
		await expect(card(page, "s2")).toHaveCount(0);
		await expect(page.locator(".global-toast")).toContainText(
			"Session deleted",
		);
		await expect.poll(() => storedIds(page)).toEqual(["s1", "s3"]);
		// Still on the session level: the next session has the cursor
		await expect(head(page, "s3")).toBeFocused();

		await page.keyboard.press("u");
		await expect(card(page, "s2")).toHaveCount(1);
		await expect.poll(() => storedIds(page)).toEqual(["s1", "s2", "s3"]);
	});

	test("h from a row goes up to its session; l and Enter go back to that row; Esc lets go", async ({
		context,
		extensionId,
	}) => {
		const page = await openTimeline(
			context,
			extensionId,
			sessions(["s1", plain("a", "b", "c")], ["s2", plain("d", "e")]),
		);
		await row(page, "b").focus();
		await page.keyboard.press("h");
		await expect(head(page, "s1")).toBeFocused();
		await page.keyboard.press("l");
		await expect(row(page, "b")).toBeFocused();

		await page.keyboard.press("h");
		await page.keyboard.press("Enter");
		await expect(row(page, "b")).toBeFocused();

		// Esc from the session: back to the row h left
		await page.keyboard.press("h");
		await page.keyboard.press("Escape");
		await expect(row(page, "b")).toBeFocused();

		// Clicked, with no row to go back to: Esc drops the focus
		await card(page, "s2").locator(".session-title").click();
		await expect(head(page, "s2")).toBeFocused();
		await page.keyboard.press("Escape");
		await expect(head(page, "s2")).not.toBeFocused();
		expect(await page.evaluate(() => document.activeElement?.tagName)).toBe(
			"BODY",
		);

		// A click never resumes the row an earlier h left
		await row(page, "b").focus();
		await page.keyboard.press("h");
		await page.keyboard.press("l");
		await page.keyboard.press("j");
		await expect(row(page, "c")).toBeFocused();
		await card(page, "s1").locator(".session-title").click();
		await expect(head(page, "s1")).toBeFocused();
		await page.keyboard.press("l");
		await expect(row(page, "a")).toBeFocused();
		await card(page, "s1").locator(".session-title").click();
		await page.keyboard.press("Escape");
		expect(await page.evaluate(() => document.activeElement?.tagName)).toBe(
			"BODY",
		);
		// Nor a click on the header h just focused
		await row(page, "c").focus();
		await page.keyboard.press("h");
		await card(page, "s1").locator(".session-title").click();
		await page.keyboard.press("Escape");
		expect(await page.evaluate(() => document.activeElement?.tagName)).toBe(
			"BODY",
		);
		// Nor a session reached by J/K after h
		await row(page, "b").focus();
		await page.keyboard.press("h");
		await page.keyboard.press("J");
		await expect(head(page, "s2")).toBeFocused();
		await page.keyboard.press("K");
		await expect(head(page, "s1")).toBeFocused();
		await page.keyboard.press("l");
		await expect(row(page, "a")).toBeFocused();
	});

	test("J/K keep the session level; j/k still walk the rows", async ({
		context,
		extensionId,
	}) => {
		const page = await openTimeline(
			context,
			extensionId,
			sessions(
				["s1", plain("a", "b")],
				["s2", plain("c", "d")],
				["s3", plain("e")],
			),
		);
		await card(page, "s2").locator(".session-title").click();
		await page.keyboard.press("J");
		await expect(head(page, "s3")).toBeFocused();
		await page.keyboard.press("K");
		await page.keyboard.press("K");
		await expect(head(page, "s1")).toBeFocused();

		// j from a session: its first row; k: the row before the session
		await card(page, "s2").locator(".session-title").click();
		await page.keyboard.press("j");
		await expect(row(page, "c")).toBeFocused();
		await card(page, "s2").locator(".session-title").click();
		await page.keyboard.press("k");
		await expect(row(page, "b")).toBeFocused();
		// From a row, J/K go row to row as before
		await page.keyboard.press("J");
		await expect(row(page, "c")).toBeFocused();
	});

	test("the session keys act on the focused session", async ({
		context,
		extensionId,
	}) => {
		const page = await openTimeline(
			context,
			extensionId,
			sessions(["s1", plain("a")], ["s2", plain("b", "c")]),
		);
		const focusS2 = async () => {
			await card(page, "s2").locator(".session-title").click();
			await expect(head(page, "s2")).toBeFocused();
		};
		await focusS2();

		// s stars it, p pins it: the cursor stays on the session
		await page.keyboard.press("s");
		await expect(card(page, "s2")).toHaveClass(/is-starred/);
		await expect(head(page, "s2")).toBeFocused();
		await page.keyboard.press("p");
		await expect(card(page, "s2")).toHaveClass(/is-pinned/);
		await expect(head(page, "s2")).toBeFocused();
		// Pinning moves the card to the Pinned group: the cursor follows it
		await expect(
			page.locator("#group-pinned .session-sticky-header"),
		).toBeFocused();
		await page.keyboard.press("p");
		await expect(card(page, "s2")).not.toHaveClass(/is-pinned/);
		await expect(
			page.locator(
				'.timeline-group:not(#group-pinned) [data-session-id="s2"] > .session-sticky-header',
			),
		).toBeFocused();

		// c 3: its colour
		await page.keyboard.press("c");
		await page.keyboard.press("3");
		await expect(card(page, "s2")).toHaveAttribute("data-color", "yellow");

		// r renames it; Enter hands the cursor back to the session
		await page.keyboard.press("r");
		const input = card(page, "s2").locator(".title-input");
		await expect(input).toBeFocused();
		await input.fill("Renamed");
		await input.press("Enter");
		await expect(card(page, "s2").locator(".session-title")).toHaveText(
			"Renamed",
		);
		await expect(head(page, "s2")).toBeFocused();

		// t adds a tag; Esc cancels and gives the cursor back too
		await page.keyboard.press("t");
		await expect(card(page, "s2").locator(".tag-input")).toBeFocused();
		await page.keyboard.press("Escape");
		await expect(head(page, "s2")).toBeFocused();

		// The leader's Session group: Space s a selects all its tabs
		await page.keyboard.press("Space");
		await page.keyboard.press("s");
		await page.keyboard.press("a");
		await expect(card(page, "s2").locator(".tab-item.is-selected")).toHaveCount(
			2,
		);
		await expect(card(page, "s1").locator(".tab-item.is-selected")).toHaveCount(
			0,
		);
		await page.keyboard.press("Escape");

		// . opens the session's context menu (no Tab group: no row focused)
		await focusS2();
		await page.keyboard.press(".");
		await expect(actionMenu(page)).toBeVisible();
		await expect(menuItem(page, "Restore session")).toBeVisible();
		await expect(menuItem(page, "Open in background")).toHaveCount(0);
		await menuItem(page, "Delete session").click();
		await expect(card(page, "s2")).toHaveCount(0);
		await expect.poll(() => storedIds(page)).toEqual(["s1"]);
	});

	test("with the vim keys off, a click still focuses the session and Enter goes into it", async ({
		context,
		extensionId,
	}) => {
		const page = await openTimeline(
			context,
			extensionId,
			sessions(["s1", plain("a", "b")]),
			{ v: 1, vim: false },
		);
		await card(page, "s1").locator(".session-title").click();
		await expect(head(page, "s1")).toBeFocused();
		await page.keyboard.press("Enter");
		await expect(row(page, "a")).toBeFocused();
	});
});

test.describe("show full session from a filtered view", () => {
	const DATA_SPECS: [string, TabItem[]][] = [
		[
			"s1",
			[
				tab("a", "Intro"),
				tab("b", "Rust book"),
				tab("c", "Weather"),
				tab("d", "Rust async"),
				tab("e", "Lunch"),
			],
		],
		["s2", [tab("f", "Rust playground"), tab("g", "Mail")]],
		["s3", [tab("h", "News")]],
	];
	const DATA = () => sessions(...DATA_SPECS);

	/** Types `text` in the search box, then leaves it (Esc: its list, then the field) */
	async function search(page: Page, text: string, cards = 2) {
		const input = page.locator("#main-search-input");
		await input.fill(text);
		await expect(page.locator(".session-card:visible")).toHaveCount(cards);
		await expect(async () => {
			if (await input.evaluate((el) => el === document.activeElement)) {
				await page.keyboard.press("Escape");
			}
			await expect(input).not.toBeFocused({ timeout: 100 });
		}).toPass();
	}

	test('"show all" on the card shows every tab, the matches marked; "matches only" goes back', async ({
		context,
		extensionId,
	}) => {
		const page = await openTimeline(context, extensionId, DATA());
		await search(page, "rust");
		const s1 = card(page, "s1");
		await expect(s1.locator(".meta-count")).toHaveText("2 of 5 tabs");
		await expect(s1).toHaveAttribute("data-rows", "matches");
		await expect(s1.locator(".tab-item:visible")).toHaveCount(2);

		const toggle = s1.locator(".meta-rows-toggle");
		await expect(toggle).toHaveText("show all");
		await expect(toggle).toHaveAccessibleName("Show all 5 tabs");
		await toggle.click();
		await expect(s1).toHaveAttribute("data-rows", "all");
		await expect(s1.locator(".tab-item:visible")).toHaveCount(5);
		await expect(s1.locator(".tab-item.is-match")).toHaveCount(2);
		await expect(item(page, "b")).toHaveClass(/is-match/);
		await expect(item(page, "d")).toHaveClass(/is-match/);
		await expect(item(page, "b").locator(".tab-title mark")).toHaveText("Rust");
		// Only this card
		await expect(card(page, "s2").locator(".tab-item:visible")).toHaveCount(1);

		await expect(toggle).toHaveText("matches only");
		// Its name holds the words it shows (WCAG 2.5.3)
		await expect(toggle).toHaveAccessibleName(
			"Show matches only (2 of 5 tabs)",
		);
		await toggle.click();
		await expect(s1).toHaveAttribute("data-rows", "matches");
		await expect(s1.locator(".tab-item:visible")).toHaveCount(2);
		await expect(s1.locator(".tab-item.is-match")).toHaveCount(0);

		// The other filtered card has its own switch
		await expect(card(page, "s2")).toHaveAttribute("data-rows", "matches");
		// No search, nothing to switch
		await search(page, "", 3);
		await expect(s1.locator(".meta-rows-toggle")).toHaveCount(0);
		await expect(s1).not.toHaveAttribute("data-rows");
	});

	test("f keeps the focused row in place; back to the matches, the focus goes to the nearest match", async ({
		context,
		extensionId,
	}) => {
		// Long matching sessions below, so the page can scroll to keep a row
		// in place
		const fillers = ["x1", "x2", "x3"].map((id): [string, TabItem[]] => [
			id,
			Array.from({ length: 12 }, (_, i) => tab(`${id}-${i}`, `Rust ${i}`)),
		]);
		const page = await openTimeline(
			context,
			extensionId,
			sessions(...DATA_SPECS, ...fillers),
		);
		await search(page, "rust", 5);
		await row(page, "d").focus();
		const before = await rectTop(row(page, "d"));
		await page.keyboard.press("f");
		await expect(card(page, "s1")).toHaveAttribute("data-rows", "all");
		await expect(row(page, "d")).toBeFocused();
		// Rows appeared above it; it stays where it was on screen
		expect(Math.abs((await rectTop(row(page, "d"))) - before)).toBeLessThan(2);

		// Onto a row the search hides, then back to the matches
		await page.keyboard.press("j");
		await expect(row(page, "e")).toBeFocused();
		await page.keyboard.press("f");
		await expect(card(page, "s1")).toHaveAttribute("data-rows", "matches");
		await expect(item(page, "e")).toBeHidden();
		await expect(row(page, "d")).toBeFocused();

		// The same from the context menu, by mouse and by Enter
		for (const how of ["click", "Enter"] as const) {
			await page.keyboard.press("f");
			await expect(card(page, "s1")).toHaveAttribute("data-rows", "all");
			await page.keyboard.press("j");
			await expect(row(page, "e")).toBeFocused();
			await page.keyboard.press(".");
			const pickIt = menuItem(page, "Show matches only");
			if (how === "click") {
				await pickIt.click();
			} else {
				await pickIt.focus();
				await page.keyboard.press("Enter");
			}
			await expect(card(page, "s1")).toHaveAttribute("data-rows", "matches");
			await expect(row(page, "d")).toBeFocused();
		}

		// From the session too
		await page.keyboard.press("h");
		await expect(head(page, "s1")).toBeFocused();
		await page.keyboard.press("f");
		await expect(card(page, "s1")).toHaveAttribute("data-rows", "all");
		await expect(head(page, "s1")).toBeFocused();
	});

	test("the context menu and the ⋯ menu offer it while the search filters the card", async ({
		context,
		extensionId,
	}) => {
		const page = await openTimeline(context, extensionId, DATA());
		// Unfiltered: not offered
		await item(page, "a").click({ button: "right", position: { x: 4, y: 4 } });
		await expect(actionMenu(page)).toBeVisible();
		await expect(menuItem(page, "Show full session")).toHaveCount(0);
		await page.keyboard.press("Escape");

		await search(page, "rust");
		// The row's menu (its session group)
		await item(page, "b").click({ button: "right", position: { x: 4, y: 4 } });
		await menuItem(page, "Show full session").click();
		await expect(card(page, "s1")).toHaveAttribute("data-rows", "all");
		// The header's menu, now the other way
		await head(page, "s1").click({ button: "right" });
		await menuItem(page, "Show matches only").click();
		await expect(card(page, "s1")).toHaveAttribute("data-rows", "matches");

		// The ⋯ More actions menu
		await head(page, "s1").hover();
		await card(page, "s1").locator(".btn-more").click();
		const more = card(page, "s1").locator(".more-menu");
		await more.getByRole("menuitem", { name: "Show full session" }).click();
		await expect(card(page, "s1")).toHaveAttribute("data-rows", "all");
		await head(page, "s1").hover();
		await card(page, "s1").locator(".btn-more").click();
		await expect(
			more.getByRole("menuitem", { name: "Show matches only" }),
		).toBeVisible();
		await page.keyboard.press("Escape");
		// A card the search leaves whole: no item
		await search(page, "news", 1);
		await head(page, "s3").hover();
		await card(page, "s3").locator(".btn-more").click();
		await expect(
			card(page, "s3").locator(".more-menu .btn-toggle-rows"),
		).toHaveCount(0);
	});

	test("changing the filter goes back to the matches", async ({
		context,
		extensionId,
	}) => {
		const page = await openTimeline(context, extensionId, DATA());
		await search(page, "rust");
		await card(page, "s1").locator(".meta-rows-toggle").click();
		await expect(card(page, "s1")).toHaveAttribute("data-rows", "all");

		// Another query (the card hidden meanwhile), then the same one again
		await search(page, "news", 1);
		await expect(card(page, "s1")).toBeHidden();
		await search(page, "rust");
		await expect(card(page, "s1")).toHaveAttribute("data-rows", "matches");
		await expect(card(page, "s1").locator(".tab-item:visible")).toHaveCount(2);

		// A view change counts too
		await card(page, "s1").locator(".meta-rows-toggle").click();
		await expect(card(page, "s1")).toHaveAttribute("data-rows", "all");
		await page.locator(".nav-item", { hasText: "Starred" }).click();
		await page.locator(".nav-item", { hasText: "Activity" }).first().click();
		await expect(card(page, "s1")).toHaveAttribute("data-rows", "matches");
	});

	test("the cheat sheet and the Options keymap list it", async ({
		context,
		extensionId,
	}) => {
		const page = await openTimeline(context, extensionId, DATA());
		await page.keyboard.press("?");
		const sheet = page.locator(".key-hints-dialog");
		await expect(sheet).toBeVisible();
		await expect(
			sheet.locator(".key-hints-row", {
				hasText: "Full session / matches only",
			}),
		).toContainText("f");
		await expect(
			sheet.locator(".key-hints-row", { hasText: "Up to the session" }),
		).toContainText("h");
		await page.keyboard.press("Escape");

		await page.goto(`chrome-extension://${extensionId}/src/options/index.html`);
		await page.locator(".nav-item", { hasText: "Keyboard Navigation" }).click();
		const editor = page.locator(
			'.keymap-row[data-command="session.toggle_full"]',
		);
		await expect(editor).toContainText("Full session / matches only");
		await expect(editor.locator('.keymap-chip[data-keys="f"]')).toBeVisible();
		await expect(
			editor.locator('.keymap-chip[data-keys="<leader> s f"]'),
		).toBeVisible();
	});
});
