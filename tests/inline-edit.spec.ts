import type { BrowserContext, Locator, Page } from "@playwright/test";
import type { Session, TabItem } from "../src/types/session";
import { expect, test } from "./fixtures";
import { readStoredSessions, seedSessions } from "./perf/harness";

/**
 * Roadmap F12: one-gesture tag and colour editing on a session card's
 * header — the colour dot's swatch menu (click, or press-drag-release),
 * the "+ tag" ghost pill with tag autocomplete, and the `tabist:card-edit`
 * event keyboard commands dispatch on a card.
 */

const TEST_ORIGIN = "https://tabist.test";

function tab(id: string): TabItem {
	return { id, url: `${TEST_ORIGIN}/${id}`, title: `Tab ${id}` };
}

function session(id: string, extra: Partial<Session> = {}): Session {
	const createdAt = Date.now() - 60_000;
	return {
		id,
		title: `Session ${id}`,
		createdAt,
		updatedAt: createdAt,
		tags: [],
		tabs: [tab(`${id}-a`), tab(`${id}-b`)],
		...extra,
	};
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

const card = (page: Page, id: string) =>
	page.locator(`.session-card[data-session-id='${id}']`);

const colorMenu = (page: Page) => page.locator(".color-menu[role='menu']");

async function storedSession(page: Page, id: string) {
	return (await readStoredSessions(page)).find((s) => s.id === id);
}

async function center(locator: Locator) {
	const box = await locator.boundingBox();
	if (!box) throw new Error("not laid out");
	return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/** Moves the pointer off every card. */
async function rest(page: Page) {
	await page.mouse.move(0, (page.viewportSize()?.height ?? 600) - 1);
}

test.describe("Inline edit: colour dot", () => {
	test("clicking the dot opens the swatch menu and picks a colour", async ({
		context,
		extensionId,
	}) => {
		const page = await openTimeline(context, extensionId, [
			session("s1", { color: "green" }),
		]);
		const c = card(page, "s1");
		const dot = c.locator(".session-color-dot");
		await dot.click();

		const menu = colorMenu(page);
		await expect(menu).toBeVisible();
		expect(await menu.evaluate((el) => el.matches(":popover-open"))).toBe(true);
		await expect(dot).toHaveAttribute("aria-expanded", "true");
		// The current colour is the checked radio
		await expect(
			menu.getByRole("menuitemradio", { name: "Color green" }),
		).toHaveAttribute("aria-checked", "true");
		// Swatches use the theme's --group-* tokens
		const groupBlue = await page.evaluate(() => {
			const probe = document.createElement("span");
			probe.style.color = "var(--group-blue)";
			document.body.append(probe);
			const color = getComputedStyle(probe).color;
			probe.remove();
			return color;
		});
		const blue = menu.getByRole("menuitemradio", { name: "Color blue" });
		await expect(blue).toHaveCSS("background-color", groupBlue);

		await blue.click();
		await expect(menu).toHaveCount(0);
		await expect(c).toHaveAttribute("data-color", "blue");
		await expect(c.locator(".session-color-dot")).toHaveClass(/dot-blue/);
		await expect
			.poll(async () => (await storedSession(page, "s1"))?.color)
			.toBe("blue");
	});

	test("a second click on the dot closes the menu without a change", async ({
		context,
		extensionId,
	}) => {
		const page = await openTimeline(context, extensionId, [
			session("s1", { color: "green" }),
		]);
		const dot = card(page, "s1").locator(".session-color-dot");
		await dot.click();
		await expect(colorMenu(page)).toBeVisible();
		await dot.click();
		await expect(colorMenu(page)).toHaveCount(0);
		await expect(card(page, "s1")).toHaveAttribute("data-color", "green");
	});

	test("press on the dot, drag onto a swatch and release picks it", async ({
		context,
		extensionId,
	}) => {
		const page = await openTimeline(context, extensionId, [
			session("s1", { color: "green" }),
		]);
		const c = card(page, "s1");
		const press = await center(c.locator(".session-color-dot"));
		await page.mouse.move(press.x, press.y);
		await page.mouse.down();
		const menu = colorMenu(page);
		await expect(menu).toBeVisible();

		const purple = await center(
			menu.getByRole("menuitemradio", { name: "Color purple" }),
		);
		await page.mouse.move(purple.x, purple.y, { steps: 5 });
		await page.mouse.up();

		await expect(menu).toHaveCount(0);
		await expect(c).toHaveAttribute("data-color", "purple");
		await expect
			.poll(async () => (await storedSession(page, "s1"))?.color)
			.toBe("purple");
	});

	test("an unset colour is an empty ring shown only on hover, and can be set", async ({
		context,
		extensionId,
	}) => {
		const page = await openTimeline(context, extensionId, [session("s1")]);
		const c = card(page, "s1");
		await rest(page);
		await expect(c.locator(".session-color-dot")).toHaveCount(0);
		const ring = c.locator(".session-color-ring");
		// Nothing at rest: invisible, and the meta stays one gap from the title
		await expect(ring).toHaveCSS("opacity", "0");
		const gap = async () => {
			const title = await c.locator(".session-title").boundingBox();
			const meta = await c.locator(".session-meta").boundingBox();
			if (!title || !meta) throw new Error("not laid out");
			return Math.round(meta.x - (title.x + title.width));
		};
		expect(await gap()).toBe(8);

		await c
			.locator(".session-sticky-header")
			.hover({ position: { x: 8, y: 8 } });
		await expect(ring).toHaveCSS("opacity", "1");
		await ring.click();
		await colorMenu(page)
			.getByRole("menuitemradio", { name: "Color red" })
			.click();
		await expect(c).toHaveAttribute("data-color", "red");
		await expect(c.locator(".session-color-ring")).toHaveCount(0);
	});

	test("keyboard: Enter opens the menu on the current colour, Esc returns focus", async ({
		context,
		extensionId,
	}) => {
		const page = await openTimeline(context, extensionId, [
			session("s1", { color: "cyan" }),
		]);
		const dot = card(page, "s1").locator(".session-color-dot");
		await dot.focus();
		await page.keyboard.press("Enter");
		const menu = colorMenu(page);
		await expect(menu).toBeVisible();
		await expect(
			menu.getByRole("menuitemradio", { name: "Color cyan" }),
		).toBeFocused();
		await page.keyboard.press("Escape");
		await expect(menu).toHaveCount(0);
		await expect(dot).toBeFocused();

		// Space on the dot, then the arrow keys and Enter pick a colour
		await page.keyboard.press(" ");
		await expect(menu).toBeVisible();
		await page.keyboard.press("ArrowDown");
		await page.keyboard.press("Enter");
		await expect(menu).toHaveCount(0);
		await expect(card(page, "s1")).not.toHaveAttribute("data-color", "cyan");
		await expect(
			card(page, "s1").locator(
				"button.session-color-dot, button.session-color-ring",
			),
		).toBeFocused();
	});

	test("keyboard: the arrow keys move around the swatch grid", async ({
		context,
		extensionId,
	}) => {
		// Grid (5 columns): blue green yellow red purple / orange cyan pink grey
		const page = await openTimeline(context, extensionId, [
			session("s1", { color: "green" }),
		]);
		const dot = card(page, "s1").locator(".session-color-dot");
		await dot.focus();
		await page.keyboard.press("Enter");
		const menu = colorMenu(page);
		await expect(menu).toBeVisible();
		const swatch = (name: string) =>
			menu.getByRole("menuitemradio", { name: `Color ${name}` });
		const clear = menu.getByRole("menuitem", { name: "Clear color" });
		await swatch("green").focus();

		const steps: [string, Locator][] = [
			["ArrowRight", swatch("yellow")],
			["ArrowLeft", swatch("green")],
			["ArrowLeft", swatch("blue")],
			// Left/Right wrap in reading order
			["ArrowLeft", swatch("grey")],
			["ArrowRight", swatch("blue")],
			// Down and Up keep the column
			["ArrowDown", swatch("orange")],
			["ArrowUp", swatch("blue")],
			["ArrowRight", swatch("green")],
			["ArrowRight", swatch("yellow")],
			["ArrowRight", swatch("red")],
			["ArrowRight", swatch("purple")],
			// The short last row: the column's swatch is missing, its last one
			["ArrowDown", swatch("grey")],
			// Down from the last row leaves the grid for the next item
			["ArrowDown", clear],
			// MenuSurface's roving focus takes over outside the grid
			["ArrowUp", swatch("grey")],
			["ArrowUp", swatch("red")],
			// Up from the first row wraps to the menu's last item
			["ArrowUp", clear],
		];
		for (const [key, target] of steps) {
			await page.keyboard.press(key);
			await expect(target).toBeFocused();
		}
		await page.keyboard.press("Escape");
		await expect(menu).toHaveCount(0);

		// The same grid inside ⋯ More actions › Color
		const c = card(page, "s1");
		await c.locator(".session-sticky-header").hover();
		await c.locator(".btn-more").click();
		const more = c.locator(".more-menu");
		await more.getByRole("menuitem", { name: "Color", exact: true }).click();
		const blue = more.getByRole("menuitemradio", { name: "Color blue" });
		await blue.focus();
		await page.keyboard.press("ArrowRight");
		await expect(
			more.getByRole("menuitemradio", { name: "Color green" }),
		).toBeFocused();
		await page.keyboard.press("ArrowUp");
		await expect(
			more.getByRole("menuitem", { name: "Color", exact: true }),
		).toBeFocused();
		await page.keyboard.press("ArrowDown");
		await expect(blue).toBeFocused();
	});

	test("near the viewport bottom a click on the dot only opens the menu, which follows the dot", async ({
		context,
		extensionId,
	}) => {
		const ids = ["s1", "s2", "s3", "s4", "s5", "s6"];
		const page = await openTimeline(
			context,
			extensionId,
			ids.map((id) => session(id, { color: "green" })),
		);
		await page.setViewportSize({ width: 1280, height: 480 });
		const c = card(page, "s3");
		const dot = c.locator(".session-color-dot");
		await c
			.locator(".session-sticky-header")
			.evaluate((el) => el.scrollIntoView({ block: "end" }));
		const viewportHeight = page.viewportSize()?.height ?? 0;
		const dotBox = await dot.boundingBox();
		if (!dotBox) throw new Error("not laid out");
		// No room for the menu under the dot
		expect(dotBox.y + dotBox.height).toBeGreaterThan(viewportHeight - 90);

		// A quick click a few px right of the dot, inside its hit area
		const press = await center(dot);
		await page.mouse.click(press.x + 6, press.y);
		const menu = colorMenu(page);
		await expect(menu).toBeVisible();
		await expect(c).toHaveAttribute("data-color", "green");
		// Above the dot (4 px away), never over it
		const side = async () => {
			const m = await menu.boundingBox();
			const d = await dot.boundingBox();
			if (!m || !d) throw new Error("not laid out");
			if (Math.round(d.y - (m.y + m.height)) === 4) return "above";
			if (Math.round(m.y - (d.y + d.height)) === 4) return "below";
			return "detached";
		};
		expect(await side()).toBe("above");

		// The open menu moves with the dot when the feed scrolls
		await page.mouse.wheel(0, 60);
		await expect
			.poll(async () => (await dot.boundingBox())?.y)
			.toBeLessThan(dotBox.y - 30);
		await expect(menu).toBeVisible();
		// Still beside it (it may flip back under the dot once there is room)
		await expect.poll(side).not.toBe("detached");
		await expect(c).toHaveAttribute("data-color", "green");
		await expect
			.poll(async () => (await storedSession(page, "s3"))?.color)
			.toBe("green");
	});
});

test.describe("Inline edit: tags", () => {
	const SESSIONS = [
		session("s1"),
		session("s2", { tags: ["research"] }),
		session("s3", { tags: ["reading", "research", "work"] }),
	];

	test("the ghost pill shows only on hover and takes no space at rest", async ({
		context,
		extensionId,
	}) => {
		const page = await openTimeline(context, extensionId, SESSIONS);
		await rest(page);
		for (const id of ["s1", "s3"]) {
			const ghost = card(page, id).locator(".tag-ghost");
			await expect(ghost).toHaveCSS("opacity", "0");
			expect((await ghost.boundingBox())?.width ?? 0).toBe(0);
		}
		const header = card(page, "s3").locator(".session-sticky-header");
		await header.hover({ position: { x: 8, y: 8 } });
		const ghost = card(page, "s3").locator(".tag-ghost");
		await expect(ghost).toHaveCSS("opacity", "1");
		await expect(ghost).toHaveText("tag");
	});

	test("the ghost pill opens the editor with suggestions; arrows and Enter pick one", async ({
		context,
		extensionId,
	}) => {
		const page = await openTimeline(context, extensionId, SESSIONS);
		const c = card(page, "s1");
		await c
			.locator(".session-sticky-header")
			.hover({ position: { x: 8, y: 8 } });
		await c.locator(".tag-ghost").click();

		const input = c.locator(".tag-input");
		await expect(input).toBeFocused();
		await expect(input).toHaveAttribute("role", "combobox");
		const list = page.getByRole("listbox", { name: "Existing tags" });
		await expect(list).toBeVisible();
		expect(await list.evaluate((el) => el.matches(":popover-open"))).toBe(true);
		// Most used first
		await expect(list.getByRole("option")).toHaveText([
			"#research2",
			"#reading1",
			"#work1",
		]);

		// Tags starting with the query before tags only containing it
		await input.fill("or");
		await expect(list.getByRole("option")).toHaveText(["#work1"]);
		await input.fill("#re");
		await expect(list.getByRole("option")).toHaveText([
			"#research2",
			"#reading1",
		]);
		await input.press("ArrowDown");
		await input.press("ArrowDown");
		await expect(list.getByRole("option", { selected: true })).toHaveText(
			"#reading1",
		);
		await input.press("Enter");

		await expect(input).toHaveCount(0);
		await expect(c.locator(".tag-pill")).toHaveText(["#reading"]);
		await expect
			.poll(async () => (await storedSession(page, "s1"))?.tags)
			.toEqual(["reading"]);
	});

	test("clicking a suggestion adds it; the session's own tags are not offered", async ({
		context,
		extensionId,
	}) => {
		const page = await openTimeline(context, extensionId, SESSIONS);
		const c = card(page, "s2");
		await c
			.locator(".session-sticky-header")
			.hover({ position: { x: 8, y: 8 } });
		await c.locator(".tag-ghost").click();
		const list = page.getByRole("listbox", { name: "Existing tags" });
		await expect(list.getByRole("option")).toHaveText(["#reading1", "#work1"]);
		await list.getByRole("option", { name: "#work" }).click();

		await expect(c.locator(".tag-input")).toHaveCount(0);
		await expect(c.locator(".tag-pill")).toHaveText(["#research", "#work"]);
	});

	test("Enter with nothing highlighted adds the typed tag", async ({
		context,
		extensionId,
	}) => {
		const page = await openTimeline(context, extensionId, SESSIONS);
		const c = card(page, "s1");
		await c
			.locator(".session-sticky-header")
			.hover({ position: { x: 8, y: 8 } });
		await c.locator(".tag-ghost").click();
		const input = c.locator(".tag-input");
		await input.fill("res");
		await input.press("Enter");
		await expect(c.locator(".tag-pill")).toHaveText(["#res"]);
	});

	test("the ghost pill stays clickable beside a long title and many tags", async ({
		context,
		extensionId,
	}) => {
		const tags = ["research", "reading-list", "work-in-progress", "later"];
		const page = await openTimeline(context, extensionId, [
			session("s1", {
				title: `A very long session title ${"that keeps going ".repeat(8)}`,
				tags,
			}),
		]);
		await page.setViewportSize({ width: 960, height: 700 });
		const c = card(page, "s1");
		await c
			.locator(".session-sticky-header")
			.hover({ position: { x: 8, y: 8 } });
		const ghost = c.locator(".tag-ghost");
		await expect(ghost).toHaveCSS("opacity", "1");
		// Clear of the revealed actions, not under them
		const ghostBox = await ghost.boundingBox();
		const actionsBox = await c.locator(".header-actions").boundingBox();
		if (!ghostBox || !actionsBox) throw new Error("not laid out");
		expect(ghostBox.x + ghostBox.width).toBeLessThanOrEqual(actionsBox.x);
		await ghost.click();
		const input = c.locator(".tag-input");
		await expect(input).toBeFocused();
		await input.fill("new");
		await input.press("Enter");
		await expect
			.poll(async () => (await storedSession(page, "s1"))?.tags)
			.toEqual([...tags, "new"]);
	});
});

test.describe("Inline edit: tabist:card-edit", () => {
	async function dispatch(page: Page, id: string, detail: unknown) {
		await page.evaluate(
			([sessionId, d]) => {
				document
					.querySelector(`[data-session-id='${sessionId}']`)
					?.dispatchEvent(
						new CustomEvent("tabist:card-edit", { detail: d, bubbles: false }),
					);
			},
			[id, detail] as const,
		);
	}

	test("rename, tag and color edits start from the event", async ({
		context,
		extensionId,
	}) => {
		const page = await openTimeline(context, extensionId, [
			session("s1"),
			session("s2", { tags: ["research"] }),
		]);
		const c = card(page, "s1");

		await dispatch(page, "s1", { kind: "color", color: "orange" });
		await expect(c).toHaveAttribute("data-color", "orange");
		await dispatch(page, "s1", { kind: "color", color: null });
		await expect(c).not.toHaveAttribute("data-color", /.*/);
		await expect
			.poll(async () => (await storedSession(page, "s1"))?.color)
			.toBeUndefined();

		// Not a colour: ignored. A colour edit shows at once (the store
		// patches the list before persisting), so the render that brings
		// the rename input, asked for after it, would show it too
		await dispatch(page, "s1", { kind: "color", color: "magenta" });
		await dispatch(page, "s1", { kind: "rename" });
		const title = c.locator(".title-input");
		await expect(title).toBeFocused();
		await expect(c).not.toHaveAttribute("data-color", /.*/);
		await title.fill("Renamed");
		await title.press("Enter");
		await expect(c.locator(".session-title")).toHaveText("Renamed");
		await expect
			.poll(async () => {
				const s = await storedSession(page, "s1");
				return [s?.title, s?.color];
			})
			.toEqual(["Renamed", undefined]);

		await dispatch(page, "s1", { kind: "tag" });
		const input = c.locator(".tag-input");
		await expect(input).toBeFocused();
		await expect(
			page.getByRole("listbox", { name: "Existing tags" }).getByRole("option"),
		).toHaveText(["#research1"]);
		await input.press("Escape");
		await expect(input).toHaveCount(0);
		await expect(card(page, "s2").locator(".tag-input")).toHaveCount(0);
	});
});
