import { defineConfig } from "@playwright/test";

export default defineConfig({
	testDir: "./tests",
	timeout: 30000,
	retries: 0,
	workers: 1, // Single worker avoids extension port and user-data-dir conflicts
	reporter: [["list"]],
	// Baselines are committed: a missing or different one fails instead of
	// being written. Record them on purpose with --update-snapshots=all
	updateSnapshots: "none",
	expect: {
		toHaveScreenshot: { animations: "disabled", caret: "hide", scale: "css" },
	},
	projects: [
		{ name: "extension", testIgnore: /visual\.spec\.ts$/ },
		// Darwin-only baselines in tests/visual.spec.ts-snapshots/
		{ name: "visual", testMatch: /visual\.spec\.ts$/ },
	],
});
