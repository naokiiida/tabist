import { expect, test } from "@playwright/test";
import { effectScope, shallowRef } from "vue";
import {
	mountedGroups,
	unmountedHeight,
	useFeedMount,
} from "../src/timeline/composables/useFeedMount";
import { CARD_CHROME_HEIGHT, ROW_HEIGHT } from "../src/timeline/layout";
import type { Session } from "../src/types/session";
import type { TimelineGroup } from "../src/utils/sessions";

/**
 * FEED_MOUNT (I9) as `useFeedMount` implements it, run in Node against
 * stand-ins for the idle, frame and scroll APIs: `ensureMounted` and
 * `mountAll` may come before `start()` (a command reacting to the sessions
 * loading while App still waits for the live window), and the feed must
 * still mount to the end.
 */

const ROWS_PER_SESSION = 20;
const SESSIONS = 12;

/** Installs the browser stand-ins; `restore()` removes them again. */
function installBrowser() {
	const g = globalThis as Record<string, unknown>;
	const names = [
		"window",
		"requestIdleCallback",
		"cancelIdleCallback",
		"requestAnimationFrame",
		"cancelAnimationFrame",
		"addEventListener",
		"removeEventListener",
	] as const;
	const saved = Object.fromEntries(names.map((n) => [n, g[n]]));
	const scrollListeners = new Set<unknown>();
	const later = (cb: () => void) => setTimeout(cb, 0) as unknown as number;

	g.window = { innerHeight: 300 };
	g.requestIdleCallback = later;
	g.cancelIdleCallback = clearTimeout;
	g.requestAnimationFrame = later;
	g.cancelAnimationFrame = clearTimeout;
	g.addEventListener = (_type: string, fn: unknown) => scrollListeners.add(fn);
	g.removeEventListener = (_type: string, fn: unknown) =>
		scrollListeners.delete(fn);

	return {
		scrollListeners,
		restore() {
			for (const [k, v] of Object.entries(saved)) {
				if (v === undefined) delete g[k];
				else g[k] = v;
			}
		},
	};
}

function makeFeed() {
	const sessions: Session[] = Array.from({ length: SESSIONS }, (_, i) => ({
		id: `s${i}`,
		title: `Session ${i}`,
		createdAt: 0,
		updatedAt: 0,
		tags: [],
		tabs: Array.from({ length: ROWS_PER_SESSION }, (_, j) => ({
			id: `t${i}-${j}`,
			url: `https://tabist.test/${i}/${j}`,
			title: `Tab ${j}`,
		})),
	}));
	const groups: TimelineGroup[] = [
		{ id: "g1", kind: "today", label: "Today", sessions, tabCount: 0 },
	] as TimelineGroup[];

	// useProgressiveMount registers onUnmounted; outside a component Vue
	// only warns about it
	const warn = console.warn;
	console.warn = () => {};
	const scope = effectScope();
	const feed = scope.run(() =>
		useFeedMount({
			sessions: shallowRef(sessions),
			groups: shallowRef(groups),
		}),
	);
	console.warn = warn;
	if (!feed) throw new Error("useFeedMount returned nothing");
	return { feed, groups, scope };
}

/** True when the session's card and every one of its rows is mounted. */
function isFullyMounted(
	groups: TimelineGroup[],
	limit: number,
	sessionId: string,
): boolean {
	return mountedGroups(groups, limit).some(({ cards }) =>
		cards.some((c) => c.session.id === sessionId && c.rowLimit === undefined),
	);
}

