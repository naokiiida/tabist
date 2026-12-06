import { expect, test } from "@playwright/test";
import type { Session } from "../src/types/session";
import {
	deepEqual,
	filterSessions,
	groupSessions,
	reconcileSessions,
	tabMatches,
} from "../src/utils/sessions";

const HOUR = 3600_000;
// Fixed local "now": 2026-09-04 09:00
const NOW = new Date(2026, 8, 4, 9, 0);
const today = new Date(2026, 8, 4).getTime();

function session(id: string, createdAt: number, extra: Partial<Session> = {}) {
	return {
		id,
		title: `Session ${id}`,
		createdAt,
		updatedAt: createdAt,
		tags: [],
		tabs: [
			{ id: `${id}-1`, url: `https://example.com/${id}`, title: "Example" },
		],
		...extra,
	} satisfies Session;
}

test.describe("groupSessions", () => {
	test("buckets by pinned, last night, today, yesterday, week and month", () => {
		const groups = groupSessions(
			[
				session("pin", today - 40 * 24 * HOUR, { pinned: true }),
				session("night", today + 3 * HOUR, { isNightly: true }),
				session("today", today + 8 * HOUR),
				session("yest", today - 5 * HOUR),
				session("week", today - 3 * 24 * HOUR),
				session("aug", new Date(2026, 7, 10).getTime()),
				session("aug2", new Date(2026, 7, 2).getTime()),
				session("jul", new Date(2026, 6, 20).getTime()),
			],
			NOW,
		);
		expect(groups.map((g) => [g.id, g.sessions.map((s) => s.id)])).toEqual([
			["group-pinned", ["pin"]],
			// A session started today pushes last night below Today
			["group-today", ["today"]],
			["group-last-night", ["night"]],
			["group-yesterday", ["yest"]],
			["group-day-2026-09-01", ["week"]],
			["group-2026-8", ["aug", "aug2"]],
			["group-2026-7", ["jul"]],
		]);
		expect(groups.find((g) => g.id === "group-2026-8")?.label).toBe(
			"August 2026",
		);
		expect(groups.every((g) => g.tabCount === g.sessions.length)).toBe(true);
	});

	test("last night leads the morning until a new session starts", () => {
		const groups = groupSessions(
			[
				session("night", today + 3 * HOUR, {
					isNightly: true,
					tabs: [
						{ id: "a", url: "https://a.test", title: "A" },
						{ id: "b", url: "https://b.test", title: "B" },
					],
				}),
			],
			NOW,
		);
		expect(groups.map((g) => [g.label, g.tabCount])).toEqual([
			["Last Night", 2],
		]);
		// After noon it drops below Today's slot even without new sessions
		const afternoon = groupSessions(
			[session("night", today + 3 * HOUR, { isNightly: true })],
			new Date(2026, 8, 4, 13),
		);
		expect(afternoon[0].timestamp).toBe(today - 1);
	});
});

test.describe("filterSessions", () => {
	const sessions = [
		session("a", today, {
			title: "Kyoto trip",
			tags: ["travel"],
			pinned: true,
		}),
		session("b", today - 24 * HOUR, {
			tabs: [
				{
					id: "b-1",
					url: "https://github.com/tabist",
					title: "Repo",
					starred: true,
				},
			],
			isNightly: true,
		}),
	];
	const all = { filter: "all", tag: null, dateFrom: "", dateTo: "" } as const;
	const ids = (q: Parameters<typeof filterSessions>[1]) =>
		filterSessions(sessions, q).map((s) => s.id);

	test("matches title, tags, tab titles and URLs", () => {
		expect(ids({ ...all, search: "kyoto" })).toEqual(["a"]);
		expect(ids({ ...all, search: "travel" })).toEqual(["a"]);
		expect(ids({ ...all, search: "github.com" })).toEqual(["b"]);
		expect(ids({ ...all, search: "repo" })).toEqual(["b"]);
		// Fields are searched separately, never across a boundary
		expect(ids({ ...all, search: "repohttps" })).toEqual([]);
	});

	test("applies category, tag and local date range", () => {
		expect(ids({ ...all, filter: "pinned", search: "" })).toEqual(["a"]);
		expect(ids({ ...all, filter: "nightly", search: "" })).toEqual(["b"]);
		expect(ids({ ...all, filter: "starred", search: "" })).toEqual(["b"]);
		expect(ids({ ...all, tag: "travel", search: "" })).toEqual(["a"]);
		expect(
			ids({ ...all, dateFrom: "2026-09-04", dateTo: "2026-09-04", search: "" }),
		).toEqual(["a"]);
		expect(ids({ ...all, dateTo: "2026-09-03", search: "" })).toEqual(["b"]);
	});

	test("tabMatches includes notes", () => {
		expect(
			tabMatches(
				{ id: "1", url: "https://x.test", title: "X", note: "Read Later" },
				"later",
			),
		).toBe(true);
	});
});

test.describe("reconcileSessions", () => {
	test("keeps unchanged sessions and the array itself when nothing changed", () => {
		const prev = [session("a", 2), session("b", 1)];
		const same = reconcileSessions(prev, structuredClone(prev));
		expect(same).toBe(prev);

		const next = structuredClone(prev);
		next[1].tabs[0].starred = true;
		const out = reconcileSessions(prev, next);
		expect(out).not.toBe(prev);
		expect(out[0]).toBe(prev[0]);
		expect(out[1]).toBe(next[1]);
	});

	test("follows removals and reordering", () => {
		const prev = [session("a", 2), session("b", 1)];
		const out = reconcileSessions(prev, [structuredClone(prev[1])]);
		expect(out).toEqual([prev[1]]);
		expect(out[0]).toBe(prev[1]);
	});
});

test("deepEqual compares JSON-like values structurally", () => {
	expect(deepEqual({ a: [1, { b: "x" }] }, { a: [1, { b: "x" }] })).toBe(true);
	expect(deepEqual({ a: 1 }, { a: 1, b: undefined })).toBe(false);
	expect(deepEqual([1, 2], { 0: 1, 1: 2 })).toBe(false);
	expect(deepEqual(null, {})).toBe(false);
});
