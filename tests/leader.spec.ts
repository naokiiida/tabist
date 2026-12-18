import type { BrowserContext, Page } from "@playwright/test";
import { shallowRef } from "vue";
import {
	applyOverrides,
	bindingFromChords,
	createKeymap,
	isValidBinding,
	LEADER_BINDINGS,
	LEADER_CHOICES,
	parseSequence,
	SEQUENCE_TIMEOUT_MS,
	WHICH_KEY_DELAY_MS,
	whichKeyItems,
} from "../src/commands/keymap";
import { createCommandRegistry } from "../src/commands/registry";
import type { CommandDeps } from "../src/commands/types";
import {
	DEFAULT_BINDINGS,
	DEFAULT_KEYMAP,
	parseStoredKeymap,
	userBindings,
} from "../src/composables/useKeymapPrefs";
import { useTabSelection } from "../src/composables/useTabSelection";
import { KEYMAP_KEY } from "../src/storage/preferences";
import type { SessionCommands } from "../src/timeline/context/sessionCommands";
import type { Session, TabItem } from "../src/types/session";
import { expect, test } from "./fixtures";
import { readStoredSessions, seedSessions } from "./perf/harness";

/**
 * Roadmap F14 (docs/plans/2026-12-06-ideas-roadmap.md §5): the leader key
 * (Space by default) and its which-key popover on the timeline, and the
 * Options keymap editor (record, conflicts, reset, vim switch, leader
 * choice). `tabist:keymap` grows within v1:
 * `{ v: 1, vim, leader?, overrides? }`, differences only.
 */

const TEST_ORIGIN = "https://tabist.test";

function tab(id: string, extra: Partial<TabItem> = {}): TabItem {
	return { id, url: `${TEST_ORIGIN}/${id}`, title: `Tab ${id}`, ...extra };
}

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

async function readKeymap(page: Page): Promise<unknown> {
	return page.evaluate(
		async (key) => (await chrome.storage.local.get(key))[key],
		KEYMAP_KEY,
	);
}

/**
 * Stores `tabist:keymap` and resolves once the page has seen the change
 * (its own listener runs first), plus two frames for Vue's watchers.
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

const row = (page: Page, tabId: string) =>
	page.locator(`.session-card .tab-item[data-tab-id="${tabId}"] a.tab-title`);
const item = (page: Page, tabId: string) =>
	page.locator(`.session-card .tab-item[data-tab-id="${tabId}"]`);

/** Opens the timeline on `data` with the keys installed (`?` answers). */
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
	const sheet = page.locator(".key-hints-dialog");
	await expect(async () => {
		await page.keyboard.press("?");
		await expect(sheet).toBeVisible({ timeout: 200 });
	}).toPass();
	await page.keyboard.press("Escape");
	await expect(sheet).toHaveCount(0);
	return page;
}

async function openKeyboardOptions(
	context: BrowserContext,
	extensionId: string,
	keymap?: unknown,
): Promise<Page> {
	const page = await context.newPage();
	await page.goto(`chrome-extension://${extensionId}/src/options/index.html`);
	await page.evaluate(
		([key, value]) =>
			value === undefined
				? chrome.storage.local.remove(key)
				: chrome.storage.local.set({ [key]: value }),
		[KEYMAP_KEY, keymap] as const,
	);
	await page.reload();
	await page.locator(".nav-item", { hasText: "Keyboard Navigation" }).click();
	await expect(page.locator(".vim-keys-toggle")).toBeEnabled();
	return page;
}

const editorRow = (page: Page, command: string) =>
	page.locator(`.keymap-row[data-command="${command}"]`);

/** Whether the which-key popover is open */
const whichKeyOpen = (page: Page) =>
	page.evaluate(
		() => !!document.querySelector(".which-key")?.matches(":popover-open"),
	);

