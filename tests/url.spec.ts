import { expect, test } from "@playwright/test";
import { highlightParts, shortenUrl, toLocalDateKey } from "../src/utils/url";

test.describe("shortenUrl", () => {
	test("drops scheme, www, query and hash", () => {
		expect(shortenUrl("https://www.example.com/a/b?x=1#top")).toBe(
			"example.com/a/b",
		);
		expect(shortenUrl("https://news.ycombinator.com/")).toBe(
			"news.ycombinator.com",
		);
	});

	test("keeps the full path when it fits, so issue vs pull stays visible", () => {
		expect(shortenUrl("https://github.com/tabist/tabist/issues/482")).toBe(
			"github.com/tabist/tabist/issues/482",
		);
		expect(shortenUrl("https://github.com/tabist/tabist/pull/482")).toBe(
			"github.com/tabist/tabist/pull/482",
		);
	});

	test("collapses the middle of long paths but keeps host and last segment", () => {
		const out = shortenUrl(
			"https://github.com/karakeep-app/karakeep/blob/main/apps/web/components/dashboard/bookmarks/BookmarkCard.tsx",
		);
		expect(out.startsWith("github.com/")).toBe(true);
		expect(out).toContain("…");
		expect(out.endsWith("BookmarkCard.tsx")).toBe(true);
		expect(out.length).toBeLessThanOrEqual(48);
	});

	test("labels data: and chrome: URLs by scheme", () => {
		expect(shortenUrl("data:text/html;charset=utf-8,<title>x</title>")).toBe(
			"data:text/html;charset=utf-8",
		);
		expect(shortenUrl("chrome://settings/privacy")).toBe(
			"chrome://settings/privacy",
		);
	});
});

test("highlightParts splits case-insensitively", () => {
	expect(highlightParts("Fix Issue #1 issue", "issue")).toEqual([
		{ text: "Fix ", match: false },
		{ text: "Issue", match: true },
		{ text: " #1 ", match: false },
		{ text: "issue", match: true },
	]);
});

test("toLocalDateKey uses local time, not UTC", () => {
	expect(toLocalDateKey(new Date(2026, 8, 4, 0, 30))).toBe("2026-09-04");
	expect(toLocalDateKey(new Date(2026, 8, 4, 23, 30))).toBe("2026-09-04");
});
