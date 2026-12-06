import type {
	BrowserContext,
	CDPSession,
	Locator,
	Page,
} from "@playwright/test";
import type { Session, TabItem } from "../src/types/session";
import { expect, test } from "./fixtures";
import { seedSessions } from "./perf/harness";

/**
 * A row's click must reach the row however the input lines up with the
 * page's rendering. A card on screen used to switch from
 * `content-visibility: visible` back to `auto` when the pointer left its
 * header (or its last rows) for another of its rows. Chromium skips a newly
 * `auto` element's contents until its next rendering update finds it on
 * screen, so a press dispatched before that update (input queued behind a
 * long task is dispatched first) hit `section.session-card` instead of the
 * row, and the click opened nothing (perf bench J5 at 4x CPU).
 */

const TEST_ORIGIN = "https://tabist.test";

function tab(id: string): TabItem {
	return { id, url: `${TEST_ORIGIN}/${id}`, title: `Tab ${id}` };
}

function session(id: string, tabIds: string[], ageMs: number): Session {
	const createdAt = Date.now() - ageMs;
	return {
		id,
		title: `Session ${id}`,
		createdAt,
		updatedAt: createdAt,
		tags: [],
		tabs: tabIds.map(tab),
	};
}

async function openTimeline(
	context: BrowserContext,
	extensionId: string,
	sessions: Session[],
): Promise<Page> {
	const page = await context.newPage();
	await page.setViewportSize({ width: 1280, height: 900 });
	await page.goto(`chrome-extension://${extensionId}/src/timeline/index.html`);
	await seedSessions(page, sessions);
	await page.reload();
	await expect(page.locator(".session-card")).toHaveCount(sessions.length);
	return page;
}

async function center(locator: Locator) {
	const box = await locator.boundingBox();
	if (!box) throw new Error("not laid out");
	return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/** Resolves once the page has rendered two more frames */
const twoFrames = (page: Page) =>
	page.evaluate(
		() =>
			new Promise((resolve) =>
				requestAnimationFrame(() => requestAnimationFrame(resolve)),
			),
	);

/**
 * Moves to `to` and clicks there while the page is busy, so the move, the
 * press and the release are dispatched back to back with no rendering
 * update between them, as when a click lands during a long task.
 */
async function clickWhileBusy(
	page: Page,
	cdp: CDPSession,
	to: { x: number; y: number },
) {
	await page.evaluate(() => {
		setTimeout(() => {
			const end = performance.now() + 400;
			while (performance.now() < end) {
				// Input arriving now waits for this task
			}
		});
	});
	const button = { button: "left", clickCount: 1 } as const;
	await Promise.all([
		cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", ...to }),
		cdp.send("Input.dispatchMouseEvent", {
			type: "mousePressed",
			...to,
			...button,
		}),
		cdp.send("Input.dispatchMouseEvent", {
			type: "mouseReleased",
			...to,
			...button,
		}),
	]);
}

test.describe("Row click", () => {
	// The header and the last rows are where hover used to lift the card;
	// a middle row never did (the control)
	const restOn = {
		header: ".session-sticky-header",
		"last row": ".tab-item[data-tab-id='e']",
		"middle row": ".tab-item[data-tab-id='c']",
	};
	for (const [from, restSelector] of Object.entries(restOn)) {
		test(`a click moving from a card's ${from} to another row opens it, even on a busy page`, async ({
			context,
			extensionId,
		}) => {
			const page = await openTimeline(context, extensionId, [
				session("s1", ["a", "b", "c", "d", "e"], 60_000),
				session("s2", ["f", "g"], 120_000),
			]);
			const cdp = await context.newCDPSession(page);
			const card = page.locator(".session-card[data-session-id='s1']");
			const row = card.locator(".tab-item[data-tab-id='b']");
			await expect(row).toBeVisible();

			const rest = await center(card.locator(restSelector));
			await page.mouse.move(rest.x, rest.y);
			await twoFrames(page);

			await clickWhileBusy(page, cdp, await center(row.locator(".tab-title")));

			await expect(row).toHaveClass(/is-opened/);
			await expect(row.locator(".opened-indicator")).toBeVisible();
			// The link's own navigation was prevented
			expect(page.url()).toContain("/src/timeline/index.html");
		});
	}
});
