import type { BrowserContext, Page } from "@playwright/test";
import { effect, shallowRef } from "vue";
import {
	createKeymap,
	createSequenceMatcher,
	eventChord,
	formatKeys,
	type KeyEventLike,
	matchesChord,
	parseChord,
	parseSequence,
	SEQUENCE_TIMEOUT_MS,
} from "../src/commands/keymap";
import { COMMAND_META } from "../src/commands/meta";
import { NAV_META } from "../src/commands/navMeta";
import { createCommandRegistry } from "../src/commands/registry";
import type { CommandDeps, CommandTarget } from "../src/commands/types";
import { liveSourceId } from "../src/composables/useOpenWindows";
import { useTabSelection } from "../src/composables/useTabSelection";
import type { SessionCommands } from "../src/timeline/context/sessionCommands";
import type { Session, TabItem } from "../src/types/session";
import { expect, test } from "./fixtures";
import { seedSessions } from "./perf/harness";

/**
 * Roadmap F1 (docs/plans/2026-12-06-ideas-roadmap.md): the keymap grammar
 * and sequence matcher, the command registry, per-source tab selection
 * (D2, and J5: one select re-renders one card), and the key layers on the
 * timeline (one Esc closes a modal only; IME keys are ignored; mod+K).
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

const key = (k: string, extra: Partial<KeyEventLike> = {}): KeyEventLike => ({
	key: k,
	code: "",
	ctrlKey: false,
	altKey: false,
	shiftKey: false,
	metaKey: false,
	...extra,
});

test.describe("keymap grammar", () => {
	test("chords parse to one canonical form per platform", () => {
		expect(parseChord("$mod+k", true)).toBe("Meta+k");
		expect(parseChord("$mod+k", false)).toBe("Control+k");
		expect(parseChord("cmd+shift+K", true)).toBe("Shift+Meta+k");
		expect(parseChord("Alt+Ctrl+x", false)).toBe("Control+Alt+x");
		expect(parseChord("$mod++", false)).toBe("Control++");
		// Printable keys are matched as typed: Shift+j is J
		expect(parseChord("j")).toBe("j");
		expect(parseChord("J")).toBe("J");
		expect(parseChord("Shift+j")).toBe("J");
		expect(parseChord("?")).toBe("?");
		// Named keys and their aliases
		expect(parseChord("esc")).toBe("Escape");
		expect(parseChord("Shift+Enter")).toBe("Shift+Enter");
		expect(parseChord("up")).toBe("ArrowUp");
		expect(parseChord("F5")).toBe("F5");
	});

	test("bad chords are rejected", () => {
		expect(() => parseChord("Hyper+k")).toThrow(/modifier/);
		expect(() => parseChord("Shift+/")).toThrow(/shifted character/);
		expect(() => parseChord("Ctrl+Banana")).toThrow(/Unknown key/);
		expect(() => parseSequence("   ")).toThrow(/Empty/);
	});

	test("sequences expand <leader>", () => {
		expect(parseSequence("g g")).toEqual(["g", "g"]);
		expect(parseSequence("<leader> c r")).toEqual(["Space", "c", "r"]);
		expect(parseSequence("<leader> c", { leader: "," })).toEqual([",", "c"]);
		expect(parseSequence("$mod+k", { mac: true })).toEqual(["Meta+k"]);
	});

	test("events map to the chords they type", () => {
		expect(eventChord(key("k", { metaKey: true, code: "KeyK" }))).toBe(
			"Meta+k",
		);
		// Alt turns k into a symbol on a Mac: the physical key counts
		expect(eventChord(key("˚", { altKey: true, code: "KeyK" }))).toBe("Alt+k");
		expect(
			eventChord(key("K", { ctrlKey: true, shiftKey: true, code: "KeyK" })),
		).toBe("Control+Shift+k");
		expect(eventChord(key("J", { shiftKey: true, code: "KeyJ" }))).toBe("J");
		expect(eventChord(key("?", { shiftKey: true, code: "Slash" }))).toBe("?");
		expect(eventChord(key("Enter", { shiftKey: true }))).toBe("Shift+Enter");
		expect(eventChord(key(" ", { code: "Space" }))).toBe("Space");
		expect(eventChord(key("Shift", { shiftKey: true }))).toBeNull();
		expect(eventChord(key("Dead", { altKey: true }))).toBeNull();
		expect(
			matchesChord(key("k", { metaKey: true, code: "KeyK" }), "$mod+k", true),
		).toBe(true);
		expect(
			matchesChord(key("k", { ctrlKey: true, code: "KeyK" }), "$mod+k", true),
		).toBe(false);
	});

	test("display follows the platform", () => {
		expect(formatKeys("$mod+k", { mac: true })).toBe("⌘K");
		expect(formatKeys("$mod+k", { mac: false })).toBe("Ctrl+K");
		expect(formatKeys("$mod+Shift+k", { mac: true })).toBe("⇧⌘K");
		expect(formatKeys("g g", { mac: true })).toBe("g g");
		expect(formatKeys("<leader> c r", { mac: false })).toBe("Space c r");
		expect(formatKeys("Escape", { mac: false })).toBe("Esc");
		expect(formatKeys("Ctrl++", { mac: false })).toBe("Ctrl++");
	});
});

test.describe("keymap matching", () => {
	const keymap = createKeymap(
		[
			{ keys: "g g", command: "top" },
			{ keys: "G", command: "bottom" },
			{ keys: "x", command: "select" },
			{ keys: "<leader> c r", command: "color-red" },
			{ keys: "$mod+k", command: "search" },
		],
		{ mac: true },
	);

	test("sequences go pending, then match", () => {
		const m = createSequenceMatcher(keymap);
		expect(m.feed("g", 0)).toEqual({ kind: "pending" });
		expect(m.pending).toEqual(["g"]);
		expect(m.feed("g", 100)).toEqual({ kind: "match", command: "top" });
		expect(m.pending).toEqual([]);
		expect(m.feed("G", 200)).toEqual({ kind: "match", command: "bottom" });
		expect(m.feed("Space", 300)).toEqual({ kind: "pending" });
		expect(m.feed("c", 400)).toEqual({ kind: "pending" });
		expect(m.feed("r", 500)).toEqual({ kind: "match", command: "color-red" });
		expect(m.feed("Meta+k", 600)).toEqual({ kind: "match", command: "search" });
		expect(m.feed("q", 700)).toEqual({ kind: "none" });
	});

	test("a pending prefix times out, and a dead end starts over", () => {
		const m = createSequenceMatcher(keymap);
		m.feed("g", 0);
		// Too late for "g g": the second g starts a new sequence
		expect(m.feed("g", SEQUENCE_TIMEOUT_MS + 1)).toEqual({ kind: "pending" });
		// "g x" is not bound, "x" is
		expect(m.feed("x", SEQUENCE_TIMEOUT_MS + 2)).toEqual({
			kind: "match",
			command: "select",
		});
		m.feed("g", 5000);
		m.reset();
		expect(m.pending).toEqual([]);
	});

	test("keysFor, lookup and conflicts", () => {
		expect(keymap.keysFor("top")).toEqual(["g g"]);
		expect(keymap.lookup(["Space", "c", "r"])).toBe("color-red");
		expect(keymap.isPrefix(["Space", "c"])).toBe(true);
		expect(keymap.conflicts()).toEqual([]);

		const warnings: unknown[] = [];
		const warn = console.warn;
		console.warn = (...args: unknown[]) => warnings.push(args);
		const clashing = createKeymap([
			{ keys: "g", command: "go" },
			{ keys: "g g", command: "top" },
			{ keys: "d d", command: "delete" },
			{ keys: "d d", command: "duplicate" },
			{ keys: "Shift+Banana", command: "ignored" },
		]);
		console.warn = warn;
		// The unparsable binding is skipped with a warning, not fatal
		expect(warnings).toHaveLength(1);
		expect(clashing.bindings.map((b) => b.command)).not.toContain("ignored");
		expect(
			clashing
				.conflicts()
				.map((c) => `${c.kind}:${c.a.command}/${c.b.command}`),
		).toEqual(["prefix:go/top", "same:delete/duplicate"]);
	});
});

/** Stand-ins for the timeline root's dependencies */
function fakeDeps(sessions: Session[]) {
	const calls: string[] = [];
	const record =
		(name: string) =>
		(...args: unknown[]) => {
			calls.push(`${name}(${args.map((a) => JSON.stringify(a)).join(",")})`);
			return Promise.resolve();
		};
	const session = new Proxy({} as SessionCommands, {
		get: (_t, name) => record(String(name)),
	});
	const selection = useTabSelection(shallowRef(sessions), () => undefined);
	const deps: CommandDeps = {
		session,
		selection,
		feed: {} as CommandDeps["feed"],
		toast: {} as CommandDeps["toast"],
		findSession: (id) => sessions.find((s) => s.id === id),
	};
	return { deps, calls, selection };
}

