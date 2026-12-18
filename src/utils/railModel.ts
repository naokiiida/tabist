import { t, tn } from "../i18n";
import { monthShort, monthYearLong, monthYearShort } from "./dateNames";
import { floorIndex } from "./scrubIndex";
import type { DayAnchor } from "./timelineIndex";

/**
 * The timeline scrubber's rail, shared by every saved-session view (Google
 * Photos model). The feed is cut into sections: a lead-in for whatever sits
 * above the first day (the live window on Activity), Pinned, then one per
 * calendar month. Each section gets a fixed share of the track from the
 * feed's *estimated* heights, so marks do not move while the feed mounts and
 * a month looks the same in every view. Scroll maps to the rail piecewise
 * linearly, section by section, against the measured (or estimated) scroll
 * position of each section's first day. Pure: the caller measures the DOM.
 */

/** Space above and below the track inside the panel, for the bubble (px) */
export const TRACK_INSET_PX = 24;
/** A label pill's height: it hangs from its section's start (px) */
export const LABEL_HEIGHT_PX = 16;
/** Smallest gap between two labels' tops (16 px pill + 4) */
export const LABEL_GAP_PX = 20;
/** Smallest gap between a dot and the mark (dot or label top) below it */
export const DOT_GAP_PX = 8;
/** Smallest gap between a label pill's bottom edge and a dot below it */
export const DOT_LABEL_GAP_PX = 4;
/** A dot only marks a segment at least this tall on the rail */
export const DOT_MIN_SPAN_PX = 5;

export const LEAD_IN = "lead-in";
const PINNED = "pinned";

export type RailSectionKind = "lead-in" | "pinned" | "month";

export interface RailSection {
	/** `lead-in`, `pinned` or `YYYY-MM` (unique in the list) */
	key: string;
	kind: RailSectionKind;
	/** Index of the section's first anchor; -1 for the lead-in */
	firstAnchor: number;
	/** Index after its last anchor */
	anchorEnd: number;
	/** Estimated height (px of page) */
	estHeight: number;
	/** Where the section starts on the track, and how tall it is there (px) */
	railTop: number;
	railSpan: number;
	/** Calendar year and month (0–11) of a month section; -1 otherwise */
	year: number;
	month: number;
	/** The newest month of its year in this list */
	isYearStart: boolean;
}

/** Year labels and month dots (2+ years of span), or month labels and day dots */
export type RailMode = "year" | "month";

export interface RailLabel {
	/** The section's key */
	key: string;
	section: number;
	text: string;
	kind: "pinned" | "year" | "month";
	/**
	 * Track y of the label's top (px): its section's start, except for the
	 * newest month's label, which steps down below a Pinned label it would
	 * cover
	 */
	y: number;
}

export interface RailModel {
	mode: RailMode;
	sections: RailSection[];
	/** Track y of every anchor, from the estimates (px) */
	anchorYs: Float64Array;
	labels: RailLabel[];
	/** Track y of every dot (px) */
	dots: number[];
	trackHeight: number;
}

export interface RailInput {
	/** The view's anchors, in feed order */
	anchors: readonly Pick<DayAnchor, "day" | "month" | "estTop">[];
	/** Estimated height of the view's feed (px) */
	estHeight: number;
	/** Page px above the first anchor's scroll position (the lead-in) */
	leadIn: number;
	trackHeight: number;
	/**
	 * Month labels name the year where it changes: on the first one when it
	 * is not `now`'s year, then at each year boundary
	 */
	now?: Date;
}

/** True when the days run over two calendar years or more apart. */
function spansYears(anchors: RailInput["anchors"], years: number): boolean {
	let newest = Number.NEGATIVE_INFINITY;
	let oldest = Number.POSITIVE_INFINITY;
	for (const a of anchors) {
		if (a.day === null) continue;
		if (a.day > newest) newest = a.day;
		if (a.day < oldest) oldest = a.day;
	}
	if (!Number.isFinite(newest)) return false;
	const limit = new Date(oldest);
	limit.setFullYear(limit.getFullYear() + years);
	return limit.getTime() <= newest;
}

