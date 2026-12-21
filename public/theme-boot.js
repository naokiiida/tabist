/*
 * Runs first in each surface's <head>, before any stylesheet paints: puts the
 * last appearance this browser used on <html>, so a page never flashes the
 * default palette while src/composables/useTheme.ts reads the settings.
 * A file, not an inline script: the extension CSP allows 'self' scripts only.
 * Keep in step with readBootCache()/writeBootCache() in useTheme.ts.
 */
(() => {
	try {
		const raw = localStorage.getItem("tabist:appearance");
		if (!raw) return;
		const a = JSON.parse(raw);
		const scheme =
			a.theme === "light" || a.theme === "dark"
				? a.theme
				: matchMedia("(prefers-color-scheme: light)").matches
					? "light"
					: "dark";
		const html = document.documentElement;
		html.setAttribute("data-theme", scheme);
		const palette = scheme === "light" ? a.light : a.dark;
		if (typeof palette === "string") html.setAttribute("data-palette", palette);
		if (typeof a.fontSize === "string") {
			html.setAttribute("data-font-size", a.fontSize);
		}
		if (typeof a.density === "string") {
			html.setAttribute("data-density", a.density);
		}
	} catch {
		// No cache yet, or storage is unavailable: useTheme sets it all
	}
})();
