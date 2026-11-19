import type { BrowserContext, Page } from "@playwright/test";
import type { Session } from "../src/types/session";
import { expect, openSessionMenu, test } from "./fixtures";
import { makeRealisticSessions } from "./perf/fixture";
import { readStoredSessions, seedSessions } from "./perf/harness";

/**
 * Changes made on one surface reach the others through per-session
 * chrome.storage.onChanged events (docs/plans/2026-11-19-per-session-
 * storage.md §8, §11.2): two timelines and the side panel open at once.
 */

const data = makeRealisticSessions({ sessions: 4, tabs: 16 });

async function openSurfaces(context: BrowserContext, extensionId: string) {
	const timeline = await context.newPage();
	await timeline.goto(
		`chrome-extension://${extensionId}/src/timeline/index.html`,
	);
	await seedSessions(timeline, data);
	await timeline.reload();
	await timeline.locator(".session-card .tab-item").first().waitFor();
	const other = await context.newPage();
	await other.goto(`chrome-extension://${extensionId}/src/timeline/index.html`);
	await other.locator(".session-card .tab-item").first().waitFor();
	const panel = await context.newPage();
	await panel.goto(
		`chrome-extension://${extensionId}/src/sidepanel/index.html`,
	);
	await expect(panel.locator(".compact-card")).toHaveCount(data.length);
	return { timeline, other, panel };
}

const panelTitles = (panel: Page) => panel.locator(".compact-card .card-title");

