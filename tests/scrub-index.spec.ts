import { expect, test } from "@playwright/test";
import {
	ANCHOR_HEADER_OFFSET,
	anchorScrollTop,
	floorIndex,
	LABEL_GAP_PX,
	placeLabels,
	railPositions,
	tickPath,
} from "../src/utils/scrubIndex";

/**
 * Scrobbler rail geometry (src/utils/scrubIndex.ts): scroll position ↔
 * anchor lookups, rail pixels and the greedy label placement. Pure, so it
 * runs without the extension.
 */

test.describe("anchorScrollTop", () => {
	test("scrolls a heading to just below the sticky header, never above 0", () => {
		expect(anchorScrollTop(500)).toBe(500 - ANCHOR_HEADER_OFFSET);
		expect(anchorScrollTop(ANCHOR_HEADER_OFFSET)).toBe(0);
		expect(anchorScrollTop(10)).toBe(0);
	});
});

test.describe("floorIndex", () => {
	const tops = Float64Array.from([0, 100, 100, 250, 900]);

	test("returns the last entry at or above a scroll position", () => {
		expect(floorIndex(tops, 0)).toBe(0);
		expect(floorIndex(tops, 99)).toBe(0);
		// Equal entries: the last one (the page shows it)
		expect(floorIndex(tops, 100)).toBe(2);
		expect(floorIndex(tops, 249.5)).toBe(2);
		expect(floorIndex(tops, 250)).toBe(3);
		expect(floorIndex(tops, 5000)).toBe(4);
	});

	test("clamps to the first entry and is -1 when empty", () => {
		expect(floorIndex(Float64Array.from([40, 80]), 10)).toBe(0);
		expect(floorIndex(new Float64Array(0), 10)).toBe(-1);
	});

	test("agrees with a linear scan", () => {
		const sorted = Float64Array.from(
			Array.from({ length: 200 }, (_, i) => Math.floor(i * 7.3)),
		);
		for (let v = -5; v < 1500; v += 3) {
			let expected = 0;
			for (let i = 0; i < sorted.length; i++) if (sorted[i] <= v) expected = i;
			expect(floorIndex(sorted, v)).toBe(expected);
		}
	});
});

test.describe("railPositions", () => {
	test("maps the scroll range onto the rail, clamping the last screen", () => {
		const ys = railPositions([0, 250, 500, 800], 500, 200);
		expect(Array.from(ys)).toEqual([0, 100, 200, 200]);
	});

	test("is all zeros while the page or the rail has no size", () => {
		expect(Array.from(railPositions([0, 10], 0, 200))).toEqual([0, 0]);
		expect(Array.from(railPositions([0, 10], 100, 0))).toEqual([0, 0]);
	});
});

test.describe("placeLabels", () => {
	test("keeps every label when they are far enough apart", () => {
		expect(placeLabels([0, 20, 40], [4, 4, 4])).toEqual([0, 1, 2]);
	});

	test(`drops a label closer than ${LABEL_GAP_PX}px to one already placed, in feed order`, () => {
		// 10 is 10px under 0: dropped; 20 is 20px under 0: kept
		expect(placeLabels([0, 10, 20, 30], [4, 4, 4, 4])).toEqual([0, 2]);
	});

	test("places higher priorities first, wherever they are", () => {
		// The month at 10 wins over the days around it
		expect(placeLabels([0, 10, 20, 40], [4, 2, 4, 4])).toEqual([1, 3]);
		// Relative days beat a year label, a year beats a month
		expect(placeLabels([0, 5, 40, 48], [1, 0, 2, 1])).toEqual([1, 3]);
	});

	test("returns the chosen anchors in rail order", () => {
		const placed = placeLabels([100, 0, 50, 200], [3, 4, 0, 2]);
		expect(placed).toEqual([1, 2, 0, 3]);
	});

	test("honours a custom gap", () => {
		expect(placeLabels([0, 10, 20], [0, 0, 0], 5)).toEqual([0, 1, 2]);
	});
});

test.describe("tickPath", () => {
	test("draws one segment per distinct pixel row", () => {
		expect(tickPath([0, 10.2, 10.4, 30], 3, 6)).toBe(
			"M3 0.5h6M3 10.5h6M3 30.5h6",
		);
		expect(tickPath([], 3, 6)).toBe("");
	});
});
