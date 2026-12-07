import type { BrowserContext, Locator, Page } from "@playwright/test";
import type { Session, TabItem } from "../src/types/session";
import { expect, test } from "./fixtures";
import { seedSessions } from "./perf/harness";

/**
 * "Copy" split button (roadmap W2 F8): the primary part copies in the
 * last-used format (`tabist:copy_format`, default Markdown list), the
 * chevron or a held press opens the "Copy as" menu, and the session cards
 * and the batch bar share the preference.
 */

const KEY = "tabist:copy_format";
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

const SESSIONS = [session("s1", [tab("a"), tab("b")])];

/** Opens the index tab showing `SESSIONS`, with `preference` stored if given. */
async function openTimeline(
	context: BrowserContext,
	extensionId: string,
	preference?: unknown,
): Promise<Page> {
	const page = await context.newPage();
	await page.goto(`chrome-extension://${extensionId}/src/timeline/index.html`);
	await seedSessions(page, SESSIONS);
	if (preference !== undefined) {
		await page.evaluate(
			([key, value]) => chrome.storage.local.set({ [key as string]: value }),
			[KEY, preference],
		);
	}
	await page.reload();
	await expect(page.locator(".session-card")).toHaveCount(SESSIONS.length);
	return page;
}

/** The card's split control, its header hovered so the actions show. */
async function cardCopy(page: Page): Promise<Locator> {
	const card = page.locator(".session-card").first();
	await card.locator(".session-sticky-header").hover();
	return card.locator(".export-menu-container");
}

function readClipboard(page: Page): Promise<string> {
	return page.evaluate(() => navigator.clipboard.readText());
}

function writeClipboard(page: Page, text: string): Promise<void> {
	return page.evaluate((t) => navigator.clipboard.writeText(t), text);
}

function storedPreference(page: Page): Promise<unknown> {
	return page.evaluate(
		async (key) => (await chrome.storage.local.get(key))[key],
		KEY,
	);
}

