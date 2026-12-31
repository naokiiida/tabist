import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";
import {
	BROWSER_ACTIONS,
	COMMAND_META,
	POPUP_ACTIONS,
} from "../src/commands/meta";
import type { ExportFormat, Session } from "../src/types/session";
import { formatFileSize } from "../src/utils/download";
import {
	computeDuplicateGroups,
	describeKeptAnnotated,
	keepOneRemovals,
	keptAnnotatedCopies,
	keptOccurrence,
	NORMALIZE_CACHE_LIMIT,
	normalizeUrl,
	planCloseDuplicateTabs,
	planKeepOne,
	planSessionDedup,
	planSessionRemoval,
} from "../src/utils/duplicates";
import { EXPORT_FORMATS, formatTabs } from "../src/utils/export";
import { openSettings } from "../src/utils/runtime";
import { groupSessions, sessionDisplayTitle } from "../src/utils/sessions";
import { formatShortcut } from "../src/utils/shortcut";
import {
	decodeTabDrag,
	encodeTabDrag,
	isTabDrag,
	type TabDragTransfer,
} from "../src/utils/tabDrag";
import {
	decodeTagDrag,
	encodeTagDrag,
	isTagDrag,
	TAG_DRAG_MIME,
} from "../src/utils/tagDrag";

/**
 * Pure helpers added by the refactor foundation (R1, plan §4.3/§4.4):
 * shortcut formatting, tab drag payloads, the duplicate scan moved out of
 * DeduplicationModal, export format metadata, timeline group kinds and the
 * static command table.
 */

test.describe("formatShortcut", () => {
	test("glyph form orders modifiers ⌃⌥⇧⌘ then the key", () => {
		expect(formatShortcut("Alt+Shift+P", "glyph")).toBe("⌥⇧P");
		expect(formatShortcut("Shift+Alt+P", "glyph")).toBe("⌥⇧P");
		expect(formatShortcut("Command+Shift+Ctrl+Alt+K", "glyph")).toBe("⌃⌥⇧⌘K");
		expect(formatShortcut("Ctrl+K", "glyph")).toBe("⌃K");
	});

	test("accepts glyph strings and re-orders them", () => {
		expect(formatShortcut("⌥⇧P", "glyph")).toBe("⌥⇧P");
		expect(formatShortcut("⇧⌥P", "glyph")).toBe("⌥⇧P");
		expect(formatShortcut("⌘⇧⌃S", "glyph")).toBe("⌃⇧⌘S");
		expect(formatShortcut("⌥+⇧+p", "glyph")).toBe("⌥⇧P");
	});

	test("text form joins names with +", () => {
		expect(formatShortcut("⇧⌥P", "text")).toBe("Alt+Shift+P");
		expect(formatShortcut("Alt+Shift+P", "text")).toBe("Alt+Shift+P");
		expect(formatShortcut("⌘⌃Z", "text")).toBe("Ctrl+Command+Z");
		expect(formatShortcut("alt + shift + o", "text")).toBe("Alt+Shift+O");
	});

	test("keeps named keys and a literal plus", () => {
		expect(formatShortcut("Ctrl+Space", "glyph")).toBe("⌃Space");
		expect(formatShortcut("Alt+Shift+Comma", "text")).toBe("Alt+Shift+Comma");
		expect(formatShortcut("Ctrl++", "glyph")).toBe("⌃+");
		expect(formatShortcut("Ctrl++", "text")).toBe("Ctrl++");
	});

	test("an unassigned shortcut formats as empty", () => {
		expect(formatShortcut("", "glyph")).toBe("");
		expect(formatShortcut("  ", "text")).toBe("");
	});
});

/** A DataTransfer stand-in: a plain map of types to strings */
function fakeTransfer(init: Record<string, string> = {}) {
	const data = new Map(Object.entries(init));
	const dt: TabDragTransfer = {
		setData: (type, value) => {
			data.set(type, value);
		},
		getData: (type) => data.get(type) ?? "",
	};
	return { dt, data };
}

