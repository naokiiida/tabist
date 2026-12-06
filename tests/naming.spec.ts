import { test as unitTest } from "@playwright/test";
import {
	DEFAULT_SETTINGS,
	type Session,
	type Settings,
} from "../src/types/session";
import { syncSessionToKarakeep } from "../src/utils/karakeep";
import {
	deriveSessionTitle,
	deriveWindowName,
	type NamingTab,
	timeOfDayLabel,
} from "../src/utils/naming";
import { groupSessions } from "../src/utils/sessions";
import { expect, test } from "./fixtures";
import { readStoredSessions } from "./perf/harness";

const HOUR = 3600_000;
const DAY = 24 * HOUR;
// Local 2026-09-04 09:00, a Friday
const NOW = new Date(2026, 8, 4, 9, 0);
const today = new Date(2026, 8, 4).getTime();

const tab = (url: string, title = url, extra: Partial<NamingTab> = {}) => ({
	url,
	title,
	...extra,
});

unitTest.describe("deriveSessionTitle", () => {
	const at = new Date(2026, 8, 4, 9, 30).getTime();

	unitTest("a titled tab group holding at least half the tabs wins", () => {
		const tabs = [
			tab("https://a.test/1", "A1", { groupId: 7 }),
			tab("https://a.test/2", "A2", { groupId: 7 }),
			tab("https://b.test/", "B"),
			tab("https://c.test/", "C"),
		];
		expect(
			deriveSessionTitle(tabs, at, { groups: [{ id: 7, title: "Trip" }] }),
		).toBe("Trip");
		// The tab's stored group title stands in for a missing group list
		const stored = tabs.map((t) =>
			t.groupId === 7 ? { ...t, groupTitle: " Trip " } : t,
		);
		expect(deriveSessionTitle(stored, at)).toBe("Trip");
	});

	unitTest("a group under half the tabs, or untitled, does not", () => {
		const tabs = [
			tab("https://a.test/1", "A1", { groupId: 7 }),
			tab("https://b.test/", "B"),
			tab("https://c.test/", "C"),
		];
		expect(
			deriveSessionTitle(tabs, at, { groups: [{ id: 7, title: "Trip" }] }),
		).toBe("a.test, b.test +1");
		const grouped = tabs.map((t) => ({ ...t, groupId: 7 }));
		expect(
			deriveSessionTitle(grouped, at, { groups: [{ id: 7, title: "  " }] }),
		).toBe("a.test, b.test +1");
		// -1 is chrome.tabGroups.TAB_GROUP_ID_NONE
		const ungrouped = tabs.map((t) => ({ ...t, groupId: -1 }));
		expect(deriveSessionTitle(ungrouped, at)).toBe("a.test, b.test +1");
	});

	unitTest("one tab is named after its title", () => {
		expect(
			deriveSessionTitle([tab("https://x.test/", " Release notes ")], at),
		).toBe("Release notes");
		// An empty title falls through to the host
		expect(deriveSessionTitle([tab("https://www.x.test/", "")], at)).toBe(
			"x.test",
		);
	});

	unitTest("lists the two most common hosts, then +N more hosts", () => {
		const tabs = [
			tab("https://docs.google.com/a"),
			tab("https://github.com/a"),
			tab("https://www.github.com/b"),
			tab("https://news.test/"),
			tab("https://docs.google.com/b"),
			tab("https://github.com/c"),
			tab("https://blog.test/"),
			tab("https://shop.test/"),
		];
		expect(deriveSessionTitle(tabs, at)).toBe("github.com, docs.google.com +3");
		expect(
			deriveSessionTitle([tab("https://a.test/"), tab("https://b.test/")], at),
		).toBe("a.test, b.test");
		expect(
			deriveSessionTitle(
				[tab("https://a.test/1"), tab("https://a.test/2"), tab("about:blank")],
				at,
			),
		).toBe("a.test");
	});

	unitTest("browser and extension pages contribute no host", () => {
		const suspended =
			"chrome-extension://klbibkeccnjlkjkiokjodocebajanakg/suspended.html#uri=https://a.test/";
		expect(
			deriveSessionTitle(
				[
					tab("chrome://newtab/", "New Tab"),
					tab("https://github.com/a"),
					tab("chrome://newtab/", "New Tab"),
				],
				at,
			),
		).toBe("github.com");
		expect(
			deriveSessionTitle(
				[
					tab(suspended, "A"),
					tab(suspended, "B"),
					tab("https://news.ycombinator.com/"),
				],
				at,
			),
		).toBe("news.ycombinator.com");
		// Only internal pages: no host, so the time of day names it
		expect(
			deriveSessionTitle(
				[
					tab("chrome://extensions/", "Extensions"),
					tab("edge://settings/", "Settings"),
					tab(suspended, "A"),
				],
				at,
			),
		).toBe("Morning");
	});

	unitTest("falls back to the time of day when no tab has a host", () => {
		const tabs = [tab("about:blank"), tab("data:text/html,x")];
		const local = (h: number) => new Date(2026, 8, 4, h, 15).getTime();
		expect(deriveSessionTitle(tabs, local(9))).toBe("Morning");
		expect(deriveSessionTitle(tabs, local(13))).toBe("Afternoon");
		expect(deriveSessionTitle(tabs, local(19))).toBe("Evening");
		expect(deriveSessionTitle(tabs, local(23))).toBe("Night");
		expect(deriveSessionTitle([], local(3))).toBe("Night");
		expect(timeOfDayLabel(local(5))).toBe("Morning");
		expect(timeOfDayLabel(local(4))).toBe("Night");
	});

	unitTest("deriveWindowName names a live window the same way", () => {
		const live = [
			{ url: "https://a.test/", title: "A", groupId: 3 },
			{ url: "https://b.test/", title: "B", groupId: 3 },
			{ url: "https://c.test/", title: "C", groupId: -1 },
		];
		expect(deriveWindowName(live, { groups: [{ id: 3, title: "Work" }] })).toBe(
			"Work",
		);
		expect(deriveWindowName([], {}, new Date(2026, 8, 4, 20).getTime())).toBe(
			"Evening",
		);
	});
});

