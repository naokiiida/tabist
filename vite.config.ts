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
		rollupOptions: {
			input: {
				timeline: resolve(__dirname, "src/timeline/index.html"),
				popup: resolve(__dirname, "src/popup/index.html"),
				options: resolve(__dirname, "src/options/index.html"),
				sidepanel: resolve(__dirname, "src/sidepanel/index.html"),
				"service-worker": resolve(
					__dirname,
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
