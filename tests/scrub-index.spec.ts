import { expect, test } from "@playwright/test";
import {
	ANCHOR_HEADER_OFFSET,
	anchorScrollTop,
	layoutMarkers,
	nearestEntry,
} from "../src/utils/scrubIndex";
import type { TimelineGroup, TimelineGroupKind } from "../src/utils/sessions";

/**
 * Scrobbler rail layout (src/utils/scrubIndex.ts): marker positions, short
 * labels, year transitions and the label anti-collision rule. Pure, so it
 * runs without the extension.
 */

function group(
	id: string,
	kind: TimelineGroupKind,
	label: string,
	timestamp?: number,
	sessionCount = 1,
): TimelineGroup {
	return {
		id,
		kind,
		label,
		sessions: Array.from({ length: sessionCount }, () => ({}) as never),
		timestamp,
		tabCount: 0,
	};
}

/** The offsetTop that places a heading at `percent` when maxScroll is 100 */
const at = (percent: number) => percent + ANCHOR_HEADER_OFFSET;

const monthStart = (year: number, month: number) =>
	new Date(year, month, 1).getTime();

test.describe("anchorScrollTop", () => {
	test("scrolls a heading to just below the sticky header, never above 0", () => {
		expect(anchorScrollTop(500)).toBe(500 - ANCHOR_HEADER_OFFSET);
		expect(anchorScrollTop(ANCHOR_HEADER_OFFSET)).toBe(0);
		expect(anchorScrollTop(10)).toBe(0);
	});
});

