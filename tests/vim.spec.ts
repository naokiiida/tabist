import type { BrowserContext, Page } from "@playwright/test";
import { shallowRef } from "vue";
import { CARD_EDIT_EVENT } from "../src/commands/cardEdit";
import { createKeymap } from "../src/commands/keymap";
import { COMMAND_META } from "../src/commands/meta";
import {
	keyHelpTable,
	VIM_BINDINGS,
	VIM_KEY_HELP,
} from "../src/commands/navHelp";
import { NAV_META } from "../src/commands/navMeta";
import { createCommandRegistry } from "../src/commands/registry";
import type { CommandDeps } from "../src/commands/types";
import {
	DEFAULT_KEYMAP,
	parseStoredKeymap,
} from "../src/composables/useKeymapPrefs";
import { useTabSelection } from "../src/composables/useTabSelection";
import { KEYMAP_KEY } from "../src/storage/preferences";
import type { SessionCommands } from "../src/timeline/context/sessionCommands";
import type { Session, TabItem } from "../src/types/session";
import { expect, test } from "./fixtures";
import { readStoredSessions, seedSessions } from "./perf/harness";

/**
 * Roadmap F7 (docs/plans/2026-12-06-ideas-roadmap.md §4): vim-style keys on
 * the timeline, the `?` cheat sheet (KeyHints), and the Options switch that
 * turns every single-key shortcut off (`tabist:keymap`, WCAG 2.1.4).
 */

const TEST_ORIGIN = "https://tabist.test";

function tab(id: string, extra: Partial<TabItem> = {}): TabItem {
	return { id, url: `${TEST_ORIGIN}/${id}`, title: `Tab ${id}`, ...extra };
}

/** Sessions an hour apart, the first newest (the feed's order) */
function sessions(...specs: [id: string, tabIds: string[]][]): Session[] {
	const now = Date.now();
	return specs.map(([id, tabIds], i) => {
		const createdAt = now - 60_000 - i * 3_600_000;
		return {
			id,
			title: `Session ${id}`,
			createdAt,
			updatedAt: createdAt,
			tags: [],
			tabs: tabIds.map((t) => tab(t)),
		};
	});
}

async function seed(page: Page, data: Session[], keymap?: unknown) {
	await seedSessions(page, data);
	if (keymap !== undefined) {
		await page.evaluate(
			([key, value]) => chrome.storage.local.set({ [key]: value }),
			[KEYMAP_KEY, keymap] as const,
		);
	}
}

/**
 * Stores `tabist:keymap` from the page and resolves once the page has seen
 * the change: its own `storage.onChanged` listener (added at mount) runs
 * before this one, then two frames let Vue flush its watchers.
 */
async function storeKeymap(page: Page, value: unknown) {
	await page.evaluate(
		async ([key, v]) => {
			const seen = new Promise<void>((resolve) => {
				const on = (
					changes: Record<string, chrome.storage.StorageChange>,
					area: string,
				) => {
					if (area !== "local" || !(key in changes)) return;
					chrome.storage.onChanged.removeListener(on);
					resolve();
				};
				chrome.storage.onChanged.addListener(on);
			});
			await chrome.storage.local.set({ [key]: v });
			await seen;
			await new Promise((r) =>
				requestAnimationFrame(() => requestAnimationFrame(r)),
			);
		},
		[KEYMAP_KEY, value] as const,
	);
}

/** Resolves after the page's first read of storage, plus two frames. */
async function afterStorageRead(page: Page) {
	await page.evaluate(async (key) => {
		// Reads are answered in order: this one comes after the page's own
		await chrome.storage.local.get(key);
		await new Promise((r) =>
			requestAnimationFrame(() => requestAnimationFrame(r)),
		);
	}, KEYMAP_KEY);
}

