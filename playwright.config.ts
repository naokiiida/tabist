import { defineConfig } from "@playwright/test";

export default defineConfig({
	testDir: "./tests",
	timeout: 30000,
	retries: 0,
	workers: 1, // Single worker avoids extension port and user-data-dir conflicts
	reporter: [["list"]],
});
