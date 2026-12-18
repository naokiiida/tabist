import type { Page } from "@playwright/test";
import type { Session, TabItem } from "../src/types/session";
import { buildTabRows, hiddenTabIdsFor } from "../src/utils/rows";
import {
	addDays,
	dateRange,
	getMatcher,
	parseQuery,
	rankMatches,
	searchKey,
	takeOperators,
} from "../src/utils/search";
import { expect, test } from "./fixtures";
import { makeRealisticSessions, STRESS_SHAPE } from "./perf/fixture";
import {
	installPerfProbes,
	measureInteraction,
	seedSessions,
} from "./perf/harness";

/*
 * Search (utils/search): the parser, matcher and ranking run in Node; the
 * timeline, side panel and omnibox blocks drive the built extension.
 */

const NOW = new Date(2026, 11, 6, 15, 0); // Sun Dec 6 2026, local
const DAY = 24 * 60 * 60 * 1000;

function tab(
	id: string,
	url: string,
	title: string,
	extra: Partial<TabItem> = {},
) {
	return { id, url, title, ...extra } satisfies TabItem;
}

function session(
	id: string,
	tabs: TabItem[],
	extra: Partial<Session> = {},
): Session {
	const createdAt = extra.createdAt ?? NOW.getTime() - DAY;
	return {
		id,
		title: `Session ${id}`,
		createdAt,
		updatedAt: createdAt,
		tags: [],
		tabs,
		...extra,
	};
}

test.describe("parseQuery", () => {
	test("splits words like uFuzzy, keeps phrases and exclusions", () => {
		const q = parseQuery('Rust async "error handling" -video -"live stream"');
		expect(q.terms).toEqual(["rust", "async", "error handling"]);
		expect(q.negs).toEqual(["video", "live stream"]);
		expect(q.fuzzyNeedle).toBe("Rust async error handling");
	});

	test("a token stays one literal term; its words only add highlights", () => {
		const q = parseQuery("issues/48 C++");
		expect(q.terms).toEqual(["issues/48", "c++"]);
		expect(q.highlights).toEqual(["issues/48", "c++", "issues", "48"]);
		expect(q.fuzzyNeedle).toBe("issues/48 C++");
	});

	test("site: drops a port, as hosts do", () => {
		expect(parseQuery("site:localhost:5173").sites).toEqual(["localhost"]);
		expect(parseQuery("site:http://LOCALHOST:5173/x").sites).toEqual([
			"localhost",
		]);
	});

	test("reads every operator", () => {
		const q = parseQuery(
			"site:https://www.GitHub.com/x -site:gist.github.com tag:Work #deep -tag:old is:starred -is:nightly in:open docs",
			NOW,
		);
		expect(q.sites).toEqual(["github.com"]);
		expect(q.notSites).toEqual(["gist.github.com"]);
		expect(q.tags).toEqual(["work", "deep"]);
		expect(q.notTags).toEqual(["old"]);
		expect(q.flags).toEqual(["starred"]);
		expect(q.notFlags).toEqual(["nightly"]);
		expect(q.inOpen).toBe(true);
		expect(q.terms).toEqual(["docs"]);
	});

	test("an operator without its value, or an unknown one, filters nothing", () => {
		expect(getMatcher("tag:").isEmpty).toBe(true);
		expect(getMatcher("site:").isEmpty).toBe(true);
		expect(getMatcher("is:bogus").isEmpty).toBe(true);
		expect(getMatcher("on:2026-").isEmpty).toBe(true);
		// `#123` is an issue number, not a tag
		expect(parseQuery("#123").tags).toEqual([]);
		expect(parseQuery("#123").terms).toEqual(["#123"]);
		// Not an operator: searched as text, whole
		expect(parseQuery("https://example.com").terms).toEqual([
			"https://example.com",
		]);
	});

	test("dates: on is the period, after/before are strictly outside it", () => {
		expect(dateRange("2026", NOW)).toEqual({
			from: "2026-01-01",
			to: "2026-12-31",
		});
		expect(dateRange("2026-02", NOW)).toEqual({
			from: "2026-02-01",
			to: "2026-02-28",
		});
		expect(dateRange("2026/2/3", NOW)).toEqual({
			from: "2026-02-03",
			to: "2026-02-03",
		});
		expect(dateRange("today", NOW)).toEqual({
			from: "2026-12-06",
			to: "2026-12-06",
		});
		expect(dateRange("yesterday", NOW)).toEqual({
			from: "2026-12-05",
			to: "2026-12-05",
		});
		expect(dateRange("2026-13", NOW)).toBeNull();
		expect(dateRange("2026-02-30", NOW)).toBeNull();
		expect(addDays("2026-12-31", 1)).toBe("2027-01-01");

		const q = parseQuery("after:2025 before:2026-03", NOW);
		expect([q.dateFrom, q.dateTo]).toEqual(["2026-01-01", "2026-02-28"]);
		const on = parseQuery("on:yesterday", NOW);
		expect([on.dateFrom, on.dateTo]).toEqual(["2026-12-05", "2026-12-05"]);
	});
});

