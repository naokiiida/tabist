import type { Page } from "@playwright/test";
import { computed } from "vue";
import type { ExportFormat, Session, TabItem } from "../src/types/session";
import {
	cleanUrl,
	getCleanOnCopy,
	isUrlCleanerLoaded,
	loadUrlCleaner,
	stripCommonTracking,
} from "../src/utils/cleanPref";
import {
	computeDuplicateGroups,
	countDuplicateGroups,
	duplicateKeyEpoch,
	duplicateKeysReady,
	normalizeUrl,
	planSessionDedup,
} from "../src/utils/duplicates";
import { EXPORT_FORMATS, formatSession, formatTabs } from "../src/utils/export";
import { expect, test } from "./fixtures";
import { readStoredSessions, seedSessions } from "./perf/harness";

/**
 * F3 `feat/url-cleanse`: the Find Duplicates key and opt-in clean-on-copy
 * use the ClearURLs/Brave/Firefox catalogs; stored URLs are never rewritten.
 *
 * The unit tests below share this worker's module state, and run in order:
 * the first one checks the behaviour before the lazy catalogs load.
 */

const TABS: TabItem[] = [
	{
		id: "1",
		url: "https://shop.example/item?utm_source=news&sku=42&fbclid=abc",
		title: "Item [new]",
	},
	{
		id: "2",
		url: "https://www.youtube.com/watch?v=lcps6wyMj8E&t=42s&utm_medium=social",
		title: 'Video, "quoted"',
	},
	{ id: "3", url: "https://example.com/plain", title: "" },
];

// formatTabs(TABS, format, "Research <1>") before this branch, byte for byte
const BEFORE: Record<Exclude<ExportFormat, "json">, string> = {
	"markdown-list":
		'### Research <1>\n\n- [Item \\[new\\]](https://shop.example/item?utm_source=news&sku=42&fbclid=abc)\n- [Video, "quoted"](https://www.youtube.com/watch?v=lcps6wyMj8E&t=42s&utm_medium=social)\n- [https://example.com/plain](https://example.com/plain)',
	"markdown-table":
		'### Research <1>\n\n| Title | URL |\n| :--- | :--- |\n| Item \\[new\\] | https://shop.example/item?utm_source=news&sku=42&fbclid=abc |\n| Video, "quoted" | https://www.youtube.com/watch?v=lcps6wyMj8E&t=42s&utm_medium=social |\n| Untitled | https://example.com/plain |',
	"text-list":
		'Research <1>\n============\nItem [new] - https://shop.example/item?utm_source=news&sku=42&fbclid=abc\nVideo, "quoted" - https://www.youtube.com/watch?v=lcps6wyMj8E&t=42s&utm_medium=social\nUntitled - https://example.com/plain',
	"text-table":
		'Title           | URL\n----------------+----------------------------------------\nItem [new]      | https://shop.example/item?utm_source=news&sku=42&fbclid=abc\nVideo, "quoted" | https://www.youtube.com/watch?v=lcps6wyMj8E&t=42s&utm_medium=social\nUntitled        | https://example.com/plain',
	"html-list":
		'<h3>Research &lt;1&gt;</h3>\n<ul>\n  <li><a href="https://shop.example/item?utm_source=news&amp;sku=42&amp;fbclid=abc">Item [new]</a></li>\n  <li><a href="https://www.youtube.com/watch?v=lcps6wyMj8E&amp;t=42s&amp;utm_medium=social">Video, &quot;quoted&quot;</a></li>\n  <li><a href="https://example.com/plain">https://example.com/plain</a></li>\n</ul>',
	"html-table":
		'<h3>Research &lt;1&gt;</h3>\n<table border="1">\n  <thead><tr><th>Title</th><th>URL</th></tr></thead>\n  <tbody>\n  <tr><td><a href="https://shop.example/item?utm_source=news&amp;sku=42&amp;fbclid=abc">Item [new]</a></td><td>https://shop.example/item?utm_source=news&amp;sku=42&amp;fbclid=abc</td></tr>\n  <tr><td><a href="https://www.youtube.com/watch?v=lcps6wyMj8E&amp;t=42s&amp;utm_medium=social">Video, &quot;quoted&quot;</a></td><td>https://www.youtube.com/watch?v=lcps6wyMj8E&amp;t=42s&amp;utm_medium=social</td></tr>\n  <tr><td><a href="https://example.com/plain">Untitled</a></td><td>https://example.com/plain</td></tr>\n  </tbody>\n</table>',
	csv: '"Title","URL"\n"Item [new]","https://shop.example/item?utm_source=news&sku=42&fbclid=abc"\n"Video, ""quoted""","https://www.youtube.com/watch?v=lcps6wyMj8E&t=42s&utm_medium=social"\n"Untitled","https://example.com/plain"',
};