test.describe("tab drag payload", () => {
	const payload = {
		sessionId: "s1",
		tabId: "t1",
		url: "https://example.com/a",
		title: "Example",
	};

	test("encodes JSON plus the URL as plain text, as SessionCard did", () => {
		const { dt, data } = fakeTransfer();
		encodeTabDrag(dt, payload);
		expect(JSON.parse(data.get("application/json") ?? "")).toEqual(payload);
		expect(data.get("text/plain")).toBe("https://example.com/a");
	});

	test("round-trips", () => {
		const { dt } = fakeTransfer();
		encodeTabDrag(dt, payload);
		expect(decodeTabDrag(dt)).toEqual(payload);
	});

	test("rejects drags that are not saved tab rows", () => {
		expect(decodeTabDrag(fakeTransfer().dt)).toBeNull();
		expect(
			decodeTabDrag(fakeTransfer({ "text/plain": "https://x.test" }).dt),
		).toBeNull();
		expect(
			decodeTabDrag(fakeTransfer({ "application/json": "{not json" }).dt),
		).toBeNull();
		expect(
			decodeTabDrag(fakeTransfer({ "application/json": "null" }).dt),
		).toBeNull();
		expect(
			decodeTabDrag(
				fakeTransfer({ "application/json": '{"sessionId":"s1"}' }).dt,
			),
		).toBeNull();
		expect(
			decodeTabDrag(
				fakeTransfer({ "application/json": '{"sessionId":"","tabId":"t"}' }).dt,
			),
		).toBeNull();
	});

	test("fills a missing url or title with empty strings", () => {
		const { dt } = fakeTransfer({
			"application/json": '{"sessionId":"s","tabId":"t"}',
		});
		expect(decodeTabDrag(dt)).toEqual({
			sessionId: "s",
			tabId: "t",
			url: "",
			title: "",
		});
	});
});

test.describe("tag drag payload", () => {
	const types = (data: Map<string, string>) => ({ types: [...data.keys()] });

	test("a tag has its own type and no plain text", () => {
		const { dt, data } = fakeTransfer();
		encodeTagDrag(dt, "work");
		expect([...data.entries()]).toEqual([[TAG_DRAG_MIME, "work"]]);
		expect(decodeTagDrag(dt)).toBe("work");
		expect(isTagDrag(types(data))).toBe(true);
		// Neither a saved row nor its payload
		expect(isTabDrag(types(data))).toBe(false);
		expect(decodeTabDrag(dt)).toBeNull();
	});

	test("a saved row is not a tag", () => {
		const { dt, data } = fakeTransfer();
		encodeTabDrag(dt, {
			sessionId: "s",
			tabId: "t",
			url: "https://x.test",
			title: "",
		});
		expect(isTabDrag(types(data))).toBe(true);
		expect(isTagDrag(types(data))).toBe(false);
		expect(decodeTagDrag(dt)).toBeNull();
	});

	test("rejects a blank tag and a missing transfer", () => {
		expect(
			decodeTagDrag(fakeTransfer({ [TAG_DRAG_MIME]: "  " }).dt),
		).toBeNull();
		expect(isTagDrag(null)).toBe(false);
		expect(isTabDrag(undefined)).toBe(false);
	});
});

function savedSession(
	id: string,
	urls: string[],
	extra: Partial<Session> = {},
): Session {
	return {
		id,
		title: `Session ${id}`,
		createdAt: 0,
		updatedAt: 0,
		tags: [],
		tabs: urls.map((url, i) => ({ id: `${id}-${i}`, url, title: `T${i}` })),
		...extra,
	};
}

function liveTab(
	id: number,
	url: string,
	extra: Partial<chrome.tabs.Tab> = {},
) {
	return { id, url, title: `Live ${id}`, ...extra } as chrome.tabs.Tab;
}