test.describe("leader keymap data", () => {
	test("the shipped bindings parse, without conflicts, for every leader", () => {
		const warnings: unknown[] = [];
		const warn = console.warn;
		console.warn = (...args: unknown[]) => warnings.push(args);
		for (const leader of LEADER_CHOICES) {
			for (const mac of [true, false]) {
				const keymap = createKeymap(DEFAULT_BINDINGS, { leader, mac });
				expect(keymap.bindings).toHaveLength(DEFAULT_BINDINGS.length);
				expect(keymap.conflicts(), `${leader} mac=${mac}`).toEqual([]);
			}
		}
		console.warn = warn;
		expect(warnings).toEqual([]);

		// Every leader command is a registry command
		const deps: CommandDeps = {
			session: {} as SessionCommands,
			selection: useTabSelection(shallowRef([]), () => undefined),
			feed: {} as CommandDeps["feed"],
			toast: {} as CommandDeps["toast"],
			findSession: () => undefined,
		};
		const registry = createCommandRegistry(deps);
		for (const b of LEADER_BINDINGS) {
			expect(registry.get(b.command), b.command).toBeDefined();
			expect(parseSequence(b.keys, { leader: "Space" })[0]).toBe("Space");
		}
	});

	test("tabist:keymap leader and overrides are validated when read", () => {
		expect(DEFAULT_KEYMAP).toEqual({
			v: 1,
			vim: true,
			leader: "Space",
			overrides: {},
		});
		expect(parseStoredKeymap({ v: 1, vim: true, leader: "," }).leader).toBe(
			",",
		);
		for (const leader of ["Ctrl", "", 5, null, "Space ", ["Space"]]) {
			expect(parseStoredKeymap({ v: 1, vim: true, leader }).leader).toBe(
				"Space",
			);
		}
		const parsed = parseStoredKeymap({
			v: 1,
			vim: false,
			overrides: {
				"nav.star": ["q"],
				"nav.pin": null,
				"nav.undo": [],
				"nav.copy": ["y", "y", "<leader> y"],
				"nav.rename": ["Shift+/"],
				"nav.tag": "t",
				"nav.open": ["a b c d e"],
				"nav.help": [42],
				// Tab and Shift+Tab move focus: never bound, anywhere in a sequence
				"nav.next_row": ["j", "Tab"],
				"nav.prev_row": ["Shift+Tab"],
				"nav.first": ["g Tab"],
				__proto__x: ["x"],
				"1bad": ["x"],
				"": ["x"],
			},
		});
		expect(parsed.vim).toBe(false);
		expect(parsed.overrides).toEqual({
			"nav.star": ["q"],
			"nav.pin": null,
			"nav.undo": null,
			"nav.copy": ["y", "<leader> y"],
		});
		for (const keys of ["Tab", "Shift+Tab", "<leader> Tab", "g Shift+Tab"]) {
			expect(isValidBinding(keys), keys).toBe(false);
		}
		expect(isValidBinding("$mod+Tab")).toBe(true);
		for (const overrides of [null, "q", 4, [["nav.star", ["q"]]]]) {
			expect(
				parseStoredKeymap({ v: 1, vim: true, overrides }).overrides,
			).toEqual({});
		}
		// An own "__proto__" key (JSON.parse makes one) is not a command id
		const proto = JSON.parse(
			'{"v":1,"vim":true,"overrides":{"__proto__":["x"]}}',
		);
		expect(Object.keys(parseStoredKeymap(proto).overrides)).toEqual([]);
	});

	test("overrides replace a command's keys and win shared keys", () => {
		const bindings = userBindings({
			"nav.star": ["j"],
			"nav.pin": null,
			"no.such": ["z"],
		});
		const commands = (keys: string) =>
			bindings.filter((b) => b.keys === keys).map((b) => b.command);
		expect(commands("j")).toEqual(["nav.star", "nav.next_row"]);
		expect(commands("s")).toEqual([]);
		expect(commands("p")).toEqual([]);
		expect(commands("z")).toEqual([]);
		const keymap = createKeymap(bindings, { mac: false });
		expect(keymap.lookup(["j"])).toBe("nav.star");
		expect(keymap.conflicts()).toEqual([
			expect.objectContaining({ kind: "same" }),
		]);
		expect(applyOverrides(LEADER_BINDINGS, {})).toEqual(LEADER_BINDINGS);
	});

	test("a recorded sequence is written portably, with <leader>", () => {
		expect(bindingFromChords(["Meta+k"], { mac: true })).toBe("$mod+k");
		expect(bindingFromChords(["Control+k"], { mac: true })).toBe("Control+k");
		expect(bindingFromChords(["Control+Shift+k"], { mac: false })).toBe(
			"$mod+Shift+k",
		);
		expect(bindingFromChords(["Control++"], { mac: false })).toBe("$mod++");
		expect(bindingFromChords(["Space", "s", "r"], { mac: false })).toBe(
			"<leader> s r",
		);
		expect(bindingFromChords([",", "x"], { leader: ",", mac: false })).toBe(
			"<leader> x",
		);
		expect(bindingFromChords(["g", "g"], { mac: true })).toBe("g g");
		// It reads back as the chords it was recorded from
		for (const [chords, mac] of [
			[["Shift+Meta+k"], true],
			[["Space", "Escape"], false],
			[["?", "J", "Alt+1"], false],
		] as const) {
			expect(
				parseSequence(bindingFromChords(chords, { mac }), { mac }),
			).toEqual(chords);
		}
	});

	test("which-key lists the next keys: groups and commands", () => {
		const keymap = createKeymap(LEADER_BINDINGS, { leader: "Space" });
		const root = whichKeyItems(keymap, ["Space"]);
		expect(root).toEqual([
			{ kind: "group", chord: "s", sequence: ["Space", "s"], count: 5 },
			// Roadmap F12: tag and colour editing through the leader
			{ kind: "command", chord: "t", command: "nav.tag" },
			{ kind: "group", chord: "c", sequence: ["Space", "c"], count: 10 },
			{ kind: "group", chord: "x", sequence: ["Space", "x"], count: 2 },
			{ kind: "command", chord: "/", command: "focus_search" },
			{ kind: "command", chord: "?", command: "nav.help" },
		]);
		expect(
			whichKeyItems(keymap, ["Space", "s"]).map((i) =>
				i.kind === "command" ? `${i.chord}:${i.command}` : i.chord,
			),
		).toEqual([
			"r:session.restore",
			"a:session.select_all",
			"k:session.sync_karakeep",
			"d:session.delete",
			"f:session.toggle_full",
		]);
		expect(
			whichKeyItems(keymap, ["Space", "c"]).map((i) =>
				i.kind === "command" ? `${i.chord}:${i.command}` : i.chord,
			),
		).toEqual([
			"1:nav.color.blue",
			"2:nav.color.green",
			"3:nav.color.yellow",
			"4:nav.color.red",
			"5:nav.color.purple",
			"6:nav.color.orange",
			"7:nav.color.cyan",
			"8:nav.color.pink",
			"9:nav.color.grey",
			"0:nav.color.none",
		]);
		expect(whichKeyItems(keymap, ["j"])).toEqual([]);
	});
});