test.describe("layoutMarkers", () => {
	test("weekday groups get their own short label, not a repeated 'Week'", () => {
		const groups = [
			group("group-day-2026-12-03", "week", "Thursday", 1),
			group("group-day-2026-12-02", "week", "Wednesday", 1),
			group("group-this-week", "week", "This Week", 1),
		];
		const markers = layoutMarkers(groups, [at(10), at(40), at(80)], 100);
		expect(markers.map((m) => m.shortLabel)).toEqual(["Thu", "Wed", "Week"]);
	});

	test("places markers by heading offset and keeps the group fields", () => {
		const groups = [
			group("group-today", "today", "Today", 1, 2),
			group("group-yesterday", "yesterday", "Yesterday", 1, 3),
		];
		const markers = layoutMarkers(groups, [at(20), at(60)], 100);
		expect(markers).toEqual([
			{
				id: "group-today",
				label: "Today",
				shortLabel: "Today",
				percent: 20,
				sessionCount: 2,
				showLabel: true,
				yearTransition: undefined,
			},
			{
				id: "group-yesterday",
				label: "Yesterday",
				shortLabel: "Yest",
				percent: 60,
				sessionCount: 3,
				showLabel: true,
				yearTransition: undefined,
			},
		]);
	});

	test("relative buckets get fixed short labels", () => {
		const kinds: [TimelineGroupKind, string, string][] = [
			["pinned", "📌 Pinned", "Pin"],
			["last-night", "Last Night", "Night"],
			["today", "Today", "Today"],
			["yesterday", "Yesterday", "Yest"],
			["week", "This Week", "Week"],
		];
		const groups = kinds.map(([kind, label]) =>
			group(`group-${kind}`, kind, label, Date.now()),
		);
		const markers = layoutMarkers(
			groups,
			groups.map(() => null),
			0,
		);
		expect(markers.map((m) => m.shortLabel)).toEqual(
			kinds.map(([, , short]) => short),
		);
		expect(markers.every((m) => m.yearTransition === undefined)).toBe(true);
	});

	test("clamps positions to 2–98% of the rail", () => {
		const groups = [
			group("a", "today", "Today"),
			group("b", "week", "This Week"),
		];
		const markers = layoutMarkers(groups, [0, 5000], 1000);
		expect(markers.map((m) => m.percent)).toEqual([2, 98]);
	});

	test("spreads groups evenly when a heading is not rendered", () => {
		const groups = [
			group("a", "today", "Today"),
			group("b", "yesterday", "Yesterday"),
			group("c", "week", "This Week"),
		];
		expect(
			layoutMarkers(groups, [null, null, null], 1000).map((m) => m.percent),
		).toEqual([2, 50, 98]);
		// Only the missing heading falls back; the others keep their offset
		expect(
			layoutMarkers(groups, [at(10), null, at(30)], 100).map((m) => m.percent),
		).toEqual([10, 50, 30]);
		// Fewer offsets than groups count as missing
		expect(layoutMarkers(groups, [], 1000).map((m) => m.percent)).toEqual([
			2, 50, 98,
		]);
	});

	test("spreads groups evenly while the page does not scroll", () => {
		const groups = [
			group("a", "today", "Today"),
			group("b", "yesterday", "Yesterday"),
			group("c", "week", "This Week"),
		];
		expect(
			layoutMarkers(groups, [at(10), at(20), at(30)], 0).map((m) => m.percent),
		).toEqual([2, 50, 98]);
		expect(layoutMarkers([groups[0]], [null], 0).map((m) => m.percent)).toEqual(
			[2],
		);
	});

	test("hides a label closer than 4.2% to the last visible one", () => {
		const groups = [
			group("a", "today", "Today"),
			group("b", "yesterday", "Yesterday"),
			group("c", "week", "This Week"),
			group("d", "pinned", "📌 Pinned"),
		];
		// 14 is 4 below 10 (hidden); 15 is 5 below the last *visible* one
		// (10), so it shows; 19 is 4 below 15 (hidden)
		const markers = layoutMarkers(
			groups,
			[at(10), at(14), at(15), at(19)],
			100,
		);
		expect(markers.map((m) => m.showLabel)).toEqual([true, false, true, false]);
	});

	test("month groups use the month name and mark the first after a year boundary", () => {
		const groups = [
			group("group-today", "today", "Today", Date.now()),
			group("group-2026-1", "month", "January 2026", monthStart(2026, 0)),
			group("group-2025-12", "month", "December 2025", monthStart(2025, 11)),
			group("group-2025-11", "month", "November 2025", monthStart(2025, 10)),
			group("group-2024-6", "month", "June 2024", monthStart(2024, 5)),
		];
		const markers = layoutMarkers(
			groups,
			[at(2), at(50), at(53), at(56), at(90)],
			100,
		);
		expect(markers.map((m) => m.shortLabel)).toEqual([
			"Today",
			"Jan",
			"Dec",
			"Nov",
			"Jun",
		]);
		// The first month only starts the year tracking; relative buckets
		// never take part
		expect(markers.map((m) => m.yearTransition)).toEqual([
			undefined,
			undefined,
			"2025",
			undefined,
			"2024",
		]);
		// Dec is only 3% below Jan but shows because it opens 2025, and the
		// spacing restarts there: Nov (3% below Dec) is hidden
		expect(markers.map((m) => m.showLabel)).toEqual([
			true,
			true,
			true,
			false,
			true,
		]);
	});
});

test.describe("nearestEntry", () => {
	const entries = [
		{ id: "a", percent: 10 },
		{ id: "b", percent: 30 },
		{ id: "c", percent: 60 },
	];

	test("returns the entry closest to the position", () => {
		expect(nearestEntry(entries, 0)?.id).toBe("a");
		expect(nearestEntry(entries, 28)?.id).toBe("b");
		expect(nearestEntry(entries, 100)?.id).toBe("c");
	});

	test("prefers the first entry on a tie", () => {
		expect(nearestEntry(entries, 20)?.id).toBe("a");
		expect(nearestEntry(entries, 45)?.id).toBe("b");
	});

	test("returns undefined when there are no entries", () => {
		expect(nearestEntry([], 50)).toBeUndefined();
	});
});