test.describe("propagation between surfaces", () => {
	test("a star, a pin and a rename on one surface show on the others", async ({
		context,
		extensionId,
	}) => {
		const { timeline, other, panel } = await openSurfaces(context, extensionId);
		const rowIn = (page: Page) =>
			page.locator(".session-card .tab-item").nth(1);

		// Star a tab on one timeline, unstar it on the other
		await rowIn(timeline).hover();
		await rowIn(timeline).locator(".btn-tab-star").click();
		await expect(rowIn(other)).toHaveClass(/is-starred/);
		await rowIn(other).hover();
		await rowIn(other).locator(".btn-tab-star").click();
		await expect(rowIn(timeline)).not.toHaveClass(/is-starred/);

		// Pin a session on the timeline: the side panel marks it
		const card = timeline.locator(".session-card").first();
		await openSessionMenu(card);
		await card.locator(".btn-pin").click();
		await expect(panel.locator(".compact-card.is-pinned")).toHaveCount(1);

		// Rename it: the side panel and the other timeline show the new title
		await card.locator(".session-title").dblclick();
		await card.locator(".title-input").fill("Renamed elsewhere");
		await card.locator(".title-input").press("Enter");
		await expect(panelTitles(panel).first()).toHaveText("Renamed elsewhere");
		await expect(
			other.locator(".session-title", { hasText: "Renamed elsewhere" }),
		).toHaveCount(1);
		await expect(panel.locator(".compact-card")).toHaveCount(data.length);
	});

	test("a delete on either surface, and its undo, show on the others", async ({
		context,
		extensionId,
	}) => {
		const { timeline, other, panel } = await openSurfaces(context, extensionId);
		const cards = (page: Page) => page.locator(".session-card");

		// Delete on the timeline, then undo it there
		const card = cards(timeline).first();
		await openSessionMenu(card);
		await card.locator(".btn-delete").click();
		await expect(panel.locator(".compact-card")).toHaveCount(data.length - 1);
		await expect(cards(other)).toHaveCount(data.length - 1);
		await timeline.locator(".toast-undo-btn").click();
		await expect(panel.locator(".compact-card")).toHaveCount(data.length);
		await expect(cards(other)).toHaveCount(data.length);
		await expect(panelTitles(panel)).toHaveText(
			[...data].sort((a, b) => b.createdAt - a.createdAt).map((s) => s.title),
		);

		// Delete on the side panel (it asks first)
		panel.once("dialog", (d) => d.accept());
		const last = panel.locator(".compact-card").last();
		await last.hover();
		await last.locator(".btn-delete").click();
		await expect(cards(timeline)).toHaveCount(data.length - 1);
		await expect(cards(other)).toHaveCount(data.length - 1);
	});

	test("an import on the timeline shows on the side panel", async ({
		context,
		extensionId,
	}) => {
		const { timeline, other, panel } = await openSurfaces(context, extensionId);
		const now = Date.now();
		const imported: Session[] = [
			{
				id: "imported-new",
				title: "Imported newest",
				createdAt: now + 60_000,
				updatedAt: now + 60_000,
				tags: [],
				tabs: [{ id: "i1", url: "https://example.com/i1", title: "I1" }],
			},
			{
				id: "imported-old",
				title: "Imported oldest",
				createdAt: 1_000,
				updatedAt: 1_000,
				tags: [],
				tabs: [{ id: "i2", url: "https://example.com/i2", title: "I2" }],
			},
		];
		await timeline.locator('input[type="file"]').setInputFiles({
			name: "backup.json",
			mimeType: "application/json",
			buffer: Buffer.from(JSON.stringify(imported)),
		});
		await expect(panel.locator(".compact-card")).toHaveCount(data.length + 2);
		await expect(panelTitles(panel).first()).toHaveText("Imported newest");
		await expect(panelTitles(panel).last()).toHaveText("Imported oldest");
		await expect(other.locator(".session-card")).toHaveCount(data.length + 2);
		await expect(
			other.locator(".session-card").first().locator(".session-title"),
		).toHaveText("Imported newest");
	});

	test("a session key and its index entry written separately, in either order", async ({
		context,
		extensionId,
	}) => {
		const { timeline, panel } = await openSurfaces(context, extensionId);
		const now = Date.now();
		const make = (id: string, offset: number): Session => ({
			id,
			title: `Split ${id}`,
			createdAt: now + offset,
			updatedAt: now + offset,
			tags: [],
			tabs: [{ id: `${id}-t`, url: `https://example.com/${id}`, title: id }],
		});
		// The index first (the panel reads the key itself), then key first
		for (const [s, indexFirst] of [
			[make("split-a", 1_000), true],
			[make("split-b", 2_000), false],
		] as const) {
			await timeline.evaluate(
				async ({ s, indexFirst }) => {
					const local = chrome.storage.local;
					const { "tabist:index": index = [] } =
						await local.get("tabist:index");
					const key: Record<string, unknown> = { [`tabist:s:${s.id}`]: s };
					const order: Record<string, unknown> = {
						"tabist:index": [s.id, ...(index as string[])],
					};
					await local.set(indexFirst ? order : key);
					await local.set(indexFirst ? key : order);
				},
				{ s, indexFirst },
			);
			await expect(panelTitles(panel).first()).toHaveText(s.title);
		}
		await expect(panel.locator(".compact-card")).toHaveCount(data.length + 2);
		const stored = await readStoredSessions(timeline);
		await expect(timeline.locator(".session-card")).toHaveCount(stored.length);
	});

	test("until a full read succeeds, a change reads everything again", async ({
		context,
		extensionId,
	}) => {
		const seeder = await context.newPage();
		await seeder.goto(
			`chrome-extension://${extensionId}/src/timeline/index.html`,
		);
		await seedSessions(seeder, data);
		const timeline = await context.newPage();
		// Index reads fail until the test lets them through
		await timeline.addInitScript(() => {
			const w = window as unknown as { __failReads: boolean };
			w.__failReads = true;
			const local = chrome.storage.local;
			const get = local.get.bind(local);
			Object.defineProperty(local, "get", {
				value: (keys?: unknown) => {
					const list = typeof keys === "string" ? [keys] : keys;
					if (
						w.__failReads &&
						Array.isArray(list) &&
						list.includes("tabist:index")
					)
						return Promise.reject(new Error("IO error: disk unreadable"));
					return (get as (k?: unknown) => Promise<unknown>)(keys);
				},
				configurable: true,
				writable: true,
			});
		});
		await timeline.goto(
			`chrome-extension://${extensionId}/src/timeline/index.html`,
		);
		const error = timeline.locator(".empty-state.load-error");
		await expect(error).toBeVisible();

		const touch = (title: string) =>
			seeder.evaluate(
				async ({ s, title }) => {
					await chrome.storage.local.set({
						[`tabist:s:${s.id}`]: { ...s, title, updatedAt: Date.now() },
					});
				},
				{ s: data[0], title },
			);
		// A change while reads still fail: no partial list of one session
		await touch("Touched while failing");
		await timeline.waitForTimeout(300);
		await expect(error).toBeVisible();
		await expect(timeline.locator(".session-card")).toHaveCount(0);

		// Once reads work, the next change brings the whole list back
		await timeline.evaluate(() => {
			(window as unknown as { __failReads: boolean }).__failReads = false;
		});
		await touch("Touched after recovery");
		await expect(timeline.locator(".session-card")).toHaveCount(data.length);
		await expect(error).toHaveCount(0);
		await expect(
			timeline.locator(".session-title", { hasText: "Touched after recovery" }),
		).toHaveCount(1);
	});
});