const CLEAN_ITEM = "https://shop.example/item?sku=42";
const CLEAN_VIDEO = "https://www.youtube.com/watch?v=lcps6wyMj8E&t=42s";

/** Gives these URLs their catalog keys (normalizeUrl queues, then keys them) */
async function warmKeys(urls: string[]): Promise<void> {
	for (const url of urls) normalizeUrl(url);
	await duplicateKeysReady();
}

function session(id: string, urls: string[], createdAt = 1): Session {
	return {
		id,
		title: `Session ${id}`,
		createdAt,
		updatedAt: createdAt,
		tags: [],
		tabs: urls.map((url, i) => ({ id: `${id}-${i}`, url, title: `T${i}` })),
	};
}

test.describe("url cleanse (unit)", () => {
	test("before the catalogs load, cleaning falls back to the common click IDs, synchronously", async () => {
		// A module instance of its own (the query makes it a new module): other
		// spec files in this worker may have loaded the shared one's catalogs
		const specifier = "../src/utils/cleanPref.ts?before-load";
		const fresh: typeof import("../src/utils/cleanPref") = await import(
			specifier
		);
		expect(fresh.isUrlCleanerLoaded()).toBe(false);
		// `mc_eid` is stripped only by the catalogs
		const url = "https://news.example/a?mc_eid=7&utm_source=x&id=1";
		const cleaned = computed(() => {
			fresh.urlCleanerEpoch();
			return fresh.cleanUrl(url);
		});
		expect(cleaned.value).toBe("https://news.example/a?mc_eid=7&id=1");

		// The first use asked for the catalogs; a computed reading the epoch
		// re-runs once they land
		await expect.poll(() => fresh.isUrlCleanerLoaded()).toBe(true);
		expect(cleaned.value).toBe("https://news.example/a?id=1");
	});

	test("duplicate keys switch from the built-in strip to the catalogs, off the caller's task", async () => {
		// URLs no other test keys, so neither has a catalog key yet
		// (`mc_eid` is stripped only by the catalogs)
		const tracked = "https://news.example/keys?mc_eid=7&utm_source=x&id=1";
		const plain = "https://news.example/keys?id=1";
		const sessions = [session("k1", [tracked]), session("k2", [plain])];
		const groups = computed(() => computeDuplicateGroups([], sessions).length);
		const epoch = duplicateKeyEpoch();

		// Synchronous: the built-in strip's key, and the URL is queued
		expect(normalizeUrl(tracked)).toBe(
			"https://news.example/keys?mc_eid=7&id=1",
		);
		expect(groups.value).toBe(0);

		// Keyed in later tasks; the epoch bump re-runs computeds reading keys
		await duplicateKeysReady();
		expect(isUrlCleanerLoaded()).toBe(true);
		expect(duplicateKeyEpoch()).toBeGreaterThan(epoch);
		expect(normalizeUrl(tracked)).toBe(plain);
		expect(groups.value).toBe(1);
	});

	test("the fallback strip keeps every other byte of the URL", () => {
		expect(
			stripCommonTracking(
				"https://example.com/a?b=c%20d&UTM_Source=x&q=a+b&gclid=1#frag",
			),
		).toBe("https://example.com/a?b=c%20d&q=a+b#frag");
		expect(stripCommonTracking("https://example.com/a?utm_source=x")).toBe(
			"https://example.com/a",
		);
		expect(stripCommonTracking("https://example.com/a?fbclid=1#top")).toBe(
			"https://example.com/a#top",
		);
		// A query inside the hash route is the page's, not tracking
		const hashRoute = "https://example.com/#/r?utm_source=x";
		expect(stripCommonTracking(hashRoute)).toBe(hashRoute);
		const plain = "https://example.com/a?id=1&ref=x";
		expect(stripCommonTracking(plain)).toBe(plain);
	});

	test("cleanUrl strips tracking, unwraps redirects and leaves other schemes", async () => {
		await loadUrlCleaner();
		expect(cleanUrl(TABS[0].url)).toBe(CLEAN_ITEM);
		expect(cleanUrl(TABS[1].url)).toBe(CLEAN_VIDEO);
		expect(
			cleanUrl(
				"https://www.google.com/url?q=https%3A%2F%2Fexample.com%2Fx%3Futm_source%3Dy%26id%3D3&sa=D",
			),
		).toBe("https://example.com/x?id=3");
		expect(cleanUrl("chrome://extensions/?utm_source=x")).toBe(
			"chrome://extensions/?utm_source=x",
		);
		expect(cleanUrl("https://example.com/plain")).toBe(
			"https://example.com/plain",
		);
	});

	test("URLs that differ only in tracking params share a duplicate key; t=42s survives", async () => {
		const base = "https://www.youtube.com/watch?v=lcps6wyMj8E&t=42s";
		await warmKeys([
			base,
			`${base}&utm_source=a`,
			`${base}&fbclid=b&si=c`,
			`${base}&utm_medium=x#comments`,
		]);
		const key = normalizeUrl(base);
		expect(key).toBe(base);
		expect(normalizeUrl(`${base}&utm_source=a`)).toBe(key);
		expect(normalizeUrl(`${base}&fbclid=b&si=c`)).toBe(key);
		expect(normalizeUrl(`${base}&utm_medium=x#comments`)).toBe(key);
		// Real params still tell URLs apart
		expect(
			normalizeUrl("https://www.youtube.com/watch?v=lcps6wyMj8E&t=10s"),
		).not.toBe(key);
		expect(normalizeUrl("https://shop.example/item?sku=43")).not.toBe(
			normalizeUrl(TABS[0].url),
		);
	});

	test("groups and dedup plans act on the original URLs", async () => {
		const raw = "https://shop.example/item?sku=42&utm_campaign=spring";
		const s1 = session("a", [TABS[0].url, raw, "https://example.com/other"]);
		const s2 = session("b", [CLEAN_ITEM]);
		await warmKeys([...s1.tabs, ...s2.tabs].map((t) => t.url));

		const groups = computeDuplicateGroups([], [s1, s2]);
		expect(groups).toHaveLength(1);
		expect(groups[0].normalizedUrl).toBe(CLEAN_ITEM);
		expect(groups[0].displayUrl).toBe(TABS[0].url);
		expect(groups[0].occurrences.map((o) => o.url)).toEqual([
			TABS[0].url,
			raw,
			CLEAN_ITEM,
		]);

		const { patches, removedCount } = planSessionDedup([s1, s2]);
		expect(removedCount).toBe(1);
		expect(patches.get("a")?.tabs.map((t) => t.url)).toEqual([
			TABS[0].url,
			"https://example.com/other",
		]);
		// The sessions themselves are untouched
		expect(s1.tabs.map((t) => t.url)).toEqual([
			TABS[0].url,
			raw,
			"https://example.com/other",
		]);
	});

	test("dedup without tracking params counts as before", () => {
		const s1 = session("a", [
			"https://example.com/x?q=1",
			"https://Example.com/x?q=1#f",
			"https://example.com/x?q=2",
			"https://example.com/y/",
			"https://example.com/y",
		]);
		const groups = computeDuplicateGroups([], [s1]);
		expect(groups.map((g) => g.normalizedUrl).sort()).toEqual([
			"https://example.com/x?q=1",
			"https://example.com/y",
		]);
		expect(planSessionDedup([s1]).removedCount).toBe(2);
	});

	test("the badge count matches the groups without building them", () => {
		const s1 = session("a", [
			"https://example.com/x?q=1",
			"https://Example.com/x?q=1#f",
			"https://example.com/x?q=1",
			"https://example.com/y/",
			"https://example.com/z",
		]);
		const s2 = session("b", ["https://example.com/y", "https://example.com/w"]);
		const open = [
			{ url: "https://example.com/z", id: 1, windowId: 1 },
			{ url: "https://example.com/w", id: 2, windowId: 1 },
			{ url: "https://example.com/only-open", id: 3, windowId: 1 },
			{ id: 4, windowId: 1 },
		];
		const groups = computeDuplicateGroups(open, [s1, s2]);
		expect(groups).toHaveLength(4);
		expect(countDuplicateGroups(open, [s1, s2])).toBe(groups.length);
		expect(countDuplicateGroups([], [])).toBe(0);
	});

	test("copy with the setting off is byte-identical to before", async () => {
		await loadUrlCleaner();
		expect(getCleanOnCopy()).toBe(false);
		for (const [format, before] of Object.entries(BEFORE)) {
			const f = format as ExportFormat;
			expect(formatTabs(TABS, f, "Research <1>")).toBe(before);
			expect(formatTabs(TABS, f, "Research <1>", { clean: false })).toBe(
				before,
			);
		}
		const json = JSON.parse(formatTabs(TABS, "json", "Research <1>"));
		expect(json.tabs.map((t: TabItem) => t.url)).toEqual(
			TABS.map((t) => t.url),
		);
	});

	test("copy with clean on strips tracking from Markdown, CSV and JSON", async () => {
		await loadUrlCleaner();
		const clean = { clean: true };
		const md = formatTabs(TABS, "markdown-list", "Research <1>", clean);
		expect(md).toBe(
			BEFORE["markdown-list"]
				.replace(TABS[0].url, CLEAN_ITEM)
				.replace(TABS[1].url, CLEAN_VIDEO),
		);
		const csv = formatTabs(TABS, "csv", undefined, clean);
		expect(csv).toBe(
			BEFORE.csv
				.replace(TABS[0].url, CLEAN_ITEM)
				.replace(TABS[1].url, CLEAN_VIDEO),
		);
		const json = JSON.parse(formatTabs(TABS, "json", "Research", clean));
		expect(json.tabs).toEqual([
			{ title: "Item [new]", url: CLEAN_ITEM },
			{ title: 'Video, "quoted"', url: CLEAN_VIDEO },
			{ title: "", url: "https://example.com/plain" },
		]);
		for (const f of EXPORT_FORMATS) {
			const out = formatTabs(TABS, f.id, "Research", clean);
			expect(out).not.toContain("utm_");
			expect(out).not.toContain("fbclid");
		}
		// The tabs passed in keep their URLs
		expect(TABS[0].url).toContain("utm_source");

		const s = session("c", [TABS[0].url]);
		expect(formatSession(s, "markdown-list", clean)).toContain(
			`(${CLEAN_ITEM})`,
		);
		expect(formatSession(s, "markdown-list")).toContain(`(${TABS[0].url})`);
	});
});

