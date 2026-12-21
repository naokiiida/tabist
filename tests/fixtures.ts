import { execFileSync } from "node:child_process";
import path from "node:path";
import {
	type BrowserContext,
	test as base,
	chromium,
	type Locator,
	type Page,
} from "@playwright/test";

export interface ExtensionFixtures {
	context: BrowserContext;
	extensionId: string;
}

/** Browser UI language for launched contexts: TABIST_LANG or en-US. */
export function uiLang(): string {
	return process.env.TABIST_LANG || "en-US";
}

let macLanguage: string | undefined;

/** The first of macOS's preferred languages ("en" for "en-JP"). */
function macPrimaryLanguage(): string {
	macLanguage ??=
		/"?([A-Za-z]+)/.exec(
			execFileSync("defaults", ["read", "-g", "AppleLanguages"], {
				encoding: "utf8",
			}).replace(/^\(\s*/, ""),
		)?.[1] ?? "en";
	return macLanguage;
}

/**
 * Launch options that make Chromium run in `lang`. --lang covers Linux and
 * Windows; Chromium on macOS ignores it and follows the AppleLanguages
 * default, so there a language other than the machine's starts through
 * tests/chromium-lang.sh.
 */
export function langLaunchOptions(lang: string): {
	executablePath?: string;
	env?: Record<string, string | undefined>;
} {
	const binary = process.env.PLAYWRIGHT_CHROMIUM_PATH;
	if (
		process.platform !== "darwin" ||
		lang.split("-")[0] === macPrimaryLanguage()
	) {
		return { executablePath: binary };
	}
	return {
		executablePath: path.resolve(import.meta.dirname, "chromium-lang.sh"),
		env: {
			...process.env,
			TABIST_CHROMIUM_BIN: binary || chromium.executablePath(),
			TABIST_CHROMIUM_LANG: lang,
		},
	};
}

/**
 * Launches Chromium with the built extension. `userDataDir` "" is a fresh
 * throwaway profile; pass a directory to keep the profile across launches
 * (relaunching it fires runtime.onStartup).
 */
export async function launchExtension(
	userDataDir = "",
	lang = uiLang(),
): Promise<{
	context: BrowserContext;
	extensionId: string;
}> {
	// TABIST_DIST lets perf runs compare against another build
	const pathToExtension = path.resolve(
		process.env.TABIST_DIST ?? path.resolve(import.meta.dirname, "../dist"),
	);
	const isHeaded = process.env.HEADED === "1" || process.env.HEADED === "true";
	const args = [
		`--disable-extensions-except=${pathToExtension}`,
		`--load-extension=${pathToExtension}`,
		// The UI language picks the extension's locale; pin it so the suite
		// does not follow the machine's (TABIST_LANG=ja runs it in Japanese)
		`--lang=${lang}`,
	];

	// Headless rasterizes in software, which caps frame rates on big
	// pages; PERF_GPU=1 uses the GPU like a normal window
	if (process.env.PERF_GPU) {
		args.push("--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist");
	}

	// The "chromium" channel runs full Chromium in new headless mode, which
	// loads extensions; PLAYWRIGHT_CHROMIUM_PATH overrides the binary
	const context = await chromium.launchPersistentContext(userDataDir, {
		channel: "chromium",
		...langLaunchOptions(lang),
		headless: !isHeaded,
		// Pages take their language (navigator.language, and so
		// chrome.i18n.getUILanguage and the Intl formats) from this, not --lang
		locale: lang,
		args,
		permissions: ["clipboard-read", "clipboard-write"],
	});
	return { context, extensionId: await extensionIdOf(context) };
}

async function extensionIdOf(context: BrowserContext): Promise<string> {
	let [serviceWorker] = context.serviceWorkers();
	if (!serviceWorker) {
		serviceWorker = await context.waitForEvent("serviceworker");
	}
	serviceWorker.on("console", (msg) => {
		console.log("SW CONSOLE:", msg.type(), msg.text());
	});
	return serviceWorker.url().split("/")[2];
}

export const test = base.extend<ExtensionFixtures>({
	// biome-ignore lint/correctness/noEmptyPattern: Playwright fixture pattern
	context: async ({}, use) => {
		const { context } = await launchExtension();
		await use(context);
		await context.close();
	},
	extensionId: async ({ context }, use) => {
		await use(await extensionIdOf(context));
	},
});

export { expect } from "@playwright/test";

/** Session header actions are revealed on hover; the rest live in the ⋯ menu. */
export async function openSessionMenu(card: Locator) {
	await card.locator(".session-sticky-header").hover();
	await card.locator(".btn-more").click();
	await card.locator(".more-menu").waitFor({ state: "visible" });
}

/**
 * Stores the Classic palettes as the chosen light and dark themes, for
 * tests that pin computed colours: Classic keeps the colours those values
 * were recorded with, so the tests still catch a rule that moved. Call it
 * on an extension page before the reload that renders what is measured.
 */
export async function useClassicPalette(page: Page) {
	await page.evaluate(async () => {
		const key = "tabist_settings";
		const stored = (await chrome.storage.local.get(key))[key] ?? {};
		await chrome.storage.local.set({
			[key]: {
				...stored,
				themeLight: "legacy-light",
				themeDark: "legacy-dark",
			},
		});
		localStorage.removeItem("tabist:appearance");
	});
}