/** Opens the timeline on `data`, with the vim keys installed. */
async function openTimeline(
	context: BrowserContext,
	extensionId: string,
	data: Session[],
): Promise<Page> {
	const page = await context.newPage();
	await page.goto(`chrome-extension://${extensionId}/src/timeline/index.html`);
	await seed(page, data);
	await page.reload();
	await expect(page.locator(".session-card")).toHaveCount(data.length);
	await waitForVimKeys(page);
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

const row = (page: Page, tabId: string) =>
	page.locator(`.session-card .tab-item[data-tab-id="${tabId}"] a.tab-title`);
const card = (page: Page, sessionId: string) =>
	page.locator(`.session-card[data-session-id="${sessionId}"]`);

test.describe("vim keymap data", () => {
	test("the vim bindings parse, without conflicts", () => {
		const warnings: unknown[] = [];
		const warn = console.warn;
		console.warn = (...args: unknown[]) => warnings.push(args);
		const keymap = createKeymap(VIM_BINDINGS, { mac: true });
		console.warn = warn;
		expect(warnings).toEqual([]);
		expect(keymap.bindings).toHaveLength(VIM_BINDINGS.length);
		expect(keymap.conflicts()).toEqual([]);
		// Nothing clashes with the always-on mod+K either
		const all = createKeymap(
			[...VIM_BINDINGS, { keys: "$mod+k", command: "focus_search" }],
			{ mac: false },
		);
		expect(all.conflicts()).toEqual([]);
	});

	test("every vim key runs a registry command and is on the cheat sheet", () => {
		const deps: CommandDeps = {
			session: {} as SessionCommands,
			selection: useTabSelection(shallowRef([]), () => undefined),
			feed: {} as CommandDeps["feed"],
			toast: {} as CommandDeps["toast"],
			findSession: () => undefined,
		};
		const registry = createCommandRegistry(deps);
		const helped = new Set(
			VIM_KEY_HELP.flatMap((g) => g.entries.flatMap((e) => e.commands)),
		);
		for (const b of VIM_BINDINGS) {
			expect(registry.get(b.command), b.command).toBeDefined();
			expect(helped.has(b.command), b.command).toBe(true);
		}
		// Every nav command has metadata, takes the page target only (never
		// a row's context menu) and no always-on default keys
		// Kept apart from COMMAND_META (the popup's): no id in both tables
		const ids = [...COMMAND_META, ...NAV_META].map((m) => m.id);
		expect(new Set(ids).size).toBe(ids.length);
		for (const meta of NAV_META) {
			expect(Object.isFrozen(meta)).toBe(true);
			expect(meta.targets).toEqual(["global"]);
			expect(meta.defaultKeys).toBeUndefined();
			expect(registry.get(meta.id)).toBeDefined();
		}
		const onTab = { kind: "tab", sessionId: "s", tabId: "t" } as const;
		const onSession = { kind: "session", sessionId: "s" } as const;
		for (const target of [onTab, onSession]) {
			expect(
				registry.itemsFor(target).filter((c) => c.id.startsWith("nav.")),
			).toEqual([]);
		}
	});

	test("the cheat sheet shows each binding as its chords", () => {
		const rows = new Map(
			keyHelpTable().flatMap((s) => s.rows.map((r) => [r.label, r.keys])),
		);
		expect(rows.get("First / last row")).toEqual([["g", "g"], ["G"]]);
		expect(rows.get("Session color (in menu order)")).toEqual([["c", "1–9"]]);
		expect(
			rows.get(
				"Leave the search box, a control or a session, then clear the search",
			),
		).toEqual([["Esc"]]);
		const shiftEnter = rows.get("Open and switch to it")?.[1]?.[0];
		expect(shiftEnter).toMatch(/^(⇧|Shift\+)Enter$/);
	});

	test("tabist:keymap is validated when read (restores write back anything)", () => {
		// The leader and the overrides joined v1 later (F14, tests/leader.spec.ts)
		const defaults = { v: 1, vim: true, leader: "Space", overrides: {} };
		expect(DEFAULT_KEYMAP).toEqual(defaults);
		expect(parseStoredKeymap(undefined)).toEqual(defaults);
		expect(parseStoredKeymap({ v: 1, vim: false })).toEqual({
			...defaults,
			vim: false,
		});
		// Extra fields of a later v1 are ignored, not fatal
		expect(parseStoredKeymap({ v: 1, vim: false, later: [1] })).toEqual({
			...defaults,
			vim: false,
		});
		for (const bad of [
			null,
			"vim",
			42,
			[{ v: 1, vim: false }],
			{ vim: false },
			{ v: 2, vim: false },
			{ v: "1", vim: false },
			{ v: 1, vim: "no" },
			{ bindings: [{ keys: "g g", command: "feed.first" }] },
		]) {
			expect(parseStoredKeymap(bad), JSON.stringify(bad)).toEqual(defaults);
		}
	});
});

test.describe("vim keys on the timeline", () => {
	test("j/k move focus across rows and cards", async ({
		context,
		extensionId,
	}) => {
		const page = await openTimeline(
			context,
			extensionId,
			sessions(["s1", ["a", "b"]], ["s2", ["c", "d"]]),
		);
		await row(page, "a").focus();
		await page.keyboard.press("j");
		await expect(row(page, "b")).toBeFocused();
		// Past a card's last row into the next card
		await page.keyboard.press("j");
		await expect(row(page, "c")).toBeFocused();
		await page.keyboard.press("k");
		await expect(row(page, "b")).toBeFocused();
		await page.keyboard.press("k");
		await expect(row(page, "a")).toBeFocused();
		// The cursor is focus only: no row changed state
		await expect(page.locator(".tab-item.is-selected")).toHaveCount(0);

		// Nothing focused: j lands on a row on screen
		await page.evaluate(() => (document.activeElement as HTMLElement).blur());
		await page.keyboard.press("j");
		const focused = page.locator(".feed-content a.tab-title:focus");
		await expect(focused).toHaveCount(1);
		await expect(focused).toBeInViewport();
	});

	test("gg and G jump to the first and the last row", async ({
		context,
		extensionId,
	}) => {
		const page = await openTimeline(
			context,
			extensionId,
			sessions(["s1", ["a", "b"]], ["s2", ["c", "d"]], ["s3", ["e", "f"]]),
		);
		await row(page, "c").focus();
		await page.keyboard.press("G");
		await expect(row(page, "f")).toBeFocused();
		await page.keyboard.press("g");
		await page.keyboard.press("g");
		// The first row on the page (the open window's, in the Activity view)
		const first = page.locator(".feed-content a.tab-title").first();
		await expect(first).toBeFocused();
	});

	test("J/K move between sessions; h/l go up to the session, collapse and expand", async ({
		context,
		extensionId,
	}) => {
		const page = await openTimeline(
			context,
			extensionId,
			sessions(["s1", ["a", "b", "c"]], ["s2", ["d", "e"]]),
		);
		await row(page, "b").focus();
		await page.keyboard.press("J");
		await expect(row(page, "d")).toBeFocused();
		await page.keyboard.press("K");
		await expect(row(page, "a")).toBeFocused();

		const toggle = card(page, "s1").locator(".collapse-btn");
		const head = card(page, "s1").locator(".session-sticky-header");
		// h: up to the session first (the cursor is on the session), then
		// on it, collapse
		await page.keyboard.press("j");
		await expect(row(page, "b")).toBeFocused();
		await page.keyboard.press("h");
		await expect(head).toBeFocused();
		await expect(toggle).toHaveAttribute("aria-expanded", "true");
		await page.keyboard.press("h");
		await expect(toggle).toHaveAttribute("aria-expanded", "false");
		await expect(head).toBeFocused();
		await expect(card(page, "s1").locator(".tab-item")).toHaveCount(0);
		// l expands it and goes back down to the row h left
		await page.keyboard.press("l");
		await expect(toggle).toHaveAttribute("aria-expanded", "true");
		await expect(row(page, "b")).toBeFocused();

		await page.keyboard.press("h");
		await page.keyboard.press("h");
		await expect(toggle).toHaveAttribute("aria-expanded", "false");
		// A collapsed session is one stop: j goes on to the next session
		await page.keyboard.press("j");
		await expect(row(page, "d")).toBeFocused();
		await page.keyboard.press("k");
		await expect(head).toBeFocused();
		// Left and come back: l opens it at its first row
		await page.keyboard.press("l");
		await expect(toggle).toHaveAttribute("aria-expanded", "true");
		await expect(row(page, "a")).toBeFocused();
	});

	test("dd removes the row with undo; u undoes it", async ({
		context,
		extensionId,
	}) => {
		const page = await openTimeline(
			context,
			extensionId,
			sessions(["s1", ["a", "b", "c"]]),
		);
		const rows = card(page, "s1").locator(".tab-item");
		await row(page, "b").focus();
		await page.keyboard.press("d");
		await page.keyboard.press("d");
		await expect(rows).toHaveCount(2);
		await expect(row(page, "b")).toHaveCount(0);
		// The cursor moves on to the next row
		await expect(row(page, "c")).toBeFocused();
		await expect(page.locator(".global-toast")).toContainText("removed");

		await page.keyboard.press("u");
		await expect(rows).toHaveCount(3);
		await expect(row(page, "b")).toBeVisible();
		await expect
			.poll(async () =>
				(await readStoredSessions(page))[0]?.tabs.map((t) => t.id),
			)
			.toEqual(["a", "b", "c"]);
	});

	test("x selects, s stars, p pins, o opens", async ({
		context,
		extensionId,
	}) => {
		const page = await openTimeline(
			context,
			extensionId,
			sessions(["s1", ["a", "b"]]),
		);
		const item = card(page, "s1").locator('.tab-item[data-tab-id="a"]');
		await row(page, "a").focus();

		await page.keyboard.press("x");
		await expect(item).toHaveClass(/is-selected/);
		await expect(page.locator(".batch-count-badge")).toContainText("1");
		await page.keyboard.press("x");
		await expect(item).not.toHaveClass(/is-selected/);

		await page.keyboard.press("s");
		await expect(item).toHaveClass(/is-starred/);
		// Each command puts the cursor back once its write lands: let it land
		// before the next key, as a person's typing would
		await expect
			.poll(async () => (await readStoredSessions(page))[0]?.tabs[0]?.starred)
			.toBe(true);
		await page.keyboard.press("p");
		await expect(card(page, "s1")).toHaveClass(/is-pinned/);
		await expect
			.poll(async () => (await readStoredSessions(page))[0]?.pinned)
			.toBe(true);
		// Pinning moves the card to the Pinned group: the cursor follows it
		await expect(row(page, "a")).toBeFocused();

		// Opened in the background: the row is marked, the timeline keeps focus
		await page.keyboard.press("o");
		await expect(item).toHaveClass(/is-opened/);
		await expect(row(page, "a")).toBeFocused();
		expect(page.url()).toContain("/src/timeline/index.html");
	});

	test("r, t and c 1-9 ask the card to edit (tabist:card-edit)", async ({
		context,
		extensionId,
	}) => {
		const page = await openTimeline(
			context,
			extensionId,
			sessions(["s1", ["a"]]),
		);
		await card(page, "s1").evaluate((el, name) => {
			const seen: unknown[] = [];
			(window as unknown as { cardEdits: unknown[] }).cardEdits = seen;
			el.addEventListener(name, (e) => {
				seen.push({
					detail: (e as CustomEvent).detail,
					bubbles: e.bubbles,
				});
			});
		}, CARD_EDIT_EVENT);
		// r and t open the card's editors (focus moves into them), so each
		// command starts from the row again and Esc cancels what it opened
		const editors: Record<string, string> = {
			r: ".title-input",
			t: ".tag-input",
		};
		for (const keys of [["r"], ["t"], ["c", "3"], ["c", "0"]]) {
			await row(page, "a").focus();
			for (const k of keys) await page.keyboard.press(k);
			const editor = editors[keys[0]];
			if (editor) {
				await expect(card(page, "s1").locator(editor)).toBeFocused();
				await page.keyboard.press("Escape");
				await expect(card(page, "s1").locator(editor)).toHaveCount(0);
			}
		}
		const edits = await page.evaluate(
			() => (window as unknown as { cardEdits: unknown[] }).cardEdits,
		);
		expect(edits).toEqual([
			{ detail: { kind: "rename" }, bubbles: false },
			{ detail: { kind: "tag" }, bubbles: false },
			{ detail: { kind: "color", color: "yellow" }, bubbles: false },
			{ detail: { kind: "color", color: null }, bubbles: false },
		]);
	});

	test("/ focuses the search; keys typed in a field stay the field's", async ({
		context,
		extensionId,
	}) => {
		const page = await openTimeline(
			context,
			extensionId,
			sessions(["s1", ["a", "b"]]),
		);
		const search = page.locator("#main-search-input");
		await row(page, "a").focus();
		await page.keyboard.press("/");
		await expect(search).toBeFocused();
		await expect(search).toHaveValue("");
		await page.keyboard.type("jk dd?");
		await expect(search).toHaveValue("jk dd?");
		await expect(search).toBeFocused();
		await expect(page.locator(".key-hints-dialog")).toHaveCount(0);
	});

	test("Esc leaves the search box: its list first, then the field; j resumes from the last row", async ({
		context,
		extensionId,
	}) => {
		const page = await openTimeline(
			context,
			extensionId,
			sessions(["s1", ["a", "b", "c"]]),
		);
		const search = page.locator("#main-search-input");
		await row(page, "b").focus();
		await page.keyboard.press("/");
		await expect(search).toBeFocused();
		await page.keyboard.type("Tab");
		const list = page.locator(".top-matches-panel");
		await expect(list).toBeVisible();

		// The search's own Esc comes first: the list closes, the field keeps focus
		await page.keyboard.press("Escape");
		await expect(list).toHaveCount(0);
		await expect(search).toBeFocused();
		// The next leaves the field (insert → normal mode), query kept: the
		// row that had the cursor takes it back, with its focus ring
		await page.keyboard.press("Escape");
		await expect(search).not.toBeFocused();
		await expect(search).toHaveValue("Tab");
		await expect(row(page, "b")).toBeFocused();
		expect(
			await row(page, "b").evaluate((el) => el.matches(":focus-visible")),
		).toBe(true);
		// Every vim key acts on it at once, and j moves on from it
		await page.keyboard.press("x");
		await expect(page.locator(".tab-item.is-selected")).toHaveCount(1);
		await page.keyboard.press("j");
		await expect(row(page, "c")).toBeFocused();

		// Without a cursor before it, j lands on a row on screen
		await page.reload();
		await expect(page.locator(".session-card")).toHaveCount(1);
		await waitForVimKeys(page);
		await page.keyboard.press("/");
		await expect(search).toBeFocused();
		await page.keyboard.press("Escape");
		await expect(search).not.toBeFocused();
		await page.keyboard.press("j");
		const focused = page.locator(".feed-content a.tab-title:focus");
		await expect(focused).toHaveCount(1);
		await expect(focused).toBeInViewport();
	});

	test("Esc chain from the search box: list, field (filter kept, j walks matches), then the filter", async ({
		context,
		extensionId,
	}) => {
		const page = await openTimeline(
			context,
			extensionId,
			sessions(
				["s1", ["alpha", "beta", "betamax", "gamma"]],
				["s2", ["delta"]],
			),
		);
		const search = page.locator("#main-search-input");
		const cards = page.locator(".session-card:visible");
		const rows = page.locator(".session-card .tab-item:visible");
		await page.keyboard.press("/");
		await expect(search).toBeFocused();
		await page.keyboard.type("beta");
		const list = page.locator(".top-matches-panel");
		await expect(list).toBeVisible();
		await expect(cards).toHaveCount(1);
		await expect(rows).toHaveCount(2);

		// 1. The list closes; the field keeps focus and query
		await page.keyboard.press("Escape");
		await expect(list).toHaveCount(0);
		await expect(search).toBeFocused();
		await expect(search).toHaveValue("beta");

		// 2. The field is left with the filter on; j walks the matches only
		await page.keyboard.press("Escape");
		await expect(search).not.toBeFocused();
		await expect(search).toHaveValue("beta");
		await page.keyboard.press("j");
		const focused = page.locator(".feed-content a.tab-title:focus");
		await expect(focused).toHaveCount(1);
		await page.keyboard.press("j");
		await page.keyboard.press("j");
		await expect(row(page, "betamax")).toBeFocused();
		await page.keyboard.press("k");
		await expect(row(page, "beta")).toBeFocused();
		await expect(rows).toHaveCount(2);

		// 3. With nothing left to release (a row is the cursor), Esc clears
		// the query and its filter
		await page.keyboard.press("Escape");
		await expect(search).toHaveValue("");
		await expect(cards).toHaveCount(2);
		await expect(rows).toHaveCount(5);
		await expect(row(page, "beta")).toBeFocused();

		// With no query, nothing focused: Esc does nothing more
		await page
			.locator(".feed-content a.tab-title:focus")
			.evaluate((el) => (el as HTMLElement).blur());
		await page.keyboard.press("Escape");
		await expect(search).toHaveValue("");

		// Nothing focused and a query active: Esc clears it too
		await search.fill("gamma");
		await expect(rows).toHaveCount(1);
		await search.evaluate((el) => (el as HTMLElement).blur());
		await page.keyboard.press("Escape");
		await expect(search).toHaveValue("");
		await expect(rows).toHaveCount(5);
	});

	test("Esc releases a control outside the feed, after clearing the selection", async ({
		context,
		extensionId,
	}) => {
		const page = await openTimeline(
			context,
			extensionId,
			sessions(["s1", ["a", "b", "c"]]),
		);
		await row(page, "b").focus();
		await page.keyboard.press("x");
		await expect(page.locator(".tab-item.is-selected")).toHaveCount(1);

		// A rail item has focus (clicked, say)
		const railItem = page.locator(".left-rail .nav-item").first();
		await railItem.focus();
		// A non-empty selection is cleared first, the focus stays
		await page.keyboard.press("Escape");
		await expect(page.locator(".tab-item.is-selected")).toHaveCount(0);
		await expect(railItem).toBeFocused();
		// Then Esc hands the focus back to the last row, and k moves on
		await page.keyboard.press("Escape");
		await expect(railItem).not.toBeFocused();
		await expect(row(page, "b")).toBeFocused();
		await page.keyboard.press("k");
		await expect(row(page, "a")).toBeFocused();

		// A row already is the cursor: Esc leaves it alone
		await page.keyboard.press("Escape");
		await expect(row(page, "a")).toBeFocused();

		// An open menu closes first; the focus goes back to its trigger
		const card = page.locator(".session-card");
		await card.locator(".session-sticky-header").hover();
		await card.locator(".btn-more").click();
		await expect(card.locator(".more-menu")).toBeVisible();
		await page.keyboard.press("Escape");
		await expect(card.locator(".more-menu")).toHaveCount(0);
		await expect(card.locator(".btn-more")).toBeFocused();
		// The trigger is in the feed: j moves on from it
		await page.keyboard.press("j");
		await expect(row(page, "a")).toBeFocused();
	});

	test("Esc in the search box leaves the field before clearing the selection", async ({
		context,
		extensionId,
	}) => {
		const page = await openTimeline(
			context,
			extensionId,
			sessions(["s1", ["a", "b", "c"]]),
		);
		const selected = page.locator(".tab-item.is-selected");
		await row(page, "b").focus();
		await page.keyboard.press("x");
		await expect(selected).toHaveCount(1);
		await page.keyboard.press("/");
		await expect(page.locator("#main-search-input")).toBeFocused();

		// Keys typed in the field stay the field's: Esc leaves it, the
		// selection stays
		await page.keyboard.press("Escape");
		await expect(row(page, "b")).toBeFocused();
		await expect(selected).toHaveCount(1);
		// The next Esc (on the row) clears the selection
		await page.keyboard.press("Escape");
		await expect(selected).toHaveCount(0);
		await expect(row(page, "b")).toBeFocused();
	});

	test("Esc after scrolling away from the last row starts again on screen", async ({
		context,
		extensionId,
	}) => {
		const specs = Array.from(
			{ length: 30 },
			(_, i) =>
				[`s${i}`, [`a${i}`, `b${i}`, `c${i}`, `d${i}`]] as [string, string[]],
		);
		const page = await openTimeline(context, extensionId, sessions(...specs));
		const search = page.locator("#main-search-input");
		await row(page, "a0").focus();
		await page.keyboard.press("/");
		await expect(search).toBeFocused();
		// The feed scrolls far below the row that had the cursor
		await page.mouse.move(400, 400);
		await page.mouse.wheel(0, 1500);
		await expect(row(page, "a0")).not.toBeInViewport();

		await page.keyboard.press("Escape");
		await expect(search).not.toBeFocused();
		await expect(row(page, "a0")).not.toBeFocused();
		// j starts from the screen the user is looking at, not back at a0
		await page.keyboard.press("j");
		const focused = page.locator(".feed-content a.tab-title:focus");
		await expect(focused).toHaveCount(1);
		await expect(focused).toBeInViewport();
		await expect(row(page, "a0")).not.toBeInViewport();
	});

	test("Esc closes an open popover first, then releases its toggle", async ({
		context,
		extensionId,
	}) => {
		const page = await openTimeline(
			context,
			extensionId,
			sessions(["s1", ["a", "b"]]),
		);
		await row(page, "a").focus();
		const toggle = page.locator(".btn-date-toggle");
		await toggle.click();
		const popover = page.locator(".date-popover");
		await expect(popover).toBeVisible();

		// The popover's Esc comes first; the toggle keeps the focus
		await page.keyboard.press("Escape");
		await expect(popover).toHaveCount(0);
		await expect(toggle).toBeFocused();
		// Then Esc leaves the toggle for the row that had the cursor
		await page.keyboard.press("Escape");
		await expect(row(page, "a")).toBeFocused();
		await page.keyboard.press("j");
		await expect(row(page, "b")).toBeFocused();
	});

	test("? lists the keys; . opens the row's action menu", async ({
		context,
		extensionId,
	}) => {
		const page = await openTimeline(
			context,
			extensionId,
			sessions(["s1", ["a", "b"]]),
		);
		await row(page, "a").focus();
		await page.keyboard.press("?");
		const sheet = page.locator(".key-hints-dialog");
		await expect(sheet).toBeVisible();
		await expect(sheet).toContainText("Next / previous row");
		await expect(sheet.locator(".key-hints-close")).toBeFocused();
		// The modal keeps the page's keys away: j does not move the cursor
		await page.keyboard.press("j");
		await page.keyboard.press("Escape");
		await expect(sheet).toHaveCount(0);
		await expect(row(page, "a")).toBeFocused();

		await page.keyboard.press(".");
		const menu = page.locator(".action-menu");
		await expect(menu).toBeVisible();
		await expect(menu.locator('[role="menuitem"]').first()).toBeFocused();
		// Letters inside the menu stay the menu's
		await page.keyboard.press("j");
		await expect(menu).toBeVisible();
		await page.keyboard.press("Escape");
		await expect(menu).toHaveCount(0);
	});

	test("a key typed in a menu never completes a sequence after it", async ({
		context,
		extensionId,
	}) => {
		const page = await openTimeline(
			context,
			extensionId,
			sessions(["s1", ["a", "b", "c"]]),
		);
		const rows = card(page, "s1").locator(".tab-item");
		await row(page, "b").focus();
		await page.keyboard.press(".");
		const menu = page.locator(".action-menu");
		await expect(menu.locator('[role="menuitem"]').first()).toBeFocused();
		// `d` in the menu, then Esc (which the menu keeps to itself) …
		await page.keyboard.press("d");
		await page.keyboard.press("Escape");
		await expect(menu).toHaveCount(0);
		await expect(row(page, "b")).toBeFocused();
		// … then `d` on the row is a fresh prefix, not the end of `d d`: the
		// `j` after it moves on (d j → j) and nothing is deleted
		await page.keyboard.press("d");
		await page.keyboard.press("j");
		await expect(row(page, "c")).toBeFocused();
		await expect(rows).toHaveCount(3);
		await expect(page.locator(".global-toast")).toHaveCount(0);
	});

	test("y copies the session in the last-used format", async ({
		context,
		extensionId,
	}) => {
		const page = await openTimeline(
			context,
			extensionId,
			sessions(["s1", ["a", "b"]]),
		);
		await row(page, "b").focus();
		await page.keyboard.press("y");
		await expect(page.locator(".global-toast")).toContainText(
			"Copied as Markdown list",
		);
		const text = await page.evaluate(() => navigator.clipboard.readText());
		expect(text).toContain(`[Tab a](${TEST_ORIGIN}/a)`);
		expect(text).toContain(`[Tab b](${TEST_ORIGIN}/b)`);

		await page.keyboard.press("Y");
		const copyAs = card(page, "s1").locator(".dropdown-menu");
		await expect(copyAs).toBeVisible();
		await expect(copyAs.locator('[role="menuitem"]').first()).toBeFocused();
	});

	test("j and G mount more of a partly mounted feed", async ({
		context,
		extensionId,
	}) => {
		const CARDS = 20;
		const ROWS = 60;
		const many: [string, string[]][] = Array.from({ length: CARDS }, (_, i) => [
			`m${i}`,
			Array.from({ length: ROWS }, (_, j) => `m${i}-${j}`),
		]);
		const page = await context.newPage();
		await page.goto(
			`chrome-extension://${extensionId}/src/timeline/index.html`,
		);
		await seed(page, sessions(...many));
		// Idle time never comes, so the feed stays partly mounted (no race
		// with the idle-time mount): only the keys under test mount more
		await page.addInitScript(() => {
			window.requestIdleCallback = () => 0;
		});
		await page.reload();
		await expect(page.locator(".session-card").first()).toBeVisible();
		await waitForVimKeys(page);
		const spacer = page.locator(".mount-spacer");
		await expect(spacer).toHaveCount(1);

		// j from the last mounted row, halfway through a card, mounts the
		// rest of that card and moves on to its next row
		const last = await page.evaluate(() => {
			const titles = document.querySelectorAll<HTMLElement>(
				".sessions-stream .tab-item a.tab-title",
			);
			const el = titles[titles.length - 1];
			// No scroll: a scroll would mount more on its own
			el?.focus({ preventScroll: true });
			return el?.closest<HTMLElement>(".tab-item")?.dataset.tabId ?? "";
		});
		const [, cardIndex, rowIndex] = /^m(\d+)-(\d+)$/.exec(last) ?? [];
		expect(Number(rowIndex), last).toBeLessThan(ROWS - 1);
		const next = `m${cardIndex}-${Number(rowIndex) + 1}`;
		await expect(row(page, next)).toHaveCount(0);
		await page.keyboard.press("j");
		await expect(row(page, next)).toBeFocused();
		await expect(spacer).toHaveCount(1);

		// G mounts everything and lands on the very last row
		const lastRow = `m${CARDS - 1}-${ROWS - 1}`;
		await expect(row(page, lastRow)).toHaveCount(0);
		await page.keyboard.press("G");
		await expect(row(page, lastRow)).toBeFocused();
		await expect(row(page, lastRow)).toBeInViewport();
		await expect(spacer).toHaveCount(0);
		await page.keyboard.press("k");
		await expect(row(page, `m${CARDS - 1}-${ROWS - 2}`)).toBeFocused();
	});
});

test.describe("turning vim keys off (WCAG 2.1.4)", () => {
	test("the stored switch turns every letter off, live", async ({
		context,
		extensionId,
	}) => {
		const page = await openTimeline(
			context,
			extensionId,
			sessions(["s1", ["a", "b"]]),
		);
		await row(page, "a").focus();
		await storeKeymap(page, { v: 1, vim: false });
		for (const k of ["j", "?", "x", "s", "d", "d", "/"]) {
			await page.keyboard.press(k);
		}
		await expect(row(page, "a")).toBeFocused();
		await expect(page.locator(".key-hints-dialog")).toHaveCount(0);
		await expect(page.locator(".tab-item.is-selected")).toHaveCount(0);
		await expect(page.locator(".tab-item.is-starred")).toHaveCount(0);
		await expect(page.locator(".tab-item")).toHaveCount(2);
		// mod+K is not a single-key shortcut: it stays
		await page.keyboard.press("ControlOrMeta+k");
		await expect(page.locator("#main-search-input")).toBeFocused();

		await storeKeymap(page, { v: 1, vim: true });
		await row(page, "a").focus();
		await page.keyboard.press("j");
		await expect(row(page, "b")).toBeFocused();
	});

	test("off from the start: no key works before or after the read", async ({
		context,
		extensionId,
	}) => {
		const page = await context.newPage();
		await page.goto(
			`chrome-extension://${extensionId}/src/timeline/index.html`,
		);
		await seed(page, sessions(["s1", ["a", "b"]]), { v: 1, vim: false });
		const focusedRow = page.locator(".feed-content a.tab-title:focus");
		const sheet = page.locator(".key-hints-dialog");
		await page.reload();
		// Before the read: no wait at all. With nothing focused, a live `j`
		// would focus a row on screen; a default-on layer installed before
		// the read would answer here
		await page.keyboard.press("j");
		await page.keyboard.press("?");
		await expect(page.locator(".session-card")).toHaveCount(1);
		await page.keyboard.press("j");
		await page.keyboard.press("?");
		await expect(focusedRow).toHaveCount(0);
		await expect(sheet).toHaveCount(0);

		// After the read
		await afterStorageRead(page);
		await row(page, "a").focus();
		await page.keyboard.press("j");
		await page.keyboard.press("?");
		await expect(row(page, "a")).toBeFocused();
		await expect(sheet).toHaveCount(0);
	});

	test("a corrupted stored value falls back to vim keys on", async ({
		context,
		extensionId,
	}) => {
		const page = await context.newPage();
		await page.goto(
			`chrome-extension://${extensionId}/src/timeline/index.html`,
		);
		await seed(page, sessions(["s1", ["a", "b"]]), "vim please");
		await page.reload();
		await expect(page.locator(".session-card")).toHaveCount(1);
		await waitForVimKeys(page);
		await row(page, "a").focus();
		await page.keyboard.press("j");
		await expect(row(page, "b")).toBeFocused();
	});

	test("the Options Keyboard section stores the switch", async ({
		context,
		extensionId,
	}) => {
		const page = await context.newPage();
		await page.goto(`chrome-extension://${extensionId}/src/options/index.html`);
		await page.evaluate((key) => chrome.storage.local.remove(key), KEYMAP_KEY);
		await page.reload();
		await page.locator(".nav-item", { hasText: "Keyboard Navigation" }).click();
		const toggle = page.locator(".vim-keys-toggle");
		await expect(toggle).toBeChecked();
		await expect(page.locator(".keyboard-table")).toContainText("Undo");

		await toggle.uncheck();
		await expect
			.poll(() =>
				page.evaluate(
					async (key) => (await chrome.storage.local.get(key))[key],
					KEYMAP_KEY,
				),
			)
			.toEqual({ v: 1, vim: false });
		await page.reload();
		await page.locator(".nav-item", { hasText: "Keyboard Navigation" }).click();
		await expect(page.locator(".vim-keys-toggle")).not.toBeChecked();

		// Fields a later version added survive a toggle
		await page.evaluate(
			(key) =>
				chrome.storage.local.set({ [key]: { v: 1, vim: false, leader: "," } }),
			KEYMAP_KEY,
		);
		await expect(page.locator(".vim-keys-toggle")).not.toBeChecked();
		await page.locator(".vim-keys-toggle").check();
		await expect
			.poll(() =>
				page.evaluate(
					async (key) => (await chrome.storage.local.get(key))[key],
					KEYMAP_KEY,
				),
			)
			.toEqual({ v: 1, vim: true, leader: "," });
	});
});