test.describe("takeOperators", () => {
	const resolveTag = (v: string) =>
		["Work", "research"].find((t) => t.toLowerCase() === v.toLowerCase()) ??
		null;

	test("takes finished state operators and leaves the rest", () => {
		const r = takeOperators("site:github.com tag:work is:starred rust ", {
			final: false,
			resolveTag,
			now: NOW,
		});
		expect(r.ops).toEqual([
			{ kind: "tag", tag: "Work" },
			{ kind: "view", view: "starred" },
		]);
		expect(r.rest).toBe("site:github.com rust ");
	});

	test("the token being typed waits for a space, or for final", () => {
		const typing = takeOperators("rust tag:work", { final: false, resolveTag });
		expect(typing.ops).toEqual([]);
		expect(typing.rest).toBe("rust tag:work");
		const done = takeOperators("rust tag:work", { final: true, resolveTag });
		expect(done.ops).toEqual([{ kind: "tag", tag: "Work" }]);
		// The space stays, ready for the next word
		expect(done.rest).toBe("rust ");
	});

	test("unknown tags, exclusions and negated operators stay in the text", () => {
		const r = takeOperators("tag:nope -tag:work -is:pinned -video ", {
			final: true,
			resolveTag,
		});
		expect(r.ops).toEqual([]);
		expect(r.rest).toBe("tag:nope -tag:work -is:pinned -video ");
	});

	test("editing mid-text: the token at the caret is still being typed", () => {
		const raw = "foo on:2026 bar";
		// Caret right after `2026`: `-05` may follow
		const typing = takeOperators(raw, { final: false, caret: 11, now: NOW });
		expect(typing.ops).toEqual([]);
		expect(typing.rest).toBe(raw);
		// Caret elsewhere: the operator is finished
		const done = takeOperators(raw, { final: false, caret: 2, now: NOW });
		expect(done.ops).toEqual([
			{ kind: "date", from: "2026-01-01", to: "2026-12-31" },
		]);
		expect(done.rest).toBe("foo bar");
		// final takes it wherever the caret is
		expect(
			takeOperators(raw, { final: true, caret: 11, now: NOW }).ops,
		).toHaveLength(1);
	});

	test("dates and in:open", () => {
		const r = takeOperators("after:2026-11 in:open", { final: true, now: NOW });
		expect(r.ops).toEqual([
			{ kind: "date", from: "2026-12-01", to: "" },
			{ kind: "view", view: "active" },
		]);
		expect(r.rest).toBe("");
	});
});

