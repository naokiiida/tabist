import { expect, test } from "@playwright/test";
import {
	BUILTIN_URL_RULES,
	createUrlShortener,
	graphemeLength,
	highlightParts,
	loadUrlSanitizer,
	maxLengthForWidth,
	shortenUrl,
	shortenUrlParts,
	toLocalDateKey,
} from "../src/utils/url";

// The catalogs load lazily; until then labels keep their tracking params
test.beforeAll(() => loadUrlSanitizer());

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

test.describe("createUrlShortener", () => {
	test("host rules override defaults only for matching hosts", () => {
		const shorten = createUrlShortener([
			{ hosts: /(^|\.)youtube\.com$/, identifyingParams: ["v"] },
			{ hosts: /^example\.com$/, noiseParam: /^tracking$/, maxParams: 1 },
		]);
		expect(shorten("https://www.youtube.com/watch?list=PL1&v=abc")).toBe(
			"youtube.com/watch?v=abc",
		);
		// Default identifying params still apply elsewhere
		expect(shorten("https://vimeo.com/watch?list=PL1&v=abc")).toBe(
			"vimeo.com/watch?v=abc&list=PL1",
		);
		// The override replaces the default noise list (`hl`), it doesn't add to it
		expect(shorten("https://example.com/a?tracking=1&hl=en&b=2")).toBe(
			"example.com/a?hl=en&…",
		);
	});

	test("can keep title-repeating slugs per host", () => {
		const shorten = createUrlShortener([
			{ hosts: /^en\.wikipedia\.org$/, dropTitleSlug: false },
		]);
		expect(
			shorten("https://en.wikipedia.org/wiki/Kyoto_Imperial_Palace", {
				title: "Kyoto Imperial Palace - Wikipedia",
			}),
		).toBe("en.wikipedia.org/wiki/Kyoto_Imperial_Palace");
		expect(
			shorten("https://example.org/wiki/Kyoto_Imperial_Palace", {
				title: "Kyoto Imperial Palace - Wikipedia",
			}),
		).toBe("example.org/wiki");
	});

	test("memoised labels follow the title and max length they were built for", () => {
		const shorten = createUrlShortener();
		const url = "https://example.com/blog/rust-in-production";
		expect(shorten(url)).toBe("example.com/blog/rust-in-production");
		expect(shorten(url, { title: "Rust in production" })).toBe(
			"example.com/blog",
		);
		expect(shorten(url, { maxLength: 20 })).toBe("example.com/…/rust-…");
		expect(shorten(url)).toBe("example.com/blog/rust-in-production");
	});
});

// Long real-world shapes: deep paths, slugs, IDs, Japanese and emoji paths,
// long hosts, hash routes, many params, non-http schemes, garbage
const LONG_URLS = [
	"https://www.youtube.com/watch?v=lcps6wyMj8E&list=RDlcps6wyMj8E&start_radio=1",
	"https://www.youtube.com/watch?v=lcps6wyMj8E&list=PLx0sYbCqOb8TBPRdmBHs5Iftvv9TPboYG",
	"https://github.com/karakeep-app/karakeep/blob/main/apps/web/components/dashboard/bookmarks/BookmarkCard.tsx",
	"https://www.amazon.co.jp/%E3%83%91%E3%83%8A%E3%82%BD%E3%83%8B%E3%83%83%E3%82%AF-Panasonic-%E3%83%89%E3%83%A9%E3%82%A4%E3%83%A4%E3%83%BC/dp/B0CXYZ1234/ref=sr_1_1?keywords=dryer&qid=1700000000&sr=8-1",
	"https://docs.google.com/document/d/1aBcDeFgHiJkLmNoPqRsTuVwXyZ0123456789abcdefg/edit?tab=t.0#heading=h.abc123",
	"https://stackoverflow.com/questions/12345678/how-do-i-undo-the-most-recent-local-commits-in-git?answertab=votes#tab-top",
	"https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Intl/Segmenter/segment",
	"https://mail.google.com/mail/u/0/#inbox/FMfcgzQXJWDsKHmTqRnKbGLvZwpxDHsQ",
	"https://www.google.com/search?q=very+long+search+query+about+chromium+extension+manifest+v3&sca_esv=1&ei=x",
	"https://ja.wikipedia.org/wiki/%E4%BA%AC%E9%83%BD%E5%B8%82%E5%BD%B9%E6%89%80%E5%89%8D%E9%A7%85",
	"https://example.com/?id=abcdefghijklmnopqrstuvwxyz0123456789",
	"https://a-very-long-subdomain-name.some-really-long-hostname.example.co.uk/x",
	"https://www.reddit.com/r/programming/comments/1abcdef/a_very_long_title_slug_that_goes_on_and_on_forever/",
	"https://twitter.com/someuser/status/1234567890123456789?s=20&t=abcdef",
	"https://app.example.com/#/projects/123456/boards/987654/cards/abcdef",
	// A query plus a hash route: the route gives up width before the hard cut
	"https://example.com/app?q=a&id=1&v=2#/inbox/42",
	"https://news.ycombinator.com/482?q=abcdefghijklmnopqrstuvwxyz&q=1#/inbox/RDabc",
	`https://e.com/w?v=${"y".repeat(40)}#/${"x".repeat(40)}`,
	"https://news.ycombinator.com/item?id=41234567",
	"https://example.com/search?foo=1&bar=2&baz=3&qux=4",
	`https://example.com/a/${encodeURIComponent("👨‍👩‍👧".repeat(30))}`,
	"chrome://extensions/?id=abcdefghijklmnopabcdefghijklmnop",
	"file:///Users/someone/Documents/projects/very/deep/nested/folder/structure/file.txt",
	"data:text/html;charset=utf-8,<title>a long inline document</title>",
	"not a url at all but a very long string that keeps going past the budget",
];

