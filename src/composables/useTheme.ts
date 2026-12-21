import { getCurrentScope, onScopeDispose, type Ref, shallowRef } from "vue";
import { getSettings, saveSettings } from "../storage/db";
import {
	DEFAULT_PALETTE,
	type Density,
	type FontSize,
	type PaletteId,
	paletteById,
	type Scheme,
} from "../theme/themes";
import type { Settings } from "../types/session";

export type ThemePreference = "system" | "light" | "dark";

/** Everything that decides how a page looks, as <html> attributes show it */
export interface Appearance {
	theme: ThemePreference;
	/** Palette used while the page is light / dark */
	light: PaletteId;
	dark: PaletteId;
	fontSize: FontSize;
	density: Density;
}

export const DEFAULT_APPEARANCE: Appearance = {
	theme: "system",
	light: DEFAULT_PALETTE.light,
	dark: DEFAULT_PALETTE.dark,
	fontSize: "medium",
	density: "compact",
};

/** A palette id that exists and is of `scheme`, else that scheme's default */
function validPalette(id: unknown, scheme: Scheme): PaletteId {
	const p = typeof id === "string" ? paletteById(id) : undefined;
	return p && p.scheme === scheme
		? (p.id as PaletteId)
		: DEFAULT_PALETTE[scheme];
}

export function appearanceFromSettings(
	settings: Partial<Settings>,
): Appearance {
	return {
		...DEFAULT_APPEARANCE,
		theme: settings.theme || "system",
		light: validPalette(undefined, "light"),
		dark: validPalette(undefined, "dark"),
	};
}

/**
 * Theme state is per document: one appearance, one set of <html>
 * attributes, one `prefers-color-scheme` listener, however many components
 * ask for it.
 *
 * - `initTheme()` once at each surface root (more calls are harmless).
 * - `useThemeState()` wherever the theme is read or changed.
 */

const appearance = shallowRef<Appearance>(readBootCache());
const currentTheme = shallowRef<ThemePreference>(appearance.value.theme);
const resolvedTheme = shallowRef<Scheme>("dark");

/** Live `initTheme()` callers; the OS listener exists while this is > 0 */
let initCount = 0;
let systemQuery: MediaQueryList | null = null;
// Bumped by setTheme so a slower initial settings read can't undo a choice
let themeVersion = 0;

/** localStorage key public/theme-boot.js reads before the page paints */
const BOOT_KEY = "tabist:appearance";

function readBootCache(): Appearance {
	try {
		const raw = globalThis.localStorage?.getItem(BOOT_KEY);
		if (raw) {
			const a = JSON.parse(raw) as Partial<Appearance>;
			return {
				...DEFAULT_APPEARANCE,
				...a,
				light: validPalette(a.light, "light"),
				dark: validPalette(a.dark, "dark"),
			};
		}
	} catch {
		// Fall through to the defaults
	}
	return DEFAULT_APPEARANCE;
}

function writeBootCache(a: Appearance) {
	try {
		globalThis.localStorage?.setItem(BOOT_KEY, JSON.stringify(a));
	} catch {
		// The next load reads the settings instead, after one default frame
	}
}

function getSystemTheme(): Scheme {
	if (
		typeof window !== "undefined" &&
		window.matchMedia?.("(prefers-color-scheme: light)").matches
	) {
		return "light";
	}
	return "dark";
}

function applyAppearance(a: Appearance) {
	appearance.value = a;
	currentTheme.value = a.theme;
	const resolved = a.theme === "system" ? getSystemTheme() : a.theme;
	resolvedTheme.value = resolved;
	if (typeof document !== "undefined") {
		const html = document.documentElement;
		html.setAttribute("data-theme", resolved);
		html.setAttribute("data-palette", resolved === "light" ? a.light : a.dark);
		html.setAttribute("data-font-size", a.fontSize);
		html.setAttribute("data-density", a.density);
	}
}

function onSystemThemeChange() {
	if (currentTheme.value === "system") applyAppearance(appearance.value);
}

async function loadStoredAppearance() {
	const version = themeVersion;
	let stored = DEFAULT_APPEARANCE;
	try {
		stored = appearanceFromSettings(await getSettings());
	} catch {
		// Fall back to the OS preference
	}
	if (version !== themeVersion) return;
	applyAppearance(stored);
	writeBootCache(stored);
}

function releaseTheme() {
	if (initCount === 0 || --initCount > 0) return;
	systemQuery?.removeEventListener?.("change", onSystemThemeChange);
	systemQuery = null;
}

/**
 * Starts theming this document. The first live call applies the cached
 * appearance at once, then reads the stored settings, sets the <html>
 * attributes and follows OS light/dark changes; later calls only add a
 * reference. Called inside a component setup (or any effect scope), the
 * reference is dropped when that scope is disposed, and the OS listener is
 * removed when the last one goes. Called outside a scope, it is never
 * released.
 */
export function initTheme(): void {
	if (getCurrentScope()) onScopeDispose(releaseTheme);
	if (initCount++ > 0) return;

	applyAppearance(appearance.value);
	void loadStoredAppearance();
	if (typeof window !== "undefined" && window.matchMedia) {
		systemQuery = window.matchMedia("(prefers-color-scheme: dark)");
		systemQuery.addEventListener?.("change", onSystemThemeChange);
	}
}

export interface ThemeState {
	/** The stored preference ("system" follows the OS) */
	theme: Readonly<Ref<ThemePreference>>;
	/** What is shown now */
	resolved: Readonly<Ref<Scheme>>;
	/** The whole appearance (palettes, font size, density) */
	appearance: Readonly<Ref<Appearance>>;
	/** Shows `theme` at once and stores it (a `{ theme }` settings patch). */
	setTheme(theme: ThemePreference): Promise<void>;
	/** Switches to the explicit opposite of what is shown. */
	toggle(): void;
}

async function setTheme(theme: ThemePreference): Promise<void> {
	themeVersion++;
	const next = { ...appearance.value, theme };
	applyAppearance(next);
	writeBootCache(next);
	try {
		await saveSettings({ theme });
	} catch (err) {
		console.warn("[Tabist] Failed to save theme preference:", err);
	}
}

function toggle(): void {
	setTheme(resolvedTheme.value === "dark" ? "light" : "dark");
}

/**
 * The document's theme state. Has no side effects and registers nothing, so
 * any component may call it; pair it with one `initTheme()` at the root.
 */
export function useThemeState(): ThemeState {
	return {
		theme: currentTheme,
		resolved: resolvedTheme,
		appearance,
		setTheme,
		toggle,
	};
}