test.describe("matching", () => {
	const gh = tab(
		"t1",
		"https://github.com/rust-lang/rust/issues/482",
		"Async closures tracking issue",
	);
	const docs = tab(
		"t2",
		"https://doc.rust-lang.org/book/ch16.html",
		"Fearless Concurrency",
	);
	const yt = tab(
		"t3",
		"https://www.youtube.com/watch?v=1",
		"Rust async video",
		{
			note: "watch later",
		},
	);
	const s1 = session("a", [gh, docs, yt], {
		title: "Kyoto trip",
		tags: ["Work"],
	});

	test("terms match out of order, across title, URL and note", () => {
		const m = getMatcher("issue async");
		expect(m.matchesTab(s1, gh)).toBe(true);
		expect(m.matchesTab(s1, docs)).toBe(false);
		expect(getMatcher("later video").matchesTab(s1, yt)).toBe(true);
		// Case-insensitive
		expect(getMatcher("FEARLESS").matchesTab(s1, docs)).toBe(true);
	});

	test("the session's title and tags count towards every tab", () => {
		const m = getMatcher("kyoto concurrency");
		expect(m.matchesTab(s1, docs)).toBe(true);
		expect(m.matchesTab(s1, gh)).toBe(false);
		// A session match alone keeps every tab
		expect(hiddenTabIdsFor(s1, "kyoto")).toBeNull();
		expect(getMatcher("kyoto").sessionMatches(s1)).toBe(true);
	});

	test("site:, exclusions and phrases", () => {
		expect(hiddenTabIdsFor(s1, "site:github.com")).toEqual(
			new Set(["t2", "t3"]),
		);
		expect(hiddenTabIdsFor(s1, "site:youtube")).toEqual(new Set(["t1", "t2"]));
		expect(hiddenTabIdsFor(s1, "rust -video")).toEqual(new Set(["t3"]));
		expect(hiddenTabIdsFor(s1, "-site:github.com")).toEqual(new Set(["t1"]));
		expect(getMatcher('"async closures"').matchesTab(s1, gh)).toBe(true);
		expect(getMatcher('"closures async"').matchesTab(s1, gh)).toBe(false);
		// `t.co` is not a suffix of a reddit.com label
		const reddit = tab("r", "https://reddit.com/r/x", "Reddit");
		expect(getMatcher("site:t.co").matchesTab(s1, reddit)).toBe(false);
		// A port in site: still finds the host
		const dev = tab("d", "http://localhost:5173/src/index.html", "Dev");
		expect(getMatcher("site:localhost:5173").matchesTab(s1, dev)).toBe(true);
	});

	test("punctuation stays: URLs, t.co and c++ match as typed", () => {
		const target = tab("a", "https://example.com/a/b", "Target");
		const blog = tab("b", "https://example.com/blog/about", "Blog");
		const s = session("u", [target, blog]);
		for (const q of ["https://example.com/a/b", "example.com/a/b"]) {
			expect(getMatcher(q).matchesTab(s, target)).toBe(true);
			expect(getMatcher(q).matchesTab(s, blog)).toBe(false);
		}
		const cpp = tab("c", "https://isocpp.org/", "C++ FAQ");
		const clang = tab("l", "https://clang.llvm.org/", "Clang");
		const s2 = session("v", [cpp, clang]);
		expect(getMatcher("c++").matchesTab(s2, cpp)).toBe(true);
		expect(getMatcher("c++").matchesTab(s2, clang)).toBe(false);
		const short = tab("t", "https://t.co/xyz", "Short link");
		const s3 = session("w", [short, clang]);
		expect(getMatcher("t.co").matchesTab(s3, short)).toBe(true);
		expect(getMatcher("t.co").matchesTab(s3, clang)).toBe(false);
		// Words still match in any order, each one whole
		expect(getMatcher("faq c++").matchesTab(s2, cpp)).toBe(true);
	});

	test("today follows the clock, cached or not", () => {
		const realNow = Date.now;
		try {
			Date.now = () => NOW.getTime();
			expect(getMatcher("on:today").query.dateFrom).toBe("2026-12-06");
			// Past midnight the same text names the next day
			Date.now = () => NOW.getTime() + DAY;
			expect(getMatcher("on:today").query.dateFrom).toBe("2026-12-07");
		} finally {
			Date.now = realNow;
		}
	});

	test("session operators: tags, flags and dates", () => {
		const old = session("b", [docs], {
			createdAt: new Date(2025, 5, 1).getTime(),
			pinned: true,
		});
		expect(getMatcher("tag:work").sessionMatches(s1)).toBe(true);
		expect(getMatcher("tag:wo").sessionMatches(s1)).toBe(true);
		expect(getMatcher("tag:play").sessionMatches(s1)).toBe(false);
		expect(getMatcher("-tag:work").sessionMatches(s1)).toBe(false);
		expect(getMatcher("is:pinned").sessionMatches(old)).toBe(true);
		expect(getMatcher("is:pinned").sessionMatches(s1)).toBe(false);
		expect(getMatcher("before:2026").sessionMatches(old)).toBe(true);
		expect(getMatcher("before:2026").sessionMatches(s1)).toBe(false);
		expect(getMatcher("on:2025-06").sessionMatches(old)).toBe(true);
		// Session operators never hide rows
		expect(hiddenTabIdsFor(s1, "tag:work")).toBeNull();
	});

	test("rows mark each word, the typed token first", () => {
		const [row] = buildTabRows([gh], { query: "tracking async" });
		expect(row.titleParts).toEqual([
			{ text: "Async", match: true },
			{ text: " closures ", match: false },
			{ text: "tracking", match: true },
			{ text: " issue", match: false },
		]);
		// Operators and exclusions are not marked
		const [plain] = buildTabRows([gh], { query: "site:github.com -video" });
		expect(plain.titleParts).toEqual([{ text: gh.title, match: false }]);
	});
});

