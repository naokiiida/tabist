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
