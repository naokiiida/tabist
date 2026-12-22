import type { Locator, Page } from "@playwright/test";
import type { Session } from "../src/types/session";
import { toLocalDateKey } from "../src/utils/date";
import { ANCHOR_HEADER_OFFSET } from "../src/utils/scrubIndex";
import { expect, test } from "./fixtures";
import { makeRealisticSessions, STRESS_SHAPE } from "./perf/fixture";
import { seedSessions } from "./perf/harness";
import { makeRailSessions } from "./rail-fixture";

/**
 * The timeline scrubber (Google Photos style): hidden at rest, shown by the
 * hot zone, focus, a drag or a fast scroll; one rail model in every feed
 * view (month sections from estimates), exact pointer mapping, a position
 * line that rides the scroll on the compositor, keyboard steps, and anchors
 * that stay accurate while the feed is still mounting.
 */

const DAY = 24 * 60 * 60 * 1000;
const HOUR = 60 * 60 * 1000;

function session(
	id: string,
	createdAt: number,
	tabCount: number,
	extra: Partial<Session> = {},
): Session {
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
		...extra,
	};
}

/** Local midnight today: seeds counted from it land on the same days at any hour */
function startOfToday() {
	return new Date().setHours(0, 0, 0, 0);
}

/** Noon on the 15th, `back` months before this one */
function midMonth(back: number) {
	const d = new Date();
	return new Date(d.getFullYear(), d.getMonth() - back, 15, 12).getTime();
}

async function openTimeline(page: Page, extensionId: string, data: Session[]) {
	await page.goto(`chrome-extension://${extensionId}/src/timeline/index.html`);
	await expect(page.locator(".brand-name svg")).toHaveAccessibleName("Tabist");
	await seedSessions(page, data);
	await page.reload();
}

