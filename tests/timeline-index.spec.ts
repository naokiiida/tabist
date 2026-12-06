import { expect, test } from "@playwright/test";
import { CARD_CHROME_HEIGHT, ROW_HEIGHT } from "../src/timeline/layout";
import type { Session } from "../src/types/session";
import { ANCHOR_HEADER_OFFSET } from "../src/utils/scrubIndex";
import { groupSessions } from "../src/utils/sessions";
import {
	anchorKey,
	anchorSummary,
	buildAnchors,
	EST_GROUP_GAP,
	EST_GROUP_HEADING_HEIGHT,
	LabelPriority,
	monthStep,
	PINNED_ANCHOR,
	resolveTops,
} from "../src/utils/timelineIndex";

/**
 * The scrobbler's day anchors (src/utils/timelineIndex.ts): one per local
 * day plus Pinned, their rail labels, bubble titles, estimated and measured
 * offsets and month steps. Pure, so it runs without the extension (in the
 * machine's own time zone: every date here is local).
 */

// Sun, 6 Dec 2026 15:00 local
const NOW = new Date(2026, 11, 6, 15, 0, 0);
const at = (y: number, m: number, d: number, h = 12) =>
	new Date(y, m, d, h).getTime();

function session(
	id: string,
	createdAt: number,
	tabCount = 1,
	extra: Partial<Session> = {},
): Session {
	return {
		id,
		title: id,
		createdAt,
		updatedAt: createdAt,
		tags: [],
		tabs: Array.from({ length: tabCount }, (_, i) => ({
			id: `${id}-${i}`,
			title: `${id} ${i}`,
			url: `https://example.com/${id}/${i}`,
		})),
		...extra,
	};
}

const SESSIONS: Session[] = [
	session("pin", at(2026, 10, 27), 3, { pinned: true }),
	session("today-a", at(2026, 11, 6, 14), 2),
	session("today-b", at(2026, 11, 6, 9), 4),
	session("yest", at(2026, 11, 5)),
	session("fri", at(2026, 11, 4)),
	session("thu", at(2026, 11, 3)),
	session("tue", at(2026, 11, 1)),
	session("mon", at(2026, 10, 30)),
	session("week", at(2026, 10, 29)),
	session("nov23-a", at(2026, 10, 23, 18), 5),
	session("nov23-b", at(2026, 10, 23, 8), 1),
	session("nov20", at(2026, 10, 20)),
	session("oct15", at(2026, 9, 15)),
	session("dec24", at(2025, 11, 24)),
	session("dec20", at(2025, 11, 20)),
];

const groups = groupSessions(SESSIONS, NOW);

test.describe("buildAnchors", () => {
	const { anchors } = buildAnchors(groups, NOW);

	test("one anchor per local day, plus Pinned", () => {
		expect(anchors.map((a) => a.key)).toEqual([
			PINNED_ANCHOR,
			"2026-12-06",
			"2026-12-05",
			"2026-12-04",
			"2026-12-03",
			"2026-12-01",
			"2026-11-30",
			"2026-11-29",
			"2026-11-23",
			"2026-11-20",
			"2026-10-15",
			"2025-12-24",
			"2025-12-20",
		]);
		expect(anchors.map((a) => a.sessionId)).toEqual([
			"pin",
			"today-a",
			"yest",
			"fri",
			"thu",
			"tue",
			"mon",
			"week",
			"nov23-a",
			"nov20",
			"oct15",
			"dec24",
			"dec20",
		]);
	});

	test("counts each day's sessions and tabs", () => {
		const today = anchors[1];
		expect([today.sessionCount, today.tabCount]).toEqual([2, 6]);
		expect(anchorSummary(today)).toBe("2 sessions · 6 tabs");
		const nov23 = anchors[8];
		expect([nov23.sessionCount, nov23.tabCount]).toEqual([2, 6]);
		expect(anchorSummary(anchors[3])).toBe("1 session · 1 tab");
		// Indices into the feed's session order
		expect(anchors.map((a) => a.sessionIndex)).toEqual([
			0, 1, 3, 4, 5, 6, 7, 8, 9, 11, 12, 13, 14,
		]);
	});

	test("labels: relative days, weekdays, then year > month > day", () => {
		expect(anchors.map((a) => a.label)).toEqual([
			"Pin",
			"Today",
			"Yest",
			"Fri",
			"Thu",
			"Tue",
			// Nov 30 opens November reading down the feed
			"Nov",
			"Nov 29",
			"Nov 23",
			"Nov 20",
			"Oct",
			"2025",
			"Dec 20",
		]);
		const { relative, year, month, monday, day } = LabelPriority;
		expect(anchors.map((a) => a.priority)).toEqual([
			relative,
			relative,
			relative,
			day,
			day,
			day,
			month,
			day,
			monday,
			day,
			month,
			year,
			day,
		]);
	});

	test("bubble titles name the day, with the year outside this one", () => {
		expect(anchors.map((a) => a.title)).toEqual([
			"Pinned",
			"Today",
			"Yesterday",
			"Fri, Dec 4",
			"Thu, Dec 3",
			"Tue, Dec 1",
			"Mon, Nov 30",
			"Sun, Nov 29",
			"Mon, Nov 23",
			"Fri, Nov 20",
			"Thu, Oct 15",
			"Wed, Dec 24, 2025",
			"Sat, Dec 20, 2025",
		]);
	});

	test("a year label opens the list when nothing is from this year", () => {
		const old = groupSessions(
			[session("a", at(2025, 5, 3)), session("b", at(2025, 5, 1))],
			NOW,
		);
		expect(buildAnchors(old, NOW).anchors.map((a) => a.label)).toEqual([
			"2025",
			"Jun 1",
		]);
	});

	test("month keys and group openers", () => {
		expect(anchors.map((a) => a.month)).toEqual([
			PINNED_ANCHOR,
			"2026-12",
			"2026-12",
			"2026-12",
			"2026-12",
			"2026-12",
			"2026-11",
			"2026-11",
			"2026-11",
			"2026-11",
			"2026-10",
			"2025-12",
			"2025-12",
		]);
		expect(anchors.map((a) => a.firstInGroup)).toEqual([
			true,
			true,
			true,
			true,
			true,
			true,
			true,
			true,
			true,
			false,
			true,
			true,
			false,
		]);
	});

	test("Last Night repeating Today's date gets an anchor of its own", () => {
		const list = groupSessions(
			[
				session("today", at(2026, 11, 6, 13)),
				session("nightly", at(2026, 11, 6, 3), 1, { isNightly: true }),
			],
			NOW,
		);
		const built = buildAnchors(list, NOW).anchors;
		expect(built.map((a) => [a.groupId, a.key, a.label])).toEqual([
			["group-today", "2026-12-06", "Today"],
			["group-last-night", "2026-12-06", "Night"],
		]);
	});

	test("estimates offsets from the shared card layout", () => {
		const two = groupSessions(
			[
				session("a", at(2026, 11, 6, 14), 2),
				session("b", at(2026, 11, 6, 10), 3),
				session("c", at(2026, 11, 5)),
			],
			NOW,
		);
		const { anchors: list, estCardTops } = buildAnchors(two, NOW);
		const card = (tabs: number) => CARD_CHROME_HEIGHT + tabs * ROW_HEIGHT;
		const a = EST_GROUP_HEADING_HEIGHT;
		const b = a + card(2);
		const yesterday = b + card(3) + EST_GROUP_GAP;
		expect(Array.from(estCardTops)).toEqual([
			a,
			b,
			yesterday + EST_GROUP_HEADING_HEIGHT,
		]);
		// An anchor that opens its group is its heading
		expect(list.map((x) => x.estTop)).toEqual([0, yesterday]);
	});
});

