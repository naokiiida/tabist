import { expect, test } from "@playwright/test";
import {
	buildRail,
	DOT_GAP_PX,
	DOT_LABEL_GAP_PX,
	LABEL_GAP_PX,
	LABEL_HEIGHT_PX,
	markerKeyframes,
	placeRailLabels,
	type RailModel,
	railToScroll,
	railValueText,
	scrollToRail,
	sectionAt,
	sectionScrollTops,
} from "../src/utils/railModel";
import { anchorScrollTop } from "../src/utils/scrubIndex";
import { filterSessions, groupSessions } from "../src/utils/sessions";
import { buildAnchors } from "../src/utils/timelineIndex";
import { makeRailSessions } from "./rail-fixture";

/**
 * The scrubber's rail model (src/utils/railModel.ts): month sections sized
 * by estimates, the label and dot rules, and the piecewise scroll mapping.
 * Pure, so it runs without the extension (local time zone).
 */

// Tue, 8 Dec 2026 15:00 local
const NOW = new Date(2026, 11, 8, 15, 0, 0);
const TRACK = 800;
const LEAD_IN = 600;

const sessions = makeRailSessions({ now: NOW.getTime() });
const activity = buildAnchors(groupSessions(sessions, NOW), NOW);
const nightly = buildAnchors(
	groupSessions(
		filterSessions(sessions, {
			filter: "nightly",
			tag: null,
			dateFrom: "",
			dateTo: "",
			search: "",
		}),
		NOW,
	),
	NOW,
);

function railOf(
	built: ReturnType<typeof buildAnchors>,
	leadIn = LEAD_IN,
	trackHeight = TRACK,
): RailModel {
	return buildRail({
		anchors: built.anchors,
		estHeight: built.estHeight,
		leadIn,
		trackHeight,
		now: NOW,
	});
}

/** Scroll tops as if every anchor were measured where it was estimated */
function estimatedTops(built: ReturnType<typeof buildAnchors>, leadIn: number) {
	return Float64Array.from(built.anchors, (a) =>
		anchorScrollTop(leadIn + 70 + a.estTop),
	);
}

/** A seeded stream of numbers in [0, 1) */
function random(seed: number) {
	let s = seed >>> 0;
	return () => {
		s = (s * 1664525 + 1013904223) >>> 0;
		return s / 2 ** 32;
	};
}

