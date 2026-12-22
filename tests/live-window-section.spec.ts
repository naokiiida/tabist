import type { BrowserContext, Page } from "@playwright/test";
import type { Session, TabItem } from "../src/types/session";
import { expect, test, useClassicPalette } from "./fixtures";
import { seedSessions } from "./perf/harness";

/**
 * LiveWindowSection after the timeline split
 * (docs/plans/2026-12-06-component-refactor.md §5 A): the window id on a
 * window holding only the index tab, and the drop path (decodeTabDrag →
 * `open-url` → useWindowCommands.openUrl) with its drop highlight.
 */

const TEST_ORIGIN = "https://tabist.test";

function tab(id: string): TabItem {
	return { id, url: `${TEST_ORIGIN}/${id}`, title: `Tab ${id}` };
}

function session(id: string, tabs: TabItem[]): Session {
	const createdAt = Date.now() - 60_000;
	return {
		id,
		title: `Session ${id}`,
		createdAt,
		updatedAt: createdAt,
		tags: [],
		tabs,
	};
}

const indexUrl = (extensionId: string) =>
	`chrome-extension://${extensionId}/src/timeline/index.html`;

async function openTimeline(
	context: BrowserContext,
	extensionId: string,
	sessions: Session[],
): Promise<Page> {
	const page = await context.newPage();
	await page.emulateMedia({
		colorScheme: "light",
		reducedMotion: "no-preference",
	});
	await page.goto(indexUrl(extensionId));
	await seedSessions(page, sessions);
	await useClassicPalette(page);
	await page.reload();
	await expect(page.locator(".session-card")).toHaveCount(sessions.length);
	return page;
}

const DROP_PROPS = [
	"outline-style",
	"outline-width",
	"outline-color",
	"outline-offset",
	"background-color",
] as const;

test.describe("Live window section", () => {
	test("a window holding only the index tab still carries its id", async ({
		context,
		extensionId,
	}) => {
		const opener = await context.newPage();
		await opener.goto(indexUrl(extensionId));
		const [page] = await Promise.all([
			context.waitForEvent("page"),
			opener.evaluate(
				(url) => chrome.windows.create({ url, focused: true }),
				indexUrl(extensionId),
			),
		]);
		await page.waitForLoadState();

		const section = page.locator(".active-window-section");
		// Nothing else open: one quiet line with a drop hint; Save and Sleep
		// stay in place, disabled
		await expect(section).toHaveClass(/is-empty/);
		await expect(section.locator(".empty-hint")).toHaveText(
			"No other tabs. Drop a saved tab here to open it.",
		);
		await expect(section.locator(".btn-save")).toBeDisabled();
		await expect(section.locator(".btn-sleep")).toBeDisabled();
		const windowId = await page.evaluate(
			async () => (await chrome.tabs.getCurrent())?.windowId,
		);
		expect(windowId).toBeGreaterThan(0);
		await expect(section).toHaveAttribute("data-window-id", String(windowId));
	});

	test("dropping a saved row opens its URL in the window, highlighted while over it", async ({
		context,
		extensionId,
	}) => {
		await context.route(`${TEST_ORIGIN}/**`, (route) =>
			route.fulfill({ contentType: "text/html", body: "<title>Web</title>" }),
		);
		const page = await openTimeline(context, extensionId, [
			session("s1", [tab("a"), tab("b")]),
		]);
		const section = page.locator(".active-window-section");
		await expect(section).toBeVisible();
		const dropped = `${TEST_ORIGIN}/b`;
		const liveRow = page.locator(
			`.active-tab-row a.tab-title[href="${dropped}"]`,
		);
		await expect(liveRow).toHaveCount(0);

		const source = page.locator(".session-card .tab-item").nth(1);
		const target = await section.elementHandle();
		const highlight = await source.evaluate(
			(src, { tgt, props }) => {
				if (!tgt) throw new Error("drop target not found");
				const dataTransfer = new DataTransfer();
				const fire = (el: Element, type: string) =>
					el.dispatchEvent(
						new DragEvent(type, {
							bubbles: true,
							cancelable: true,
							dataTransfer,
						}),
					);
				fire(src, "dragstart");
				fire(tgt, "dragenter");
				fire(tgt, "dragover");
				// Vue patches the class on the next microtask flush
				return Promise.resolve().then(() => {
					const cs = getComputedStyle(tgt);
					const styles = Object.fromEntries(
						props.map((p) => [p, cs.getPropertyValue(p)]),
					);
					const active = tgt.classList.contains("is-drop-active");
					fire(tgt, "drop");
					fire(src, "dragend");
					return { active, styles };
				});
			},
			{ tgt: target, props: [...DROP_PROPS] },
		);

		expect(highlight).toEqual({ active: true, styles: EXPECTED_DROP_ACTIVE });
		await expect(section).not.toHaveClass(/is-drop-active/);

		// A tab with the dropped URL opens, and the live list shows it
		await expect
			.poll(() =>
				page.evaluate(
					async (url) => (await chrome.tabs.query({ url })).length,
					dropped,
				),
			)
			.toBe(1);
		await page.bringToFront();
		await expect(liveRow).toHaveCount(1);
		// The saved row stays where it was (a drop on the window copies)
		await expect(page.locator(".session-card .tab-item")).toHaveCount(2);
	});
});

// `.active-window-section.is-drop-active`, recorded on main (v0.8.0, before
// the split), light theme
const EXPECTED_DROP_ACTIVE: Record<string, string> = {
	"outline-style": "dashed",
	"outline-width": "2px",
	"outline-color": "rgb(2, 132, 199)",
	"outline-offset": "-2px",
	"background-color": "rgb(248, 250, 252)",
};
