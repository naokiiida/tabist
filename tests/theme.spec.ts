import { expect, test } from "./fixtures";

const SURFACES = [
	{ name: "timeline", path: "src/timeline/index.html" },
	{ name: "popup", path: "src/popup/index.html" },
	{ name: "sidepanel", path: "src/sidepanel/index.html" },
	{ name: "options", path: "src/options/index.html" },
] as const;

// --bg-app of the default (Asagao) palettes in src/theme/themes.ts
const BG_DARK = "rgb(21, 23, 42)";
const BG_LIGHT = "rgb(250, 248, 243)";

test.describe("Theme across all surfaces", () => {
	for (const surface of SURFACES) {
		test(`${surface.name}: system preference follows OS light/dark live`, async ({
			context,
			extensionId,
		}) => {
			const page = await context.newPage();
			await page.emulateMedia({ colorScheme: "light" });
			await page.goto(`chrome-extension://${extensionId}/${surface.path}`);

			const html = page.locator("html");
			await expect(html).toHaveAttribute("data-theme", "light");
			await expect
				.poll(() =>
					page.evaluate(() => getComputedStyle(document.body).backgroundColor),
				)
				.toBe(BG_LIGHT);

			// OS flips to dark while the page is open
			await page.emulateMedia({ colorScheme: "dark" });
			await expect(html).toHaveAttribute("data-theme", "dark");
			await expect
				.poll(() =>
					page.evaluate(() => getComputedStyle(document.body).backgroundColor),
				)
				.toBe(BG_DARK);
		});

		test(`${surface.name}: explicit stored theme overrides OS`, async ({
			context,
			extensionId,
		}) => {
			const seed = await context.newPage();
			await seed.goto(
				`chrome-extension://${extensionId}/src/options/index.html`,
			);
			await seed.evaluate(async () => {
				const key = "tabist_settings";
				const cur = (await chrome.storage.local.get(key))[key] ?? {};
				await chrome.storage.local.set({ [key]: { ...cur, theme: "dark" } });
			});
			await seed.close();

			const page = await context.newPage();
			await page.emulateMedia({ colorScheme: "light" });
			await page.goto(`chrome-extension://${extensionId}/${surface.path}`);
			await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
			await expect
				.poll(() =>
					page.evaluate(() => getComputedStyle(document.body).backgroundColor),
				)
				.toBe(BG_DARK);
		});
	}
});
