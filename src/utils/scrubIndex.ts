/**
 * Scrobbler rail geometry, in pixels: where anchors sit on the rail, which
 * labels fit, and which anchor a scroll position falls in. Pure: the caller
 * measures the DOM.
 */

/** Pixels the sticky header covers: a group is scrolled to this far above it */
export const ANCHOR_HEADER_OFFSET = 70;

/** Smallest vertical gap between two rail labels (px) */
export const LABEL_GAP_PX = 14;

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

/**
 * Rail y (px) of each scroll position: the rail spans the scroll range, so
 * positions past the end (the last screen) sit at the bottom.
 */
export function railPositions(
	tops: ArrayLike<number>,
	maxScroll: number,
	railHeight: number,
): Float64Array {
	const ys = new Float64Array(tops.length);
	if (maxScroll <= 0 || railHeight <= 0) return ys;
	const scale = railHeight / maxScroll;
	for (let i = 0; i < tops.length; i++) {
		ys[i] = Math.min(railHeight, Math.max(0, tops[i] * scale));
	}
	return ys;
}

/**
 * Which anchors get a label: greedily by `priority` (lower first, then feed
 * order), each only if it stays `gap` px from every label already placed.
 * Returns the chosen indices in rail order.
 */
export function placeLabels(
	ys: ArrayLike<number>,
	priorities: ArrayLike<number>,
	gap = LABEL_GAP_PX,
): number[] {
	const order = Array.from({ length: ys.length }, (_, i) => i).sort(
		(a, b) => priorities[a] - priorities[b] || a - b,
	);
	// Placed labels by rail y, so each candidate checks only its neighbours
	const placed: number[] = [];
	for (const i of order) {
		const y = ys[i];
		let lo = 0;
		let hi = placed.length;
		while (lo < hi) {
			const mid = (lo + hi) >> 1;
			if (ys[placed[mid]] < y) lo = mid + 1;
			else hi = mid;
		}
		const above = lo > 0 ? ys[placed[lo - 1]] : -Infinity;
		const below = lo < placed.length ? ys[placed[lo]] : Infinity;
		if (y - above >= gap && below - y >= gap) placed.splice(lo, 0, i);
	}
	return placed;
}

/**
 * One SVG path drawing a short horizontal tick at each rail y (rounded to
 * the pixel grid, duplicates drawn once).
 */
export function tickPath(ys: ArrayLike<number>, x: number, width: number) {
	let d = "";
	let last = Number.NaN;
	for (let i = 0; i < ys.length; i++) {
		const y = Math.round(ys[i]) + 0.5;
		if (y === last) continue;
		last = y;
		d += `M${x} ${y}h${width}`;
	}
	return d;
}
