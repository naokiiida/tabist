import { test as base, expect as baseExpect } from "@playwright/test";
import {
	appearanceFromSettings,
	DEFAULT_APPEARANCE,
	sanitizeAppearance,
} from "../src/composables/useTheme";
import { type Rgba, resolveToken } from "../src/theme/contrast";
import { BOOT_KEY } from "../src/theme/defaults";
import {
	COLOR_TOKENS,
	DEFAULT_PALETTE,
	DENSITY_LAYOUT,
	PALETTES,
	paletteById,
} from "../src/theme/themes";
import { DEFAULT_SETTINGS } from "../src/types/session";
import { expect, test } from "./fixtures";
import { seedSessions } from "./perf/harness";

const SETTINGS_KEY = "tabist_settings";
const url = (id: string, surface: string) =>
	`chrome-extension://${id}/src/${surface}/index.html`;

base.describe("Appearance settings (no browser)", () => {
	base("defaults name palettes that exist, of the right scheme", () => {
		for (const scheme of ["light", "dark"] as const) {
			baseExpect(paletteById(DEFAULT_PALETTE[scheme])?.scheme).toBe(scheme);
		}
		baseExpect(appearanceFromSettings(DEFAULT_SETTINGS)).toEqual(
			DEFAULT_APPEARANCE,
		);
	});

	// Drive / JSON backups hold the whole Settings object; a restore merges it
	// over the current settings (backup/run.ts)
	base("a backup from before appearance settings restores to defaults", () => {
		const old = { theme: "dark" as const, scheduledSleepTime: "03:00" };
		baseExpect(appearanceFromSettings({ ...DEFAULT_SETTINGS, ...old })).toEqual(
			{ ...DEFAULT_APPEARANCE, theme: "dark" },
		);
	});

	base("unknown or mismatched values fall back to the defaults", () => {
		baseExpect(
			sanitizeAppearance({
				theme: "auto",
				light: "catppuccin-mocha", // a dark palette
				dark: "palette-from-a-newer-build",
				fontSize: "huge",
				density: 3,
			}),
		).toEqual(DEFAULT_APPEARANCE);
		baseExpect(
			sanitizeAppearance({ light: "catppuccin-latte", dark: "legacy-dark" }),
		).toMatchObject({ light: "catppuccin-latte", dark: "legacy-dark" });
	});
});

/** `rgb(...)` / `color(srgb ...)` as the browser serialises a colour */
function parseComputed(css: string): Rgba {
	const srgb =
		/color\(srgb ([\d.e-]+) ([\d.e-]+) ([\d.e-]+)(?: \/ ([\d.e-]+))?\)/.exec(
			css,
		);
	if (srgb) {
		const [, r, g, b, a = "1"] = srgb;
		return { r: +r * 255, g: +g * 255, b: +b * 255, a: +a };
	}
	const rgb = /rgba?\(([\d.]+), ([\d.]+), ([\d.]+)(?:, ([\d.]+))?\)/.exec(css);
	if (!rgb) throw new Error(`Unparsed colour: ${css}`);
	const [, r, g, b, a = "1"] = rgb;
	return { r: +r, g: +g, b: +b, a: +a };
}

