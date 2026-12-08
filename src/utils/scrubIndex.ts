/**
 * Scroll position lookups for the timeline scrubber: where a day's heading
 * scrolls to, and which anchor a scroll position falls in. Pure. The rail
 * itself (sections, marks, mapping) is `railModel.ts`.
 */

/** Pixels the sticky header covers: a group is scrolled to this far above it */
export const ANCHOR_HEADER_OFFSET = 70;

/** The scroll position that brings a heading at `offsetTop` into view. */
export function anchorScrollTop(offsetTop: number): number {
	return Math.max(0, offsetTop - ANCHOR_HEADER_OFFSET);
}

/**
 * Index of the last entry of `sorted` (ascending) at or below `value`: the
 * anchor a scroll position is in. 0 when `value` comes before every entry,
 * -1 when there are none.
 */
export function floorIndex(sorted: ArrayLike<number>, value: number): number {
	let lo = 0;
	let hi = sorted.length - 1;
	if (hi < 0) return -1;
	if (value < sorted[0]) return 0;
	while (lo < hi) {
		const mid = (lo + hi + 1) >> 1;
		if (sorted[mid] <= value) lo = mid;
		else hi = mid - 1;
	}
	return lo;
}
