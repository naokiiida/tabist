import type { Page } from "@playwright/test";
import type { Settings } from "../src/types/session";
import { expect, test } from "./fixtures";

/**
 * The Options settings store (src/composables/useSettings.ts): per-key
 * commits, serialised writes within a page, and merging of changes other
 * pages store.
 */

function optionsUrl(extensionId: string) {
	return `chrome-extension://${extensionId}/src/options/index.html`;
}

async function openOptions(page: Page, extensionId: string) {
	await page.goto(optionsUrl(extensionId));
	await expect(page.locator(".brand-name svg")).toHaveAccessibleName("Tabist");
}

async function showKarakeep(page: Page) {
	await page.locator(".nav-item", { hasText: "Karakeep Sync" }).click();
	await expect(page.locator(".section-title")).toContainText("Karakeep");
}

async function storedSettings(page: Page): Promise<Partial<Settings>> {
	return page.evaluate(async () => {
		const { tabist_settings } =
			await chrome.storage.local.get("tabist_settings");
		return (tabist_settings ?? {}) as Partial<Settings>;
	});
}

function storedKeys<K extends keyof Settings>(page: Page, keys: K[]) {
	return storedSettings(page).then((s) => keys.map((k) => s[k]));
}

/** Lets in-flight writes and their onChanged echoes land. */
async function settle(page: Page, ms = 500) {
	await page.evaluate(
		(wait) => new Promise((resolve) => setTimeout(resolve, wait)),
		ms,
	);
}