function session(id: string, createdAt: number, extra: Partial<Session> = {}) {
	return {
		id,
		title: `Session ${id}`,
		createdAt,
		updatedAt: createdAt,
		tags: [],
		tabs: [{ id: `${id}-1`, url: `https://example.com/${id}`, title: "Ex" }],
		...extra,
	} satisfies Session;
}

unitTest.describe("timeline group labels", () => {
	unitTest("days 2–6 ago are labelled by weekday, newest first", () => {
		const groups = groupSessions(
			[
				session("d6", today - 6 * DAY + 10 * HOUR),
				session("d2", today - 2 * DAY + 23 * HOUR),
				session("d2b", today - 2 * DAY + 1 * HOUR),
				session("d4", today - 4 * DAY + 12 * HOUR),
				session("d7", today - 7 * DAY + 12 * HOUR),
				session("yest", today - 1 * HOUR),
			],
			NOW,
		);
		expect(
			groups.map((g) => [g.label, g.kind, g.sessions.map((s) => s.id)]),
		).toEqual([
			["Yesterday", "yesterday", ["yest"]],
			["Wednesday", "week", ["d2", "d2b"]],
			["Monday", "week", ["d4"]],
			["Saturday", "week", ["d6"]],
			// 7 days ago shares today's weekday: it stays "This Week"
			["This Week", "week", ["d7"]],
		]);
		const wednesday = groups[1];
		expect(wednesday.id).toBe("group-day-2026-09-02");
		expect(wednesday.timestamp).toBe(new Date(2026, 8, 2).getTime());
		expect(wednesday.tabCount).toBe(2);
		expect(new Set(groups.map((g) => g.id)).size).toBe(groups.length);
	});

	unitTest(
		"the pinned group is labelled without an emoji and found by kind",
		() => {
			const groups = groupSessions(
				[
					session("pin", today - 3 * DAY, { pinned: true }),
					session("d3", today - 3 * DAY),
				],
				NOW,
			);
			const pinned = groups.find((g) => g.kind === "pinned");
			expect(pinned?.label).toBe("Pinned");
			expect(pinned?.sessions.map((s) => s.id)).toEqual(["pin"]);
			expect(groups.map((g) => g.label)).toEqual(["Pinned", "Tuesday"]);
		},
	);

	unitTest("day boundaries follow the calendar across a DST change", () => {
		const originalTz = process.env.TZ;
		// 2026-11-01 is the 25-hour fall-back day in New York
		process.env.TZ = "America/New_York";
		try {
			const at = (d: number, h: number, m = 0) =>
				new Date(2026, 9, d, h, m).getTime(); // October; day 32 = Nov 1
			const groups = groupSessions(
				[
					session("y-early", at(32, 0, 30)),
					session("y-noon", at(32, 12)),
					session("d2", at(31, 12)),
					session("d6", at(27, 0, 30)),
					session("d7", at(26, 0, 30)),
					session("old", at(25, 23, 30)),
				],
				new Date(2026, 10, 2, 9, 0),
			);
			expect(groups.map((g) => [g.label, g.sessions.map((s) => s.id)])).toEqual(
				[
					["Yesterday", ["y-early", "y-noon"]],
					["Saturday", ["d2"]],
					["Tuesday", ["d6"]],
					["This Week", ["d7"]],
					["October 2026", ["old"]],
				],
			);
		} finally {
			if (originalTz === undefined) delete process.env.TZ;
			else process.env.TZ = originalTz;
		}
	});
});