test.describe("rankMatches", () => {
	const now = NOW.getTime();

	test("title word start beats host beats path; one entry per URL", () => {
		const sessions = [
			session("s1", [
				tab("a", "https://example.com/rust-notes", "Notes"),
				tab("b", "https://rust.example.org/", "Home"),
				tab("c", "https://example.net/x", "Rust by Example"),
			]),
			session(
				"s2",
				[tab("c2", "https://www.example.net/x/#top", "Rust by Example")],
				{
					createdAt: now - 2 * DAY,
				},
			),
		];
		const ranked = rankMatches(sessions, "rust", { now });
		expect(ranked.map((r) => r.tabId)).toEqual(["c", "b", "a"]);
		expect(ranked[0].sessionCount).toBe(2);
		expect(ranked[0].titleParts[0]).toEqual({ text: "Rust", match: true });
	});

	test("frecency: recent, frequent and starred pages rise", () => {
		const page = (id: string) =>
			tab(id, `https://site-${id}.com/`, `Guide ${id}`);
		const sessions = [
			session("old", [page("old")], { createdAt: now - 200 * DAY }),
			session("new", [page("new")], { createdAt: now - DAY / 2 }),
			session("star", [{ ...page("star"), starred: true }], {
				createdAt: now - 200 * DAY,
			}),
		];
		const ranked = rankMatches(sessions, "guide", { now });
		expect(ranked.map((r) => r.tabId)).toEqual(["new", "star", "old"]);
	});

	test("typos are listed below literal matches only when asked", () => {
		const sessions = [
			session("s", [
				tab("lit", "https://a.com/", "Kubernetes basics"),
				tab("typo", "https://b.com/", "Kuberentes operators"),
			]),
		];
		expect(
			rankMatches(sessions, "kubernetes", { now }).map((r) => r.tabId),
		).toEqual(["lit"]);
		const both = rankMatches(sessions, "kubernetes", { now, fuzzy: true });
		expect(both.map((r) => [r.tabId, r.fuzzy])).toEqual([
			["lit", false],
			["typo", true],
		]);
		expect(both[1].titleParts.some((p) => p.match)).toBe(true);
	});

	test("in:open keeps the URLs open now", () => {
		const sessions = [
			session("s", [
				tab("open", "https://a.com/doc", "Doc A"),
				tab("closed", "https://b.com/doc", "Doc B"),
			]),
		];
		const openKeys = new Set([searchKey("https://a.com/doc#x")]);
		const ranked = rankMatches(sessions, "doc in:open", { now, openKeys });
		expect(ranked.map((r) => r.tabId)).toEqual(["open"]);
	});

	test("searchKey drops www, hash, trailing slash and click IDs", () => {
		expect(searchKey("HTTPS://WWW.Example.com/Path/?utm_source=x&id=2#h")).toBe(
			"https://example.com/Path?id=2",
		);
		expect(searchKey("https://example.com/?fbclid=1")).toBe(
			"https://example.com",
		);
	});
});

// ---------------------------------------------------------------------------
// In the extension

const TIMELINE = "src/timeline/index.html";
const SIDEPANEL = "src/sidepanel/index.html";

function seedData(): Session[] {
	const now = Date.now();
	const at = (
		createdAt: number,
		s: Omit<Session, "createdAt" | "updatedAt">,
	): Session => ({ ...s, createdAt, updatedAt: createdAt });
	return [
		at(now - 60_000, {
			id: "s-work",
			title: "Compiler work",
			tags: ["work"],
			tabs: [
				tab(
					"w1",
					"https://github.com/rust-lang/rust/pull/1",
					"Rust compiler pull request",
				),
				tab("w2", "https://docs.rs/tokio", "Tokio docs"),
			],
		}),
		at(now - 120_000, {
			id: "s-home",
			title: "Weekend",
			tags: ["home"],
			tabs: [
				tab("h1", "https://github.com/vuejs/core", "Vue core repository"),
				tab("h2", "https://www.githubstatus.com/", "GitHub status"),
				tab(
					"h3",
					"https://www.youtube.com/watch?v=k8s",
					"Kubernetes explained",
				),
			],
		}),
		at(now - 40 * DAY, {
			id: "s-old",
			title: "Archive",
			tags: [],
			tabs: [
				tab("z1", "https://zebra.example/manual", "Zebra crossing manual"),
			],
		}),
	];
}

