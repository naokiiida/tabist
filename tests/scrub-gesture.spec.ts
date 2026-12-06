import type { Page } from "@playwright/test";
import type { Session } from "../src/types/session";
import { expect, test } from "./fixtures";
import { seedSessions } from "./perf/harness";

/**
 * The scrobbler's scrub gesture (useScrubGesture): a drag that is cut short
 * by a marker jump must stop following the pointer and give text selection
 * back, even though the button was never released.
 */

const DAY = 24 * 60 * 60 * 1000;

function session(id: string, createdAt: number, tabCount: number): Session {
	return {
		id,
		title: id,
		createdAt,
		windowId: 1,
		tabs: Array.from({ length: tabCount }, (_, i) => ({
			id: `${id}-tab-${i}`,
			title: `${id} tab ${i + 1}`,
			url: `https://example.com/${id}/${i + 1}`,
			favIconUrl: "",
			pinned: false,
		})),
		tags: [],
		pinned: false,
	} as unknown as Session;
}

/** Fires a pointer event; on the window when no selector is given. */
function pointer(
	page: Page,
	type: "pointerdown" | "pointermove",
	selector: string | null,
	railFraction: number,
) {
	return page.evaluate(
		({ type, selector, railFraction }) => {
			const rail = document.querySelector(".scrobbler-track");
			if (!rail) throw new Error("no scrobbler track");
			const rect = rail.getBoundingClientRect();
			const target = selector ? document.querySelector(selector) : window;
			if (!target) throw new Error(`no ${selector}`);
			target.dispatchEvent(
				new PointerEvent(type, {
					button: 0,
					buttons: 1,
					bubbles: true,
					cancelable: true,
					clientY: rect.top + rect.height * railFraction,
				}),
			);
		},
		{ type, selector, railFraction },
	);
}

/** scrollY once two frames have passed (any scroll the event caused is applied) */
function settledScrollY(page: Page) {
	return page.evaluate(
		() =>
			new Promise<number>((resolve) => {
				requestAnimationFrame(() =>
					requestAnimationFrame(() => resolve(window.scrollY)),
				);
			}),
	);
}

test("a marker jump ends an unfinished drag and its window listeners", async ({
	context,
	extensionId,
}) => {
	const page = await context.newPage();
	await page.goto(`chrome-extension://${extensionId}/src/timeline/index.html`);
	await expect(page.locator(".brand-name")).toHaveText("Tabist");

	// Anchored to local midnight, so the day groups are the same at any hour
	// (relative "2 hours ago" seeds fell into yesterday between 00:00 and 02:00)
	const startOfToday = new Date().setHours(0, 0, 0, 0);
	await seedSessions(page, [
		session("today-a", startOfToday + 2 * 60 * 1000, 8),
		session("today-b", startOfToday + 60 * 1000, 8),
		session("yesterday", startOfToday - DAY / 2, 8),
		session("older", startOfToday - 45 * DAY, 10),
	]);
	await page.reload();
	await expect(page.locator(".session-card")).toHaveCount(4);

	const scrobbler = page.locator(".timeline-scrobbler");
	await expect(scrobbler).toBeVisible();
	await expect(scrobbler.locator(".rail-marker")).toHaveCount(3);
	const bodyUserSelect = () =>
		page.evaluate(() => document.body.style.userSelect);

	// Press on the track: the drag starts and follows window pointermoves
	await pointer(page, "pointerdown", ".scrobbler-track", 0.5);
	await expect(scrobbler).toHaveClass(/is-dragging/);
	expect(await bodyUserSelect()).toBe("none");
	await pointer(page, "pointermove", null, 1);
	await expect.poll(() => settledScrollY(page)).toBeGreaterThan(100);

	// Jump to the first group with the button still down
	await pointer(page, "pointerdown", ".rail-marker", 0);
	await expect(scrobbler).not.toHaveClass(/is-dragging/);
	expect(await bodyUserSelect()).toBe("");
	const jumpedY = await settledScrollY(page);

	// The abandoned drag no longer moves the page
	await pointer(page, "pointermove", null, 1);
	expect(await settledScrollY(page)).toBe(jumpedY);
	await pointer(page, "pointermove", null, 0.5);
	expect(await settledScrollY(page)).toBe(jumpedY);
	expect(await bodyUserSelect()).toBe("");
});