test.describe("Copy split button", () => {
	test("primary copies the last-used format, remembered across a reload", async ({
		context,
		extensionId,
	}) => {
		const page = await openTimeline(context, extensionId);
		let control = await cardCopy(page);
		const primary = control.locator(".btn-copy-primary");

		// Nothing recorded yet: Markdown list
		await expect(primary.locator(".copy-format-chip")).toHaveText("MD list");
		await primary.click();
		await expect(control.locator(".export-toast")).toContainText(
			"Copied as markdown-list",
		);
		expect(await readClipboard(page)).toBe(
			"### Session s1\n\n- [Tab a](https://tabist.test/a)\n- [Tab b](https://tabist.test/b)",
		);
		// The primary click never opens the menu
		await expect(page.locator(".dropdown-item")).toHaveCount(0);

		// The chevron opens the menu; choosing CSV copies and becomes the default
		const chevron = control.locator(".btn-icon.btn-copy-as");
		await expect(chevron).toHaveAttribute("aria-haspopup", "menu");
		await chevron.click();
		await expect(chevron).toHaveAttribute("aria-expanded", "true");
		await page
			.locator(".dropdown-item", { hasText: "CSV Spreadsheet" })
			.click();
		await expect(page.locator(".dropdown-item")).toHaveCount(0);
		expect(await readClipboard(page)).toContain('"Title","URL"');
		await expect(primary.locator(".copy-format-chip")).toHaveText("CSV");
		await expect
			.poll(() => storedPreference(page))
			.toEqual({ last: "csv", counts: { "markdown-list": 1, csv: 1 } });

		// After a reload the primary copies CSV again
		await page.reload();
		await expect(page.locator(".session-card")).toHaveCount(1);
		control = await cardCopy(page);
		await expect(
			control.locator(".btn-copy-primary .copy-format-chip"),
		).toHaveText("CSV");
		await writeClipboard(page, "before");
		await control.locator(".btn-copy-primary").click();
		await expect
			.poll(() => readClipboard(page))
			.toBe(
				'"Title","URL"\n"Tab a","https://tabist.test/a"\n"Tab b","https://tabist.test/b"',
			);
		await expect(control.locator(".export-toast")).toContainText(
			"Copied as csv",
		);
	});

	test("the primary reads as one label, the format quieter, not a chip", async ({
		context,
		extensionId,
	}) => {
		const page = await openTimeline(context, extensionId);
		const control = await cardCopy(page);
		const primary = control.locator(".btn-copy-primary");
		const format = primary.locator(".copy-format-chip");
		// The accessible name and tooltip still state the format
		await expect(primary).toHaveAccessibleName("Copy MD list");
		await expect(primary).toHaveAttribute(
			"data-tip",
			"Copy as MD list; hold for other formats",
		);
		// Plain text after "Copy": no fill, no box, a quieter colour
		await expect(format).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
		await expect(format).toHaveCSS("padding-left", "0px");
		const [copyColor, formatColor] = await primary.evaluate((el) => {
			const [copy, fmt] = el.querySelectorAll("span");
			return [getComputedStyle(copy).color, getComputedStyle(fmt).color];
		});
		expect(formatColor).not.toBe(copyColor);
		// At rest the card's control has no frame, like Restore beside it
		await page.mouse.move(0, 0);
		await expect(control.locator(".split-button")).toHaveCSS(
			"border-top-color",
			"rgba(0, 0, 0, 0)",
		);
		// Hover lights only the part under the pointer, as Restore's does (the
		// header shows its actions while hovered)
		await cardCopy(page);
		await primary.hover();
		await expect(primary).not.toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
		await expect(control.locator(".split-button")).toHaveCSS(
			"border-top-color",
			"rgba(0, 0, 0, 0)",
		);
	});

	test("counts order the menu, most-copied first", async ({
		context,
		extensionId,
	}) => {
		const page = await openTimeline(context, extensionId, {
			last: "markdown-list",
			counts: { json: 5, "text-table": 2, "markdown-list": 1 },
		});
		const control = await cardCopy(page);
		// The chip follows `last`, not the counts
		await expect(
			control.locator(".btn-copy-primary .copy-format-chip"),
		).toHaveText("MD list");
		await control.locator(".btn-copy-as").click();
		const labels = await page
			.locator(".dropdown-item .fmt-label")
			.allTextContents();
		expect(labels.slice(0, 3)).toEqual([
			"JSON Data",
			"Plain Text Table",
			"Markdown List (- [Title](url))",
		]);
		// The rest keep their default order
		expect(labels.slice(3)).toEqual([
			"Markdown Table (| Title | URL |)",
			"Plain Text List",
			"HTML List (<ul><li>)",
			"HTML Table (<table>)",
			"CSV Spreadsheet",
		]);
	});

	test("holding the primary opens the menu at the pointer without copying", async ({
		context,
		extensionId,
	}) => {
		const page = await openTimeline(context, extensionId);
		const control = await cardCopy(page);
		const primary = control.locator(".btn-copy-primary");
		await writeClipboard(page, "untouched");

		const box = await primary.boundingBox();
		if (!box) throw new Error("primary button not laid out");
		await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
		await page.mouse.down();
		await expect(page.locator(".dropdown-item").first()).toBeVisible();
		await page.mouse.up();

		// The release did not copy, and the menu stays open to choose from
		await page.waitForTimeout(100);
		expect(await readClipboard(page)).toBe("untouched");
		await expect(page.locator(".dropdown-item").first()).toBeVisible();
		expect(await storedPreference(page)).toBeUndefined();

		// A choice from the held-open menu copies as usual
		await page.locator(".dropdown-item", { hasText: "Markdown Table" }).click();
		await expect.poll(() => readClipboard(page)).toContain("| Title | URL |");

		// A quick click afterwards copies (the hold is over)
		await cardCopy(page);
		await primary.click();
		await expect(page.locator(".dropdown-item")).toHaveCount(0);
		await expect
			.poll(() => readClipboard(page))
			.toContain("| Tab a | https://tabist.test/a |");
	});

	test("releasing a hold on the batch primary does not copy", async ({
		context,
		extensionId,
	}) => {
		// The batch menu has no backdrop, so the release clicks the primary
		// itself: only the held-press guard keeps it from copying
		const page = await openTimeline(context, extensionId);
		const bar = page.locator(".batch-action-bar");
		await page.locator(".session-card .tab-checkbox").first().check();
		await expect(bar).toBeVisible();
		await writeClipboard(page, "untouched");

		// hover() waits out the bar's slide-up, which would otherwise move the
		// button from under the pointer (pointerleave cancels the hold)
		const primary = bar.locator(".btn-copy-primary");
		await primary.hover();
		await page.mouse.down();
		await expect(page.locator(".batch-copy-item").first()).toBeVisible();
		await page.mouse.up();

		await page.waitForTimeout(100);
		expect(await readClipboard(page)).toBe("untouched");
		// The release did not light-dismiss the held-open menu either
		await expect(page.locator(".batch-copy-item").first()).toBeVisible();
		// A copy would have ended the selection
		await expect(bar).toBeVisible();
		expect(await storedPreference(page)).toBeUndefined();

		// The guard is used up: the next click copies (Esc would clear the
		// selection, so the chevron closes the menu)
		await bar.locator(".btn-copy-as").click();
		await expect(page.locator(".batch-copy-item")).toHaveCount(0);
		await primary.click();
		await expect
			.poll(() => readClipboard(page))
			.toContain("[Tab a](https://tabist.test/a)");
		await expect(bar).toHaveCount(0);
	});

	test("the batch bar shares the preference with the cards", async ({
		context,
		extensionId,
	}) => {
		const page = await openTimeline(context, extensionId, {
			last: "markdown-table",
			counts: { "markdown-table": 3 },
		});
		const bar = page.locator(".batch-action-bar");
		const checkboxes = page.locator(".session-card .tab-checkbox");

		await checkboxes.first().check();
		await expect(bar).toBeVisible();
		const batchPrimary = bar.locator(".btn-copy-primary");
		await expect(batchPrimary.locator(".copy-format-chip")).toHaveText(
			"MD table",
		);
		await batchPrimary.click();
		await expect
			.poll(() => readClipboard(page))
			.toBe(
				"| Title | URL |\n| :--- | :--- |\n| Tab a | https://tabist.test/a |",
			);
		await expect(page.locator(".global-toast")).toContainText(
			"Copied 1 tab(s) as Markdown table",
		);
		// Copying ends the selection
		await expect(bar).toHaveCount(0);

		// A format chosen in the batch menu becomes the cards' default too
		await checkboxes.nth(1).check();
		await bar.locator(".btn-batch-export").click();
		await page.locator(".batch-copy-item", { hasText: "Plain text" }).click();
		await expect
			.poll(() => readClipboard(page))
			.toBe("Tab b - https://tabist.test/b");
		const control = await cardCopy(page);
		await expect(
			control.locator(".btn-copy-primary .copy-format-chip"),
		).toHaveText("Text list");
		await control.locator(".btn-copy-primary").click();
		await expect
			.poll(() => readClipboard(page))
			.toBe(
				"Session s1\n==========\nTab a - https://tabist.test/a\nTab b - https://tabist.test/b",
			);
	});
});