test.describe("label budget", () => {
	test("the YouTube radio URL fits without /…/ or the mix list", () => {
		expect(
			shortenUrl(
				"https://www.youtube.com/watch?v=lcps6wyMj8E&list=RDlcps6wyMj8E&start_radio=1",
			),
		).toBe("youtube.com/watch?v=lcps6wyMj8E");
		// Real playlists still identify the page
		expect(shortenUrl("https://www.youtube.com/watch?v=abc&list=PLxyz")).toBe(
			"youtube.com/watch?v=abc&list=PLxyz",
		);
		expect(shortenUrl("https://www.youtube.com/playlist?list=PLxyz")).toBe(
			"youtube.com/playlist?list=PLxyz",
		);
		// The rule is a plain built-in, so custom shorteners can keep or drop it
		expect(
			createUrlShortener([])(
				"https://www.youtube.com/watch?v=abc&list=RDabc&start_radio=1",
			),
		).toBe("youtube.com/watch?v=abc&list=RDabc");
		expect(
			createUrlShortener(BUILTIN_URL_RULES)(
				"https://www.youtube.com/watch?v=abc&list=RDabc",
			),
		).toBe("youtube.com/watch?v=abc");
	});

	for (const max of [20, 32, 48]) {
		test(`no label exceeds ${max} graphemes or marks nothing with …`, () => {
			for (const url of LONG_URLS) {
				const label = shortenUrl(url, { maxLength: max });
				expect(graphemeLength(label), `${url} → ${label}`).toBeLessThanOrEqual(
					max,
				);
				expect(label, url).not.toContain("…/…");
				expect(label, url).not.toContain("……");
				const { head, tail } = shortenUrlParts(url, undefined, max);
				expect(head + tail, url).toBe(label);
			}
		});
	}

	test("a hash route after a query shrinks without a doubled …", () => {
		const url = `https://e.com/w?v=${"y".repeat(40)}#/${"x".repeat(40)}`;
		for (let max = 12; max <= 40; max++) {
			const label = shortenUrl(url, { maxLength: max });
			expect(graphemeLength(label), label).toBeLessThanOrEqual(max);
			expect(label, `${max}`).not.toContain("……");
		}
		expect(shortenUrl(url, { maxLength: 31 })).toBe(
			"e.com/w?v=yyyyy…#/xxxxxxxxxxxx…",
		);
		expect(
			shortenUrl("https://example.com/?v=1&id=2&q=3#/a/b", { maxLength: 23 }),
		).toBe("example.com?v=1&id=2&…");
	});

	test("a single-segment path never gets /…/", () => {
		const url = "https://example.com/watch?v=abcdefghijklmnopqrstuvwxyz";
		expect(shortenUrl(url)).toBe("example.com/watch?v=abcdefghijklmnopqrs…");
		for (const max of [12, 16, 20, 24, 32, 40]) {
			const label = shortenUrl(url, { maxLength: max });
			expect(label, `${max}`).not.toContain("/…");
			expect(label.startsWith("example.com"), label).toBe(true);
		}
		expect(shortenUrl("https://example.com/watch")).toBe("example.com/watch");
		expect(shortenUrl("https://example.com/watch", { maxLength: 17 })).toBe(
			"example.com/watch",
		);
	});

	test("gives up params and middle segments before the identity", () => {
		// Non-identifying params go first, and say so
		expect(
			shortenUrl("https://example.com/a/b?foo=1&bar=2&baz=3", {
				maxLength: 24,
			}),
		).toBe("example.com/a/b?foo=1&…");
		// The type segment outlives the repo name
		expect(
			shortenUrl("https://github.com/tabist/tabist/issues/482", {
				maxLength: 32,
			}),
		).toBe("github.com/tabist/…/issues/482");
		// Identifying values shrink before the path disappears
		expect(
			shortenUrl("https://news.ycombinator.com/item?id=41234567", {
				maxLength: 32,
			}),
		).toBe("news.ycombinator.com/item?id=41…");
		// The host alone can fill the budget; the cut still marks the rest
		expect(
			shortenUrl("https://news.ycombinator.com/item?id=41234567", {
				maxLength: 20,
			}),
		).toBe("news.ycombinator.co…");
	});

	test("tracking params and redirect wrappers come from the catalogs", () => {
		expect(
			shortenUrl(
				"https://www.google.com/url?q=https://example.com/page%3Fid%3D3&sa=D&usg=x",
			),
		).toBe("example.com/page?id=3");
		expect(
			shortenUrl(
				"https://l.facebook.com/l.php?u=https%3A%2F%2Fexample.org%2Fdocs%2Fguide&h=AT",
			),
		).toBe("example.org/docs/guide");
		// Click IDs anywhere, and host-scoped ones (Amazon's ref path, qid, sr)
		expect(
			shortenUrl("https://shop.example/item?gclid=1&utm_medium=x&sku=42"),
		).toBe("shop.example/item?sku=42");
		expect(
			shortenUrl(
				"https://www.amazon.co.jp/dp/B0123/ref=sr_1_1?keywords=foo&qid=123&sr=8-1",
			),
		).toBe("amazon.co.jp/dp/B0123");
		// URLs that differ only in tracking get the same label
		expect(
			shortenUrl("https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC?si=a1"),
		).toBe(shortenUrl("https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC"));
	});

	test("Japanese and emoji paths are decoded and cut on grapheme boundaries", () => {
		expect(
			shortenUrl(
				"https://ja.wikipedia.org/wiki/%E4%BA%AC%E9%83%BD%E5%B8%82%E5%BD%B9%E6%89%80%E5%89%8D%E9%A7%85",
			),
		).toBe("ja.wikipedia.org/wiki/京都市役所前駅");

		// `が` written as か + combining dakuten: two code points, one grapheme
		const ga = "が";
		const japanese = shortenUrl(
			`https://example.com/${encodeURIComponent(ga.repeat(40))}`,
			{ maxLength: 20 },
		);
		expect(japanese).toBe(`example.com/${ga.repeat(7)}…`);

		const family = "👨‍👩‍👧";
		const emoji = shortenUrl(
			`https://example.com/a/${encodeURIComponent(family.repeat(30))}`,
			{ maxLength: 20 },
		);
		expect(emoji).toBe(`example.com/…/${family.repeat(5)}…`);
		expect(graphemeLength(emoji)).toBe(20);
	});

	test("shortenUrlParts splits the identity off as the tail", () => {
		expect(
			shortenUrlParts("https://github.com/tabist/tabist/issues/482"),
		).toEqual({ head: "github.com/tabist/tabist/issues", tail: "/482" });
		expect(
			shortenUrlParts(
				"https://www.youtube.com/watch?v=lcps6wyMj8E&list=RDlcps6wyMj8E",
			),
		).toEqual({ head: "youtube.com", tail: "/watch?v=lcps6wyMj8E" });
		expect(shortenUrlParts("https://news.ycombinator.com/")).toEqual({
			head: "news.ycombinator.com",
			tail: "",
		});
		expect(
			shortenUrlParts("https://www.reddit.com/r/x/comments/1ab/slug", "Slug"),
		).toEqual({ head: "reddit.com/r/x/comments/1ab", tail: "/slug" });
		expect(shortenUrlParts("")).toEqual({ head: "", tail: "" });
	});

	test("maxLengthForWidth derives a budget from the column width", () => {
		expect(maxLengthForWidth(325)).toBe(50);
		expect(maxLengthForWidth(320, 8)).toBe(40);
		expect(maxLengthForWidth(40)).toBe(12);
		expect(maxLengthForWidth(0)).toBe(48);
		expect(maxLengthForWidth(Number.NaN)).toBe(48);
	});
});

test("highlightParts splits case-insensitively", () => {
	expect(highlightParts("Fix Issue #1 issue", "issue")).toEqual([
		{ text: "Fix ", match: false },
		{ text: "Issue", match: true },
		{ text: " #1 ", match: false },
		{ text: "issue", match: true },
	]);
	expect(highlightParts("github.com/vue", " VUE ")).toEqual([
		{ text: "github.com/", match: false },
		{ text: "vue", match: true },
	]);
	expect(highlightParts("no hits here", "zzz")).toEqual([
		{ text: "no hits here", match: false },
	]);
	expect(highlightParts("anything", "")).toEqual([
		{ text: "anything", match: false },
	]);
});

test("toLocalDateKey uses local time, not UTC", () => {
	expect(toLocalDateKey(new Date(2026, 8, 4, 0, 30))).toBe("2026-09-04");
	expect(toLocalDateKey(new Date(2026, 8, 4, 23, 30))).toBe("2026-09-04");
});
