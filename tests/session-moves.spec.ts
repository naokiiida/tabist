import { expect, test } from "@playwright/test";
import { useBatchActions } from "../src/composables/useBatchActions";
import type { useSessions } from "../src/composables/useSessions";
import type { useTabSelection } from "../src/composables/useTabSelection";
import type { UndoFn } from "../src/composables/useToast";
import { createSessionCommands } from "../src/timeline/composables/useSessionCommands";
import type { SelectedTabRef, Session, TabItem } from "../src/types/session";
import { addMovedTabs } from "../src/utils/moveTabs";
import { type ChromeStub, installChrome } from "./chrome-stub";

/**
 * Moving saved tabs between sessions, run in Node against
 * tests/chrome-stub.ts: what a moved tab keeps, and what is left when a
 * write fails halfway.
 */

let stub: ChromeStub;

test.beforeEach(() => {
	stub = installChrome();
	stub.local["tabist:schema"] = { version: 3, migratedAt: 1, legacy: null };
	stub.local["tabist:index"] = [];
});

test.afterEach(() => stub.restore());

function session(
	id: string,
	tabs: TabItem[],
	extra: Partial<Session> = {},
): Session {
	return {
		id,
		title: id,
		createdAt: 1,
		updatedAt: 1,
		tags: [],
		tabs,
		...extra,
	};
}

const tab = (id: string, extra: Partial<TabItem> = {}): TabItem => ({
	id,
	url: `https://${id}.test/`,
	title: id,
	...extra,
});

const storedTabs = (id: string) =>
	(stub.local[`tabist:s:${id}`] as Session | undefined)?.tabs;

/** Stores `list` and returns a stand-in for the timeline's session store. */
function storeOf(list: Session[]) {
	for (const s of list) stub.local[`tabist:s:${s.id}`] = structuredClone(s);
	stub.local["tabist:index"] = list.map((s) => s.id);
	const find = (id: string) => list.find((s) => s.id === id);
	return {
		find,
		snapshot: (ids: Iterable<string>) => {
			const set = new Set(ids);
			return list.filter((s) => set.has(s.id)).map((s) => structuredClone(s));
		},
		update: async (id: string, patch: Partial<Session>) => {
			const { updateSession } = await import("../src/storage/db");
			await updateSession(id, patch);
		},
	} as unknown as ReturnType<typeof useSessions>;
}