/**
 * The view's sections, their track geometry, and the labels and dots that
 * fit. A label's text and kind depend only on its own section and the mode,
 * never on the labels around it.
 */
export function buildRail({
	anchors,
	estHeight,
	leadIn,
	trackHeight,
	now = new Date(),
}: RailInput): RailModel {
	const lead = Math.max(0, leadIn);
	const total = lead + Math.max(0, estHeight);
	const scale = total > 0 && trackHeight > 0 ? trackHeight / total : 0;
	const anchorYs = new Float64Array(anchors.length);
	for (let i = 0; i < anchors.length; i++) {
		anchorYs[i] = Math.min(trackHeight, (lead + anchors[i].estTop) * scale);
	}

	const sections: RailSection[] = [
		{
			key: LEAD_IN,
			kind: "lead-in",
			firstAnchor: -1,
			anchorEnd: 0,
			estHeight: lead,
			railTop: 0,
			railSpan: 0,
			year: -1,
			month: -1,
			isYearStart: false,
		},
	];
	const seen = new Map<string, number>();
	let lastYear = Number.NaN;
	for (let i = 0; i < anchors.length; i++) {
		const month = anchors[i].month;
		const prev = sections[sections.length - 1];
		if (i > 0 && anchors[i - 1].month === month) continue;
		prev.anchorEnd = i;
		const isPinned = month === PINNED;
		const year = isPinned ? -1 : Number(month.slice(0, 4));
		// "Last Night" can open a month again after Today: keys stay unique
		const n = seen.get(month) ?? 0;
		seen.set(month, n + 1);
		sections.push({
			key: n === 0 ? month : `${month}~${n}`,
			kind: isPinned ? "pinned" : "month",
			firstAnchor: i,
			anchorEnd: anchors.length,
			estHeight: 0,
			railTop: anchorYs[i],
			railSpan: 0,
			year,
			month: isPinned ? -1 : Number(month.slice(5, 7)) - 1,
			isYearStart: !isPinned && year !== lastYear,
		});
		if (!isPinned) lastYear = year;
	}
	for (let s = 0; s < sections.length; s++) {
		const sec = sections[s];
		const next = sections[s + 1];
		const top =
			sec.firstAnchor < 0 ? 0 : lead + anchors[sec.firstAnchor].estTop;
		const end = next ? lead + anchors[next.firstAnchor].estTop : total;
		sec.estHeight = Math.max(0, end - top);
		sec.railSpan = (next ? next.railTop : trackHeight) - sec.railTop;
		if (sec.railSpan < 0) sec.railSpan = 0;
	}

	const mode: RailMode = spansYears(anchors, 2) ? "year" : "month";
	const candidates: RailLabel[] = [];
	for (let s = 1; s < sections.length; s++) {
		const sec = sections[s];
		const base = { key: sec.key, section: s, y: sec.railTop };
		if (sec.kind === "pinned") {
			candidates.push({
				...base,
				text: t("shared_groupPinned"),
				kind: "pinned",
			});
		} else if (mode === "year") {
			if (sec.isYearStart) {
				candidates.push({ ...base, text: String(sec.year), kind: "year" });
			}
		} else {
			candidates.push({
				...base,
				text: monthShort(sec.month),
				kind: "month",
			});
		}
	}
	// Pinned is a sliver at the top: rather than one label hiding the other,
	// the newest month's steps down below it (the first and last labels are
	// kept anyway, so either way both stay legible)
	if (
		candidates.length > 1 &&
		candidates[0].kind === "pinned" &&
		candidates[1].y - candidates[0].y < LABEL_GAP_PX
	) {
		candidates[1] = { ...candidates[1], y: candidates[0].y + LABEL_GAP_PX };
	}
	const labels = placeRailLabels(candidates);
	nameYears(labels, sections, now.getFullYear());

	// Dots: whatever did not get a label (months in year mode, days in month
	// mode), top to bottom, clear of the labels and of each other
	const labelled = new Set(labels.map((l) => l.section));
	const dotCandidates: { y: number; span: number }[] = [];
	for (let s = 1; s < sections.length; s++) {
		const sec = sections[s];
		if (!labelled.has(s)) {
			dotCandidates.push({ y: sec.railTop, span: sec.railSpan });
		}
		if (mode === "month") {
			const end = sec.railTop + sec.railSpan;
			for (let i = sec.firstAnchor + 1; i < sec.anchorEnd; i++) {
				const next = i + 1 < sec.anchorEnd ? anchorYs[i + 1] : end;
				dotCandidates.push({ y: anchorYs[i], span: next - anchorYs[i] });
			}
		}
	}
	const dots: number[] = [];
	let li = 0;
	let lastDot = Number.NEGATIVE_INFINITY;
	for (const c of dotCandidates) {
		if (c.span < DOT_MIN_SPAN_PX || c.y - lastDot < DOT_GAP_PX) continue;
		while (li < labels.length && labels[li].y < c.y) li++;
		// Clear of the pill hanging from the label above, and of the next
		// label's top
		const above = li > 0 ? labels[li - 1].y : Number.NEGATIVE_INFINITY;
		const below = li < labels.length ? labels[li].y : Number.POSITIVE_INFINITY;
		if (
			c.y - above < LABEL_HEIGHT_PX + DOT_LABEL_GAP_PX ||
			below - c.y < DOT_GAP_PX
		) {
			continue;
		}
		dots.push(c.y);
		lastDot = c.y;
	}

	return { mode, sections, anchorYs, labels, dots, trackHeight };
}

