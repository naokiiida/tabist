import { expect, test } from "@playwright/test";
import { pruneOpenedTabs, startOfLocalDay } from "../src/utils/opened";

test("pruneOpenedTabs keeps today's marks and drops earlier ones", () => {
	const now = new Date(2026, 10, 18, 9, 30).getTime();
	const midnight = new Date(2026, 10, 18).getTime();
	expect(startOfLocalDay(now)).toBe(midnight);
	expect(
		pruneOpenedTabs(
			{
				"s1:t1": midnight,
				"s1:t2": now,
				"s2:t1": midnight - 1,
				"s3:t1": "bogus",
			},
			now,
		),
	).toEqual({ "s1:t1": midnight, "s1:t2": now });
});

test("pruneOpenedTabs ignores non-object storage values", () => {
	expect(pruneOpenedTabs(undefined)).toEqual({});
	expect(pruneOpenedTabs(["https://example.com"])).toEqual({});
});