test.describe("duplicates (moved from DeduplicationModal)", () => {
	test("normalizeUrl drops the hash and trailing slashes", () => {
		expect(normalizeUrl("https://Example.com/a/#top")).toBe(
			"https://example.com/a",
		);
		expect(normalizeUrl("https://example.com/")).toBe("https://example.com");
		expect(normalizeUrl("  https://example.com/x?q=1#f ")).toBe(
			"https://example.com/x?q=1",
		);
		// Not a URL: lower-cased with hash and slashes removed
		expect(normalizeUrl("Not A URL//#frag")).toBe("not a url");
		expect(normalizeUrl("")).toBe("");
	});

	test("client-side routes are pages of their own, not duplicates", () => {
		const inbox = "https://mail.test/app/#/inbox/1";
		expect(normalizeUrl(inbox)).toBe("https://mail.test/app#/inbox/1");
		expect(normalizeUrl(`${inbox}/`)).toBe(normalizeUrl(inbox));
		expect(normalizeUrl("https://mail.test/app#!/inbox/1")).not.toBe(
			normalizeUrl("https://mail.test/app"),
		);
		// The root route is the page itself
		expect(normalizeUrl("https://mail.test/app#/")).toBe(
			normalizeUrl("https://mail.test/app"),
		);
		expect(
			computeDuplicateGroups(
				[liveTab(1, inbox), liveTab(2, "https://mail.test/app/#/inbox/2")],
				[],
			),
		).toEqual([]);
	});

	test("normalizeUrl's cache stays bounded and correct past its limit", () => {
		const wrong: number[] = [];
		for (let i = 0; i < NORMALIZE_CACHE_LIMIT + 10; i++) {
			if (normalizeUrl(`https://bulk.test/${i}/`) !== `https://bulk.test/${i}`)
				wrong.push(i);
		}
		expect(wrong).toEqual([]);
		expect(normalizeUrl("https://bulk.test/0/")).toBe("https://bulk.test/0");
	});

	test("computeDuplicateGroups finds repeats across the live window and sessions", () => {
		const groups = computeDuplicateGroups(
			[
				liveTab(1, "https://a.test/", { active: true, favIconUrl: "a.png" }),
				liveTab(2, "https://a.test#x"),
				liveTab(3, "https://only-live.test"),
			],
			[
				savedSession("s1", ["https://a.test", "https://b.test/"]),
				savedSession("s2", ["https://b.test"], { title: "" }),
			],
		);
		expect(groups.map((g) => [g.normalizedUrl, g.occurrences.length])).toEqual([
			["https://a.test", 3],
			["https://b.test", 2],
		]);
		const [a, b] = groups;
		expect(a).toMatchObject({
			displayUrl: "https://a.test/",
			title: "Live 1",
			favIconUrl: "a.png",
			activeCount: 2,
			sessionCount: 1,
		});
		expect(a.occurrences[0]).toEqual({
			type: "active",
			sourceTitle: "Active Window",
			tabId: 1,
			title: "Live 1",
			url: "https://a.test/",
			favIconUrl: "a.png",
			active: true,
		});
		expect(a.occurrences[2]).toEqual({
			type: "session",
			sourceTitle: "Session s1",
			sessionId: "s1",
			sessionTabId: "s1-0",
			sessionCreatedAt: 0,
			title: "T0",
			url: "https://a.test",
		});
		// An untitled session is named in the occurrence list
		expect(b.occurrences.map((o) => o.sourceTitle)).toEqual([
			"Session s1",
			"Untitled Session",
		]);
	});

	test("computeDuplicateGroups defaults to no input", () => {
		expect(computeDuplicateGroups()).toEqual([]);
	});

	test("planCloseDuplicateTabs keeps the active tab, else the first", () => {
		const groups = computeDuplicateGroups([
			liveTab(1, "https://a.test"),
			liveTab(2, "https://a.test", { active: true }),
			liveTab(3, "https://a.test"),
			liveTab(4, "https://b.test"),
			liveTab(5, "https://b.test"),
		]);
		expect(planCloseDuplicateTabs(groups).sort()).toEqual([1, 3, 5]);
		expect(
			planCloseDuplicateTabs(
				computeDuplicateGroups(
					[liveTab(9, "https://c.test")],
					[savedSession("s", ["https://c.test"])],
				),
			),
		).toEqual([]);
	});

	test("planSessionDedup keeps the first tab of each URL per session", () => {
		const s1 = savedSession("s1", [
			"https://a.test",
			"https://a.test/#x",
			"https://b.test",
			"https://a.test/",
		]);
		const s2 = savedSession("s2", ["https://a.test"]);
		const { patches, removedCount } = planSessionDedup([s1, s2]);
		expect(removedCount).toBe(2);
		expect([...patches.keys()]).toEqual(["s1"]);
		expect(patches.get("s1")?.tabs.map((t) => t.id)).toEqual(["s1-0", "s1-2"]);
		// Kept tabs are the same objects
		expect(patches.get("s1")?.tabs[0]).toBe(s1.tabs[0]);
	});

	test("planSessionDedup keeps every starred or noted copy instead", () => {
		const s = savedSession("s", [
			"https://a.test",
			"https://a.test/#x",
			"https://b.test",
			"https://a.test/",
			"https://a.test/#y",
			"https://b.test/",
		]);
		s.tabs[1].starred = true;
		s.tabs[3].note = "why I kept it";
		const { patches, removedCount } = planSessionDedup([s]);
		// a.test: the plain first and last copies go; b.test: the first stays
		expect(patches.get("s")?.tabs.map((t) => t.id)).toEqual([
			"s-1",
			"s-2",
			"s-3",
		]);
		expect(removedCount).toBe(3);
	});

	test("keep one: the open tab (active first), else the newest saved copy", () => {
		const older = savedSession("old", ["https://a.test", "https://b.test"], {
			createdAt: 1,
		});
		const newer = savedSession("new", ["https://a.test", "https://a.test/"], {
			createdAt: 2,
		});
		const [open] = computeDuplicateGroups(
			[liveTab(1, "https://a.test"), liveTab(2, "https://a.test")],
			[older],
		);
		expect(keptOccurrence(open)?.tabId).toBe(1);
		const [saved] = computeDuplicateGroups([], [older, newer]);
		expect(keptOccurrence(saved)).toMatchObject({
			sessionId: "new",
			sessionTabId: "new-0",
		});

		// Every other copy goes: open tabs close, saved ones leave any session
		const groups = computeDuplicateGroups(
			[liveTab(1, "https://b.test"), liveTab(2, "https://b.test")],
			[older, newer],
		);
		const plan = planKeepOne(groups);
		expect(plan.closeTabIds).toEqual([2]);
		expect(plan.savedCount).toBe(3);
		expect(
			[...plan.savedTabIds].map(([id, tabs]) => [id, [...tabs].sort()]),
		).toEqual([
			["old", ["old-0", "old-1"]],
			["new", ["new-1"]],
		]);

		// A session left with nothing is deleted, never kept empty
		const removal = planSessionRemoval([older, newer], plan.savedTabIds);
		expect(removal.emptied).toEqual(["old"]);
		expect([...removal.patches.keys()]).toEqual(["new"]);
		expect(removal.patches.get("new")?.tabs).toEqual([newer.tabs[0]]);
	});

	test("keep one leaves starred, noted and pinned-session copies", () => {
		const pinned = savedSession("pinned", ["https://a.test"], {
			pinned: true,
			createdAt: 1,
		});
		const starredSession = savedSession("starred", ["https://a.test"], {
			starred: true,
			createdAt: 2,
		});
		const marked = savedSession(
			"marked",
			["https://a.test", "https://a.test"],
			{
				createdAt: 3,
			},
		);
		marked.tabs[0].starred = true;
		marked.tabs[1].note = "why";
		const plain = savedSession("plain", ["https://a.test"], { createdAt: 9 });

		// No open tab: the newest protected copy is kept, not the newest one
		const [group] = computeDuplicateGroups(
			[],
			[pinned, starredSession, marked, plain],
		);
		expect(keptOccurrence(group)).toMatchObject({ sessionTabId: "marked-0" });
		const plan = planKeepOne([group]);
		expect(plan.savedCount).toBe(1);
		expect(plan.protectedCount).toBe(3);
		expect([...plan.savedTabIds.keys()]).toEqual(["plain"]);
		expect(keepOneRemovals(group)).toBe(1);

		// Only protected copies besides the open tab: nothing to remove
		const [open] = computeDuplicateGroups(
			[liveTab(1, "https://a.test")],
			[pinned, starredSession],
		);
		expect(planKeepOne([open]).savedCount).toBe(0);
		expect(keepOneRemovals(open)).toBe(0);

		// What Keep one says it kept besides its copy (a starred session counts
		// as starred; the kept copy itself is not counted)
		expect(keptAnnotatedCopies(group)).toEqual({
			count: 3,
			kinds: ["starred", "noted", "pinned"],
		});
		expect(describeKeptAnnotated(keptAnnotatedCopies(group))).toBe(
			"Kept 3 annotated copies (starred, noted, pinned)",
		);
		expect(describeKeptAnnotated(keptAnnotatedCopies(open))).toBe(
			"Kept 2 annotated copies (starred, pinned)",
		);
		const [single] = computeDuplicateGroups(
			[liveTab(1, "https://a.test")],
			[pinned, plain],
		);
		expect(describeKeptAnnotated(keptAnnotatedCopies(single))).toBe(
			"Kept 1 annotated copy (pinned)",
		);
		const [none] = computeDuplicateGroups(
			[liveTab(1, "https://a.test")],
			[plain],
		);
		expect(keptAnnotatedCopies(none)).toEqual({ count: 0, kinds: [] });
		expect(describeKeptAnnotated(keptAnnotatedCopies(none))).toBe("");
	});
});

