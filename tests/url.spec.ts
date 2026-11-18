import { expect, test } from "@playwright/test";
import { highlightParts, shortenUrl, toLocalDateKey } from "../src/utils/url";

test.describe("shortenUrl", () => {
	test("drops scheme, www, tracking params and anchors", () => {
		expect(
			shortenUrl("https://www.example.com/a/b?utm_source=hn&fbclid=x#top"),
		).toBe("example.com/a/b");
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

	test("keeps identifying query params", () => {
		expect(
			shortenUrl("https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=42s&si=abc"),
		).toBe("youtube.com/watch?v=dQw4w9WgXcQ");
		expect(shortenUrl("https://news.ycombinator.com/item?id=41234567")).toBe(
			"news.ycombinator.com/item?id=41234567",
		);
		expect(
			shortenUrl("https://www.google.com/search?q=tab+manager&sca_esv=1&ei=2"),
		).toBe("google.com/search?q=tab manager");
		expect(
			shortenUrl("https://support.google.com/chrome/answer/12929150?hl=en"),
		).toBe("support.google.com/chrome/answer/12929150");
		expect(shortenUrl("https://app.example.com/#/inbox/42")).toBe(
			"app.example.com#/inbox/42",
		);
	});

	test("omits path slugs the title already spells out", () => {
		expect(
			shortenUrl(
				"https://www.reddit.com/r/JapanTravel/comments/abc123/kyoto_in_november_crowds/",
				{ title: "r/JapanTravel – Kyoto in November crowds?" },
			),
		).toBe("reddit.com/r/JapanTravel/comments/abc123");
		// IDs are kept even when the title mentions them
		expect(
			shortenUrl("https://github.com/tabist/tabist/issues/482", {
				title: "Fix race · Issue #482 · tabist/tabist",
			}),
		).toBe("github.com/tabist/tabist/issues/482");
		// Search terms the title repeats are dropped
		expect(
			shortenUrl("https://www.google.com/search?q=tab+manager+low+memory", {
				title: "tab manager low memory - Google Search",
			}),
		).toBe("google.com/search");
		// Only a trailing slug is dropped; owner/repo stays
		expect(
			shortenUrl("https://github.com/karakeep-app/karakeep", {
				title: "karakeep-app/karakeep: self-hostable bookmark app",
			}),
		).toBe("github.com/karakeep-app/karakeep");
		// Unrelated slugs stay
		expect(
			shortenUrl("https://example.com/blog/rust-in-production", {
				title: "Cloudflare pingora",
			}),
		).toBe("example.com/blog/rust-in-production");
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