test.describe("command registry", () => {
	const sessions = [
		session("s1", [tab("a"), tab("b", { starred: true })], { pinned: true }),
	];
	const onTab: CommandTarget = { kind: "tab", sessionId: "s1", tabId: "b" };
	const onSession: CommandTarget = { kind: "session", sessionId: "s1" };

	test("every in-page command has metadata and an implementation", () => {
		const { deps } = fakeDeps(sessions);
		const registry = createCommandRegistry(deps);
		// The vim commands' metadata is kept apart from COMMAND_META (F7)
		const inPage = [...COMMAND_META, ...NAV_META]
			.filter((m) => m.group !== "browser")
			.map((m) => m.id);
		expect(registry.commands.map((c) => c.id).sort()).toEqual(
			[...inPage].sort(),
		);
		expect(registry.keysFor("focus_search")).toEqual(["$mod+k"]);
		expect(registry.keysFor("session.restore")).toEqual([]);
	});

	test("commands delegate to SessionCommands and the selection", () => {
		const { deps, calls, selection } = fakeDeps(sessions);
		const registry = createCommandRegistry(deps);

		expect(registry.run("session.restore", onSession)).toBe(true);
		expect(registry.run("tab.open_foreground", onTab)).toBe(true);
		expect(registry.run("tab.toggle_star", onTab)).toBe(true);
		expect(calls).toEqual([
			'restore("s1")',
			`openTab("${TEST_ORIGIN}/b",false,"s1","b")`,
			'toggleStarTab("s1","b")',
		]);

		expect(registry.get("tab.toggle_star")?.checked?.(onTab)).toBe(true);
		expect(registry.get("session.toggle_pin")?.checked?.(onSession)).toBe(true);
		expect(registry.run("tab.toggle_select", onTab)).toBe(true);
		expect(selection.isSelected("s1", "b")).toBe(true);
		expect(registry.canRun("selection.clear", { kind: "selection" })).toBe(
			true,
		);
		registry.run("selection.clear", { kind: "selection" });
		expect(selection.count.value).toBe(0);
		expect(registry.canRun("selection.clear", { kind: "selection" })).toBe(
			false,
		);
	});

	test("targets decide what runs and what menus list", () => {
		const { deps } = fakeDeps(sessions);
		const registry = createCommandRegistry(deps);
		// Wrong kind of target, unknown session or tab, unknown command
		expect(registry.run("session.restore", onTab)).toBe(false);
		expect(
			registry.canRun("session.restore", { kind: "session", sessionId: "x" }),
		).toBe(false);
		expect(
			registry.canRun("tab.open", { kind: "tab", sessionId: "s1", tabId: "z" }),
		).toBe(false);
		expect(registry.run("nope", onSession)).toBe(false);

		expect(registry.itemsFor(onTab).every((c) => c.group === "tab")).toBe(true);
		expect(registry.itemsFor(onSession).map((c) => c.id)).toContain(
			"session.delete",
		);
	});
});