test.describe("EXPORT_FORMATS", () => {
	const ALL: ExportFormat[] = [
		"markdown-list",
		"markdown-table",
		"text-list",
		"text-table",
		"html-list",
		"html-table",
		"csv",
		"json",
	];

	test("lists every format once, in the Copy-as menu's order and labels", () => {
		expect(EXPORT_FORMATS.map((f) => f.id)).toEqual(ALL);
		expect(EXPORT_FORMATS.map((f) => f.label)).toEqual([
			"Markdown List (- [Title](url))",
			"Markdown Table (| Title | URL |)",
			"Plain Text List",
			"Plain Text Table",
			"HTML List (<ul><li>)",
			"HTML Table (<table>)",
			"CSV Spreadsheet",
			"JSON Data",
		]);
		for (const f of EXPORT_FORMATS) expect(f.short.length).toBeGreaterThan(0);
	});

	test("each format is one formatTabs understands", () => {
		const tabs = [{ id: "1", url: "https://a.test", title: "A" }];
		const fallback = "https://a.test";
		for (const f of EXPORT_FORMATS) {
			expect(formatTabs(tabs, f.id)).not.toBe(fallback);
		}
	});

	test("is frozen", () => {
		expect(Object.isFrozen(EXPORT_FORMATS)).toBe(true);
	});
});

