import type { Plugin } from "vite";
import { bootScriptSource } from "./bootScript";
import { generateTokensCss } from "./themes";

const PUBLIC_ID = "virtual:tabist-tokens.css";
// No "\0" prefix: Vite's CSS pipeline only takes ids that end in .css
const RESOLVED_ID = "/@tabist/tokens.css";
/** Loaded by a plain <script> at the top of each surface's index.html */
const BOOT_FILE = "theme-boot.js";

/**
 * Serves `virtual:tabist-tokens.css`, the design tokens generated from
 * src/theme/themes.ts (each surface's entry imports it once, so the tokens
 * arrive as an ordinary stylesheet and no script sets a custom property),
 * and emits `/theme-boot.js` (src/theme/bootScript.ts). Both are generated
 * when vite.config.ts loads, so a change to themes.ts needs a restart of
 * the dev server.
 */
export function tabistTokens(): Plugin {
	return {
		name: "tabist-tokens",
		resolveId(id) {
			return id === PUBLIC_ID || id === RESOLVED_ID ? RESOLVED_ID : null;
		},
		load(id) {
			return id === RESOLVED_ID ? generateTokensCss() : null;
		},
		configureServer(server) {
			server.middlewares.use(`/${BOOT_FILE}`, (_req, res) => {
				res.setHeader("Content-Type", "text/javascript");
				res.end(bootScriptSource());
			});
		},
		generateBundle() {
			this.emitFile({
				type: "asset",
				fileName: BOOT_FILE,
				source: bootScriptSource(),
			});
		},
	};
}