test.describe("buildRail", () => {
	const rail = railOf(activity);

	test("sections in feed order: lead-in, Pinned, then one per month", () => {
		const keys = rail.sections.map((s) => s.key);
		expect(keys[0]).toBe("lead-in");
		expect(keys[1]).toBe("pinned");
		expect(keys[2]).toBe("2026-12");
		const months = keys.slice(2);
		expect(months).toEqual([...months].sort().reverse());
		expect(new Set(keys).size).toBe(keys.length);
		// ~2.5 years of months
		expect(months.length).toBeGreaterThanOrEqual(30);
		for (let s = 1; s < rail.sections.length; s++) {
			const sec = rail.sections[s];
			expect(sec.firstAnchor).toBe(rail.sections[s - 1].anchorEnd);
			expect(sec.railTop).toBeGreaterThanOrEqual(rail.sections[s - 1].railTop);
		}
	});

	test("the sections share the track by their estimated heights", () => {
		const spans = rail.sections.reduce((n, s) => n + s.railSpan, 0);
		expect(spans).toBeCloseTo(TRACK, 6);
		const total = LEAD_IN + activity.estHeight;
		expect(rail.sections[0].railSpan).toBeCloseTo((LEAD_IN / total) * TRACK, 6);
		for (const s of rail.sections) {
			expect(s.railSpan).toBeCloseTo((s.estHeight / total) * TRACK, 6);
		}
	});

	test("no lead-in: the first section starts at the top", () => {
		const bare = railOf(activity, 0);
		expect(bare.sections[0].railSpan).toBe(0);
		expect(bare.sections[1].railTop).toBe(0);
	});

	test("year labels and month dots over two years of span", () => {
		expect(rail.mode).toBe("year");
		// Pinned first (it has its own label), then years only
		expect(rail.labels.slice(1).every((l) => l.kind === "year")).toBe(true);
		expect(rail.labels.map((l) => l.text)).toEqual([
			"Pinned",
			"2026",
			"2025",
			"2024",
		]);
		expect(rail.dots.length).toBeGreaterThan(10);
	});

	test("month labels and day dots under two years", () => {
		const recent = makeRailSessions({ now: NOW.getTime(), days: 400 });
		const short = railOf(buildAnchors(groupSessions(recent, NOW), NOW));
		expect(short.mode).toBe("month");
		const texts = short.labels
			.filter((l) => l.kind === "month")
			.map((l) => l.text);
		// This year's months by name; the year only where it changes
		expect(texts[0]).toBe("Dec");
		expect(texts).toContain("Nov");
		expect(texts.some((t) => /^\w{3} 2026$/.test(t))).toBe(false);
		const withYear = texts.filter((t) => /\d{4}$/.test(t));
		expect(withYear).toHaveLength(1);
		expect(withYear[0]).toMatch(/^\w{3} 2025$/);
		// ...and the 2025 months after that one go by name again
		const at = texts.indexOf(withYear[0]);
		expect(texts.slice(at + 1).length).toBeGreaterThan(0);
		for (const t of texts.slice(at + 1)) expect(t).toMatch(/^\w{3}$/);
		expect(short.labels.every((l) => l.kind !== "year")).toBe(true);
	});

	test("the first month label names its year when it is not this year", () => {
		const recent = makeRailSessions({ now: NOW.getTime(), days: 200 });
		const built = buildAnchors(groupSessions(recent, NOW), NOW);
		const later = buildRail({
			anchors: built.anchors,
			estHeight: built.estHeight,
			leadIn: LEAD_IN,
			trackHeight: TRACK,
			now: new Date(2027, 5, 1),
		});
		const months = later.labels.filter((l) => l.kind === "month");
		expect(months[0].text).toBe("Dec 2026");
		expect(months.length).toBeGreaterThan(2);
		for (const l of months.slice(1)) expect(l.text).toMatch(/^\w{3}$/);
	});

	test("labels are 20 px apart, dots clear of every mark, ends labelled", () => {
		for (const r of [rail, railOf(nightly, 0), railOf(activity, 0, 300)]) {
			const ys = r.labels.map((l) => l.y);
			for (let i = 1; i < ys.length; i++) {
				expect(ys[i] - ys[i - 1]).toBeGreaterThanOrEqual(LABEL_GAP_PX);
			}
			const marks = [...ys, ...r.dots].sort((a, b) => a - b);
			for (const d of r.dots) {
				for (const m of marks) {
					if (m !== d)
						expect(Math.abs(m - d)).toBeGreaterThanOrEqual(DOT_GAP_PX);
				}
				// Pills hang from their label's y: no dot inside one or just under it
				for (const y of ys) {
					expect(d < y || d >= y + LABEL_HEIGHT_PX + DOT_LABEL_GAP_PX).toBe(
						true,
					);
				}
			}
			// The newest month and the oldest year are always labelled (Pinned
			// only when it leaves room for that month)
			const newest = r.sections.find((s) => s.kind === "month");
			const keys = r.labels.map((l) => l.key);
			expect(keys).toContain(newest?.key);
			if (keys[0] === "pinned") {
				expect(r.labels[1].y - r.labels[0].y).toBeGreaterThanOrEqual(
					LABEL_GAP_PX,
				);
			}
			const oldestYear = r.sections.findLast((s) => s.isYearStart);
			expect(keys.at(-1)).toBe(oldestYear?.key);
		}
	});

	test("Pinned and the newest month both keep a label when they collide", () => {
		// Two pinned sessions among ~2.5 years: a sliver of the track
		expect(rail.sections[1].railSpan).toBeLessThan(LABEL_GAP_PX);
		const [pinned, newest] = rail.labels;
		expect([pinned.key, newest.key]).toEqual(["pinned", "2026-12"]);
		// The month's label steps down below Pinned's, by the label gap
		expect(pinned.y).toBe(rail.sections[1].railTop);
		expect(newest.y).toBe(pinned.y + LABEL_GAP_PX);
		expect(rail.sections[2].railTop).toBeLessThan(newest.y);
		// The same in month mode
		const recent = makeRailSessions({ now: NOW.getTime(), days: 400 });
		const short = railOf(buildAnchors(groupSessions(recent, NOW), NOW));
		expect(short.labels.slice(0, 2).map((l) => [l.key, l.text])).toEqual([
			["pinned", "Pinned"],
			["2026-12", "Dec"],
		]);
		expect(short.labels[1].y - short.labels[0].y).toBe(LABEL_GAP_PX);
		// A big pinned session has room for its label: no step needed
		const pinnedTabs = makeRailSessions({ now: NOW.getTime(), days: 60 });
		for (const s of pinnedTabs) {
			if (s.pinned) s.tabs = [...s.tabs, ...Array(60).fill(s.tabs[0])];
		}
		const roomy = railOf(buildAnchors(groupSessions(pinnedTabs, NOW), NOW));
		expect(roomy.labels.map((l) => l.key).slice(0, 2)).toEqual([
			"pinned",
			"2026-12",
		]);
		expect(roomy.labels[1].y).toBe(roomy.sections[2].railTop);
	});

	test("aria-valuetext: the month with its sessions, then the day", () => {
		const anchors = [
			{ month: "pinned", title: "Pinned", sessionCount: 2, tabCount: 9 },
			{ month: "2026-03", title: "Today", sessionCount: 3, tabCount: 41 },
			{ month: "2026-03", title: "Mon, Mar 9", sessionCount: 1, tabCount: 1 },
			{ month: "2026-02", title: "Fri, Feb 27", sessionCount: 4, tabCount: 8 },
			// Last Night reopening March after another month still counts
			{ month: "2026-03", title: "Last Night", sessionCount: 10, tabCount: 3 },
		];
		expect(railValueText(anchors, 0)).toBe("Pinned: 2 sessions, 9 tabs");
		expect(railValueText(anchors, 1)).toBe(
			"March 2026, 14 sessions. Today: 3 sessions, 41 tabs",
		);
		expect(railValueText(anchors, 2)).toBe(
			"March 2026, 14 sessions. Mon, Mar 9: 1 session, 1 tab",
		);
		expect(railValueText(anchors, 3)).toBe(
			"February 2026, 4 sessions. Fri, Feb 27: 4 sessions, 8 tabs",
		);
		expect(railValueText(anchors, 9)).toBe("Timeline");
	});

	test("a month has the same label kind and text in Activity and Nightly", () => {
		const a = railOf(activity);
		const n = railOf(nightly, 0);
		expect(n.mode).toBe(a.mode);
		const byKey = (r: RailModel) =>
			new Map(r.sections.map((s) => [s.key, s] as const));
		const aSections = byKey(a);
		let shared = 0;
		for (const s of n.sections) {
			const other = aSections.get(s.key);
			if (!other || s.kind !== "month") continue;
			shared++;
			expect(s.isYearStart, s.key).toBe(other.isYearStart);
		}
		expect(shared).toBeGreaterThanOrEqual(30);
		const aText = new Map(a.labels.map((l) => [l.key, l.text]));
		for (const l of n.labels) {
			if (aText.has(l.key)) expect(l.text).toBe(aText.get(l.key));
		}
	});

	test("geometry ignores the scroll range: the same estimates, the same marks", () => {
		const again = railOf(activity);
		expect(again.labels).toEqual(rail.labels);
		expect(again.dots).toEqual(rail.dots);
	});
});