/**
 * Month labels (newest first) name their year only where it changes: the
 * first one when it is not this year, then each one in another year than
 * the label above it ("Dec", "Nov", …, "Dec 2025", "Nov"). Read over the
 * labels placed, so the year still shows when the month that turns it was
 * left out for room.
 */
function nameYears(
	labels: RailLabel[],
	sections: readonly RailSection[],
	thisYear: number,
): void {
	let year = thisYear;
	for (const l of labels) {
		if (l.kind !== "month") continue;
		const sec = sections[l.section];
		if (sec.year !== year) l.text = monthYearShort(sec.year, sec.month);
		year = sec.year;
	}
}

/**
 * The slider's `aria-valuetext` for the day at anchor `i`: the month it is
 * in with that month's sessions, then the day with its own counts ("March
 * 2026, 14 sessions. Tue, Mar 10: 2 sessions, 41 tabs"); Pinned with its
 * counts. Every section of the month counts (Last Night can reopen one).
 */
export function railValueText(
	anchors: readonly Pick<
		DayAnchor,
		"month" | "title" | "sessionCount" | "tabCount"
	>[],
	i: number,
): string {
	const a = anchors[i];
	if (!a) return t("shared_railTimeline");
	const sessions = (n: number) => tn("common_sessions", n);
	const day = t(
		"shared_railDayCounts",
		sessions(a.sessionCount),
		tn("common_tabs", a.tabCount),
	);
	if (a.month === PINNED) return t("shared_railValuePinned", a.title, day);
	let inMonth = 0;
	for (const other of anchors) {
		if (other.month === a.month) inMonth += other.sessionCount;
	}
	const year = Number(a.month.slice(0, 4));
	const month = Number(a.month.slice(5, 7)) - 1;
	const name =
		Number.isInteger(year) && month >= 0 && month < 12
			? monthYearLong(year, month)
			: a.month;
	return t("shared_railValueText", name, sessions(inMonth), a.title, day);
}

/**
 * Greedy, top to bottom: a label is kept when it is `gap` px below the last
 * one kept. The first and last are always kept; labels too close above the
 * last one make way for it.
 */