unitTest.describe("Karakeep reads the derived title", () => {
	const originalFetch = globalThis.fetch;
	unitTest.afterEach(() => {
		globalThis.fetch = originalFetch;
	});

	function mockKarakeep() {
		const requests: { url: string; method?: string; body?: unknown }[] = [];
		globalThis.fetch = (async (
			url: string | URL | Request,
			init?: RequestInit,
		) => {
			const u = url.toString();
			const body = init?.body ? JSON.parse(init.body as string) : undefined;
			requests.push({ url: u, method: init?.method, body });
			const json = (status: number, data: unknown) =>
				({ ok: true, status, json: async () => data }) as Response;
			if (u.endsWith("/api/v1/lists") && (init?.method ?? "GET") === "GET") {
				return json(200, [{ id: "root", name: "tabist", parentId: null }]);
			}
			if (u.endsWith("/api/v1/lists") && init?.method === "POST") {
				return json(201, { id: "sub", ...body });
			}
			if (u.endsWith("/api/v1/bookmarks") && init?.method === "POST") {
				return json(201, { id: "bm" });
			}
			return json(200, {});
		}) as typeof fetch;
		return requests;
	}

	const settings: Settings = {
		...DEFAULT_SETTINGS,
		karakeepEnabled: true,
		karakeepApiUrl: "https://karakeep.example.com",
		karakeepApiKey: "key",
		karakeepNestExplicitlyNamed: true,
		karakeepNestPinned: true,
	};
	const tabs = [
		{ id: "t1", url: "https://github.com/a", title: "A" },
		{ id: "t2", url: "https://docs.google.com/b", title: "B" },
	];
	// What saveWindowSession stores for a window the user did not name
	const newSession = (extra: Partial<Session> = {}): Session => ({
		id: "s-new",
		title: deriveSessionTitle(tabs, today),
		createdAt: today,
		updatedAt: today,
		tabs,
		tags: [],
		isExplicitlyNamed: false,
		...extra,
	});

	unitTest("a derived title is not treated as a user-given name", async () => {
		const requests = mockKarakeep();
		const result = await syncSessionToKarakeep(newSession(), settings);
		expect(result.success).toBe(true);
		expect(result.nestedListId).toBeUndefined();
		expect(
			requests.some((r) => r.url.endsWith("/lists") && r.method === "POST"),
		).toBe(false);
	});

	unitTest("a pinned new session nests under its derived title", async () => {
		const requests = mockKarakeep();
		const result = await syncSessionToKarakeep(
			newSession({ pinned: true }),
			settings,
		);
		expect(result.nestedListId).toBe("sub");
		const created = requests.find(
			(r) => r.url.endsWith("/lists") && r.method === "POST",
		);
		expect(created?.body).toMatchObject({
			name: "github.com, docs.google.com",
			parentId: "root",
		});
	});
});

test.describe("new sessions are saved with a derived title", () => {
	test("a window mostly in one tab group is named after it", async ({
		context,
		extensionId,
	}) => {
		for (const title of ["Alpha notes", "Beta notes"]) {
			const page = await context.newPage();
			await page.goto(`data:text/html,<title>${title}</title><h1>x</h1>`);
		}
		const timeline = await context.newPage();
		await timeline.goto(
			`chrome-extension://${extensionId}/src/timeline/index.html`,
		);
		await timeline.evaluate(async () => {
			const win = await chrome.windows.getCurrent({ populate: true });
			const ids = (win.tabs ?? [])
				.filter((t) => t.title?.endsWith(" notes"))
				.map((t) => t.id as number);
			const groupId: number = await chrome.tabs.group({
				tabIds: [ids[0], ...ids.slice(1)],
			});
			await chrome.tabGroups.update(groupId, { title: "Research sprint" });
		});

		await timeline.locator(".btn-save").click();
		const card = timeline.locator(".session-card").first();
		await expect(card.locator(".session-title")).toHaveText("Research sprint");

		const [stored] = await readStoredSessions(timeline);
		expect(stored.title).toBe("Research sprint");
		expect(stored.isExplicitlyNamed).toBe(false);
		expect(stored.title).not.toMatch(/^Window - /);
	});
});