test.describe("anchorKey", () => {
	test("is the local day, or pinned in the pinned group", () => {
		const s = session("x", at(2026, 0, 2, 0));
		expect(anchorKey({ kind: "month" }, s)).toBe("2026-01-02");
		expect(anchorKey({ kind: "pinned" }, s)).toBe(PINNED_ANCHOR);
	});
});

test.describe("resolveTops", () => {
	const built = buildAnchors(groups, NOW);
	const n = built.anchors.length;

	test("measures mounted anchors and extrapolates from the last mounted card", () => {
		const mounted = 4; // pin, today-a, today-b, yest
		const tops = resolveTops(built, {
			mounted,
			anchorTop: (a) => 1000 + a.sessionIndex * 100,
			cardTop: (i) => 1000 + i * 100,
			feedTop: 0,
		});
		expect(tops.length).toBe(n);
		expect(Array.from(tops.slice(0, 3))).toEqual([
			1000 - ANCHOR_HEADER_OFFSET,
			1100 - ANCHOR_HEADER_OFFSET,
			1300 - ANCHOR_HEADER_OFFSET,
		]);
		// "fri" (session 4) is not mounted: last card's top plus the estimate
		const fri = built.anchors[3];
		const expected =
			1300 + fri.estTop - built.estCardTops[3] - ANCHOR_HEADER_OFFSET;
		expect(tops[3]).toBe(expected);
	});

	test("falls back to estimates from the feed's top when nothing is mounted", () => {
		const tops = resolveTops(built, {
			mounted: 0,
			anchorTop: () => {
				throw new Error("nothing is mounted");
			},
			cardTop: () => {
				throw new Error("nothing is mounted");
			},
			feedTop: 500,
		});
		expect(tops[0]).toBe(500 - ANCHOR_HEADER_OFFSET);
		expect(tops[5]).toBe(500 + built.anchors[5].estTop - ANCHOR_HEADER_OFFSET);
	});

	test("stays ascending and non-negative", () => {
		const tops = resolveTops(built, {
			mounted: 6,
			// A measured anchor above the one before it (layout catching up)
			anchorTop: (a) => (a.sessionIndex === 3 ? 0 : 2000 + a.sessionIndex),
			cardTop: (i) => 2000 + i,
			feedTop: 0,
		});
		for (let i = 1; i < tops.length; i++) {
			expect(tops[i]).toBeGreaterThanOrEqual(tops[i - 1]);
		}
		expect(tops[0]).toBeGreaterThanOrEqual(0);
	});
});

test.describe("monthStep", () => {
	const months = ["p", "12", "12", "12", "11", "11", "10"].map((month) => ({
		month,
	}));

	test("PageDown goes to the first day of the next month", () => {
		expect(monthStep(months, 0, 1)).toBe(1);
		expect(monthStep(months, 1, 1)).toBe(4);
		expect(monthStep(months, 2, 1)).toBe(4);
		expect(monthStep(months, 4, 1)).toBe(6);
		// Past the last month: the last day
		expect(monthStep(months, 6, 1)).toBe(6);
	});

	test("PageUp goes to the top of this month, then of the one above", () => {
		expect(monthStep(months, 3, -1)).toBe(1);
		expect(monthStep(months, 1, -1)).toBe(0);
		expect(monthStep(months, 5, -1)).toBe(4);
		expect(monthStep(months, 4, -1)).toBe(1);
		expect(monthStep(months, 0, -1)).toBe(0);
	});

	test("no anchors: -1", () => {
		expect(monthStep([], 0, 1)).toBe(-1);
	});
});