function view(page: Page, name: string) {
	return page.locator(".rail-nav .nav-item:not(.tag-item)", { hasText: name });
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

function maxScrollOf(page: Page) {
	return page.evaluate(
		() => document.documentElement.scrollHeight - window.innerHeight,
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
 * How far (px) the first visible day starting with `prefix` (a day or a
 * month) is from just under the sticky header: its group heading when it is
 * the group's first visible card, else its card
 */
function anchorGap(page: Page, prefix: string) {
	return page.evaluate(
		({ prefix, offset }) => {
			const el = document.querySelector(
				`.card-slot[data-day^="${prefix}"]:not(.is-filtered-out)`,
			);
			if (!el) return Number.POSITIVE_INFINITY;
			const first =
				el.parentElement?.querySelector(".card-slot:not(.is-filtered-out)") ===
				el;
			const anchor = first ? (el.closest(".timeline-group") ?? el) : el;
			return Math.abs(anchor.getBoundingClientRect().top - offset);
		},
		{ prefix, offset: ANCHOR_HEADER_OFFSET },
	);
}

/** A day's bubble title ("Fri, Nov 20", ", 2025" in other years) */
function titleOf(dayKey: string) {
	const [y, m, d] = dayKey.split("-").map(Number);
	return new Date(y, m - 1, d).toLocaleDateString("en-US", {
		weekday: "short",
		month: "short",
		day: "numeric",
		year: y === new Date().getFullYear() ? undefined : "numeric",
	});
}

/**
 * The day at the top of the page: the last visible day whose anchor (its
 * group heading, else its card) is at or above just under the header
 */
function dayAtTop(page: Page) {
	return page.evaluate((offset) => {
		let day = "";
		for (const el of document.querySelectorAll<HTMLElement>(
			".card-slot[data-day]:not(.is-filtered-out)",
		)) {
			const first =
				el.parentElement?.querySelector(".card-slot:not(.is-filtered-out)") ===
				el;
			const anchor = first ? (el.closest(".timeline-group") ?? el) : el;
			if (anchor.getBoundingClientRect().top > offset + 1) break;
			day = el.dataset.day ?? "";
		}
		return day;
	}, ANCHOR_HEADER_OFFSET);
}

/** Track y (px) of every label, by its section key, read off its transform */
function labelYs(page: Page): Promise<Record<string, number>> {
	return page.evaluate(() =>
		Object.fromEntries(
			[...document.querySelectorAll<HTMLElement>(".rail-label")].map((el) => [
				el.dataset.anchor,
				new DOMMatrixReadOnly(getComputedStyle(el).transform).m42,
			]),
		),
	);
}

/** The track's box in the viewport */
function trackBox(page: Page) {
	return page.evaluate(() => {
		const r = document
			.querySelector(".scrobbler-track")
			?.getBoundingClientRect();
		if (!r) throw new Error("no scrubber track");
		return { left: r.left, top: r.top, width: r.width, height: r.height };
	});
}

/**
 * Presses the rail at track y `y` (exact, fractional) and releases it: a
 * press maps the pointer to the page exactly
 */
function pressAt(page: Page, y: number) {
	return page.evaluate((y) => {
		const zone = document.querySelector(".timeline-scrobbler");
		const track = document.querySelector(".scrobbler-track");
		if (!zone || !track) throw new Error("no scrubber");
		const r = track.getBoundingClientRect();
		const init = {
			button: 0,
			buttons: 1,
			bubbles: true,
			cancelable: true,
			clientX: r.right - 8,
			clientY: r.top + y,
		};
		zone.dispatchEvent(new PointerEvent("pointerdown", init));
		window.dispatchEvent(new PointerEvent("pointerup", init));
	}, y);
}

/** True when the panel is fully shown; false when fully hidden */
function panelShown(page: Page) {
	return page.locator(".scrobbler-panel").evaluate((el) => {
		const s = getComputedStyle(el);
		if (s.visibility === "visible" && s.opacity === "1") return true;
		if (s.visibility === "hidden" && s.opacity === "0") return false;
		return null;
	});
}

/** Puts the pointer over the feed, away from the scrubber */
async function pointerAway(page: Page) {
	await page.mouse.move(600, 500);
}

/** Viewport x of the hot zone's centre and the page's middle height */
function hotZone(page: Page) {
	return page.evaluate(() => ({
		x: window.innerWidth - 12,
		y: window.innerHeight / 2,
	}));
}

test.describe("Timeline scrubber (Google Photos style)", () => {
	test("names the day under the pointer, jumps where pressed and rides the scroll", async ({
		context,
		extensionId,
	}) => {
		const page = await context.newPage();
		const now = Date.now();
		const today = startOfToday();
		const yesterday = today - 12 * HOUR;
		const older = today - 45 * DAY + 12 * HOUR;
		await openTimeline(page, extensionId, [
			session("today-1", today + (now - today) * 0.75, 30),
			session("today-2", today + (now - today) * 0.25, 30),
			session("yesterday", yesterday, 30),
			session("older", older, 30),
		]);
		await expect(page.locator(".session-card")).toHaveCount(4);
		await pointerAway(page);

		const scrobbler = page.locator(".timeline-scrobbler");
		await expect(scrobbler).toBeAttached();
		// One label per month, keyed by month
		const months = [
			...new Set(
				[today, yesterday, older].map((t) => toLocalDateKey(t).slice(0, 7)),
			),
		];
		const labels = scrobbler.locator(".rail-label");
		await expect(labels).toHaveCount(months.length);
		expect(
			await labels.evaluateAll((els) =>
				els.map((el) => (el as HTMLElement).dataset.anchor),
			),
		).toEqual(months);
		const monthName = (t: number) =>
			new Date(t).toLocaleDateString("en-US", { month: "short" });
		await expect(labels.first()).toHaveText(new RegExp(`^${monthName(today)}`));

		// At the top: the slider names today, and the position line runs along
		// the first label's top edge, not through its text
		await expect(scrobbler).toHaveAttribute("aria-valuenow", "0");
		const lineBottom = await scrobbler
			.locator(".position-line")
			.evaluate((el) => el.getBoundingClientRect().bottom);
		const firstLabelTop = await labels
			.first()
			.evaluate((el) => el.getBoundingClientRect().top);
		expect(firstLabelTop).toBeGreaterThanOrEqual(lineBottom - 1);
		// The month with its sessions, then the day with its counts
		const monthText = (t: number) => {
			const key = toLocalDateKey(t).slice(0, 7);
			const n = [today, today, yesterday, older].filter(
				(d) => toLocalDateKey(d).slice(0, 7) === key,
			).length;
			const name = new Date(t).toLocaleDateString("en-US", {
				month: "long",
				year: "numeric",
			});
			return `${name}, ${n} ${n === 1 ? "session" : "sessions"}`;
		};
		await expect(scrobbler).toHaveAttribute(
			"aria-valuetext",
			`${monthText(today)}. Today: 2 sessions, 60 tabs`,
		);

		// Hovering the zone shows the panel; the bubble names the day the
		// pointer stands for
		const box = await trackBox(page);
		const ys = await labelYs(page);
		const x = box.left + box.width - 12;
		const bubble = scrobbler.locator(".pointer-carrier .scrobbler-bubble");
		await page.mouse.move(x, box.top + ys[months.at(-1) as string] + 2);
		await expect.poll(() => panelShown(page)).toBe(true);
		const olderTitle = new Date(older).toLocaleDateString("en-US", {
			weekday: "short",
			month: "short",
			day: "numeric",
			year:
				new Date(older).getFullYear() === new Date(now).getFullYear()
					? undefined
					: "numeric",
		});
		await expect(bubble.locator(".bubble-title")).toHaveText(olderTitle);
		// One line while hovering; the counts show while dragging
		await expect(bubble.locator(".bubble-subtitle")).toHaveCount(0);
		await page.mouse.move(x, box.top + 2);
		await expect(bubble.locator(".bubble-title")).toHaveText("Today");

		// Pressing the older month's label puts its group heading under the header
		await pressAt(page, ys[months.at(-1) as string]);
		await expect
			.poll(() => anchorGap(page, toLocalDateKey(older)))
			.toBeLessThan(1.5);
		await expect(scrobbler).toHaveAttribute(
			"aria-valuetext",
			`${monthText(older)}. ${olderTitle}: 1 session, 30 tabs`,
		);
		const valueNow = Number(await scrobbler.getAttribute("aria-valuenow"));
		expect(valueNow).toBeGreaterThan(0.5);

		// The position line is on the pressed label
		const line = scrobbler.locator(".position-line");
		await expect
			.poll(async () =>
				Math.abs(
					((await line.boundingBox())?.y ?? 0) -
						box.top -
						ys[months.at(-1) as string],
				),
			)
			.toBeLessThan(1);

		// Dragging back to the top scrolls back up, the counts in the bubble
		await page.mouse.move(x, box.top + ys[months.at(-1) as string]);
		await page.mouse.down();
		await page.mouse.move(x, box.top - 20, { steps: 6 });
		await expect(scrobbler).toHaveClass(/is-dragging/);
		await expect(bubble.locator(".bubble-title")).toHaveText("Today");
		await expect(bubble.locator(".bubble-subtitle")).toHaveText(
			"2 sessions · 60 tabs",
		);
		// Dragged above the track, the two-line bubble stays inside the panel
		// (clear of the sticky header)
		const panelTop = await page
			.locator(".scrobbler-panel")
			.evaluate((el) => el.getBoundingClientRect().top);
		expect((await bubble.boundingBox())?.y ?? 0).toBeGreaterThanOrEqual(
			panelTop - 0.5,
		);
		await page.mouse.up();
		await expect.poll(() => settledScrollY(page)).toBeLessThan(10);
		await expect(scrobbler).toHaveAttribute("aria-valuenow", "0");
	});

	for (const name of ["Activity", "Nightly"]) {
		test(`keyboard: arrows step days, Page keys months, Home/End the ends (${name})`, async ({
			context,
			extensionId,
		}) => {
			const page = await context.newPage();
			const now = Date.now();
			const today = startOfToday();
			const yesterday = today - 12 * HOUR;
			// Two days of one month and one of the month before, 3+ weeks back
			const monthA = new Date(today - 40 * DAY);
			monthA.setDate(20);
			const a1 = monthA.getTime() + 12 * HOUR;
			const a2 = a1 - 5 * DAY;
			const b1 = new Date(a2).setDate(0) - 12 * HOUR;
			const nightly = { isNightly: true };
			await openTimeline(page, extensionId, [
				session("today", today + (now - today) / 2, 25, nightly),
				session("yesterday", yesterday, 25, nightly),
				session("a1", a1, 25, nightly),
				session("a2", a2, 25, nightly),
				session("b1", b1, 25, nightly),
			]);
			await expect(page.locator(".session-card")).toHaveCount(5);
			if (name !== "Activity") await view(page, name).click();
			const scrobbler = page.locator(".timeline-scrobbler");
			await expect(scrobbler.locator(".rail-label").first()).toBeAttached();

			/** Viewport top of the first card of a day */
			const card = (t: number) =>
				page.locator(`.card-slot[data-day="${toLocalDateKey(t)}"]`).first();
			const group = (t: number) =>
				page.locator(".timeline-group", { has: card(t) });

			await scrobbler.focus();
			await page.keyboard.press("ArrowDown");
			// Keyboard focus shows the panel
			await expect.poll(() => panelShown(page)).toBe(true);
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
			await expect(scrobbler).toHaveAttribute(
				"aria-valuetext",
				/^\w+ \d{4}, \d+ sessions?\. \w{3}, /,
			);

			await page.keyboard.press("End");
			await expect
				.poll(
					async () => (await maxScrollOf(page)) - (await settledScrollY(page)),
				)
				.toBeLessThan(1);
			await expect(scrobbler).toHaveAttribute("aria-valuenow", "1");
			await page.keyboard.press("Home");
			await expect.poll(() => settledScrollY(page)).toBe(0);
			await expect(scrobbler).toHaveAttribute("aria-valuenow", "0");
		});
	}

	test("labels stay put while the feed mounts, and a press lands exactly (stress)", async ({
		context,
		extensionId,
	}) => {
		const page = await context.newPage();
		await openTimeline(page, extensionId, makeRealisticSessions(STRESS_SHAPE));
		const scrobbler = page.locator(".timeline-scrobbler");
		await expect(scrobbler.locator(".rail-label").first()).toBeAttached();

		// Mid-mount: the rail comes from estimates...
		const early = await labelYs(page);
		expect(await page.locator(".mount-spacer").count()).toBe(1);
		await expect(page.locator(".mount-spacer")).toHaveCount(0, {
			timeout: 20_000,
		});
		await settledScrollY(page);
		// ...so nothing moves once everything is in
		expect(await labelYs(page)).toEqual(
			expect.objectContaining(
				Object.fromEntries(
					Object.entries(early).map(([k, y]) => [k, expect.closeTo(y, 0)]),
				),
			),
		);
		const keys = Object.keys(early);
		expect(keys.length).toBeGreaterThan(3);

		// A press on a label lands its section's first day under the header
		const target = keys[Math.floor(keys.length * 0.6)];
		await pressAt(page, early[target]);
		await expect.poll(() => anchorGap(page, target)).toBeLessThan(1.5);
	});

	test("a press on a month not mounted yet mounts it first", async ({
		context,
		extensionId,
	}) => {
		const page = await context.newPage();
		await openTimeline(page, extensionId, makeRealisticSessions(STRESS_SHAPE));
		const scrobbler = page.locator(".timeline-scrobbler");
		await expect(scrobbler.locator(".rail-label").first()).toBeAttached();
		await expect(page.locator(".mount-spacer")).toHaveCount(1);

		// In one task: pick a label 50–80% down the rail whose section is not
		// in the DOM yet, note whether it is mounted when the press scrolls,
		// and press it
		const key = await page.evaluate(() => {
			const track = document.querySelector(".scrobbler-track");
			const zone = document.querySelector(".timeline-scrobbler");
			if (!track || !zone) return null;
			const r = track.getBoundingClientRect();
			for (const l of document.querySelectorAll<HTMLElement>(".rail-label")) {
				const y = new DOMMatrixReadOnly(getComputedStyle(l).transform).m42;
				const key = l.dataset.anchor;
				const selector = `.card-slot[data-day^="${key}"]`;
				if (!key || y < r.height * 0.5 || y > r.height * 0.8) continue;
				if (document.querySelector(selector)) continue;
				const w = window as unknown as { mountedAtScroll?: boolean };
				window.addEventListener(
					"scroll",
					() => {
						w.mountedAtScroll = !!document.querySelector(selector);
					},
					{ once: true, capture: true },
				);
				const init = {
					button: 0,
					bubbles: true,
					cancelable: true,
					clientY: r.top + y,
				};
				zone.dispatchEvent(new PointerEvent("pointerdown", init));
				window.dispatchEvent(new PointerEvent("pointerup", init));
				return key;
			}
			return null;
		});
		if (!key) throw new Error("no unmounted label at 50–80%");
		// The section was mounted before the page scrolled to it...
		await expect
			.poll(() =>
				page.evaluate(
					() =>
						(window as unknown as { mountedAtScroll?: boolean })
							.mountedAtScroll,
				),
			)
			.toBe(true);
		// ...so its measured top puts its first day exactly under the header
		await expect
			.poll(() => anchorGap(page, key), { timeout: 2_000 })
			.toBeLessThan(1.5);
	});

	test("a release scrolls to where the pointer let go", async ({
		context,
		extensionId,
	}) => {
		const page = await context.newPage();
		const today = startOfToday();
		await openTimeline(page, extensionId, [
			session("today", today + 60_000, 30),
			session("yesterday", today - 12 * HOUR, 30),
			session("older", today - 45 * DAY, 30),
		]);
		await expect(page.locator(".session-card")).toHaveCount(3);
		// Fully mounted: the page no longer grows by itself (and the frame
		// after it has re-measured)
		await expect(page.locator(".mount-spacer")).toHaveCount(0);
		await settledScrollY(page);
		const scrobbler = page.locator(".timeline-scrobbler");
		await expect(scrobbler).toHaveAttribute("aria-valuenow", "0");

		// Press, move to the bottom and release in one task: no frame runs
		// between the last move and the release
		await page.evaluate(() => {
			const zone = document.querySelector(".timeline-scrobbler");
			const track = document.querySelector(".scrobbler-track");
			if (!zone || !track) throw new Error("no scrubber");
			const r = track.getBoundingClientRect();
			const at = (f: number) => ({
				button: 0,
				buttons: 1,
				bubbles: true,
				cancelable: true,
				clientX: r.right - 8,
				clientY: r.top + r.height * f,
			});
			zone.dispatchEvent(new PointerEvent("pointerdown", at(0.02)));
			window.dispatchEvent(new PointerEvent("pointermove", at(0.5)));
			window.dispatchEvent(new PointerEvent("pointermove", at(1)));
			window.dispatchEvent(new PointerEvent("pointerup", at(1)));
		});
		await expect(scrobbler).not.toHaveClass(/is-dragging/);
		const maxScroll = await maxScrollOf(page);
		await expect
			.poll(() => settledScrollY(page))
			.toBeGreaterThan(maxScroll - 1);
		await expect(scrobbler).toHaveAttribute("aria-valuenow", "1");
	});

	test("aria-valuenow follows a page that grows under a settled position", async ({
		context,
		extensionId,
	}) => {
		const page = await context.newPage();
		const today = startOfToday();
		await openTimeline(page, extensionId, [
			session("today", today + 60_000, 30),
			session("yesterday", today - 12 * HOUR, 30),
			session("older", today - 45 * DAY, 30),
		]);
		await expect(page.locator(".session-card")).toHaveCount(3);
		await expect(page.locator(".mount-spacer")).toHaveCount(0);
		await settledScrollY(page);
		const scrobbler = page.locator(".timeline-scrobbler");

		await scrobbler.focus();
		await page.keyboard.press("End");
		await expect(scrobbler).toHaveAttribute("aria-valuenow", "1");
		const settled = await settledScrollY(page);

		// The page doubles in height without scrolling: the settled position
		// is no longer the end of the rail
		await page.evaluate(() => {
			const extra = document.createElement("div");
			extra.style.height = `${document.documentElement.scrollHeight}px`;
			document.body.append(extra);
		});
		expect(await settledScrollY(page)).toBe(settled);
		await expect
			.poll(async () => Number(await scrobbler.getAttribute("aria-valuenow")))
			.toBeLessThan(0.99);
		expect(
			Number(await scrobbler.getAttribute("aria-valuenow")),
		).toBeGreaterThan(0);
	});
});

test.describe("Timeline scrubber: auto-hide", () => {
	/** A long feed: four months of three 10-tab sessions each */
	const longFeed = () =>
		[1, 2, 3, 4].flatMap((back) =>
			[0, 1, 2].map((k) =>
				session(`m${back}-${k}`, midMonth(back) - k * DAY, 10),
			),
		);

	async function openLong(page: Page, extensionId: string) {
		await openTimeline(page, extensionId, longFeed());
		await expect(page.locator(".session-card")).toHaveCount(12);
		await expect(page.locator(".mount-spacer")).toHaveCount(0);
		await settledScrollY(page);
		await pointerAway(page);
	}

	test("hidden at rest: not shown, not hit", async ({
		context,
		extensionId,
	}) => {
		const page = await context.newPage();
		await openLong(page, extensionId);
		await page.waitForTimeout(2000);
		expect(await panelShown(page)).toBe(false);
		const hit = await page.evaluate(() => {
			const panel = document.querySelector(".scrobbler-panel");
			if (!panel) throw new Error("no panel");
			const r = panel.getBoundingClientRect();
			const el = document.elementFromPoint(
				r.left + r.width / 2,
				r.top + r.height / 2,
			);
			return !!el?.closest(".timeline-scrobbler");
		});
		expect(hit).toBe(false);
	});

	test("the hot zone shows it, the panel keeps it, leaving hides it", async ({
		context,
		extensionId,
	}) => {
		const page = await context.newPage();
		await openLong(page, extensionId);
		const { x, y } = await hotZone(page);
		await page.mouse.move(x, y);
		await expect
			.poll(() => panelShown(page), { timeout: 250, intervals: [20] })
			.toBe(true);
		// 50 px from the edge: off the 24 px zone, on the 56 px panel
		await page.mouse.move(x - 38, y);
		await page.waitForTimeout(300);
		expect(await panelShown(page)).toBe(true);
		await page.mouse.move(x - 68, y);
		await expect
			.poll(() => panelShown(page), { timeout: 1800, intervals: [25] })
			.toBe(false);
	});

	test("a fast scroll shows it, a slow one never does, and it hides 1.5 s after", async ({
		context,
		extensionId,
	}) => {
		const page = await context.newPage();
		await openLong(page, extensionId);
		await page.mouse.move(600, 400);

		// Slow reading scrolls never show it (polled the whole time)
		await page.evaluate(() => {
			const panel = document.querySelector(".scrobbler-panel");
			const w = window as unknown as { everShown?: boolean };
			w.everShown = false;
			const poll = () => {
				if (!panel || w.everShown === undefined) return;
				if (getComputedStyle(panel).visibility === "visible")
					w.everShown = true;
				requestAnimationFrame(poll);
			};
			requestAnimationFrame(poll);
		});
		for (let i = 0; i < 8; i++) {
			await page.mouse.wheel(0, 40);
			await page.waitForTimeout(300);
		}
		expect(await settledScrollY(page)).toBeGreaterThan(100);
		expect(
			await page.evaluate(() => {
				const w = window as unknown as { everShown?: boolean };
				const shown = w.everShown;
				w.everShown = undefined;
				return shown;
			}),
		).toBe(false);

		// Three quick 300 px wheels show it
		for (let i = 0; i < 3; i++) {
			await page.mouse.wheel(0, 300);
			await page.waitForTimeout(60);
		}
		await expect(page.locator(".timeline-scrobbler")).toHaveClass(
			/is-scrolling/,
		);
		await expect.poll(() => panelShown(page)).toBe(true);
		const lastWheel = Date.now();

		// A slow scroll while shown postpones the hide
		await page.waitForTimeout(1000);
		await page.mouse.wheel(0, -40);
		const kept = Date.now();
		await page.waitForTimeout(800);
		expect(await panelShown(page)).toBe(true);
		expect(Date.now() - lastWheel).toBeGreaterThan(1650);

		// Hidden 1.5 s + the 150 ms fade after the last scroll (±250 ms)
		await expect
			.poll(() => panelShown(page), { timeout: 3000, intervals: [25] })
			.toBe(false);
		const hiddenAfter = Date.now() - kept;
		expect(hiddenAfter).toBeGreaterThan(1500 - 250);
		expect(hiddenAfter).toBeLessThan(1650 + 400);
	});

	test("a drag keeps it shown; it hides about 1.65 s after the release", async ({
		context,
		extensionId,
	}) => {
		const page = await context.newPage();
		await openLong(page, extensionId);
		const { x, y } = await hotZone(page);
		await page.mouse.move(x, y);
		await page.mouse.down();
		await page.mouse.move(x, y + 60, { steps: 4 });
		// The pointer can leave the rail: the drag holds it
		await page.mouse.move(600, y + 60, { steps: 4 });
		await page.waitForTimeout(3000);
		expect(await panelShown(page)).toBe(true);
		await page.mouse.up();
		const released = Date.now();
		await page.waitForTimeout(1300);
		expect(await panelShown(page)).toBe(true);
		await expect
			.poll(() => panelShown(page), { timeout: 2000, intervals: [25] })
			.toBe(false);
		expect(Date.now() - released).toBeLessThan(1650 + 400);
	});

	test("keyboard focus shows it; reduced motion drops every transition", async ({
		context,
		extensionId,
	}) => {
		const page = await context.newPage();
		await openLong(page, extensionId);
		// Shift+Tab from the top of the page reaches the last stop: the slider
		await page.evaluate(() => (document.activeElement as HTMLElement)?.blur());
		const scrobbler = page.locator(".timeline-scrobbler");
		for (let i = 0; i < 6; i++) {
			if (await scrobbler.evaluate((el) => el === document.activeElement)) {
				break;
			}
			await page.keyboard.press("Shift+Tab");
		}
		await expect(scrobbler).toBeFocused();
		await expect.poll(() => panelShown(page)).toBe(true);
		await scrobbler.evaluate((el) => (el as HTMLElement).blur());
		await expect.poll(() => panelShown(page)).toBe(false);

		// The panel fades in 150 ms; with reduced motion, not at all
		const durations = () =>
			page.evaluate(() =>
				[".scrobbler-panel", ".scrobbler-bubble"].flatMap((s) =>
					[...document.querySelectorAll(s)].map(
						(el) => getComputedStyle(el).transitionDuration,
					),
				),
			);
		expect(await durations()).toContain("0.15s, 0.15s");
		await page.emulateMedia({ reducedMotion: "reduce" });
		for (const d of await durations()) {
			expect(d.split(", ").every((v) => v === "0s")).toBe(true);
		}
	});
});

test.describe("Timeline scrubber: one rail in every view", () => {
	test("Activity and Nightly share the rail; Open Windows has none", async ({
		context,
		extensionId,
	}) => {
		const page = await context.newPage();
		await openTimeline(page, extensionId, makeRailSessions());
		const scrobbler = page.locator(".timeline-scrobbler");
		await expect(page.locator(".session-card").first()).toBeVisible();
		await pointerAway(page);

		/** Label texts, the bubble on hover and the slider's text */
		async function railOf() {
			await expect(scrobbler.locator(".rail-label").first()).toBeAttached();
			const texts = await scrobbler.locator(".rail-label").allTextContents();
			const { x, y } = await hotZone(page);
			await page.mouse.move(x, y);
			await expect.poll(() => panelShown(page)).toBe(true);
			const bubble = await scrobbler
				.locator(".pointer-carrier .bubble-title")
				.textContent();
			await pointerAway(page);
			return {
				texts: texts.map((t) => t.trim()),
				bubble: bubble ?? "",
				valueText: (await scrobbler.getAttribute("aria-valuetext")) ?? "",
			};
		}

		await view(page, "Nightly").click();
		// Right after switching, before the feed has mounted: the bottom of
		// the rail is the view's oldest day, not a blank spacer
		await expect(scrobbler.locator(".rail-label").first()).toBeAttached();
		expect(await page.locator(".mount-spacer").count()).toBe(1);
		const box = await trackBox(page);
		await pressAt(page, box.height);
		await expect
			.poll(
				async () => (await maxScrollOf(page)) - (await settledScrollY(page)),
			)
			.toBeLessThan(1);
		const oldest = await page.evaluate(() => {
			const slots = document.querySelectorAll(
				".card-slot[data-day]:not(.is-filtered-out)",
			);
			const last = slots[slots.length - 1];
			const r = last?.getBoundingClientRect();
			return r ? { top: r.top, bottom: r.bottom } : null;
		});
		expect(oldest).not.toBeNull();
		expect(oldest?.top).toBeLessThan(await page.evaluate(() => innerHeight));
		expect(oldest?.bottom).toBeGreaterThan(0);
		await page.evaluate(() => window.scrollTo(0, 0));

		const nightly = await railOf();
		await view(page, "Activity").click();
		const activity = await railOf();
		// Year labels in both (2.5 years), the same years, the same formats
		// (Activity also labels Pinned, first: Nightly has no pinned sessions)
		expect(activity.texts[0]).toBe("Pinned");
		const years = (r: typeof activity) => r.texts.filter((t) => t !== "Pinned");
		for (const r of [activity, nightly]) {
			expect(years(r).length).toBeGreaterThanOrEqual(2);
			for (const t of years(r)) expect(t).toMatch(/^\d{4}$/);
			expect(r.bubble).toMatch(/^\w{3}, \w{3} \d{1,2}(, \d{4})?$/);
			// At the top of Activity that is Pinned, which is not in a month
			expect(r.valueText).toMatch(
				/^(\w+ \d{4}, \d+ sessions?\. .+|Pinned): \d+ sessions?, \d+ tabs?$/,
			);
		}
		expect(years(nightly)).toEqual(years(activity));

		// The scrubber stands in for the native scrollbar only while it is there
		const html = page.locator("html");
		await expect(html).toHaveClass(/\bhas-scrubber\b/);
		expect(
			await page.evaluate(
				() => getComputedStyle(document.documentElement).scrollbarWidth,
			),
		).toBe("none");

		// Open Windows: no scrubber at all, and the native scrollbar is back
		await view(page, "Open Windows").click();
		await expect(scrobbler).toHaveCount(0);
		await expect(html).not.toHaveClass(/\bhas-scrubber\b/);
		expect(
			await page.evaluate(
				() => getComputedStyle(document.documentElement).scrollbarWidth,
			),
		).not.toBe("none");
		await view(page, "Activity").click();
		await expect(scrobbler).toHaveCount(1);
		await expect(html).toHaveClass(/\bhas-scrubber\b/);
	});
});

test.describe("Timeline scrubber: mapping and cost", () => {
	/** Four months of three 10-tab sessions each: every month labelled */
	const fourMonths = () =>
		[1, 2, 3, 4].flatMap((back) =>
			[0, 1, 2].map((k) =>
				session(`m${back}-${k}`, midMonth(back) - k * DAY, 10),
			),
		);
	const monthKey = (back: number) => toLocalDateKey(midMonth(back)).slice(0, 7);

	test("press and drag map the pointer exactly, section by section", async ({
		context,
		extensionId,
	}) => {
		const page = await context.newPage();
		await openTimeline(page, extensionId, fourMonths());
		await expect(page.locator(".session-card")).toHaveCount(12);
		await expect(page.locator(".mount-spacer")).toHaveCount(0);
		const ys = await labelYs(page);
		const [a, b] = [monthKey(1), monthKey(2)];
		expect(Object.keys(ys)).toEqual([1, 2, 3, 4].map(monthKey));

		// A label is just rail: pressing it lands its month's first day
		await pressAt(page, ys[a]);
		await expect.poll(() => anchorGap(page, a)).toBeLessThan(2);
		const topA = await settledScrollY(page);
		await pressAt(page, ys[b]);
		await expect.poll(() => anchorGap(page, b)).toBeLessThan(2);
		const topB = await settledScrollY(page);
		expect(topB).toBeGreaterThan(topA + 500);

		// Halfway through a month on the rail is halfway through it on the page
		await pressAt(page, (ys[a] + ys[b]) / 2);
		await expect
			.poll(() => settledScrollY(page))
			.toBeCloseTo((topA + topB) / 2, -0.5);

		// The position line follows a script's scroll with no script of its
		// own: in the next frame it is where the mapping puts it
		const box = await trackBox(page);
		const lineY = () =>
			page.evaluate(
				(top) =>
					new Promise<number>((resolve) => {
						requestAnimationFrame(() => {
							const line = document.querySelector(".position-line");
							resolve((line?.getBoundingClientRect().top ?? 0) - top);
						});
					}),
				box.top,
			);
		for (const f of [0, 0.25, 0.5, 1]) {
			await page.evaluate(
				({ topA, topB, f }) => window.scrollTo(0, topA + f * (topB - topA)),
				{ topA, topB, f },
			);
			expect(
				Math.abs((await lineY()) - (ys[a] + f * (ys[b] - ys[a]))),
			).toBeLessThan(1);
		}
	});

	test("the bubble names the day a press lands on, rows hidden by a search", async ({
		context,
		extensionId,
	}) => {
		const page = await context.newPage();
		// Per month: one 60-tab session with a single match (estimated at 60
		// rows, shown with 1) and ten 6-tab sessions that match in full
		const d = new Date();
		const at = (back: number, day: number) =>
			new Date(d.getFullYear(), d.getMonth() - back, day, 12).getTime();
		const data = [1, 2, 3, 4].flatMap((back) => [
			session(`big-${back}`, at(back, 20), 60, {
				tabs: Array.from({ length: 60 }, (_, i) => ({
					id: `big-${back}-tab-${i}`,
					title: i === 0 ? "zzz match" : `other ${i}`,
					url: `https://example.com/big/${back}/${i}`,
				})),
			}),
			...Array.from({ length: 10 }, (_, k) =>
				session(`zzz-${back}-${k}`, at(back, 10 - k), 6),
			),
		]);
		await openTimeline(page, extensionId, data);
		await page.goto(
			`chrome-extension://${extensionId}/src/timeline/index.html?q=zzz`,
		);
		await expect(page.locator(".session-card")).toHaveCount(44);
		await expect(page.locator(".mount-spacer")).toHaveCount(0);
		await settledScrollY(page);
		const ys = await labelYs(page);
		const [a, b] = [monthKey(2), monthKey(3)];
		expect(ys[a]).toBeDefined();
		const box = await trackBox(page);
		const x = box.left + box.width - 12;
		const bubble = page.locator(".pointer-carrier .bubble-title");

		const seen = new Set<string>();
		for (const f of [0.15, 0.4, 0.6, 0.85]) {
			const y = Math.round(ys[a] + f * (ys[b] - ys[a]));
			await page.mouse.move(x, box.top + y);
			await expect(bubble).toBeVisible();
			const title = (await bubble.textContent()) ?? "";
			await pressAt(page, y);
			await settledScrollY(page);
			await expect.poll(async () => titleOf(await dayAtTop(page))).toBe(title);
			seen.add(title);
		}
		// The points name different days across the month
		expect(seen.size).toBeGreaterThan(2);
	});

	test("while a scroll moves, the resting bubble names a day on screen", async ({
		context,
		extensionId,
	}) => {
		const page = await context.newPage();
		await openTimeline(page, extensionId, fourMonths());
		await expect(page.locator(".mount-spacer")).toHaveCount(0);
		await settledScrollY(page);
		await page.mouse.move(600, 400);
		for (let i = 0; i < 3; i++) {
			await page.mouse.wheel(0, 300);
			await page.waitForTimeout(60);
		}
		await expect.poll(() => panelShown(page)).toBe(true);
		await page.waitForTimeout(300);

		// One long smooth scroll; every frame, the bubble's day is on screen
		const samples = await page.evaluate(
			() =>
				new Promise<{ title: string; days: string[] }[]>((resolve) => {
					const out: { title: string; days: string[] }[] = [];
					const end = performance.now() + 1500;
					window.scrollTo({
						top: document.documentElement.scrollHeight,
						behavior: "smooth",
					});
					const sample = () => {
						const days = [
							...document.querySelectorAll<HTMLElement>(
								".card-slot[data-day]:not(.is-filtered-out)",
							),
						]
							.filter((el) => {
								const r = el.getBoundingClientRect();
								return r.bottom > 0 && r.top < window.innerHeight;
							})
							.map((el) => el.dataset.day ?? "");
						const title =
							document.querySelector(".marker-carrier .bubble-title")
								?.textContent ?? "";
						out.push({ title, days });
						if (performance.now() < end) requestAnimationFrame(sample);
						else resolve(out);
					};
					requestAnimationFrame(sample);
				}),
		);
		const wrong = samples.filter(
			(s) => !s.days.map(titleOf).includes(s.title.trim()),
		);
		expect(wrong).toEqual([]);
		expect(new Set(samples.map((s) => s.title)).size).toBeGreaterThan(2);
	});

	test("idle: no frames, timers or layouts once it has hidden", async ({
		context,
		extensionId,
	}) => {
		const page = await context.newPage();
		await openTimeline(page, extensionId, fourMonths());
		await expect(page.locator(".mount-spacer")).toHaveCount(0);
		await page.mouse.move(600, 400);
		for (let i = 0; i < 3; i++) {
			await page.mouse.wheel(0, 300);
			await page.waitForTimeout(60);
		}
		await expect.poll(() => panelShown(page)).toBe(true);
		await expect.poll(() => panelShown(page), { timeout: 3000 }).toBe(false);

		// Count every frame and timer the page asks for over 3 s
		await page.evaluate(() => {
			const w = window as unknown as Record<string, unknown>;
			const counts = { raf: 0, timeout: 0 };
			w.__idle = counts;
			const raf = window.requestAnimationFrame.bind(window);
			const timeout = window.setTimeout.bind(window);
			window.requestAnimationFrame = (cb) => {
				counts.raf++;
				return raf(cb);
			};
			window.setTimeout = ((
				cb: TimerHandler,
				ms?: number,
				...args: unknown[]
			) => {
				counts.timeout++;
				return timeout(cb, ms, ...args);
			}) as typeof window.setTimeout;
		});
		await page.waitForTimeout(3000);
		expect(
			await page.evaluate(
				() => (window as unknown as Record<string, unknown>).__idle,
			),
		).toEqual({ raf: 0, timeout: 0 });

		// A slow scripted scroll lays the page out no more than it would anyway
		const cdp = await context.newCDPSession(page);
		await cdp.send("Performance.enable");
		const layouts = async () =>
			(await cdp.send("Performance.getMetrics")).metrics.find(
				(m) => m.name === "LayoutCount",
			)?.value ?? 0;
		// The pointer over the left rail: rows passing under it would re-style
		await page.mouse.move(100, 700);
		await settledScrollY(page);
		const before = await layouts();
		await page.evaluate(async () => {
			for (let i = 0; i < 20; i++) {
				window.scrollBy(0, -10);
				await new Promise((r) => setTimeout(r, 50));
			}
		});
		expect((await layouts()) - before).toBeLessThanOrEqual(2);
		await cdp.detach();
	});
});
