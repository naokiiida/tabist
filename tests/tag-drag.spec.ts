import type { BrowserContext, Locator, Page } from "@playwright/test";
import type { Session, TabItem } from "../src/types/session";
import { expect, test } from "./fixtures";
import { readStoredSessions, seedSessions } from "./perf/harness";

/**
 * Dragging a tag from the left rail onto a saved session tags it (TODO §6).
 * The drag has its own type, so the rows (which take saved tabs) and the
 * live window (which opens them) ignore it; a session that has the tag
 * already refuses the drop.
 */

function tab(id: string): TabItem {
	return { id, url: `https://tabist.test/${id}`, title: `Tab ${id}` };
}

const BASE = Date.now() - 3600_000;

function session(id: string, tags: string[], tabs: TabItem[], age = 0) {
	const createdAt = BASE - age * 60_000;
	return {
		id,
		title: `Session ${id}`,
		createdAt,
		updatedAt: createdAt,
		tags,
		tabs,
	} satisfies Session;
}

async function openTimeline(
	context: BrowserContext,
	extensionId: string,
	sessions: Session[],
): Promise<Page> {
	const page = await context.newPage();
	await page.goto(`chrome-extension://${extensionId}/src/timeline/index.html`);
	await seedSessions(page, sessions);
	await page.reload();
	await expect(page.locator(".session-card")).toHaveCount(sessions.length);
	return page;
}

interface DragResult {
	/** `data-tag-drop` on each listed card while over the target */
	marks: (string | null)[];
	/** The target's dragover was cancelled (a drop is allowed) */
	accepted: boolean;
	/** Rows marked as a tab drop target meanwhile */
	rowMarkers: number;
	/** The live window showed itself as a drop target meanwhile */
	liveActive: boolean;
}

/**
 * Drags `source` onto `target` with DragEvents sharing one DataTransfer (as
 * safety-net.spec's rows: native drags in headless Chromium start
 * unreliably), reading the drop affordance of `cards` before the drop.
 */
async function drag(
	source: Locator,
	target: Locator,
	cards: Locator,
	{ drop = true } = {},
): Promise<DragResult> {
	const tgt = await target.elementHandle();
	const cardEls = await cards.elementHandles();
	return source.evaluate(
		(src, { tgt, cardEls, drop }) => {
			if (!tgt) throw new Error("drop target not found");
			const dataTransfer = new DataTransfer();
			const rect = tgt.getBoundingClientRect();
			const fire = (el: Element, type: string) =>
				el.dispatchEvent(
					new DragEvent(type, {
						bubbles: true,
						cancelable: true,
						dataTransfer,
						clientX: rect.left + 40,
						clientY: rect.top + rect.height / 4,
					}),
				);
			fire(src, "dragstart");
			fire(tgt, "dragenter");
			const accepted = !fire(tgt, "dragover");
			return Promise.resolve().then(() => {
				const result = {
					marks: cardEls.map((c) =>
						(c as Element).getAttribute("data-tag-drop"),
					),
					accepted,
					rowMarkers: document.querySelectorAll(
						".drop-target-before, .drop-target-after",
					).length,
					liveActive: !!document.querySelector(
						".active-window-section.is-drop-active",
					),
				};
				if (drop && accepted) fire(tgt, "drop");
				else fire(tgt, "dragleave");
				fire(src, "dragend");
				return result;
			});
		},
		{ tgt, cardEls, drop },
	);
}

const railTag = (page: Page, tag: string) =>
	page.locator(`.tag-item[data-tag="${tag}"]`);
const card = (page: Page, id: string) =>
	page.locator(`.session-card[data-session-id="${id}"]`);
const tagsOf = async (page: Page) =>
	Object.fromEntries(
		(await readStoredSessions(page)).map((s) => [s.id, s.tags]),
	);