test.describe("the leader on the timeline", () => {
	test("leader sequences run commands; Esc and unbound keys drop them", async ({
		context,
		extensionId,
	}) => {
		const page = await openTimeline(
			context,
			extensionId,
			sessions(["s1", ["a", "b", "c"]]),
		);
		await row(page, "a").focus();

		// Space x s stars the focused tab (no vim letter does)
		await page.keyboard.press("Space");
		await page.keyboard.press("x");
		await page.keyboard.press("s");
		await expect(item(page, "a")).toHaveClass(/is-starred/);
		await expect
			.poll(async () => {
				const [s] = await readStoredSessions(page);
				return s?.tabs.find((t) => t.id === "a")?.starred;
			})
			.toBe(true);
		await expect(row(page, "a")).toBeFocused();

		// Esc cancels (and nothing else): the next x is the vim select
		await page.keyboard.press("Space");
		await page.keyboard.press("Escape");
		await page.keyboard.press("x");
		await expect(item(page, "a")).toHaveClass(/is-selected/);
		await page.keyboard.press("Escape");
		await expect(item(page, "a")).not.toHaveClass(/is-selected/);

		// A key the leader does not bind drops it and does what it does
		await page.keyboard.press("Space");
		await page.keyboard.press("j");
		await expect(row(page, "b")).toBeFocused();

		// Space / focuses the search
		await page.keyboard.press("Space");
		await page.keyboard.press("/");
		await expect(page.locator("#main-search-input")).toBeFocused();
		// …where Space is a space
		await page.keyboard.press("Space");
		await expect(page.locator("#main-search-input")).toHaveValue(" ");
	});

	test("Space on a button stays the button's", async ({
		context,
		extensionId,
	}) => {
		const page = await openTimeline(
			context,
			extensionId,
			sessions(["s1", ["a", "b"]]),
		);
		const collapse = page.locator(".session-card .collapse-btn").first();
		await expect(collapse).toHaveAttribute("aria-expanded", "true");
		await collapse.focus();
		await page.keyboard.press("Space");
		await expect(collapse).toHaveAttribute("aria-expanded", "false");
		// No sequence started: x s does not star anything, no popover
		await page.waitForTimeout(WHICH_KEY_DELAY_MS + 100);
		expect(await whichKeyOpen(page)).toBe(false);
		await page.keyboard.press("Space");
		await expect(collapse).toHaveAttribute("aria-expanded", "true");
	});

	test("which-key appears only after the delay", async ({
		context,
		extensionId,
	}) => {
		const page = await openTimeline(
			context,
			extensionId,
			sessions(["s1", ["a", "b"]]),
		);
		await page.evaluate(() => {
			const w = window as unknown as { pressed: number; shown: number[] };
			w.shown = [];
			window.addEventListener(
				"keydown",
				(e) => {
					if (e.key === " ") w.pressed = performance.now();
				},
				{ capture: true },
			);
			document.querySelector(".which-key")?.addEventListener("toggle", (e) => {
				if ((e as ToggleEvent).newState === "open") {
					w.shown.push(performance.now());
				}
			});
		});
		const shown = () =>
			page.evaluate(() => {
				const w = window as unknown as { pressed: number; shown: number[] };
				return w.shown.map((t) => t - w.pressed);
			});
		await row(page, "a").focus();

		// A sequence typed without a pause never shows it
		await page.keyboard.press("Space");
		await page.keyboard.press("x");
		await page.keyboard.press("s");
		await expect(item(page, "a")).toHaveClass(/is-starred/);
		await page.waitForTimeout(WHICH_KEY_DELAY_MS + 200);
		expect(await shown()).toEqual([]);

		// A pause does, no sooner than the delay
		await page.keyboard.press("Space");
		expect(await whichKeyOpen(page)).toBe(false);
		const popover = page.locator(".which-key");
		await expect(popover).toBeVisible();
		const [delay] = await shown();
		expect(delay).toBeGreaterThanOrEqual(WHICH_KEY_DELAY_MS - 5);
		await expect(popover).toContainText("Leader");
		await expect(popover.locator('[data-chord="s"]')).toContainText("Session…");
		await expect(popover.locator('[data-chord="x"]')).toContainText("Tab…");
		await expect(popover.locator('[data-chord="c"]')).toContainText("Color…");
		await expect(popover.locator('[data-chord="t"]')).toContainText("Add tag");
		await expect(popover.locator('[data-chord="/"]')).toContainText("Search");
		// Focus stays on the row
		await expect(row(page, "a")).toBeFocused();

		// Into a group: it stays open, listing the group's keys
		await page.keyboard.press("s");
		await expect(popover.locator(".which-key-title")).toHaveText("Session");
		await expect(popover.locator('[data-chord="r"]')).toContainText("Restore");
		await page.keyboard.press("Escape");
		await expect(popover).toBeHidden();
		await expect(row(page, "a")).toBeFocused();
	});

	test("the leader follows the stored choice; vim off turns it off", async ({
		context,
		extensionId,
	}) => {
		const page = await openTimeline(
			context,
			extensionId,
			sessions(["s1", ["a", "b"]]),
			{ v: 1, vim: true, leader: "," },
		);
		await row(page, "a").focus();
		await page.keyboard.press(",");
		await page.keyboard.press("x");
		await page.keyboard.press("s");
		await expect(item(page, "a")).toHaveClass(/is-starred/);

		// Space is no leader now
		await page.keyboard.press("Space");
		await page.waitForTimeout(WHICH_KEY_DELAY_MS + 100);
		expect(await whichKeyOpen(page)).toBe(false);

		// Rebinding applies live; vim off turns the leader off too
		await storeKeymap(page, {
			v: 1,
			vim: true,
			overrides: { "tab.toggle_star": ["<leader> q"], "nav.star": null },
		});
		await row(page, "a").focus();
		await page.keyboard.press("s");
		await expect(item(page, "a")).toHaveClass(/is-starred/);
		await page.keyboard.press("Space");
		await page.keyboard.press("q");
		await expect(item(page, "a")).not.toHaveClass(/is-starred/);

		await storeKeymap(page, { v: 1, vim: false });
		await row(page, "a").focus();
		await page.keyboard.press("Space");
		await page.keyboard.press("x");
		await page.keyboard.press("s");
		await page.waitForTimeout(100);
		await expect(item(page, "a")).not.toHaveClass(/is-starred/);
		expect(await whichKeyOpen(page)).toBe(false);
	});

	test("a keymap edit elsewhere keeps a pending sequence that still exists", async ({
		context,
		extensionId,
	}) => {
		const page = await openTimeline(
			context,
			extensionId,
			sessions(["s1", ["a", "b"]]),
		);
		const popover = page.locator(".which-key");
		await row(page, "a").focus();
		await page.keyboard.press("Space");
		await page.keyboard.press("x");
		await expect(popover.locator(".which-key-title")).toHaveText("Tab");

		// Options rebinds an unrelated command: the sequence goes on
		await storeKeymap(page, {
			v: 1,
			vim: true,
			overrides: { "nav.star": ["S"] },
		});
		await expect(popover).toBeVisible();
		await expect(popover.locator(".which-key-title")).toHaveText("Tab");
		await page.keyboard.press("s");
		await expect(item(page, "a")).toHaveClass(/is-starred/);
		await expect(popover).toBeHidden();

		// A sequence the edit removes is dropped: Space c no longer exists, so
		// the next key is a plain vim key (x selects)
		await page.keyboard.press("Space");
		await page.keyboard.press("c");
		await expect(popover.locator(".which-key-title")).toHaveText("Color");
		const colors = [
			"blue",
			"green",
			"yellow",
			"red",
			"purple",
			"orange",
			"cyan",
			"pink",
			"grey",
			"none",
		];
		await storeKeymap(page, {
			v: 1,
			vim: true,
			overrides: Object.fromEntries(
				colors.map((color) => [`nav.color.${color}`, null]),
			),
		});
		await expect(popover).toBeHidden();
		await page.keyboard.press("x");
		await expect(item(page, "a")).toHaveClass(/is-selected/);
	});

	test("moving focus drops a pending sequence", async ({
		context,
		extensionId,
	}) => {
		const page = await openTimeline(
			context,
			extensionId,
			sessions(["s1", ["a", "b"]]),
		);
		const popover = page.locator(".which-key");
		const search = page.locator("#main-search-input");
		await row(page, "a").focus();
		await page.keyboard.press("Space");
		await expect(popover).toBeVisible();

		// A click into the search box ends it, popover and prefix alike
		await search.click();
		await expect(popover).toBeHidden();
		await page.keyboard.press("Escape");
		await row(page, "a").focus();
		// x is the vim select again, not the leader's Tab group
		await page.keyboard.press("x");
		await expect(item(page, "a")).toHaveClass(/is-selected/);
		await page.waitForTimeout(WHICH_KEY_DELAY_MS + 100);
		expect(await whichKeyOpen(page)).toBe(false);
		await page.keyboard.press("Escape");
		await expect(item(page, "a")).not.toHaveClass(/is-selected/);

		// Focus moved by script ends it too
		await page.keyboard.press("Space");
		await search.focus();
		await row(page, "a").focus();
		await page.keyboard.press("x");
		await expect(item(page, "a")).toHaveClass(/is-selected/);
	});
});

