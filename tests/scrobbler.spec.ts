import type { Locator, Page } from "@playwright/test";
import type { Session } from "../src/types/session";
import { toLocalDateKey } from "../src/utils/date";
import { ANCHOR_HEADER_OFFSET } from "../src/utils/scrubIndex";
import { expect, test } from "./fixtures";
import { makeRealisticSessions, STRESS_SHAPE } from "./perf/fixture";
import { seedSessions } from "./perf/harness";

/**
 * The timeline scrobbler (Google Photos style): one anchor per day, labels
 * that fit, a bubble naming the day under the pointer, a thumb that rides
 * the scroll in CSS, keyboard steps, and anchors that stay accurate while
 * the feed is still mounting.
 */

const DAY = 24 * 60 * 60 * 1000;

function session(id: string, createdAt: number, tabCount: number): Session {
	return {
		id,
		title: id,
		createdAt,
		updatedAt: createdAt,
		tabs: Array.from({ length: tabCount }, (_, i) => ({
			id: `${id}-tab-${i}`,
			title: `${id} tab ${i + 1}`,
			url: `https://example.com/${id}/${i + 1}`,
		})),
		tags: [],
	};
}

async function openTimeline(page: Page, extensionId: string, data: Session[]) {
	await page.goto(`chrome-extension://${extensionId}/src/timeline/index.html`);
	await expect(page.locator(".brand-name")).toHaveText("Tabist");
	await seedSessions(page, data);
	await page.reload();
}

/** scrollY once two frames have passed (a pending scroll is applied) */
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

/** Viewport top of an element (px) */
function topOf(locator: Locator) {
	return locator.evaluate((el) => el.getBoundingClientRect().top);
}

/** How far (px) an element's top is from just under the sticky header */
async function headerGap(locator: Locator) {
	return Math.abs((await topOf(locator)) - ANCHOR_HEADER_OFFSET);
}

/**
 * How far (px) a day's anchor is from just under the sticky header: its
 * group heading when it is the group's first visible card, else its card
 */
function anchorGap(page: Page, key: string) {
	const slot = page.locator(`.card-slot[data-day="${key}"]`).first();
	return slot.evaluate((el, offset) => {
		const first =
			el.parentElement?.querySelector(".card-slot:not(.is-filtered-out)") ===
			el;
		const anchor = first ? (el.closest(".timeline-group") ?? el) : el;
		return Math.abs(anchor.getBoundingClientRect().top - offset);
	}, ANCHOR_HEADER_OFFSET);
}

/** Centre y of each label, by its day */
function labelYs(page: Page) {
	return page.evaluate(() =>
		Object.fromEntries(
			[...document.querySelectorAll<HTMLElement>(".rail-marker")].map((el) => {
				const r = el.getBoundingClientRect();
				return [el.dataset.anchor, r.top + r.height / 2];
			}),
		),
	);
}

