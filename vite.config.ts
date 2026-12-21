import { resolve } from "node:path";
import vue from "@vitejs/plugin-vue";
import { defineConfig } from "vite";
import { chromeI18n } from "./src/i18n/vitePlugin";
import { tabistTokens } from "./src/theme/vitePlugin";

export default defineConfig({
	plugins: [
		vue({
			// Every component is <script setup>: dropping Options API support
			// trims the runtime chunk (84.7 -> 80.2 kB) and skips the
			// per-instance option merge (applyOptions) on each mount. Whether
			// that wins back the shell split's first-paint cost is unconfirmed
			// until an idle-machine bench (docs/plans/2026-12-06-component-
			// refactor.md, R3). Any Options API code compiles but stops working.
			features: { optionsAPI: false },
		}),
		// _locales/{en,ja}/messages.json from src/i18n/messages/
		chromeI18n(),
		// virtual:tabist-tokens.css from src/theme/themes.ts
		tabistTokens(),
	],
	build: {
		outDir: "dist",
		emptyOutDir: true,
		target: "esnext",
		modulePreload: false,
		rolldownOptions: {
			input: {
				timeline: resolve(import.meta.dirname, "src/timeline/index.html"),
				popup: resolve(import.meta.dirname, "src/popup/index.html"),
				options: resolve(import.meta.dirname, "src/options/index.html"),
				sidepanel: resolve(import.meta.dirname, "src/sidepanel/index.html"),
				"service-worker": resolve(
					import.meta.dirname,
					"src/background/service-worker.ts",
				),
			},
			output: {
				entryFileNames: (chunkInfo) => {
					if (chunkInfo.name === "service-worker") {
						return "service-worker.js";
					}
					return "assets/[name]-[hash].js";
				},
				chunkFileNames: "assets/[name]-[hash].js",
				assetFileNames: "assets/[name]-[hash].[ext]",
			},
		},
	},
});