test.describe("tab selection (D2, J5)", () => {
	// One open window's rows, as the timeline keys them
	const LIVE = liveSourceId(3);

	function setup() {
		const sessions = shallowRef([
			session("s1", [tab("shared"), tab("a"), tab("b"), tab("c")]),
			session("s2", [tab("shared"), tab("d")]),
		]);
		const live = [{ id: 7, url: `${TEST_ORIGIN}/live`, title: "Live" }];
		return useTabSelection(sessions, (id) => (id === LIVE ? live : undefined));
	}

	test("selection is keyed by the (source, tab) pair", () => {
		const sel = setup();
		sel.toggle("s1", "shared");
		expect(sel.isSelected("s1", "shared")).toBe(true);
		expect(sel.isSelected("s2", "shared")).toBe(false);
		sel.toggle("s2", "shared");
		expect(sel.count.value).toBe(2);
		sel.toggle("s1", "shared");
		expect(sel.isSelected("s2", "shared")).toBe(true);
		expect(sel.count.value).toBe(1);

		// Live rows by Chrome tab id, numbers or strings alike
		sel.toggle(LIVE, 7);
		expect(sel.isSelected(LIVE, "7")).toBe(true);
		expect(sel.items().map((i) => `${i.sessionId}:${i.tabId}`)).toEqual([
			"s2:shared",
			"window:3:7",
		]);
		expect(sel.items()[1].activeWindowTabId).toBe(7);
	});

	test("ranges, select-all and clear", () => {
		const sel = setup();
		sel.toggle("s1", "a");
		sel.toggle("s1", "c", { range: true });
		expect(sel.items().map((i) => i.tabId)).toEqual(["a", "b", "c"]);
		// A range on a live row toggles it
		sel.toggle(LIVE, 7, { range: true });
		expect(sel.count.value).toBe(4);

		sel.toggleAll("s2");
		expect(sel.isSelected("s2", "d")).toBe(true);
		sel.toggleAll("s2");
		expect(sel.isSelected("s2", "d")).toBe(false);

		sel.clear();
		expect(sel.count.value).toBe(0);
		expect(sel.items()).toEqual([]);
		expect(sel.isSelected("s1", "a")).toBe(false);
	});

	test("a reader of one source re-runs only when that source changes", () => {
		const sel = setup();
		const runs = { s1: 0, s2: 0 };
		// Like a card render: reads its own rows only
		effect(() => {
			sel.isSelected("s1", "a");
			runs.s1++;
		});
		effect(() => {
			sel.isSelected("s2", "d");
			runs.s2++;
		});
		expect(runs).toEqual({ s1: 1, s2: 1 });

		sel.toggle("s1", "b");
		sel.toggle("s1", "c");
		expect(runs).toEqual({ s1: 3, s2: 1 });
		sel.toggle("s2", "shared");
		expect(runs).toEqual({ s1: 3, s2: 2 });
		// Toggling a missing tab changes nothing and re-runs nobody
		sel.toggle("s1", "missing");
		expect(runs).toEqual({ s1: 3, s2: 2 });
	});
});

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

