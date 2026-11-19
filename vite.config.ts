import { resolve } from "node:path";
import vue from "@vitejs/plugin-vue";
import { defineConfig } from "vite";

export default defineConfig({
	plugins: [vue()],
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
