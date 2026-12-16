import { defineConfig } from "@playwright/test";

// Separate from the main config so `pnpm test` never runs the screenshot spec.
export default defineConfig({
	testDir: ".",
	testMatch: /screenshots\.spec\.ts$/,
	timeout: 30000,
	workers: 1,
	reporter: [["list"]],
});
