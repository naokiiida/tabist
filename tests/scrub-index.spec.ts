import { expect, test } from "@playwright/test";
import {
	ANCHOR_HEADER_OFFSET,
	anchorScrollTop,
	floorIndex,
} from "../src/utils/scrubIndex";

/**
 * Scrubber scroll lookups (src/utils/scrubIndex.ts): where a heading
 * scrolls to and which anchor a scroll position is in. Pure, so it runs
 * without the extension. The rail itself: rail-model.spec.ts.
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