test.describe("Settings store", () => {
	test("back-to-back commits of two keys in one task both persist", async ({
		context,
		extensionId,
	}) => {
		const page = await context.newPage();
		await openOptions(page, extensionId);
		await expect(page.locator("#sleep-time-input")).toBeVisible();
		await settle(page);

		// The time field's change and the pinned-tabs toggle start their
		// commits in the same task, so both read-modify-writes overlap
		// unless the store queues them
		await page.evaluate(async () => {
			const time =
				document.querySelector<HTMLInputElement>("#sleep-time-input");
			if (!time) throw new Error("no time input");
			time.value = "05:45";
			time.dispatchEvent(new Event("input", { bubbles: true }));
			time.dispatchEvent(new Event("change", { bubbles: true }));
			// A few microtasks (no task): Vue re-renders the fields with the
			// new time and the time commit issues its storage read; that read
			// is still in flight when the toggle's commit starts
			for (let i = 0; i < 3; i++) await Promise.resolve();
			const pinned = [
				...document.querySelectorAll<HTMLLabelElement>(".switch-row"),
			].find((row) => row.textContent?.includes("Include and close pinned"));
			const box = pinned?.querySelector<HTMLInputElement>("input");
			if (!box) throw new Error("no pinned-tabs switch");
			box.click();
		});

		await expect
			.poll(() => storedKeys(page, ["scheduledSleepTime", "includePinnedTabs"]))
			.toEqual(["05:45", true]);
		await settle(page);
		expect(
			await storedKeys(page, ["scheduledSleepTime", "includePinnedTabs"]),
		).toEqual(["05:45", true]);
		// The echoes of both writes leave the form showing what was saved
		await expect(page.locator("#sleep-time-input")).toHaveValue("05:45");
		await expect(
			page.getByRole("checkbox", { name: /Include and close pinned tabs/ }),
		).toBeChecked();
	});

	test("two sleep-field edits before a re-render keep both values", async ({
		context,
		extensionId,
	}) => {
		const page = await context.newPage();
		await openOptions(page, extensionId);
		await expect(page.locator("#sleep-time-input")).toBeVisible();
		await settle(page);

		// Both edits in one synchronous run: the fields have not re-rendered
		// with the first when the second arrives, so an edit built from the
		// fields' (stale) copy of the schedule would put the old time back
		await page.evaluate(() => {
			const time =
				document.querySelector<HTMLInputElement>("#sleep-time-input");
			const pinned = [...document.querySelectorAll(".switch-row")]
				.find((row) => row.textContent?.includes("Include and close pinned"))
				?.querySelector<HTMLInputElement>("input");
			if (!time || !pinned) throw new Error("sleep fields missing");
			// Typed but not finished (no change yet), then the toggle
			time.value = "06:15";
			time.dispatchEvent(new Event("input", { bubbles: true }));
			pinned.click();
		});

		await expect
			.poll(() => storedKeys(page, ["includePinnedTabs"]))
			.toEqual([true]);
		await settle(page);
		// The typed time is still in the field, not yet stored
		await expect(page.locator("#sleep-time-input")).toHaveValue("06:15");
		expect(await storedKeys(page, ["scheduledSleepTime"])).toEqual(["03:00"]);

		// Finishing the time stores it next to the toggle
		await page.evaluate(() => {
			const time =
				document.querySelector<HTMLInputElement>("#sleep-time-input");
			const pinned = [...document.querySelectorAll(".switch-row")]
				.find((row) => row.textContent?.includes("Include and close pinned"))
				?.querySelector<HTMLInputElement>("input");
			if (!time || !pinned) throw new Error("sleep fields missing");
			time.value = "05:45";
			time.dispatchEvent(new Event("input", { bubbles: true }));
			time.dispatchEvent(new Event("change", { bubbles: true }));
			pinned.click();
		});
		await expect
			.poll(() => storedKeys(page, ["scheduledSleepTime", "includePinnedTabs"]))
			.toEqual(["05:45", false]);
		await settle(page);
		expect(
			await storedKeys(page, ["scheduledSleepTime", "includePinnedTabs"]),
		).toEqual(["05:45", false]);
		await expect(page.locator("#sleep-time-input")).toHaveValue("05:45");
		await expect(
			page.getByRole("checkbox", { name: /Include and close pinned tabs/ }),
		).not.toBeChecked();
	});

	test("a text field committed on blur by a toggle click keeps both values", async ({
		context,
		extensionId,
	}) => {
		const page = await context.newPage();
		await openOptions(page, extensionId);
		await showKarakeep(page);
		await page.getByText("Enable Karakeep Sync", { exact: true }).click();
		await expect
			.poll(() => storedKeys(page, ["karakeepEnabled"]))
			.toEqual([true]);
		await settle(page);

		// fill() fires no change; the mousedown of the click blurs the
		// field, so its commit and the toggle's commit start back to back
		const key = page.locator("#karakeep-key-input");
		await key.fill("secret-token");
		await page.getByText("Auto-sync sessions", { exact: true }).click();

		await expect
			.poll(() => storedKeys(page, ["karakeepApiKey", "karakeepAutoSync"]))
			.toEqual(["secret-token", false]);
		await settle(page);
		expect(
			await storedKeys(page, [
				"karakeepEnabled",
				"karakeepApiKey",
				"karakeepAutoSync",
			]),
		).toEqual([true, "secret-token", false]);
		await expect(key).toHaveValue("secret-token");
	});

	test("two Options pages merge each other's changes and keep unsaved edits", async ({
		context,
		extensionId,
	}) => {
		const a = await context.newPage();
		const b = await context.newPage();
		await openOptions(a, extensionId);
		await openOptions(b, extensionId);
		await showKarakeep(a);
		await showKarakeep(b);

		// A toggle stored by page A shows up on page B
		await a.getByText("Enable Karakeep Sync", { exact: true }).click();
		await expect(b.locator("#karakeep-url-input")).toBeVisible();

		// An unsaved edit on B (fill() fires no change, so it stays dirty)
		const bTag = b.locator("#karakeep-tag-input");
		await bTag.fill("unsaved-tag");

		// A commits a different key; B takes it and keeps its own edit
		const aUrl = a.locator("#karakeep-url-input");
		await aUrl.fill("http://karakeep.test:3000");
		await aUrl.press("Tab");
		await expect(b.locator("#karakeep-url-input")).toHaveValue(
			"http://karakeep.test:3000",
		);
		await settle(b);
		await expect(bTag).toHaveValue("unsaved-tag");
		expect((await storedSettings(a)).karakeepTag ?? "").toBe("");

		// Both pages save a key of their own; storage ends up with both
		await bTag.press("Tab");
		await expect
			.poll(() => storedKeys(a, ["karakeepTag"]))
			.toEqual(["unsaved-tag"]);
		const aKey = a.locator("#karakeep-key-input");
		await aKey.fill("token-from-a");
		await aKey.press("Tab");

		await expect
			.poll(() =>
				storedKeys(a, [
					"karakeepEnabled",
					"karakeepApiUrl",
					"karakeepTag",
					"karakeepApiKey",
				]),
			)
			.toEqual([
				true,
				"http://karakeep.test:3000",
				"unsaved-tag",
				"token-from-a",
			]);

		// Each page shows the other's saved value
		await expect(a.locator("#karakeep-tag-input")).toHaveValue("unsaved-tag");
		await expect(b.locator("#karakeep-key-input")).toHaveValue("token-from-a");
	});
});