test.describe("timeline groups", () => {
	const HOUR = 3600_000;
	const NOW = new Date(2026, 8, 4, 9, 0);
	const today = new Date(2026, 8, 4).getTime();
	const at = (id: string, createdAt: number, extra: Partial<Session> = {}) =>
		savedSession(id, ["https://x.test"], { createdAt, ...extra });

	test("every group carries its kind, matching its id", () => {
		const groups = groupSessions(
			[
				at("pin", today - 40 * 24 * HOUR, { pinned: true }),
				at("night", today + 3 * HOUR, { isNightly: true }),
				at("today", today + 8 * HOUR),
				at("yest", today - 5 * HOUR),
				at("week", today - 3 * 24 * HOUR),
				at("aug", new Date(2026, 7, 10).getTime()),
				at("jul", new Date(2026, 6, 20).getTime()),
			],
			NOW,
		);
		expect(groups.map((g) => [g.id, g.kind])).toEqual([
			["group-pinned", "pinned"],
			["group-today", "today"],
			// Swapped below Today, it keeps its kind
			["group-last-night", "last-night"],
			["group-yesterday", "yesterday"],
			["group-day-2026-09-01", "week"],
			["group-2026-8", "month"],
			["group-2026-7", "month"],
		]);
		expect(groups[0].label).toBe("Pinned");
	});

	test("sessionDisplayTitle shortens auto-named nightly snapshots only", () => {
		const title = "Nightly Sleep - Sep 4, 2026 (Window 2)";
		expect(sessionDisplayTitle({ title, isNightly: true })).toBe("Window 2");
		expect(
			sessionDisplayTitle({ title, isNightly: true, isExplicitlyNamed: true }),
		).toBe(title);
		expect(sessionDisplayTitle({ title })).toBe(title);
		expect(sessionDisplayTitle({ title: "Reading", isNightly: true })).toBe(
			"Reading",
		);
	});
});

