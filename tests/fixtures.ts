import path from "node:path";
import {
	type BrowserContext,
	test as base,
	chromium,
	type Locator,
} from "@playwright/test";

export interface ExtensionFixtures {
	context: BrowserContext;
	extensionId: string;
}

/**
 * Launches Chromium with the built extension. `userDataDir` "" is a fresh
 * throwaway profile; pass a directory to keep the profile across launches
 * (relaunching it fires runtime.onStartup).
 */
export async function launchExtension(userDataDir = ""): Promise<{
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
		executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH,
		headless: !isHeaded,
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
