import { BOOT_KEY } from "./defaults";
import { DENSITIES, FONT_SIZES, PALETTES } from "./themes";

/**
 * Source of `/theme-boot.js`, which each surface's <head> loads before
 * anything paints: it puts the last appearance this browser used on <html>,
 * so a page never flashes the default palette while useTheme.ts reads the
 * settings. A file, not an inline script: the extension CSP allows 'self'
 * scripts only. Every value is checked against this build's palettes and
 * scales; a value it does not know is left to useTheme.ts.
 */
export function bootScriptSource(): string {
	const palettes = {
		light: PALETTES.filter((p) => p.scheme === "light").map((p) => p.id),
		dark: PALETTES.filter((p) => p.scheme === "dark").map((p) => p.id),
	};
	return `// Generated from src/theme/bootScript.ts. Do not edit.
(() => {
	const P = ${JSON.stringify(palettes)};
	const SIZES = ${JSON.stringify(FONT_SIZES)};
	const DENSITIES = ${JSON.stringify(DENSITIES)};
	try {
		let a = null;
		try {
			a = JSON.parse(localStorage.getItem(${JSON.stringify(BOOT_KEY)}) || "null");
		} catch {
			// Unreadable cache: show the default palettes for the OS scheme
		}
		// No cache yet (first run, cleared storage): still follow the OS, so a
		// light-mode user doesn't get one dark frame
		if (!a || typeof a !== "object") a = {};
		const scheme =
			a.theme === "light" || a.theme === "dark"
				? a.theme
				: matchMedia("(prefers-color-scheme: light)").matches
					? "light"
					: "dark";
		const html = document.documentElement;
		html.setAttribute("data-theme", scheme);
		if (P[scheme].includes(a[scheme])) html.setAttribute("data-palette", a[scheme]);
		if (SIZES.includes(a.fontSize)) html.setAttribute("data-font-size", a.fontSize);
		if (DENSITIES.includes(a.density)) html.setAttribute("data-density", a.density);
	} catch {
		// No matchMedia or no document: useTheme.ts sets everything
	}
})();
`;
}
