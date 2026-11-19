import type { Session } from "../src/types/session";
import { expect, test } from "./fixtures";
import { makeRealisticSessions } from "./perf/fixture";
import { readStoredSessions, seedSessions } from "./perf/harness";
import {
	failNextSet,
	holdSets,
	installStorageProbes,
	readStorageIO,
	releaseSets,
} from "./perf/storage-io";

function timelineUrl(extensionId: string) {
	return `chrome-extension://${extensionId}/src/timeline/index.html`;
}

test.describe("storage writes", () => {
	// Lost update (plan §1, §11.1): with a single key, a star toggle that
	// read before the service worker saved a window wrote the old array over
	// the new session. Holding the timeline's set until the SW has written
	// makes that interleaving happen every run; per-session keys keep both.
	test("save_window and a star toggle racing both persist", async ({
		context,
		extensionId,
	}) => {
		const data = makeRealisticSessions({ sessions: 10, tabs: 300 });
		// A tab the service worker will save (it skips extension pages)
		const web = await context.newPage();
		await web.goto("data:text/html,<title>Racing tab</title>");
		const timeline = await context.newPage();
		await installStorageProbes(timeline);
		await timeline.goto(timelineUrl(extensionId));
		await seedSessions(timeline, data);
		await timeline.reload();
		const row = timeline.locator(".session-card .tab-item").first();
		await row.waitFor();

		// 1. The timeline reads its session and its write is held back
		await holdSets(timeline);
		await row.hover();
		await row.locator(".btn-tab-star").click();
		await expect.poll(async () => (await readStorageIO(timeline)).held).toBe(1);

		// 2. Meanwhile the service worker saves the window and finishes
		const saved = await timeline.evaluate(
			() =>
				chrome.runtime.sendMessage({ action: "save_window" }) as Promise<{
					success: boolean;
					session?: Session;
				}>,
		);
		expect(saved.success).toBe(true);
		expect((await readStoredSessions(timeline)).map((s) => s.id)).toContain(
			saved.session?.id,
		);

		// 3. The timeline's write lands last
		await releaseSets(timeline);
		await expect
			.poll(async () => {
				const { sets } = await readStorageIO(timeline);
				return sets.length > 0 && sets.every((c) => c.end !== undefined);
			})
			.toBe(true);

		const stored = await readStoredSessions(timeline);
		const seeded = new Map(
			data.flatMap((s) => s.tabs).map((t) => [t.id, !!t.starred]),
		);
		const toggled = stored
			.flatMap((s) => s.tabs)
			.filter((t) => seeded.has(t.id) && seeded.get(t.id) !== !!t.starred);
		expect(toggled.length, "the star toggle persisted").toBe(1);
		expect(
			stored.map((s) => s.id),
			"the session saved by the service worker persisted",
		).toContain(saved.session?.id);
	});

	test("a failed write shows an error toast and reverts the change", async ({
		context,
		extensionId,
	}) => {
		const timeline = await context.newPage();
		await installStorageProbes(timeline);
		await timeline.goto(timelineUrl(extensionId));
		await seedSessions(
			timeline,
			makeRealisticSessions({ sessions: 10, tabs: 300 }),
		);
		await timeline.reload();
		const row = timeline.locator(".session-card .tab-item").first();
		await row.waitFor();
		const wasStarred = await row.evaluate((e) =>
			e.classList.contains("is-starred"),
		);

		await failNextSet(timeline);
		await row.hover();
		await row.locator(".btn-tab-star").click();

		const toast = timeline.locator(".global-toast.is-error");
		await expect(toast).toBeVisible();
		await expect(toast).toContainText("storage is full");
		await expect(toast).toHaveAttribute("role", "alert");
		// The optimistic star is rolled back to what storage holds
		await expect(row).toHaveClass(
			wasStarred ? /is-starred/ : /^(?!.*is-starred)/,
		);
	});
});