export function placeRailLabels<T extends { y: number }>(
	candidates: readonly T[],
	gap = LABEL_GAP_PX,
): T[] {
	const placed: T[] = [];
	const last = candidates.length - 1;
	for (let i = 0; i < last; i++) {
		const c = candidates[i];
		const prev = placed[placed.length - 1];
		if (!prev || c.y - prev.y >= gap) placed.push(c);
	}
	if (last >= 0) {
		const end = candidates[last];
		while (placed.length > 1 && end.y - placed[placed.length - 1].y < gap) {
			placed.pop();
		}
		placed.push(end);
	}
	return placed;
}

/**
 * The scroll position where each section starts (its first day under the
 * header, from `tops`), then `maxScroll`: ascending, all within the scroll
 * range. Sections past the last screen start at `maxScroll`.
 */
export function sectionScrollTops(
	sections: readonly RailSection[],
	tops: ArrayLike<number>,
	maxScroll: number,
): Float64Array {
	const n = sections.length;
	const bounds = new Float64Array(n + 1);
	const max = Math.max(0, maxScroll);
	let prev = 0;
	for (let s = 1; s < n; s++) {
		const top = tops[sections[s].firstAnchor] ?? prev;
		prev = Math.min(max, Math.max(prev, top));
		bounds[s] = prev;
	}
	bounds[n] = max;
	return bounds;
}

/** The section at track y `y`: the last one starting at or above it. */
export function sectionAt(sections: readonly RailSection[], y: number): number {
	let lo = 0;
	let hi = sections.length - 1;
	if (hi < 0) return -1;
	while (lo < hi) {
		const mid = (lo + hi + 1) >> 1;
		if (sections[mid].railTop <= y) lo = mid;
		else hi = mid - 1;
	}
	return lo;
}

/**
 * The scroll position track y `y` stands for: as far into its section's
 * scroll range as `y` is into its span on the track.
 */
export function railToScroll(
	y: number,
	model: Pick<RailModel, "sections" | "trackHeight">,
	bounds: ArrayLike<number>,
): number {
	const { sections, trackHeight } = model;
	const n = sections.length;
	if (n === 0) return 0;
	if (y >= trackHeight) return bounds[n];
	const s = sectionAt(sections, Math.max(0, y));
	const sec = sections[s];
	const from = bounds[s];
	if (sec.railSpan <= 0) return from;
	const f = Math.min(1, Math.max(0, (y - sec.railTop) / sec.railSpan));
	return from + f * (bounds[s + 1] - from);
}

/** Track y of scroll position `scrollY`: the inverse of `railToScroll`. */
export function scrollToRail(
	scrollY: number,
	model: Pick<RailModel, "sections" | "trackHeight">,
	bounds: Float64Array,
): number {
	const { sections, trackHeight } = model;
	const n = sections.length;
	if (n === 0 || bounds[n] <= 0) return 0;
	if (scrollY >= bounds[n]) return trackHeight;
	const s = Math.max(0, floorIndex(bounds.subarray(0, n), scrollY));
	const sec = sections[s];
	const range = bounds[s + 1] - bounds[s];
	if (range <= 0) return sec.railTop;
	const f = Math.min(1, Math.max(0, (scrollY - bounds[s]) / range));
	return sec.railTop + f * sec.railSpan;
}

/**
 * Keyframes for the position marker on a scroll timeline: at each section's
 * start (as a fraction of the scroll range) the marker is at its track y,
 * linear in between, which is `scrollToRail` without a script per frame.
 * Empty when the page cannot scroll.
 */
export function markerKeyframes(
	model: Pick<RailModel, "sections" | "trackHeight">,
	bounds: ArrayLike<number>,
): { offset: number; y: number }[] {
	const { sections, trackHeight } = model;
	const n = sections.length;
	const max = bounds[n] ?? 0;
	if (n === 0 || max <= 0) return [];
	const frames: { offset: number; y: number }[] = [];
	for (let s = 0; s < n; s++) {
		frames.push({ offset: bounds[s] / max, y: sections[s].railTop });
	}
	frames.push({ offset: 1, y: trackHeight });
	return frames;
}