test.describe("formatFileSize", () => {
	test("formats Drive's byte strings and numbers", () => {
		expect(formatFileSize("512")).toBe("512 B");
		expect(formatFileSize(2048)).toBe("2.0 KB");
		expect(formatFileSize(String(1.5 * 1024 * 1024))).toBe("1.5 MB");
		expect(formatFileSize(undefined)).toBe("");
		expect(formatFileSize("0")).toBe("");
		expect(formatFileSize("n/a")).toBe("");
	});
});

test.describe("COMMAND_META", () => {
	const manifest = JSON.parse(
		readFileSync(
			path.resolve(import.meta.dirname, "../public/manifest.json"),
			"utf8",
		),
	) as {
		commands: Record<string, { suggested_key?: { default?: string } }>;
	};

	test("browser actions match the popup, in order", () => {
		expect(BROWSER_ACTIONS.map((a) => a.id)).toEqual([
			"save_window",
			"sleep_window",
			"discard_tabs",
			"open_side_panel",
			"open_timeline",
			"open_options",
		]);
		expect(new Set(COMMAND_META.map((c) => c.id)).size).toBe(
			COMMAND_META.length,
		);
	});

	test("manifest defaults match public/manifest.json and the popup glyphs", () => {
		for (const c of COMMAND_META) {
			if (!c.chromeCommand) {
				expect(c.manifestDefault).toBeUndefined();
				continue;
			}
			expect(c.manifestDefault).toBe(
				manifest.commands[c.chromeCommand]?.suggested_key?.default,
			);
		}
		const glyphs = BROWSER_ACTIONS.map((a) =>
			formatShortcut(a.manifestDefault ?? "", "glyph"),
		);
		expect(glyphs).toEqual(["⌥⇧S", "⌥⇧Z", "", "⌥⇧P", "⌥⇧O", ""]);
	});

	test("popup actions are the .action-btn list, without the header gear", () => {
		expect(POPUP_ACTIONS.map((a) => a.className)).toEqual([
			"btn-save",
			"btn-sleep",
			"btn-discard",
			"btn-sidepanel",
			"btn-timeline",
		]);
		expect(Object.isFrozen(POPUP_ACTIONS)).toBe(true);
	});

	test("entries are frozen so Vue never proxies them", () => {
		expect(Object.isFrozen(COMMAND_META)).toBe(true);
		for (const c of COMMAND_META) {
			expect(Object.isFrozen(c)).toBe(true);
			expect(Object.isFrozen(c.targets)).toBe(true);
		}
	});
});

test.describe("openSettings", () => {
	const g = globalThis as Record<string, unknown>;
	let saved: unknown;
	test.beforeEach(() => {
		saved = g.chrome;
	});
	test.afterEach(() => {
		g.chrome = saved;
	});

	test("returns the openOptionsPage promise so the popup can close after it", async () => {
		const order: string[] = [];
		g.chrome = {
			runtime: {
				openOptionsPage: () =>
					Promise.resolve().then(() => {
						order.push("opened");
					}),
				sendMessage: () => {
					order.push("sent");
					return Promise.resolve();
				},
			},
		};
		await openSettings().finally(() => order.push("closed"));
		expect(order).toEqual(["opened", "closed"]);
	});

	test("falls back to the service worker and returns its promise", async () => {
		const sent: unknown[] = [];
		g.chrome = {
			runtime: {
				sendMessage: (msg: unknown) => {
					sent.push(msg);
					return Promise.resolve({ success: true });
				},
			},
		};
		await openSettings();
		expect(sent).toEqual([{ action: "open_options" }]);
	});

	test("resolves when there is no runtime", async () => {
		g.chrome = undefined;
		await expect(openSettings()).resolves.toBeUndefined();
	});
});