async function openSeeded(
	page: Page,
	extensionId: string,
	data: Session[] = seedData(),
	path = TIMELINE,
) {
	await page.goto(`chrome-extension://${extensionId}/${TIMELINE}`);
	await seedSessions(page, data);
	await page.goto(`chrome-extension://${extensionId}/${path}`);
}

test.describe("timeline search", () => {
	test("terms match out of order; rows that miss them hide", async ({
		context,
		extensionId,
	}) => {
		const page = await context.newPage();
		await openSeeded(page, extensionId);
		await expect(page.locator(".session-card")).toHaveCount(3);
		await page.locator("#main-search-input").fill("request rust");
		await expect(page.locator(".session-card:visible")).toHaveCount(1);
		await expect(page.locator(".tab-item:visible")).toHaveCount(1);
		await expect(
			page.locator('.tab-item[data-tab-id="w1"] .tab-title mark'),
		).toHaveText(["Rust", "request"]);
	});

	test("site:github.com tag:work sets the tag; site: keeps filtering rows", async ({
		context,
		extensionId,
	}) => {
		const page = await context.newPage();
		await openSeeded(page, extensionId);
		const input = page.locator("#main-search-input");
		await input.fill("site:github.com tag:work");
		await input.press("Enter");
		// tag: became the rail's tag; site: stays in the text
		await expect(input).toHaveValue("site:github.com ");
		await expect(page.locator(".tags-list-nav .tag-item.active")).toContainText(
			"work",
		);
		await expect(page.locator(".session-card:visible")).toHaveCount(1);
		await expect(page.locator(".tab-item:visible")).toHaveCount(1);
		await expect(page.locator('.tab-item[data-tab-id="w1"]')).toBeVisible();

		// A space finishes an operator: the date becomes the chip
		await input.fill("on:today ");
		await expect(input).toHaveValue("");
		await expect(page.locator(".date-chip")).toBeVisible();
		await input.fill("is:starred ");
		// The view changed and the typed tag stayed
		await expect(
			page.locator(".rail-nav .nav-item.active:not(.tag-item)"),
		).toContainText("Starred");
		await expect(page.locator(".tags-list-nav .tag-item.active")).toContainText(
			"work",
		);
	});

	test("a typed after:/before: replaces a chip bound it conflicts with", async ({
		context,
		extensionId,
	}) => {
		const page = await context.newPage();
		await openSeeded(page, extensionId);
		await page.locator(".btn-date-toggle").click();
		await page.locator(".date-preset", { hasText: "Today" }).click();
		await expect(page.locator(".date-chip")).toContainText("Today");
		// Not a swap into 2024-12-31 – today: everything here is newer
		await page.locator("#main-search-input").fill("before:2025 ");
		await expect(page.locator(".date-chip")).toContainText("before 2024-12-31");
		await expect(page.locator(".session-card:visible")).toHaveCount(0);
	});

	test("?q= operators fill the chips once sessions load", async ({
		context,
		extensionId,
	}) => {
		const page = await context.newPage();
		await openSeeded(page, extensionId, seedData(), `${TIMELINE}?q=tag:work`);
		await expect(page.locator(".tags-list-nav .tag-item.active")).toContainText(
			"work",
		);
		await expect(page.locator("#main-search-input")).toHaveValue("");
		await expect(page.locator(".session-card:visible")).toHaveCount(1);
	});

	test("Esc clears a non-empty query and its filter, then releases the field", async ({
		context,
		extensionId,
	}) => {
		const page = await context.newPage();
		await openSeeded(page, extensionId);
		const input = page.locator("#main-search-input");
		const cards = page.locator(".session-card:visible");
		const all = await cards.count();
		await input.focus();
		await page.keyboard.type("tag:work");
		await expect(input).toHaveValue("tag:work");
		await page.keyboard.press("Escape");
		await expect(input).toHaveValue("");
		await expect(input).toBeFocused();
		await expect(page.locator(".tags-list-nav .tag-item.active")).toHaveCount(
			0,
		);
		await expect(cards).toHaveCount(all);
		await page.keyboard.press("Escape");
		await expect(input).not.toBeFocused();
	});

	test("Clear search drops a half-typed operator, never commits it", async ({
		context,
		extensionId,
	}) => {
		const page = await context.newPage();
		await openSeeded(page, extensionId);
		const input = page.locator("#main-search-input");
		await input.fill("tag:work");
		await page.locator(".btn-clear-search").click();
		await expect(input).toHaveValue("");
		await expect(page.locator(".tags-list-nav .tag-item.active")).toHaveCount(
			0,
		);
		await expect(page.locator(".session-card:visible")).toHaveCount(3);
	});

	test("Top matches: arrows pick, Enter opens, Esc clears", async ({
		context,
		extensionId,
	}) => {
		const page = await context.newPage();
		// Pages of the extension itself, so opening one never hits the network
		const local = (name: string) =>
			`chrome-extension://${extensionId}/src/popup/index.html?${name}`;
		const now = Date.now();
		await openSeeded(page, extensionId, [
			session("s-guides", [
				tab("g1", local("alpha"), "Guide alpha"),
				tab("g2", local("beta"), "Beta notes", { note: "a guide" }),
				tab("g3", local("gamma"), "The guide to gamma"),
			]),
			session("s-guides-2", [tab("g1b", local("alpha"), "Guide alpha")], {
				createdAt: now - 2 * DAY,
			}),
		]);
		const input = page.locator("#main-search-input");
		await input.click();
		await input.pressSequentially("guide");
		const options = page.locator("#search-top-matches [role=option]");
		// Title start (saved twice), then title, then note; one row per URL
		await expect(options).toHaveCount(3);
		await expect(options.first()).toContainText("Guide alpha");
		await expect(options.first()).toContainText("2 sessions");
		await expect(options.first().locator("mark")).toHaveText("Guide");
		await expect(options.nth(1)).toContainText("The guide to gamma");
		await expect(input).toHaveAttribute("aria-expanded", "true");
		await expect(input).toHaveAttribute("aria-activedescendant", "top-match-0");

		await input.press("ArrowDown");
		await expect(input).toHaveAttribute("aria-activedescendant", "top-match-1");
		await expect(options.nth(1)).toHaveAttribute("aria-selected", "true");
		const [opened] = await Promise.all([
			context.waitForEvent("page"),
			input.press("Enter"),
		]);
		await expect.poll(() => opened.url()).toBe(local("gamma"));
		// Opened in the background: the field keeps the focus and the list
		await expect(input).toBeFocused();
		await expect(options).toHaveCount(3);

		// Esc clears the query, list and filter with it; the field keeps focus
		await input.press("Escape");
		await expect(page.locator("#search-top-matches")).toHaveCount(0);
		await expect(input).toHaveValue("");
		await expect(input).toHaveAttribute("aria-expanded", "false");
		await expect(input).toBeFocused();
		// On the empty field Esc lets go of it
		await input.press("Escape");
		await expect(input).not.toBeFocused();
	});

	test("mod+Enter shows a typo match in the timeline", async ({
		context,
		extensionId,
	}) => {
		const page = await context.newPage();
		await page.setViewportSize({ width: 1280, height: 700 });
		// Enough newer sessions that the target starts far below the fold
		const now = Date.now();
		const filler = Array.from({ length: 40 }, (_, i) =>
			session(
				`f${i}`,
				Array.from({ length: 20 }, (_, j) =>
					tab(
						`f${i}-${j}`,
						`https://example.com/${i}/${j}`,
						`Filler ${i}.${j}`,
					),
				),
				{ createdAt: now - (i + 1) * 3_600_000 },
			),
		);
		await openSeeded(page, extensionId, [...seedData(), ...filler]);
		const input = page.locator("#main-search-input");
		await input.click();
		await input.pressSequentially("zebar");
		// Nothing matches literally: the feed is empty, the list offers the typo
		await expect(page.locator(".session-card:visible")).toHaveCount(0);
		const option = page.locator("#search-top-matches [role=option]");
		await expect(option).toHaveCount(1);
		await expect(option).toHaveClass(/fuzzy/);

		await input.press("ControlOrMeta+Enter");
		const title = page.locator('.tab-item[data-tab-id="z1"] .tab-title');
		await expect(title).toBeFocused();
		await expect(title).toBeInViewport();
		// The text that hid the row is gone
		await expect(input).toHaveValue("");
	});
});