test.describe("Timeline Scrobbler (Google Photos style)", () => {
	test("labels each day, names the day under the pointer and jumps to it", async ({
		context,
		extensionId,
	}) => {
		const page = await context.newPage();
		// Local midnight: every timestamp stays on its day whenever this runs
		const now = Date.now();
		const today = new Date(now).setHours(0, 0, 0, 0);
		const yesterday = today - 12 * 60 * 60 * 1000;
		const older = today - 45 * DAY;
		await openTimeline(page, extensionId, [
			session("today-1", today + (now - today) * 0.75, 30),
			session("today-2", today + (now - today) * 0.25, 30),
			session("yesterday", yesterday, 30),
			session("older", older, 30),
		]);
		await expect(page.locator(".session-card")).toHaveCount(4);

		const scrobbler = page.locator(".timeline-scrobbler");
		await expect(scrobbler).toBeVisible();

		// One label per day, keyed by local day
		const days = [today, yesterday, older].map((t) => toLocalDateKey(t));
		const markers = scrobbler.locator(".rail-marker[data-anchor]");
		await expect(markers).toHaveCount(3);
		expect(
			await markers.evaluateAll((els) =>
				els.map((el) => (el as HTMLElement).dataset.anchor),
			),
		).toEqual(days);
		await expect(markers.nth(0)).toHaveText("Today");
		await expect(markers.nth(1)).toHaveText("Yest");

		// At the top: the slider names today
		await expect(scrobbler).toHaveAttribute("aria-valuenow", "0");
		await expect(scrobbler).toHaveAttribute(
			"aria-valuetext",
			"Today · 2 sessions · 60 tabs",
		);

		// The bubble names the day of the label under the pointer
		const rail = scrobbler.locator(".scrobbler-track");
		const railBox = await rail.boundingBox();
		if (!railBox) throw new Error("rail not laid out");
		const x = railBox.x + railBox.width / 2;
		const ys = await labelYs(page);
		const bubble = scrobbler.locator(".scrobbler-bubble");
		await page.mouse.move(x, ys[days[1]]);
		await expect(bubble).toBeVisible();
		await expect(bubble.locator(".bubble-title")).toHaveText("Yesterday");
		await expect(bubble.locator(".bubble-subtitle")).toHaveText(
			"1 session · 30 tabs",
		);
		await page.mouse.move(x, ys[days[0]]);
		await expect(bubble.locator(".bubble-title")).toHaveText("Today");
		await expect(bubble.locator(".bubble-subtitle")).toHaveText(
			"2 sessions · 60 tabs",
		);

		// Pressing the older label's dot puts its group heading under the header
		const olderGroup = page.locator(".timeline-group", {
			has: page.locator(`.card-slot[data-day="${days[2]}"]`),
		});
		await markers.nth(2).locator(".tick-dot").click();
		await expect.poll(() => headerGap(olderGroup)).toBeLessThan(1.5);
		const olderTitle = new Date(older).toLocaleDateString("en-US", {
			weekday: "short",
			month: "short",
			day: "numeric",
			year:
				new Date(older).getFullYear() === new Date(now).getFullYear()
					? undefined
					: "numeric",
		});
		await expect(scrobbler).toHaveAttribute(
			"aria-valuetext",
			`${olderTitle} · 1 session · 30 tabs`,
		);
		const valueNow = Number(await scrobbler.getAttribute("aria-valuenow"));
		expect(valueNow).toBeGreaterThan(50);

		// The thumb rides the scroll position (CSS scroll-driven animation)
		const thumb = scrobbler.locator(".scrobbler-thumb");
		const thumbCentre = async () => {
			const box = await thumb.boundingBox();
			return box ? box.y + box.height / 2 : Number.NaN;
		};
		const progress = await page.evaluate(
			() =>
				window.scrollY /
				(document.documentElement.scrollHeight - window.innerHeight),
		);
		await expect
			.poll(thumbCentre)
			.toBeCloseTo(railBox.y + progress * railBox.height, -1);

		// Dragging the thumb back to the top scrolls back up
		await page.mouse.move(x, await thumbCentre());
		await page.mouse.down();
		await page.mouse.move(x, railBox.y - 20, { steps: 6 });
		await expect(scrobbler).toHaveClass(/is-dragging/);
		await expect(bubble.locator(".bubble-title")).toHaveText("Today");
		await page.mouse.up();
		await expect.poll(() => settledScrollY(page)).toBeLessThan(10);
		await expect(scrobbler).toHaveAttribute("aria-valuenow", "0");
		await expect.poll(thumbCentre).toBeCloseTo(railBox.y, -1);
	});

	test("keyboard: arrows step days, Page keys months, Home/End the ends", async ({
		context,
		extensionId,
	}) => {
		const page = await context.newPage();
		const now = Date.now();
		const today = new Date(now).setHours(0, 0, 0, 0);
		const yesterday = today - 12 * 60 * 60 * 1000;
		// Two days of one month and one of the month before, 3+ weeks back
		const monthA = new Date(today - 40 * DAY);
		monthA.setDate(20);
		const a1 = monthA.getTime() + 12 * 60 * 60 * 1000;
		const a2 = a1 - 5 * DAY;
		const b1 = new Date(a2).setDate(0) - 12 * 60 * 60 * 1000;
		await openTimeline(page, extensionId, [
			session("today", today + (now - today) / 2, 25),
			session("yesterday", yesterday, 25),
			session("a1", a1, 25),
			session("a2", a2, 25),
			session("b1", b1, 25),
		]);
		await expect(page.locator(".session-card")).toHaveCount(5);
		const scrobbler = page.locator(".timeline-scrobbler");
		await expect(scrobbler).toBeVisible();
		await expect(scrobbler.locator(".rail-marker").first()).toBeVisible();

		/** Viewport top of the first card of a day */
		const card = (t: number) =>
			page.locator(`.card-slot[data-day="${toLocalDateKey(t)}"]`).first();
		const group = (t: number) =>
			page.locator(".timeline-group", { has: card(t) });

		await scrobbler.focus();
		await page.keyboard.press("ArrowDown");
		await expect.poll(() => headerGap(group(yesterday))).toBeLessThan(1.5);
		await page.keyboard.press("ArrowDown");
		await expect.poll(() => headerGap(group(a1))).toBeLessThan(1.5);
		// a2 is in the same group: its card is the anchor
		await page.keyboard.press("ArrowDown");
		await expect.poll(() => headerGap(card(a2))).toBeLessThan(1.5);
		await page.keyboard.press("ArrowUp");
		await expect.poll(() => headerGap(group(a1))).toBeLessThan(1.5);

		// PageDown: the next month; PageUp: back to the top of this one
		await page.keyboard.press("PageDown");
		await expect.poll(() => headerGap(group(b1))).toBeLessThan(1.5);
		await page.keyboard.press("PageUp");
		await expect.poll(() => headerGap(group(a1))).toBeLessThan(1.5);
		await expect(scrobbler).toHaveAttribute("aria-valuetext", /^\w{3}, /);

		await page.keyboard.press("End");
		await expect
			.poll(() =>
				page.evaluate(
					() =>
						document.documentElement.scrollHeight -
						window.innerHeight -
						window.scrollY,
				),
			)
			.toBeLessThan(1);
		await expect(scrobbler).toHaveAttribute("aria-valuenow", "100");
		await page.keyboard.press("Home");
		await expect.poll(() => settledScrollY(page)).toBe(0);
		await expect(scrobbler).toHaveAttribute("aria-valuenow", "0");
	});

	test("anchors stay accurate while the feed mounts (stress fixture)", async ({
		context,
		extensionId,
	}) => {
		const page = await context.newPage();
		await openTimeline(page, extensionId, makeRealisticSessions(STRESS_SHAPE));
		const scrobbler = page.locator(".timeline-scrobbler");
		await expect(scrobbler.locator(".rail-marker").first()).toBeVisible();

		// Mid-mount: the rail places unmounted days from estimates
		const early = await labelYs(page);
		const stillMounting = await page.locator(".mount-spacer").count();
		expect(stillMounting).toBe(1);
		await expect(page.locator(".mount-spacer")).toHaveCount(0, {
			timeout: 20_000,
		});
		await settledScrollY(page);
		const settled = await labelYs(page);
		const railBox = await scrobbler.locator(".scrobbler-track").boundingBox();
		if (!railBox) throw new Error("rail not laid out");
		const shared = Object.keys(early).filter((k) => k in settled);
		expect(shared.length).toBeGreaterThan(10);
		for (const key of shared) {
			// Within 2% of the rail
			expect(
				Math.abs(early[key] - settled[key]),
				`label ${key} moved`,
			).toBeLessThan(railBox.height * 0.02);
		}

		// A jump lands the day exactly under the header
		const target = shared[Math.floor(shared.length * 0.6)];
		await scrobbler
			.locator(`.rail-marker[data-anchor="${target}"] .tick-dot`)
			.click();
		await expect.poll(() => anchorGap(page, target)).toBeLessThan(1.5);
	});

	test("a jump to a day not mounted yet mounts it first", async ({
		context,
		extensionId,
	}) => {
		const page = await context.newPage();
		await openTimeline(page, extensionId, makeRealisticSessions(STRESS_SHAPE));
		const scrobbler = page.locator(".timeline-scrobbler");
		await expect(scrobbler.locator(".rail-marker").first()).toBeVisible();
		await expect(page.locator(".mount-spacer")).toHaveCount(1);

		// In one task: pick a labelled day 60–70% down the rail whose card is
		// not in the DOM yet (well before the page's last screen), note
		// whether it is mounted when the jump scrolls, and press its dot
		const key = await scrobbler.evaluate((el) => {
			const rail = el
				.querySelector(".scrobbler-track")
				?.getBoundingClientRect();
			if (!rail) return null;
			for (const m of el.querySelectorAll<HTMLElement>(
				".rail-marker[data-anchor]",
			)) {
				const r = m.getBoundingClientRect();
				const at = (r.top + r.height / 2 - rail.top) / rail.height;
				const day = m.dataset.anchor;
				const selector = `.card-slot[data-day="${day}"]`;
				if (!day || at < 0.6 || at > 0.7) continue;
				if (document.querySelector(selector)) continue;
				const w = window as unknown as { mountedAtScroll?: boolean };
				window.addEventListener(
					"scroll",
					() => {
						w.mountedAtScroll = !!document.querySelector(selector);
					},
					{ once: true, capture: true },
				);
				m.querySelector(".tick-dot")?.dispatchEvent(
					new PointerEvent("pointerdown", {
						button: 0,
						bubbles: true,
						cancelable: true,
					}),
				);
				return day;
			}
			return null;
		});
		if (!key) throw new Error("no unmounted labelled day at 60–70%");
		// The day was mounted before the page scrolled to it...
		await expect
			.poll(() =>
				page.evaluate(
					() =>
						(window as unknown as { mountedAtScroll?: boolean })
							.mountedAtScroll,
				),
			)
			.toBe(true);
		// ...so its measured top puts it exactly under the header
		await expect
			.poll(() => anchorGap(page, key), { timeout: 2_000 })
			.toBeLessThan(1.5);
	});

	test("a release scrolls to where the pointer let go", async ({
		context,
		extensionId,
	}) => {
		const page = await context.newPage();
		const now = Date.now();
		await openTimeline(page, extensionId, [
			session("today", now - 10 * 60 * 1000, 30),
			session("yesterday", now - DAY, 30),
			session("older", now - 45 * DAY, 30),
		]);
		await expect(page.locator(".session-card")).toHaveCount(3);
		// Fully mounted: the page no longer grows by itself
		await expect(page.locator(".mount-spacer")).toHaveCount(0);
		const scrobbler = page.locator(".timeline-scrobbler");
		await expect(scrobbler).toBeVisible();
		await expect(scrobbler).toHaveAttribute("aria-valuenow", "0");

		// Press, move to the bottom and release in one task: no frame runs
		// between the last move and the release
		await page.evaluate(() => {
			const rail = document.querySelector(".scrobbler-track");
			if (!rail) throw new Error("no scrobbler track");
			const r = rail.getBoundingClientRect();
			const at = (f: number) => ({
				button: 0,
				buttons: 1,
				bubbles: true,
				cancelable: true,
				clientX: r.left + r.width / 2,
				clientY: r.top + r.height * f,
			});
			rail.dispatchEvent(new PointerEvent("pointerdown", at(0.02)));
			window.dispatchEvent(new PointerEvent("pointermove", at(0.5)));
			window.dispatchEvent(new PointerEvent("pointermove", at(1)));
			window.dispatchEvent(new PointerEvent("pointerup", at(1)));
		});
		await expect(scrobbler).not.toHaveClass(/is-dragging/);
		const maxScroll = await page.evaluate(
			() => document.documentElement.scrollHeight - window.innerHeight,
		);
		await expect
			.poll(() => settledScrollY(page))
			.toBeGreaterThan(maxScroll - 1);
		await expect(scrobbler).toHaveAttribute("aria-valuenow", "100");
	});

	test("aria-valuenow follows a page that grows under a settled position", async ({
		context,
		extensionId,
	}) => {
		const page = await context.newPage();
		const now = Date.now();
		await openTimeline(page, extensionId, [
			session("today", now - 10 * 60 * 1000, 30),
			session("yesterday", now - DAY, 30),
			session("older", now - 45 * DAY, 30),
		]);
		await expect(page.locator(".session-card")).toHaveCount(3);
		// Fully mounted: the page no longer grows by itself
		await expect(page.locator(".mount-spacer")).toHaveCount(0);
		const scrobbler = page.locator(".timeline-scrobbler");
		await expect(scrobbler).toBeVisible();

		await scrobbler.focus();
		await page.keyboard.press("End");
		await expect(scrobbler).toHaveAttribute("aria-valuenow", "100");
		const settled = await settledScrollY(page);

		// The page doubles in height without scrolling
		await page.evaluate(() => {
			const extra = document.createElement("div");
			extra.style.height = `${document.documentElement.scrollHeight}px`;
			document.body.append(extra);
		});
		expect(await settledScrollY(page)).toBe(settled);
		const expected = await page.evaluate(() =>
			Math.round(
				(100 * window.scrollY) /
					(document.documentElement.scrollHeight - window.innerHeight),
			),
		);
		expect(expected).toBeLessThan(60);
		await expect(scrobbler).toHaveAttribute("aria-valuenow", String(expected));
	});
});