test.describe("drag a tag from the rail", () => {
	test("dropping a tag on a session header tags it", async ({
		context,
		extensionId,
	}) => {
		const page = await openTimeline(context, extensionId, [
			session("s1", ["work"], [tab("a")], 0),
			session("s2", [], [tab("b")], 10),
		]);
		const source = railTag(page, "work");
		await expect(source).toHaveAttribute("draggable", "true");

		const result = await drag(
			source,
			card(page, "s2").locator(".session-sticky-header"),
			page.locator(".session-card"),
		);
		expect(result).toEqual({
			marks: [null, "add"],
			accepted: true,
			rowMarkers: 0,
			liveActive: false,
		});

		await expect(card(page, "s2").locator(".tag-pill")).toContainText(["work"]);
		await expect
			.poll(() => tagsOf(page))
			.toEqual({ s1: ["work"], s2: ["work"] });
		// The affordance is gone after the drop, and the rail counts it
		await expect(page.locator(".session-card[data-tag-drop]")).toHaveCount(0);
		await expect(railTag(page, "work").locator(".nav-badge")).toHaveText("2");
	});

	test("a session that has the tag refuses the drop; nothing changes", async ({
		context,
		extensionId,
	}) => {
		const page = await openTimeline(context, extensionId, [
			session("s1", ["work", "read"], [tab("a")], 0),
		]);
		const result = await drag(
			railTag(page, "work"),
			card(page, "s1").locator(".session-sticky-header"),
			page.locator(".session-card"),
		);
		expect(result.marks).toEqual(["present"]);
		expect(result.accepted).toBe(false);
		await expect(page.locator(".session-card[data-tag-drop]")).toHaveCount(0);

		// Even a drop that lands (a row's list cancels dragover) is a no-op
		await drag(
			railTag(page, "work"),
			card(page, "s1").locator(".tab-item").first(),
			page.locator(".session-card"),
		);
		await page.waitForTimeout(400);
		expect(await tagsOf(page)).toEqual({ s1: ["work", "read"] });
		await expect(card(page, "s1").locator(".tag-pill")).toHaveCount(2);
	});

	test("over a session's rows a tag tags the session, not a tab drop", async ({
		context,
		extensionId,
	}) => {
		const page = await openTimeline(context, extensionId, [
			session("s1", ["work"], [tab("a")], 0),
			session("s2", [], [tab("b"), tab("c")], 10),
		]);
		const result = await drag(
			railTag(page, "work"),
			card(page, "s2").locator(".tab-item").nth(1),
			page.locator(".session-card"),
		);
		// No row marker (it is not a tab being placed), the card is marked
		expect(result).toMatchObject({
			marks: [null, "add"],
			rowMarkers: 0,
			accepted: true,
		});
		await expect
			.poll(() => tagsOf(page))
			.toEqual({ s1: ["work"], s2: ["work"] });
		// The rows stayed where they were
		const stored = await readStoredSessions(page);
		expect(stored.map((s) => s.tabs.map((t) => t.id))).toEqual([
			["a"],
			["b", "c"],
		]);
	});

	test("the live window ignores a tag", async ({ context, extensionId }) => {
		const page = await openTimeline(context, extensionId, [
			session("s1", ["work"], [tab("a")], 0),
		]);
		const section = page.locator(".active-window-section");
		await expect(section).toBeVisible();
		const before = await page.evaluate(
			async () => (await chrome.tabs.query({})).length,
		);
		const result = await drag(
			railTag(page, "work"),
			section,
			page.locator(".session-card"),
		);
		expect(result).toMatchObject({ accepted: false, liveActive: false });
		await page.waitForTimeout(400);
		expect(
			await page.evaluate(async () => (await chrome.tabs.query({})).length),
		).toBe(before);
	});

	test("a saved row still moves between sessions", async ({
		context,
		extensionId,
	}) => {
		const page = await openTimeline(context, extensionId, [
			session("s1", ["work"], [tab("a"), tab("x")], 0),
			session("s2", [], [tab("b")], 10),
		]);
		const result = await drag(
			card(page, "s1").locator(".tab-item").first(),
			card(page, "s2").locator(".tab-item").first(),
			page.locator(".session-card"),
		);
		// A tab drag marks the row, never the card as a tag drop
		expect(result).toMatchObject({ marks: [null, null], rowMarkers: 1 });
		await expect
			.poll(async () =>
				(await readStoredSessions(page)).map((s) => s.tabs.map((t) => t.id)),
			)
			.toEqual([["x"], ["a", "b"]]);
		expect(await tagsOf(page)).toEqual({ s1: ["work"], s2: [] });
	});
});