test.describe("moving selected tabs", () => {
	/** Batch actions over `list` with these saved tabs selected */
	function batchOver(list: Session[], selected: [string, string][]) {
		const items: SelectedTabRef[] = selected.map(([sessionId, tabId]) => {
			const t = list
				.find((s) => s.id === sessionId)
				?.tabs.find((other) => other.id === tabId);
			return { sessionId, tabId, url: t?.url ?? "", title: t?.title ?? "" };
		});
		const toasts: { msg: string; undo?: UndoFn }[] = [];
		let cleared = 0;
		const batch = useBatchActions({
			selection: {
				items: () => items,
				clear: () => {
					cleared++;
				},
			} as unknown as ReturnType<typeof useTabSelection>,
			store: storeOf(list),
			toast: (msg, undo) => toasts.push({ msg, undo }),
			liveSource: () => undefined,
		});
		return { batch, toasts, cleared: () => cleared };
	}

	const rich = tab("rich", {
		note: "read this",
		starred: true,
		pinned: true,
		favIconUrl: "https://rich.test/icon.png",
		groupId: 7,
		groupTitle: "Docs",
		groupColor: "blue",
	});
	const docs = { id: 7, title: "Docs", color: "blue" as const };

	test("keeps each tab's note, star, pin, icon and group", async () => {
		const list = [
			session("from", [rich, tab("stays")], { groups: [docs] }),
			session("to", [tab("there")]),
		];
		const { batch, toasts, cleared } = batchOver(list, [["from", "rich"]]);

		await batch.moveTo("to");

		expect(storedTabs("to")).toEqual([tab("there"), rich]);
		expect((stub.local["tabist:s:to"] as Session).groups).toEqual([docs]);
		expect(storedTabs("from")).toEqual([tab("stays")]);
		expect(cleared()).toBe(1);

		// Undo puts both sessions back
		await toasts[0].undo?.();
		expect(storedTabs("to")).toEqual([tab("there")]);
		expect(storedTabs("from")).toEqual([rich, tab("stays")]);
	});

	test("to a new session keeps them too, and Undo removes that session", async () => {
		const list = [session("from", [rich], { groups: [docs] })];
		const { batch, toasts } = batchOver(list, [["from", "rich"]]);

		await batch.moveTo("new");

		const index = stub.local["tabist:index"] as string[];
		expect(index).toHaveLength(1);
		expect(index[0]).not.toBe("from");
		expect(storedTabs(index[0])).toEqual([rich]);
		expect(storedTabs("from")).toBeUndefined();

		await toasts[0].undo?.();
		expect(stub.local["tabist:index"]).toEqual(["from"]);
		expect(storedTabs("from")).toEqual([rich]);
		expect(storedTabs(index[0])).toBeUndefined();
	});

	test("removes nothing when the target session is gone", async () => {
		const list = [session("from", [rich]), session("to", [tab("there")])];
		const { batch, toasts, cleared } = batchOver(list, [["from", "rich"]]);
		// Deleted elsewhere, and this page has not heard of it yet
		delete stub.local["tabist:s:to"];

		await batch.moveTo("to");
		await batch.moveTo("unknown");

		expect(storedTabs("from")).toEqual([rich]);
		expect(storedTabs("to")).toBeUndefined();
		expect(toasts.map((t) => t.undo)).toEqual([undefined, undefined]);
		expect(cleared()).toBe(0);
	});

	test("removes nothing when saving the target fails", async () => {
		const list = [session("from", [rich]), session("to", [tab("there")])];
		const { batch } = batchOver(list, [["from", "rich"]]);
		stub.failNextSet("tabist:s:to");
		await expect(batch.moveTo("to")).rejects.toThrow("quota");
		expect(storedTabs("from")).toEqual([rich]);
	});

	test("leaves selected tabs that are already in the target as they are", async () => {
		const list = [session("from", [tab("a")]), session("to", [rich])];
		const { batch } = batchOver(list, [
			["from", "a"],
			["to", "rich"],
		]);
		await batch.moveTo("to");
		expect(storedTabs("to")).toEqual([rich, tab("a")]);
	});

	test("addMovedTabs skips a URL the target holds, unless it is annotated", () => {
		const target = { tabs: [tab("a"), tab("b")] };
		const plain = tab("a2", { url: "https://a.test/" });
		const noted = tab("b2", { url: "https://b.test/", note: "why" });
		expect(addMovedTabs(target, [{ tab: plain }, { tab: noted }]).tabs).toEqual(
			[...target.tabs, noted],
		);
	});

	test("addMovedTabs keeps two groups that share an id apart", () => {
		const target = {
			tabs: [tab("a", { groupId: 7 })],
			groups: [{ id: 7, title: "News", color: "red" as const }],
		};
		const moved = addMovedTabs(target, [
			{ tab: tab("x", { groupId: 7 }), group: docs },
			{ tab: tab("y", { groupId: 7 }), group: docs },
		]);
		expect(moved.groups).toEqual([target.groups[0], { ...docs, id: 8 }]);
		expect(moved.tabs.map((t) => t.groupId)).toEqual([7, 8, 8]);
	});
});

test.describe("dragging one tab to another session", () => {
	const commandsOver = (list: Session[]) =>
		createSessionCommands({
			store: storeOf(list),
			toast: { trigger() {}, error() {}, triggerUndo() {} },
			opened: { mark() {} },
		} as unknown as Parameters<typeof createSessionCommands>[0]);

	test("a failed write to the target leaves the tab in its session", async () => {
		// The source's only tab: moving it deletes the source
		const commands = commandsOver([
			session("from", [tab("a")]),
			session("to", [tab("b")]),
		]);
		stub.failNextSet("tabist:s:to");
		await expect(
			commands.moveTab({
				sourceSessionId: "from",
				targetSessionId: "to",
				tabId: "a",
				targetIndex: 0,
			}),
		).rejects.toThrow("quota");
		expect(storedTabs("from")).toEqual([tab("a")]);
		expect(storedTabs("to")).toEqual([tab("b")]);
	});

	test("moves the tab to the given place", async () => {
		const commands = commandsOver([
			session("from", [tab("a"), tab("c")]),
			session("to", [tab("b")]),
		]);
		await commands.moveTab({
			sourceSessionId: "from",
			targetSessionId: "to",
			tabId: "a",
			targetIndex: 0,
		});
		expect(storedTabs("from")).toEqual([tab("c")]);
		expect(storedTabs("to")).toEqual([tab("a"), tab("b")]);
	});
});