test.describe("placeRailLabels", () => {
	const at = (...ys: number[]) => ys.map((y) => ({ y }));

	test("keeps labels far enough apart, top to bottom", () => {
		expect(placeRailLabels(at(0, 10, 25, 30, 60))).toEqual(at(0, 25, 60));
	});

	test("the last label is always kept; one too close above it makes way", () => {
		expect(placeRailLabels(at(0, 30, 45))).toEqual(at(0, 45));
		expect(placeRailLabels(at(0, 5))).toEqual(at(0, 5));
		expect(placeRailLabels(at(7))).toEqual(at(7));
		expect(placeRailLabels([])).toEqual([]);
	});
});

test.describe("scroll mapping", () => {
	const rail = railOf(activity);
	const tops = estimatedTops(activity, LEAD_IN);
	// The last screen cannot scroll its days to the top
	const maxScroll = tops[tops.length - 1] - 2000;
	const bounds = sectionScrollTops(rail.sections, tops, maxScroll);

	test("section bounds ascend within the scroll range", () => {
		expect(bounds[0]).toBe(0);
		expect(bounds[1]).toBe(tops[0]);
		expect(bounds.at(-1)).toBe(maxScroll);
		for (let i = 1; i < bounds.length; i++) {
			expect(bounds[i]).toBeGreaterThanOrEqual(bounds[i - 1]);
			expect(bounds[i]).toBeLessThanOrEqual(maxScroll);
		}
	});

	test("railToScroll ∘ scrollToRail is the identity", () => {
		const next = random(11);
		for (let k = 0; k < 1000; k++) {
			const s = next() * maxScroll;
			const y = scrollToRail(s, rail, bounds);
			expect(Math.abs(railToScroll(y, rail, bounds) - s)).toBeLessThan(0.5);
		}
		expect(scrollToRail(0, rail, bounds)).toBe(0);
		expect(scrollToRail(maxScroll, rail, bounds)).toBe(TRACK);
		expect(railToScroll(TRACK, rail, bounds)).toBe(maxScroll);
	});

	test("piecewise linear: exact at section starts, linear inside", () => {
		for (let s = 1; s < rail.sections.length; s++) {
			const sec = rail.sections[s];
			if (sec.railSpan <= 0 || bounds[s + 1] <= bounds[s]) continue;
			expect(railToScroll(sec.railTop, rail, bounds)).toBeCloseTo(bounds[s], 6);
			expect(scrollToRail(bounds[s], rail, bounds)).toBeCloseTo(sec.railTop, 6);
			const mid = sec.railTop + sec.railSpan / 2;
			expect(railToScroll(mid, rail, bounds)).toBeCloseTo(
				(bounds[s] + bounds[s + 1]) / 2,
				6,
			);
		}
	});

	test("sectionAt finds the section under a track y", () => {
		for (let s = 1; s < rail.sections.length; s++) {
			const sec = rail.sections[s];
			if (sec.railSpan <= 0) continue;
			expect(sectionAt(rail.sections, sec.railTop + sec.railSpan / 2)).toBe(s);
		}
	});

	test("the marker's keyframes interpolate to scrollToRail", () => {
		const frames = markerKeyframes(rail, bounds);
		expect(frames[0]).toEqual({ offset: 0, y: 0 });
		expect(frames.at(-1)).toEqual({ offset: 1, y: TRACK });
		const next = random(5);
		for (let k = 0; k < 500; k++) {
			const p = next();
			// The last keyframe at or before p, and the one after it
			let i = 0;
			while (i + 1 < frames.length && frames[i + 1].offset <= p) i++;
			const a = frames[i];
			const b = frames[Math.min(i + 1, frames.length - 1)];
			const f =
				b.offset > a.offset ? (p - a.offset) / (b.offset - a.offset) : 0;
			const y = a.y + f * (b.y - a.y);
			expect(y).toBeCloseTo(scrollToRail(p * maxScroll, rail, bounds), 6);
		}
	});

	test("nothing to scroll: no keyframes, the top of the track", () => {
		const flat = sectionScrollTops(rail.sections, tops, 0);
		expect(markerKeyframes(rail, flat)).toEqual([]);
		expect(scrollToRail(100, rail, flat)).toBe(0);
	});
});