/** The `?` cheat sheet as rendered: each row's label → its bindings' chords */
async function cheatSheetRows(page: Page): Promise<Map<string, string[][]>> {
	const sheet = page.locator(".key-hints-dialog");
	if ((await sheet.count()) === 0) {
		await page.keyboard.press("?");
		await expect(sheet).toBeVisible();
	}
	const rows = await sheet
		.locator(".key-hints-row")
		.evaluateAll((els) =>
			els.map((el) => [
				el.querySelector("dt")?.textContent?.trim() ?? "",
				[...el.querySelectorAll(".key-hints-binding")].map((b) =>
					[...b.querySelectorAll("kbd")].map((k) => k.textContent ?? ""),
				),
			]),
		);
	await page.keyboard.press("Escape");
	await expect(sheet).toHaveCount(0);
	return new Map(rows as [string, string[][]][]);
}

test.describe("the timeline cheat sheet", () => {
	test("shows the shipped keys, leader sequences included", async ({
		context,
		extensionId,
	}) => {
		const page = await openTimeline(
			context,
			extensionId,
			sessions(["s1", ["a"]]),
		);
		const rows = await cheatSheetRows(page);
		expect(rows.get("First / last row")).toEqual([["g", "g"], ["G"]]);
		expect(rows.get("Session color (in menu order)")).toEqual([["c", "1–9"]]);
		expect(rows.get("Star")).toEqual([["s"]]);
		expect(rows.get("Add tag")).toEqual([["t"], ["Space", "t"]]);
		const search = rows.get("Search");
		expect(search?.slice(0, 2)).toEqual([["/"], ["Space", "/"]]);
		expect(search?.[2]?.[0]).toMatch(/^(⌘K|Ctrl\+K)$/);
		const shiftEnter = rows.get("Open and switch to it")?.[1]?.[0];
		expect(shiftEnter).toMatch(/^(⇧|Shift\+)Enter$/);
		// Leader-only commands get their own section
		expect(rows.get("Restore")).toEqual([["Space", "s", "r"]]);
	});

	test("shows the user's keys and leader", async ({ context, extensionId }) => {
		const page = await openTimeline(
			context,
			extensionId,
			sessions(["s1", ["a"]]),
			{
				v: 1,
				vim: true,
				leader: ",",
				overrides: { "nav.star": ["q"], "nav.color.blue": ["b"] },
			},
		);
		const rows = await cheatSheetRows(page);
		expect(rows.get("Star")).toEqual([["q"]]);
		expect(rows.get("Search")?.[1]).toEqual([",", "/"]);
		// A rebound colour lists every colour's keys, not the c 1–9 range
		const colors = rows.get("Session color (in menu order)") ?? [];
		expect(colors[0]).toEqual(["b"]);
		expect(colors).toContainEqual(["c", "2"]);
		expect(colors).toContainEqual([",", "c", "2"]);
		expect(colors.flat()).not.toContain("1–9");
	});
});