test.describe("side panel search", () => {
	test("shares the syntax and lists Top matches", async ({
		context,
		extensionId,
	}) => {
		const page = await context.newPage();
		await openSeeded(page, extensionId, seedData(), SIDEPANEL);
		await expect(page.locator(".compact-card")).toHaveCount(3);
		const input = page.locator(".search-input");

		// githubstatus.com is another site
		await input.fill("site:github.com");
		await expect(page.locator(".compact-card")).toHaveCount(2);
		await expect(page.locator(".top-match")).toHaveCount(2);

		await input.fill("request rust");
		await expect(page.locator(".compact-card")).toHaveCount(1);
		await expect(page.locator(".top-match")).toHaveCount(1);
		await expect(page.locator(".top-match mark")).toHaveText([
			"Rust",
			"request",
		]);

		await input.fill("tag:home -youtube");
		await expect(page.locator(".compact-card .card-title")).toHaveText(
			"Weekend",
		);
	});
});

test.describe("omnibox", () => {
	test("the worker ranks saved pages for the keyword", async ({
		context,
		extensionId,
	}) => {
		const page = await context.newPage();
		await openSeeded(page, extensionId);
		const [sw] = context.serviceWorkers();
		const suggest = (text: string) =>
			sw.evaluate(
				(q) =>
					(
						globalThis as unknown as {
							tabistOmniboxSuggestions(
								q: string,
							): Promise<chrome.omnibox.SuggestResult[]>;
						}
					).tabistOmniboxSuggestions(q),
				text,
			);

		const found = await suggest("github");
		expect(found.map((s) => s.content)).toEqual([
			"https://www.githubstatus.com/",
			"https://github.com/rust-lang/rust/pull/1",
			"https://github.com/vuejs/core",
		]);
		expect(found[0].description).toContain("<match>GitHub</match>");
		expect(found[0].description).toContain("<dim>· Weekend</dim>");

		const scoped = await suggest("rust site:github.com");
		expect(scoped.map((s) => s.content)).toEqual([
			"https://github.com/rust-lang/rust/pull/1",
		]);
		// A typo still finds the page
		const typo = await suggest("zebar");
		expect(typo.map((s) => s.content)).toEqual([
			"https://zebra.example/manual",
		]);

		// The cache follows storage: a new session is found on the next keystroke
		await page.evaluate(async () => {
			const now = Date.now();
			const s = {
				id: "s-new",
				title: "New",
				createdAt: now,
				updatedAt: now,
				tags: [],
				tabs: [
					{ id: "n1", url: "https://quokka.example/", title: "Quokka facts" },
				],
			};
			const { "tabist:index": ids = [] } =
				await chrome.storage.local.get("tabist:index");
			await chrome.storage.local.set({
				"tabist:s:s-new": s,
				"tabist:index": ["s-new", ...(ids as string[])],
			});
		});
		await expect
			.poll(async () => (await suggest("quokka")).map((s) => s.content))
			.toEqual(["https://quokka.example/"]);
	});
});