test.describe("useFeedMount", () => {
	let browser: ReturnType<typeof installBrowser>;

	test.beforeEach(() => {
		browser = installBrowser();
	});
	test.afterEach(() => browser.restore());

	test("ensureMounted before start() mounts the card, and the rest still follows", async () => {
		const { feed, groups, scope } = makeFeed();
		const { context } = feed;
		const deep = "s8"; // far below a 300px first screen

		await context.ensureMounted(deep);
		expect(isFullyMounted(groups, context.limit.value, deep)).toBe(true);
		expect(context.allMounted.value).toBe(false);
		const raised = context.limit.value;

		feed.start();
		// The first screen never lowers what was raised
		expect(context.limit.value).toBeGreaterThanOrEqual(raised);
		expect(browser.scrollListeners.size).toBe(1);

		await expect.poll(() => context.allMounted.value).toBe(true);
		expect(browser.scrollListeners.size).toBe(0);
		scope.stop();
	});

	test("ensureMounted covering everything before start() still finishes", async () => {
		const { feed, groups, scope } = makeFeed();
		const { context } = feed;
		const last = `s${SESSIONS - 1}`;

		await context.ensureMounted(last);
		expect(isFullyMounted(groups, context.limit.value, last)).toBe(true);

		feed.start();
		await expect.poll(() => context.allMounted.value).toBe(true);
		scope.stop();
	});

	test("mountAll before start() stays mounted; start() adds nothing", async () => {
		const { feed, scope } = makeFeed();
		const { context } = feed;

		context.mountAll();
		expect(context.allMounted.value).toBe(true);
		feed.start();
		expect(context.allMounted.value).toBe(true);
		expect(browser.scrollListeners.size).toBe(0);
		scope.stop();
	});

	test("after start(), ensureMounted mounts a card below the first screen at once", async () => {
		const { feed, groups, scope } = makeFeed();
		const { context } = feed;

		feed.start();
		expect(isFullyMounted(groups, context.limit.value, "s5")).toBe(false);
		await context.ensureMounted("s5");
		expect(isFullyMounted(groups, context.limit.value, "s5")).toBe(true);
		// A second start() is a no-op
		const limit = context.limit.value;
		feed.start();
		expect(context.limit.value).toBe(limit);

		await expect.poll(() => context.allMounted.value).toBe(true);
		scope.stop();
	});
});

test.describe("unmountedHeight", () => {
	const card = (rows: number) => CARD_CHROME_HEIGHT + rows * ROW_HEIGHT;
	const groups: TimelineGroup[] = [
		{
			id: "g1",
			kind: "today",
			label: "Today",
			tabCount: 0,
			sessions: Array.from({ length: SESSIONS }, (_, i) => ({
				id: `s${i}`,
				title: `Session ${i}`,
				createdAt: 0,
				updatedAt: 0,
				tags: [],
				tabs: Array.from({ length: ROWS_PER_SESSION }, (_, j) => ({
					id: `t${i}-${j}`,
					url: `https://tabist.test/${i}/${j}`,
					title: `Tab ${j}`,
				})),
			})),
		},
	];

	test("stands in for every unmounted card and row", () => {
		expect(unmountedHeight(groups, 0)).toBe(SESSIONS * card(ROWS_PER_SESSION));
		// Half of the second card's rows are in
		expect(unmountedHeight(groups, ROWS_PER_SESSION * 1.5)).toBe(
			(ROWS_PER_SESSION / 2) * ROW_HEIGHT +
				(SESSIONS - 2) * card(ROWS_PER_SESSION),
		);
		expect(unmountedHeight(groups, Number.POSITIVE_INFINITY)).toBe(0);
	});

	test("counts only the sessions a filtered view shows", () => {
		// Every other session is shown (s0, s2, ...)
		const shown = (s: Session) => Number(s.id.slice(1)) % 2 === 0;
		// The first two cards are mounted: five shown cards are left
		expect(unmountedHeight(groups, 2 * ROWS_PER_SESSION, shown)).toBe(
			(SESSIONS / 2 - 1) * card(ROWS_PER_SESSION),
		);
		// A hidden card mounted halfway adds nothing
		expect(unmountedHeight(groups, ROWS_PER_SESSION * 1.5, shown)).toBe(
			(SESSIONS / 2 - 1) * card(ROWS_PER_SESSION),
		);
	});
});