test.describe("the Options keymap editor", () => {
	test("a rebinding survives a reload and works on the timeline; reset undoes it", async ({
		context,
		extensionId,
	}) => {
		const page = await openKeyboardOptions(context, extensionId);
		const star = editorRow(page, "nav.star");
		await expect(star.locator(".keymap-chip[data-keys]")).toHaveCount(1);
		await expect(star.locator('.keymap-chip[data-keys="s"]')).toBeVisible();
		await expect(star.locator(".keymap-reset")).toHaveCount(0);

		// Remove s, record q
		await star.locator('.keymap-chip[data-keys="s"] .keymap-remove').click();
		await expect
			.poll(() => readKeymap(page))
			.toEqual({
				v: 1,
				vim: true,
				overrides: { "nav.star": null },
			});
		await star.locator(".keymap-add").click();
		await expect(star.locator(".keymap-add")).toHaveClass(/is-recording/);
		await page.keyboard.press("q");
		await expect
			.poll(() => readKeymap(page))
			.toEqual({
				v: 1,
				vim: true,
				overrides: { "nav.star": ["q"] },
			});

		await page.reload();
		await page.locator(".nav-item", { hasText: "Keyboard Navigation" }).click();
		await expect(star.locator('.keymap-chip[data-keys="q"]')).toBeVisible();
		await expect(star.locator('.keymap-chip[data-keys="s"]')).toHaveCount(0);
		await expect(star.locator(".keymap-reset")).toBeVisible();

		// The timeline reads it: q stars, s no longer does (seeding clears
		// storage, so the stored keymap is written back after it)
		const timeline = await openTimeline(
			context,
			extensionId,
			sessions(["s1", ["a", "b"]]),
			await readKeymap(page),
		);
		await row(timeline, "a").focus();
		await timeline.keyboard.press("q");
		await expect(item(timeline, "a")).toHaveClass(/is-starred/);
		await timeline.keyboard.press("s");
		await timeline.waitForTimeout(100);
		await expect(item(timeline, "a")).toHaveClass(/is-starred/);
		await timeline.close();

		// Reset: back to the defaults, nothing left in storage but the switch
		await star.locator(".keymap-reset").click();
		await expect.poll(() => readKeymap(page)).toEqual({ v: 1, vim: true });
		await expect(star.locator('.keymap-chip[data-keys="s"]')).toBeVisible();
		await expect(star.locator(".keymap-reset")).toHaveCount(0);
	});

	test("a key two commands share is flagged on both rows", async ({
		context,
		extensionId,
	}) => {
		const page = await openKeyboardOptions(context, extensionId);
		await expect(page.locator(".keymap-conflict")).toHaveCount(0);
		// The summary is a live region: mounted, and empty while nothing clashes
		await expect(page.locator(".keymap-conflict-summary")).toBeEmpty();

		const star = editorRow(page, "nav.star");
		await star.locator(".keymap-add").click();
		await page.keyboard.press("j");
		await expect(star.locator('.keymap-chip[data-keys="j"]')).toBeVisible();
		await expect(star.locator(".keymap-conflict")).toContainText("Next row");
		await expect(
			editorRow(page, "nav.next_row").locator(".keymap-conflict"),
		).toContainText("taken by “Star”");
		await expect(page.locator(".keymap-conflict-summary")).toContainText(
			"1 key conflict",
		);

		// A sequence that would hide another one is flagged too: g never runs
		const first = editorRow(page, "nav.first");
		await first.locator(".keymap-add").click();
		await page.keyboard.press("g");
		await expect(
			first.locator(".keymap-conflict", { hasText: "never runs" }),
		).toBeVisible();

		await page.locator(".keymap-reset-all").click();
		await expect.poll(() => readKeymap(page)).toEqual({ v: 1, vim: true });
		await expect(page.locator(".keymap-conflict")).toHaveCount(0);
	});

	test("the leader choice is stored and recorded sequences use it", async ({
		context,
		extensionId,
	}) => {
		const page = await openKeyboardOptions(context, extensionId, {
			v: 1,
			vim: false,
		});
		await expect(page.locator(".vim-keys-toggle")).not.toBeChecked();
		const select = page.locator(".leader-select");
		await expect(select).toHaveValue("Space");
		await select.selectOption(",");
		await expect
			.poll(() => readKeymap(page))
			.toEqual({
				v: 1,
				vim: false,
				leader: ",",
			});
		const restore = editorRow(page, "session.restore");
		await expect(restore.locator(".keymap-chip kbd").first()).toHaveText(",");

		// Recording the leader writes <leader>
		await restore.locator(".keymap-add").click();
		await page.keyboard.press(",");
		await page.keyboard.press("x");
		await expect
			.poll(() => readKeymap(page))
			.toEqual({
				v: 1,
				vim: false,
				leader: ",",
				overrides: { "session.restore": ["<leader> s r", "<leader> x"] },
			});
		// Esc cancels a recording
		await restore.locator(".keymap-add").click();
		await page.keyboard.press("Escape");
		await expect(restore.locator(".keymap-add")).not.toHaveClass(
			/is-recording/,
		);
		await expect(restore.locator(".keymap-chip[data-keys]")).toHaveCount(2);

		await page.locator(".vim-keys-toggle").check();
		await expect.poll(() => readKeymap(page)).toMatchObject({ vim: true });
		await select.selectOption("Space");
		await expect
			.poll(() => readKeymap(page))
			.toEqual({
				v: 1,
				vim: true,
				overrides: { "session.restore": ["<leader> s r", "<leader> x"] },
			});
	});

	test("Tab leaves a recording and is never recorded", async ({
		context,
		extensionId,
	}) => {
		const page = await openKeyboardOptions(context, extensionId);
		const star = editorRow(page, "nav.star");
		const add = star.locator(".keymap-add");
		const said = page.locator(".keymap-announcement");

		for (const key of ["Tab", "Shift+Tab"]) {
			await add.click();
			await expect(add).toHaveClass(/is-recording/);
			await expect(add).toBeFocused();
			await page.keyboard.press(key);
			await expect(add, key).not.toBeFocused();
			await expect(add).not.toHaveClass(/is-recording/);
		}
		await page.waitForTimeout(SEQUENCE_TIMEOUT_MS + 200);
		expect(await readKeymap(page)).toBeUndefined();
		await expect(star.locator(".keymap-chip[data-keys]")).toHaveCount(1);

		// Keys typed before the Tab are kept, and announced
		await add.click();
		await page.keyboard.press("q");
		await expect(said).toHaveText("Recording: q");
		await expect(add).toHaveAttribute("aria-label", /q so far/);
		await page.keyboard.press("Tab");
		await expect
			.poll(() => readKeymap(page))
			.toEqual({ v: 1, vim: true, overrides: { "nav.star": ["s", "q"] } });
		await expect(said).toHaveText("Added q to Star");

		// A key that cannot be bound is refused out loud
		await add.click();
		await page.keyboard.press("Pause");
		await expect(said).toContainText("can't be a shortcut");
		await expect(star.locator(".keymap-chip[data-keys]")).toHaveCount(2);
	});

	test("browser-wide commands link to the browser's shortcut page", async ({
		context,
		extensionId,
	}) => {
		const page = await openKeyboardOptions(context, extensionId);
		await page.evaluate(() => {
			const opened: string[] = [];
			(window as unknown as { opened: string[] }).opened = opened;
			chrome.tabs.create = ((props: chrome.tabs.CreateProperties) => {
				opened.push(props.url ?? "");
				return Promise.resolve({});
			}) as unknown as typeof chrome.tabs.create;
		});
		const links = page.locator(".keymap-browser .keymap-browser-link");
		await expect(links).toHaveCount(4);
		await links.first().click();
		await expect
			.poll(() =>
				page.evaluate(() => (window as unknown as { opened: string[] }).opened),
			)
			.toEqual(["chrome://extensions/shortcuts"]);
	});
});
