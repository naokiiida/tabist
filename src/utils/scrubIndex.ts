import type { TimelineGroup, TimelineGroupKind } from "./sessions";

/**
 * Where each timeline group sits on the scrobbler rail, and which group a
 * rail position points at. Pure: the caller measures the DOM.
 */

export interface GroupMarker {
	id: string;
	label: string;
	shortLabel: string;
	/** Position on the rail, 2–98 (% of its height) */
	percent: number;
	sessionCount: number;
	/** False when the label would collide with the one above it */
	showLabel: boolean;
	/** The year, on the first marker after a year boundary */
	yearTransition?: string;
}

/** Pixels the sticky header covers: a group is scrolled to this far above it */
export const ANCHOR_HEADER_OFFSET = 70;

/** Smallest vertical gap (% of the rail) between two visible labels */
const MIN_LABEL_GAP_PERCENT = 4.2;

const SHORT_LABELS: Partial<Record<TimelineGroupKind, string>> = {
	pinned: "Pin",
	"last-night": "Night",
	today: "Today",
	yesterday: "Yest",
	week: "Week",
};

/** The scroll position that brings a group heading at `offsetTop` into view. */
export function anchorScrollTop(offsetTop: number): number {
	return Math.max(0, offsetTop - ANCHOR_HEADER_OFFSET);
}

/**
 * One marker per group. `offsets[i]` is the `offsetTop` of group `i`'s
 * heading, or null when it is not in the DOM; then (or while the page does
 * not scroll) groups are spread evenly instead.
 */
export function layoutMarkers(
	groups: readonly TimelineGroup[],
	offsets: readonly (number | null)[],
	maxScroll: number,
): GroupMarker[] {
	let trackingYear: number | null = null;

	const markers = groups.map((group, i): GroupMarker => {
		const offsetTop = offsets[i] ?? null;
		let percent: number;

		if (offsetTop !== null && maxScroll > 0) {
			const rawPercent = (anchorScrollTop(offsetTop) / maxScroll) * 100;
			percent = Math.min(98, Math.max(2, rawPercent));
		} else {
			const ratio = groups.length > 1 ? i / (groups.length - 1) : 0;
			percent = Math.min(98, Math.max(2, ratio * 100));
		}

		const fixedShort = SHORT_LABELS[group.kind];
		let short = group.label;
		let yearTransition: string | undefined;

		if (group.id.startsWith("group-day-")) {
			// Weekday groups inside "This Week" ("Monday" → "Mon"), not "Week"
			short = group.label.slice(0, 3);
		} else if (fixedShort !== undefined) {
			// Relative buckets (pinned, last night … this week): no year
			short = fixedShort;
		} else if (group.timestamp) {
			const d = new Date(group.timestamp);
			if (!Number.isNaN(d.getTime())) {
				// Only month name: e.g. "Oct", "Nov", "Dec" (no repeated '26)
				short = d.toLocaleDateString("en-US", { month: "short" });
				const gYear = d.getFullYear();
				if (trackingYear !== null && gYear !== trackingYear) {
					// Year boundary transition (e.g. crossing from 2026 into 2025 between Jan/Dec)
					yearTransition = String(gYear);
				}
				trackingYear = gYear;
			}
		} else if (group.label.length > 5 && group.label.includes(" ")) {
			const parts = group.label.split(" ");
			short = parts[0].slice(0, 3);
			const parsedYear = Number.parseInt(parts[1], 10);
			if (
				!Number.isNaN(parsedYear) &&
				trackingYear !== null &&
				parsedYear !== trackingYear
			) {
				yearTransition = String(parsedYear);
				trackingYear = parsedYear;
			}
		}

		return {
			id: group.id,
			label: group.label,
			shortLabel: short,
			percent,
			sessionCount: group.sessions.length,
			showLabel: true,
			yearTransition,
		};
	});

	// Anti-collision pass: a label shows only if it sits at least
	// MIN_LABEL_GAP_PERCENT below the last visible one; a year boundary
	// always shows and restarts the spacing
	let lastVisiblePercent = -100;
	for (const m of markers) {
		if (m.yearTransition) {
			lastVisiblePercent = m.percent;
			m.showLabel = true;
		} else if (m.percent - lastVisiblePercent >= MIN_LABEL_GAP_PERCENT) {
			m.showLabel = true;
			lastVisiblePercent = m.percent;
		} else {
			m.showLabel = false;
		}
	}

	return markers;
}

/**
 * The entry closest to `percent` (the first one on a tie), or undefined
 * when there are none.
 */
export function nearestEntry<T extends { percent: number }>(
	entries: readonly T[],
	percent: number,
): T | undefined {
	let best: T | undefined = entries[0];
	let bestDist = Infinity;
	for (const entry of entries) {
		const dist = Math.abs(entry.percent - percent);
		if (dist < bestDist) {
			bestDist = dist;
			best = entry;
		}
	}
	return best;
}
