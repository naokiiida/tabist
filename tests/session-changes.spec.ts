import { expect, test } from "@playwright/test";
import {
	applySessionsChange,
	missingIds,
	type SessionsChange,
	toSessionsChange,
} from "../src/storage/changes";
import type { Session } from "../src/types/session";

/**
 * Unit tests for per-session change propagation (docs/plans/2026-11-19-
 * per-session-storage.md §8.1, §11.2). Pure functions, run in Node.
 */

function session(id: string, createdAt: number, extra = {}): Session {
	return {
		id,
		title: `Session ${id}`,
		createdAt,
		updatedAt: createdAt,
		tags: [],
		tabs: [{ id: `${id}-t`, url: `https://example.com/${id}`, title: id }],
		...extra,
	};
}

const change = (c: Partial<SessionsChange>): SessionsChange => ({
	upserts: [],
	removed: [],
	order: null,
	...c,
});

const ids = (list: Session[]) => list.map((s) => s.id);

// Newest first, as stored
const a = session("a", 400);
const b = session("b", 300);
const c = session("c", 200);
const list = [a, b, c];

test.describe("applySessionsChange", () => {
	test("an upsert equal to the shown session changes nothing", () => {
		const echo = structuredClone(b);
		expect(applySessionsChange(list, change({ upserts: [echo] }))).toBe(list);
		// The same with the index rewritten unchanged alongside it
		const withOrder = change({ upserts: [echo], order: ["a", "b", "c"] });
		expect(applySessionsChange(list, withOrder)).toBe(list);
	});

	test("an edited session is replaced in place; the others keep identity", () => {
		const starred = { ...structuredClone(b), starred: true, updatedAt: 999 };
		const next = applySessionsChange(list, change({ upserts: [starred] }));
		expect(next).not.toBe(list);
		expect(ids(next)).toEqual(["a", "b", "c"]);
		expect(next[0]).toBe(a);
		expect(next[1]).toBe(starred);
		expect(next[2]).toBe(c);
	});

	test("a new session without an index is placed by createdAt", () => {
		const d = session("d", 250);
		expect(ids(applySessionsChange(list, change({ upserts: [d] })))).toEqual([
			"a",
			"b",
			"d",
			"c",
		]);
		// A createdAt tie puts the new one first, as the index insert does
		const tie = session("t", 300);
		expect(ids(applySessionsChange(list, change({ upserts: [tie] })))).toEqual([
			"a",
			"t",
			"b",
			"c",
		]);
		const oldest = session("z", 1);
		expect(
			ids(applySessionsChange(list, change({ upserts: [oldest] }))),
		).toEqual(["a", "b", "c", "z"]);
	});

	test("create: the session key before the index", () => {
		const d = session("d", 500);
		const s1 = applySessionsChange(list, change({ upserts: [d] }));
		expect(ids(s1)).toEqual(["d", "a", "b", "c"]);
		const s2 = applySessionsChange(s1, change({ order: ["d", "a", "b", "c"] }));
		expect(s2).toBe(s1);
	});

	test("create: the index before the session key", () => {
		const d = session("d", 500);
		const order = ["d", "a", "b", "c"];
		const s1 = applySessionsChange(list, change({ order }));
		// Nothing to show for d yet; the caller fetches it
		expect(s1).toBe(list);
		expect(missingIds(s1, order)).toEqual(["d"]);
		const s2 = applySessionsChange(s1, change({ upserts: [d] }));
		expect(ids(s2)).toEqual(order);
		expect(missingIds(s2, order)).toEqual([]);
	});

	test("delete: the index first, then the key removal", () => {
		const s1 = applySessionsChange(list, change({ order: ["a", "c"] }));
		expect(ids(s1)).toEqual(["a", "c"]);
		expect(s1[0]).toBe(a);
		expect(s1[1]).toBe(c);
		expect(applySessionsChange(s1, change({ removed: ["b"] }))).toBe(s1);
	});

	test("delete: the key removal first, then the index", () => {
		const s1 = applySessionsChange(list, change({ removed: ["b"] }));
		expect(ids(s1)).toEqual(["a", "c"]);
		expect(applySessionsChange(s1, change({ order: ["a", "c"] }))).toBe(s1);
	});

	test("removing an unknown id changes nothing", () => {
		expect(applySessionsChange(list, change({ removed: ["zz"] }))).toBe(list);
	});

	test("import: several keys and the index in one event", () => {
		const d = session("d", 350);
		const e = session("e", 100);
		const b2 = { ...b, title: "Overwritten" };
		const next = applySessionsChange(
			list,
			change({ upserts: [d, e, b2], order: ["a", "d", "b", "c", "e"] }),
		);
		expect(ids(next)).toEqual(["a", "d", "b", "c", "e"]);
		expect(next[0]).toBe(a);
		expect(next[2]).toBe(b2);
		expect(next[3]).toBe(c);
	});

	test("the order drops sessions it no longer lists, and duplicates", () => {
		const next = applySessionsChange(
			list,
			change({ order: ["c", "a", "a", "gone"] }),
		);
		// Still newest first: the index is only a hint for the order
		expect(ids(next)).toEqual(["a", "c"]);
		expect(missingIds(next, ["c", "a", "a", "gone"])).toEqual(["gone"]);
	});

	test("an import that changes createdAt moves the session", () => {
		const moved = { ...c, createdAt: 450 };
		const next = applySessionsChange(list, change({ upserts: [moved] }));
		expect(ids(next)).toEqual(["c", "a", "b"]);
	});

	test("events in any order converge on the same list", () => {
		const d = session("d", 500);
		const starred = { ...a, starred: true };
		const events = [
			change({ upserts: [d] }),
			change({ order: ["d", "a", "c"] }),
			change({ removed: ["b"] }),
			change({ upserts: [starred] }),
		];
		const permutations = (n: number): number[][] =>
			n === 0
				? [[]]
				: permutations(n - 1).flatMap((p) =>
						Array.from({ length: n }, (_, i) => [
							...p.slice(0, i),
							n - 1,
							...p.slice(i),
						]),
					);
		for (const p of permutations(events.length)) {
			let state = list;
			for (const i of p) state = applySessionsChange(state, events[i]);
			expect(ids(state), `order ${p}`).toEqual(["d", "a", "c"]);
			expect(state[1]).toBe(starred);
			expect(state[2]).toBe(c);
		}
	});
});

test.describe("toSessionsChange", () => {
	test("splits an onChanged event into upserts, removals and order", () => {
		const d = session("d", 1);
		expect(
			toSessionsChange({
				"tabist:s:d": { newValue: d, oldValue: undefined },
				"tabist:s:x": { oldValue: session("x", 1) },
				"tabist:s:junk": { newValue: "not a session" },
				"tabist:index": { newValue: ["d", 7, "a"] },
				tabist_settings: { newValue: {} },
			}),
		).toEqual({ upserts: [d], removed: ["x", "junk"], order: ["d", "a"] });
	});

	test("an index removal (storage cleared) is an empty order", () => {
		expect(toSessionsChange({ "tabist:index": { oldValue: ["a"] } })).toEqual({
			upserts: [],
			removed: [],
			order: [],
		});
	});

	test("events without session keys are ignored", () => {
		expect(
			toSessionsChange({
				tabist_settings: { newValue: {} },
				"tabist:schema": { newValue: { version: 2 } },
				tabist_sessions: { newValue: [] },
			}),
		).toBeNull();
	});
});