test.describe("key layers on the timeline", () => {
	test("one Esc closes the dedup modal only; the next clears the selection", async ({
		context,
		extensionId,
	}) => {
		const page = await openTimeline(context, extensionId, [
			session("s1", [tab("a"), tab("b")]),
		]);
		const badge = page.locator(".batch-count-badge");
		const modal = page.locator(".modal-dialog");

		await page.locator(".session-card .tab-checkbox").first().click();
		await expect(badge).toContainText("1");
		await page.locator(".btn-find-duplicates").click();
		await expect(modal).toBeVisible();

		// The modal's layer takes Esc (and keeps mod+K from the page behind)
		await page.keyboard.press("ControlOrMeta+k");
		await expect(page.locator("#main-search-input")).not.toBeFocused();
		await page.keyboard.press("Escape");
		await expect(modal).toHaveCount(0);
		await expect(badge).toContainText("1");

		await page.keyboard.press("Escape");
		await expect(page.locator(".batch-action-bar")).toHaveCount(0);
		await expect(page.locator(".tab-item.is-selected")).toHaveCount(0);
	});

	test("IME composition and held keys are ignored", async ({
		context,
		extensionId,
	}) => {
		const page = await openTimeline(context, extensionId, [
			session("s1", [tab("a"), tab("b")]),
		]);
		const badge = page.locator(".batch-count-badge");
		await page.locator(".session-card .tab-checkbox").first().click();
		await expect(badge).toContainText("1");

		for (const init of [
			{ isComposing: true },
			{ keyCode: 229 },
			{ repeat: true },
		]) {
			await page.evaluate((extra) => {
				const event = new KeyboardEvent("keydown", {
					key: "Escape",
					bubbles: true,
					cancelable: true,
					...extra,
				});
				// keyCode is read-only in the init dictionary of some builds
				if ("keyCode" in extra) {
					Object.defineProperty(event, "keyCode", { value: extra.keyCode });
				}
				(document.activeElement ?? document.body).dispatchEvent(event);
			}, init);
		}
		await page.waitForTimeout(200);
		await expect(badge).toContainText("1");

		await page.keyboard.press("Escape");
		await expect(page.locator(".batch-action-bar")).toHaveCount(0);
	});

	test("mod+K focuses the search from a row and from a text field", async ({
		context,
		extensionId,
	}) => {
		const page = await openTimeline(context, extensionId, [
			session("s1", [tab("a"), tab("b")]),
		]);
		const search = page.locator("#main-search-input");
		const card = page.locator(".session-card");

		await card.locator(".tab-title").first().focus();
		await page.keyboard.press("ControlOrMeta+k");
		await expect(search).toBeFocused();

		// In a text field only modifier chords count, so mod+K still works
		await card.locator(".session-title").dblclick();
		const title = card.locator(".title-input");
		await expect(title).toBeFocused();
		await page.keyboard.press("ControlOrMeta+k");
		await expect(search).toBeFocused();
		await page.keyboard.type("k");
		await expect(search).toHaveValue("k");
	});

	test("Esc in a text field stays with the field", async ({
		context,
		extensionId,
	}) => {
		const page = await openTimeline(context, extensionId, [
			session("s1", [tab("a"), tab("b")]),
		]);
		const card = page.locator(".session-card");
		await card.locator(".tab-checkbox").first().click();

		await card.locator(".session-title").dblclick();
		await card.locator(".title-input").press("Escape");
		await expect(card.locator(".title-input")).toHaveCount(0);
		await expect(page.locator(".batch-count-badge")).toContainText("1");
	});

	test("one Esc closes the date popover only; the next clears the selection", async ({
		context,
		extensionId,
	}) => {
		const page = await openTimeline(context, extensionId, [
			session("s1", [tab("a"), tab("b")]),
		]);
		const badge = page.locator(".batch-count-badge");
		const popover = page.locator(".date-popover");
		const toggle = page.locator(".btn-date-toggle");
		await page.locator(".session-card .tab-checkbox").first().click();
		await expect(badge).toContainText("1");

		// Focus on the toggle (outside the popover), then on a preset inside it
		for (const focusPreset of [false, true]) {
			await toggle.click();
			await expect(popover).toBeVisible();
			if (focusPreset) await popover.locator(".date-preset").first().focus();
			await page.keyboard.press("Escape");
			await expect(popover).toHaveCount(0);
			await expect(toggle).toBeFocused();
			await expect(badge).toContainText("1");
		}

		await page.keyboard.press("Escape");
		await expect(page.locator(".batch-action-bar")).toHaveCount(0);
	});
});