test.describe("Appearance in the browser", () => {
	// The CSS the plugin generates must compute to what contrast.ts predicts:
	// this checks the color-mix() maths the contrast test relies on
	test("every palette's tokens compute to the values themes.ts resolves", async ({
		context,
		extensionId,
	}) => {
		const page = await context.newPage();
		await page.goto(url(extensionId, "options"));
		const computed = await page.evaluate(
			({ ids, tokens }) => {
				const out: Record<string, Record<string, string>> = {};
				for (const id of ids) {
					const host = document.createElement("div");
					host.dataset.palette = id;
					const probe = document.createElement("span");
					host.append(probe);
					document.body.append(host);
					out[id] = {};
					for (const token of tokens) {
						probe.style.color = `var(--${token})`;
						out[id][token] = getComputedStyle(probe).color;
					}
					host.remove();
				}
				return out;
			},
			{ ids: PALETTES.map((p) => p.id), tokens: [...COLOR_TOKENS] },
		);
		for (const p of PALETTES) {
			for (const token of COLOR_TOKENS) {
				const want = resolveToken(p, token);
				const got = parseComputed(computed[p.id][token]);
				const where = `${p.id} --${token}: ${computed[p.id][token]}`;
				expect(Math.abs(got.a - want.a), where).toBeLessThan(0.01);
				if (want.a > 0) {
					for (const k of ["r", "g", "b"] as const) {
						expect(Math.abs(got[k] - want[k]), where).toBeLessThan(1.5);
					}
				}
			}
		}
	});

	test("the boot script applies the cached appearance before the app runs", async ({
		context,
		extensionId,
	}) => {
		const page = await context.newPage();
		await page.emulateMedia({ colorScheme: "light" });
		await page.goto(url(extensionId, "popup"));
		await page.evaluate(
			([key, value]) => localStorage.setItem(key, value),
			[
				BOOT_KEY,
				JSON.stringify({
					theme: "dark",
					light: "catppuccin-latte",
					dark: "catppuccin-mocha",
					fontSize: "large",
					density: "comfortable",
				}),
			],
		);
		// No app script: only /theme-boot.js can set the attributes
		await page.route(/\/assets\/.*\.js$/, (route) => route.abort());
		await page.reload();
		const html = page.locator("html");
		await expect(html).toHaveAttribute("data-theme", "dark");
		await expect(html).toHaveAttribute("data-palette", "catppuccin-mocha");
		await expect(html).toHaveAttribute("data-font-size", "large");
		await expect(html).toHaveAttribute("data-density", "comfortable");

		// A palette id this build does not know is left out
		await page.unroute(/\/assets\/.*\.js$/);
		await page.evaluate(
			([key]) =>
				localStorage.setItem(
					key,
					JSON.stringify({ theme: "light", light: "gone-palette" }),
				),
			[BOOT_KEY],
		);
		await page.route(/\/assets\/.*\.js$/, (route) => route.abort());
		await page.reload();
		await expect(html).toHaveAttribute("data-theme", "light");
		await expect(html).not.toHaveAttribute("data-palette", /./);
		// …and the light default applies through the fallback rule
		await expect
			.poll(() =>
				page.evaluate(() => getComputedStyle(document.body).backgroundColor),
			)
			.toBe("rgb(250, 248, 243)");

		// No cache at all (first run): it still follows the OS scheme
		await page.unroute(/\/assets\/.*\.js$/);
		await page.evaluate(([key]) => localStorage.removeItem(key), [BOOT_KEY]);
		await page.route(/\/assets\/.*\.js$/, (route) => route.abort());
		await page.reload();
		await expect(html).toHaveAttribute("data-theme", "light");
		await expect
			.poll(() =>
				page.evaluate(() => getComputedStyle(document.body).backgroundColor),
			)
			.toBe("rgb(250, 248, 243)");
	});

	test("stored palettes, size and density apply, and follow changes made elsewhere", async ({
		context,
		extensionId,
	}) => {
		const timeline = await context.newPage();
		await timeline.emulateMedia({ colorScheme: "dark" });
		await timeline.goto(url(extensionId, "timeline"));
		const html = timeline.locator("html");
		await expect(html).toHaveAttribute("data-palette", "asagao-dark");

		// Another page saves the settings, as Options does
		const other = await context.newPage();
		await other.goto(url(extensionId, "options"));
		await other.evaluate(async (key) => {
			const cur = (await chrome.storage.local.get(key))[key] ?? {};
			await chrome.storage.local.set({
				[key]: {
					...cur,
					themeDark: "catppuccin-mocha",
					fontSize: "large",
					density: "comfortable",
				},
			});
		}, SETTINGS_KEY);

		await expect(html).toHaveAttribute("data-palette", "catppuccin-mocha");
		await expect(html).toHaveAttribute("data-font-size", "large");
		await expect(html).toHaveAttribute("data-density", "comfortable");
		await expect
			.poll(() =>
				timeline.evaluate(
					() => getComputedStyle(document.body).backgroundColor,
				),
			)
			.toBe("rgb(30, 30, 46)");
		await expect
			.poll(() =>
				timeline.evaluate(() =>
					getComputedStyle(document.documentElement).getPropertyValue(
						"--row-h",
					),
				),
			)
			.toBe(`${DENSITY_LAYOUT.comfortable.rowHeight}px`);

		// A fresh page starts from the cache the timeline wrote
		const popup = await context.newPage();
		await popup.emulateMedia({ colorScheme: "dark" });
		await popup.goto(url(extensionId, "popup"));
		await expect(popup.locator("html")).toHaveAttribute(
			"data-palette",
			"catppuccin-mocha",
		);
	});

	test("Options pickers store the light and dark themes, size and density", async ({
		context,
		extensionId,
	}) => {
		const page = await context.newPage();
		await page.emulateMedia({ colorScheme: "light" });
		await page.goto(url(extensionId, "options"));
		await page.locator(".nav-item", { hasText: "Appearance" }).click();

		await page.locator('[data-palette-option="catppuccin-latte"]').click();
		await expect(page.locator("html")).toHaveAttribute(
			"data-palette",
			"catppuccin-latte",
		);
		await page.locator('[data-palette-option="catppuccin-frappe"]').click();
		await page.locator(".segment", { hasText: "Large" }).click();
		await page.locator(".segment", { hasText: "Comfortable" }).click();
		await expect(page.locator("html")).toHaveAttribute(
			"data-density",
			"comfortable",
		);

		await expect
			.poll(() =>
				page.evaluate(
					async (key) => (await chrome.storage.local.get(key))[key],
					SETTINGS_KEY,
				),
			)
			.toMatchObject({
				themeLight: "catppuccin-latte",
				themeDark: "catppuccin-frappe",
				fontSize: "large",
				density: "comfortable",
			});
		await expect(
			page.locator('[data-palette-option="catppuccin-latte"] input'),
		).toBeChecked();

		// Native radios: arrow keys move the choice within a group
		const light = page.locator('input[name="appearance-mode"][value="light"]');
		await light.focus();
		await page.keyboard.press("Space");
		await expect(light).toBeChecked();
		await page.keyboard.press("ArrowRight");
		await expect(
			page.locator('input[name="appearance-mode"][value="dark"]'),
		).toBeChecked();
		await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
		await expect
			.poll(() =>
				page.evaluate(
					async (key) =>
						(
							(await chrome.storage.local.get(key))[key] as
								| { theme?: string }
								| undefined
						)?.theme,
					SETTINGS_KEY,
				),
			)
			.toBe("dark");
		// The group of the scheme on screen says so
		await expect(
			page
				.locator(".group-title", { hasText: "Dark theme" })
				.locator(".in-use"),
		).toBeVisible();
		await expect(page.locator(".in-use")).toHaveCount(1);
	});

	test("the rail toggle flips the scheme and returns to following the OS", async ({
		context,
		extensionId,
	}) => {
		const page = await context.newPage();
		await page.emulateMedia({ colorScheme: "dark" });
		await page.goto(url(extensionId, "timeline"));
		const html = page.locator("html");
		await expect(html).toHaveAttribute("data-theme", "dark");
		const storedTheme = () =>
			page.evaluate(
				async (key) =>
					(
						(await chrome.storage.local.get(key))[key] as
							| { theme?: string }
							| undefined
					)?.theme,
				SETTINGS_KEY,
			);

		await page.locator(".theme-toggle-btn").click();
		await expect(html).toHaveAttribute("data-theme", "light");
		await expect.poll(storedTheme).toBe("light");

		// Back to what the OS shows: the preference is "system" again
		await page.locator(".theme-toggle-btn").click();
		await expect(html).toHaveAttribute("data-theme", "dark");
		await expect.poll(storedTheme).toBe("system");
		await page.emulateMedia({ colorScheme: "light" });
		await expect(html).toHaveAttribute("data-theme", "light");
	});

	test("comfortable density makes saved tab rows taller", async ({
		context,
		extensionId,
	}) => {
		const page = await context.newPage();
		await page.goto(url(extensionId, "timeline"));
		const now = Date.now();
		await seedSessions(page, [
			{
				id: "s1",
				title: "Rows",
				createdAt: now,
				updatedAt: now,
				tags: [],
				tabs: [
					{ id: "t1", title: "One", url: "https://a.example.com/" },
					{ id: "t2", title: "Two", url: "https://b.example.com/" },
				],
			},
		]);
		const rowHeight = async () => {
			await page.reload();
			const row = page.locator(".session-card .tab-item").first();
			await expect(row).toBeVisible();
			return (await row.boundingBox())?.height;
		};
		expect(await rowHeight()).toBe(DENSITY_LAYOUT.compact.rowHeight);
		await page.evaluate(async (key) => {
			const cur = (await chrome.storage.local.get(key))[key] ?? {};
			await chrome.storage.local.set({
				[key]: { ...cur, density: "comfortable" },
			});
		}, SETTINGS_KEY);
		expect(await rowHeight()).toBe(DENSITY_LAYOUT.comfortable.rowHeight);
	});
});
