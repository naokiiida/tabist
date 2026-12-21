import type { Plugin } from "vite";
import { generateTokensCss } from "./themes";

const PUBLIC_ID = "virtual:tabist-tokens.css";
// No "\0" prefix: Vite's CSS pipeline only takes ids that end in .css
const RESOLVED_ID = "/@tabist/tokens.css";

/**
 * Serves `virtual:tabist-tokens.css`, the design tokens generated from
 * src/theme/themes.ts. Each surface imports it once from its entry, so the
 * tokens arrive as an ordinary stylesheet and no script sets a custom
 * property at run time. The generator is loaded with vite.config.ts, so a
 * change to themes.ts needs a restart of the dev server.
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
	};
}