test.describe("selecting rows on the timeline", () => {
	test("shift-click on a row's text extends the selection (long titles)", async ({
		context,
		extensionId,
	}) => {
		const long = " that goes on and on".repeat(12);
		const longTab = (id: string) =>
			tab(id, {
				title: `Tab ${id}${long}`,
				url: `${TEST_ORIGIN}/${id}/${"segment/".repeat(16)}`,
			});
		const page = await openTimeline(context, extensionId, [
			session("s1", ["a", "b", "c", "d", "e", "f"].map(longTab)),
		]);
		const rows = page.locator(".session-card .tab-item");
		const selected = page.locator(".session-card .tab-item.is-selected");

		// A press on the URL text blurs the focused checkbox: the click must
		// still land on the row, not on the card
		await rows.nth(0).locator(".tab-checkbox").click();
		await rows
			.nth(2)
			.locator(".tab-url")
			.click({ modifiers: ["Shift"] });
		await expect(selected).toHaveCount(3);

		// The row's padding, left of the checkbox
		await rows.nth(1).locator(".tab-checkbox").click(); // focus it again
		await expect(selected).toHaveCount(2);
		await rows.nth(4).click({ modifiers: ["Shift"], position: { x: 2, y: 8 } });
		// From the last selected row (c) to e: a, c, d, e
		await expect(selected).toHaveCount(4);

		// A plain click on the URL text toggles while tabs are selected
		await rows.nth(1).locator(".tab-checkbox").focus();
		await rows.nth(5).locator(".tab-url").click();
		await expect(rows.nth(5)).toHaveClass(/is-selected/);
		await expect(selected).toHaveCount(5);
	});

	test("J5: selecting a row re-renders that card only", async ({
		context,
		extensionId,
	}) => {
		const page = await openTimeline(context, extensionId, [
			session("s1", [tab("x1"), tab("x2")], { createdAt: Date.now() - 1000 }),
			session("s2", [tab("y1"), tab("y2")], { createdAt: Date.now() - 2000 }),
			session("s3", [tab("z1"), tab("z2")], { createdAt: Date.now() - 3000 }),
		]);

		// Each SessionCard instance's last rendered tree (from the app's root
		// vnode); a re-render replaces it
		const snapshot = () =>
			page.evaluate(async () => {
				// Let pending frames (and the observers they deliver) run first
				await new Promise((resolve) =>
					requestAnimationFrame(() => requestAnimationFrame(resolve)),
				);
				type Instance = {
					type: { __name?: string };
					props: Record<string, unknown>;
					subTree: VNode;
				};
				type VNode = { component?: Instance | null; children?: unknown };
				const w = window as unknown as {
					__cards?: Map<string, unknown>;
				};
				const root = (
					document.getElementById("app") as unknown as { _vnode: VNode }
				)._vnode;
				const cards = new Map<string, unknown>();
				const walk = (v: VNode | null | undefined) => {
					if (!v) return;
					const c = v.component;
					if (c) {
						if (c.type.__name === "SessionCard") {
							cards.set((c.props.session as { id: string }).id, c.subTree);
						}
						walk(c.subTree);
						return;
					}
					if (Array.isArray(v.children)) {
						for (const child of v.children) {
							if (child && typeof child === "object") walk(child as VNode);
						}
					}
				};
				walk(root);
				const before = w.__cards;
				w.__cards = cards;
				const rerendered = [...cards.keys()].filter(
					(id) => before && before.get(id) !== cards.get(id),
				);
				return { count: cards.size, rerendered };
			});

		// Settle: every card near the viewport has built its row actions, and
		// the cards stop re-rendering on their own
		await expect(page.locator(".tab-item .btn-tab-note")).toHaveCount(6);
		expect((await snapshot()).count).toBe(3);
		await expect
			.poll(async () => (await snapshot()).rerendered, { intervals: [500] })
			.toEqual([]);

		const rows = (id: string) =>
			page.locator(`.session-card[data-session-id="${id}"] .tab-item`);

		// The first selection (the feed switches to selection mode)…
		await rows("s2").nth(0).locator(".tab-checkbox").click();
		await expect(rows("s2").nth(0)).toHaveClass(/is-selected/);
		await page.waitForTimeout(100);
		expect((await snapshot()).rerendered).toEqual(["s2"]);

		// …more in the same card, and then in another one
		await rows("s2").nth(1).click();
		await expect(rows("s2").nth(1)).toHaveClass(/is-selected/);
		await page.waitForTimeout(100);
		expect((await snapshot()).rerendered).toEqual(["s2"]);

		await rows("s1").nth(1).locator(".tab-checkbox").click();
		await expect(rows("s1").nth(1)).toHaveClass(/is-selected/);
		await page.waitForTimeout(100);
		expect((await snapshot()).rerendered).toEqual(["s1"]);

		// Clearing re-renders just the cards that had a selection
		await page.keyboard.press("Escape");
		await expect(page.locator(".tab-item.is-selected")).toHaveCount(0);
		await page.waitForTimeout(100);
		expect((await snapshot()).rerendered.sort()).toEqual(["s1", "s2"]);
	});
});