const timelineUrl = (id: string) =>
	`chrome-extension://${id}/src/timeline/index.html`;

async function setCleanOnCopy(page: Page, value: boolean) {
	await page.evaluate(async (value) => {
		const { tabist_settings } =
			await chrome.storage.local.get("tabist_settings");
		await chrome.storage.local.set({
			tabist_settings: {
				...(tabist_settings as object | undefined),
				cleanUrlsOnCopy: value,
			},
		});
	}, value);
}

async function copyAsMarkdownList(page: Page): Promise<string> {
	const card = page.locator(".session-card").first();
	await card.locator(".session-sticky-header").hover();
	await card.locator(".btn-icon", { hasText: "Copy as" }).click();
	await page.locator(".dropdown-item", { hasText: "Markdown List" }).click();
	await expect(card.locator(".export-toast")).toContainText("Copied");
	return page.evaluate(() => navigator.clipboard.readText());
}

test.describe("url cleanse (extension)", () => {
	test("Options toggles Clean URLs when copying (off by default)", async ({
		context,
		extensionId,
	}) => {
		const page = await context.newPage();
		await page.goto(`chrome-extension://${extensionId}/src/options/index.html`);
		await page.getByText("Backup & Portability").click();

		const toggle = page.locator(".clean-urls-on-copy");
		await expect(toggle).not.toBeChecked();
		await toggle.check();
		const stored = () =>
			page.evaluate(async () => {
				const { tabist_settings } =
					await chrome.storage.local.get("tabist_settings");
				return (tabist_settings as { cleanUrlsOnCopy?: boolean })
					?.cleanUrlsOnCopy;
			});
		await expect.poll(stored).toBe(true);
		await toggle.uncheck();
		await expect.poll(stored).toBe(false);
	});

	test("Copy as cleans URLs only while the setting is on; stored URLs stay", async ({
		context,
		extensionId,
	}) => {
		const page = await context.newPage();
		await page.goto(timelineUrl(extensionId));
		const seeded = session("copy", [TABS[0].url, TABS[1].url], Date.now());
		await seedSessions(page, [seeded]);
		await page.reload();
		await expect(page.locator(".session-card .tab-item")).toHaveCount(2);

		const raw = await copyAsMarkdownList(page);
		expect(raw).toContain(`(${TABS[0].url})`);
		expect(raw).toContain(`(${TABS[1].url})`);

		// An open page follows the setting through storage.onChanged
		await setCleanOnCopy(page, true);
		await expect
			.poll(() => copyAsMarkdownList(page))
			.toContain(`(${CLEAN_ITEM})`);
		const cleaned = await copyAsMarkdownList(page);
		expect(cleaned).toContain(`(${CLEAN_VIDEO})`);
		expect(cleaned).not.toContain("utm_");
		expect(cleaned).not.toContain("fbclid");

		// A page opened with the setting on cleans its first copy
		await page.reload();
		await expect(page.locator(".session-card .tab-item")).toHaveCount(2);
		const first = await copyAsMarkdownList(page);
		expect(first).toContain(`(${CLEAN_ITEM})`);
		expect(first).toContain(`(${CLEAN_VIDEO})`);

		const stored = await readStoredSessions(page);
		expect(stored[0].tabs.map((t) => t.url)).toEqual([
			TABS[0].url,
			TABS[1].url,
		]);
	});

	test("Find Duplicates groups URLs that differ only in tracking params", async ({
		context,
		extensionId,
	}) => {
		const page = await context.newPage();
		await page.goto(timelineUrl(extensionId));
		const now = Date.now();
		const variant = "https://shop.example/item?sku=42&utm_campaign=spring";
		await seedSessions(page, [
			session("d1", [TABS[0].url], now),
			session("d2", [variant], now - 1000),
		]);
		await page.reload();
		await expect(page.locator(".session-card")).toHaveCount(2);

		await page.locator(".btn-find-duplicates").click();
		const group = page.locator(".dup-group");
		await expect(group).toHaveCount(1);
		await expect(group.locator(".dup-occ")).toHaveCount(2);

		const stored = await readStoredSessions(page);
		expect(stored.flatMap((s) => s.tabs.map((t) => t.url)).sort()).toEqual(
			[TABS[0].url, variant].sort(),
		);
	});

	test("the dedup badge recounts with catalog keys and agrees with Find Duplicates", async ({
		context,
		extensionId,
	}) => {
		const page = await context.newPage();
		await page.goto(timelineUrl(extensionId));
		const now = Date.now();
		// Only the catalogs strip `mc_eid` and YouTube's `si`: the badge's first
		// count (built-in strip) sees no duplicates here
		await seedSessions(page, [
			session(
				"b1",
				[
					"https://news.example/story?id=1&mc_eid=7",
					"https://www.youtube.com/watch?v=lcps6wyMj8E&si=share",
				],
				now,
			),
			session(
				"b2",
				[
					"https://news.example/story?id=1",
					"https://www.youtube.com/watch?v=lcps6wyMj8E",
				],
				now - 1000,
			),
		]);
		await page.reload();
		await expect(page.locator(".session-card")).toHaveCount(2);

		await expect(page.locator(".dedup-btn-badge")).toHaveText("2");
		await page.locator(".btn-find-duplicates").click();
		await expect(page.locator(".dup-group")).toHaveCount(2);
	});
});
