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

export const test = base.extend<ExtensionFixtures>({
	// biome-ignore lint/correctness/noEmptyPattern: Playwright fixture pattern
	context: async ({}, use) => {
		// TABIST_DIST lets perf runs compare against another build
		const pathToExtension = path.resolve(
			process.env.TABIST_DIST ?? path.resolve(import.meta.dirname, "../dist"),
		);
		const isHeaded =
			process.env.HEADED === "1" || process.env.HEADED === "true";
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
		const context = await chromium.launchPersistentContext("", {
			channel: "chromium",
			executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH,
			headless: !isHeaded,
			args,
			permissions: ["clipboard-read", "clipboard-write"],
		});

		await use(context);
		await context.close();
	},
	extensionId: async ({ context }, use) => {
		let [serviceWorker] = context.serviceWorkers();
		if (!serviceWorker) {
			serviceWorker = await context.waitForEvent("serviceworker");
		}
		serviceWorker.on("console", (msg) => {
			console.log("SW CONSOLE:", msg.type(), msg.text());
		});
		const extensionId = serviceWorker.url().split("/")[2];
		await use(extensionId);
	},
});

export { expect } from "@playwright/test";

/** Session header actions are revealed on hover; the rest live in the ⋯ menu. */
export async function openSessionMenu(card: Locator) {
	await card.locator(".session-sticky-header").hover();
	await card.locator(".btn-more").click();
	await card.locator(".more-menu").waitFor({ state: "visible" });
}
