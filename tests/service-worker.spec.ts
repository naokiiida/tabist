import { expect, test } from "@playwright/test";
import type { Session } from "../src/types/session";
import { type ChromeStub, installChrome } from "./chrome-stub";

/**
 * The service worker's sleep and restore routines, run in Node against
 * tests/chrome-stub.ts: they depend on windows a test profile can't open
 * (incognito) or on the machine's clock.
 */

let stub: ChromeStub;
let sw: typeof import("../src/background/service-worker");

test.beforeAll(async () => {
	stub = installChrome();
	sw = await import("../src/background/service-worker");
});

test.afterAll(() => stub.restore());

test.beforeEach(() => {
	for (const area of [stub.local, stub.session]) {
		for (const key of Object.keys(area)) delete area[key];
	}
	stub.windows = [];
	stub.closed.length = 0;
	stub.updated.length = 0;
	stub.grouped.length = 0;
});

function openWindow(
	id: number,
	urls: string[],
	extra: Partial<chrome.windows.Window> = {},
): chrome.windows.Window {
	return {
		id,
		type: "normal",
		focused: false,
		alwaysOnTop: false,
		incognito: false,
		tabs: urls.map((url, i) => ({
			id: id * 10 + i,
			url,
			title: url,
			pinned: false,
			windowId: id,
		})),
		...extra,
	} as chrome.windows.Window;
}

const storedSessions = () =>
	Object.entries(stub.local)
		.filter(([key]) => key.startsWith("tabist:s:"))
		.map(([, session]) => session as Session);

test("sleeping every window leaves incognito ones alone", async () => {
	stub.windows = [
		openWindow(1, ["https://a.test/"]),
		openWindow(2, ["https://private.test/"], { incognito: true }),
	];

	const saved = await sw.performSleepAll(true);

	expect(saved.map((s) => s.tabs.map((t) => t.url))).toEqual([
		["https://a.test/"],
	]);
	expect(JSON.stringify(stub.local)).not.toContain("private.test");
	expect(storedSessions()).toHaveLength(1);
	// Nor are its tabs closed
	expect(stub.closed).not.toContain(20);
});

for (const newWindow of [true, false]) {
	test(`restoring ${newWindow ? "in a new window" : "in this window"} pins the pinned tabs and groups the rest`, async () => {
		const session: Session = {
			id: "s1",
			title: "Saved",
			createdAt: 1,
			updatedAt: 1,
			tags: [],
			groups: [{ id: 7, title: "Docs", color: "blue" }],
			tabs: [
				{ id: "p1", url: "https://p1.test/", title: "P1", pinned: true },
				{ id: "p2", url: "https://p2.test/", title: "P2", pinned: true },
				{ id: "g", url: "https://g.test/", title: "G", groupId: 7 },
				{ id: "n", url: "https://n.test/", title: "N", pinned: false },
			],
		};
		stub.local["tabist:s:s1"] = session;
		stub.local["tabist:index"] = ["s1"];
		stub.local["tabist:schema"] = { version: 3, migratedAt: 1, legacy: null };

		expect(await sw.restoreSessionTabs("s1", newWindow)).toBe(true);

		// Tab ids count up in the order the tabs were created
		const [first, second] = stub.updated;
		expect(stub.updated.map((u) => u.props)).toEqual([
			{ pinned: true },
			{ pinned: true },
		]);
		expect(second.id).toBe(first.id + 1);
		expect(stub.grouped).toEqual([[first.id + 2]]);
	});
}

test("sleep titles carry the local date, not the UTC one", async () => {
	const { now } = Date;
	const zone = process.env.TZ;
	// 03:00 on Nov 4 in Tokyo is still Nov 3 in UTC
	process.env.TZ = "Asia/Tokyo";
	Date.now = () => Date.UTC(2026, 10, 3, 18, 0);
	try {
		stub.windows = [openWindow(1, ["https://a.test/"])];
		const [nightly] = await sw.performSleepAll(true);
		expect(nightly.title).toContain("2026-11-04");
		const slept = await sw.sleepWindowSession(1);
		expect(slept?.title).toContain("2026-11-04");
	} finally {
		Date.now = now;
		if (zone === undefined) delete process.env.TZ;
		else process.env.TZ = zone;
	}
});