test.describe("search perf", () => {
	const SLACK = Number(process.env.PERF_SLACK ?? 2);

	test("J3: a keystroke with Top matches open stays in budget at STRESS", async ({
		context,
		extensionId,
	}) => {
		test.setTimeout(180_000);
		const page = await context.newPage();
		await page.setViewportSize({ width: 1280, height: 900 });
		await installPerfProbes(page);
		await openSeeded(page, extensionId, makeRealisticSessions(STRESS_SHAPE));
		await page.waitForSelector(".session-card .tab-item");
		await page.waitForFunction(
			() => !document.querySelector(".mount-spacer"),
			null,
			{ timeout: 120_000 },
		);
		const input = page.locator("#main-search-input");
		const keys: number[] = [];
		for (let run = 0; run < 3; run++) {
			await input.click();
			for (const ch of ["r", "u", "s", "t"]) {
				const k = await measureInteraction(
					page,
					() => page.keyboard.press(ch),
					{ trigger: "keydown" },
				);
				keys.push(k.latency);
			}
			await expect(page.locator("#search-top-matches")).toBeVisible();
			await page.locator(".btn-clear-search").click();
		}
		const median = [...keys].sort((a, b) => a - b)[keys.length >> 1];
		console.log("J3 STRESS keystroke median", median, keys);
		expect(median).toBeLessThan(50 * SLACK);
	});
});
