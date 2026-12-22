import { getCurrentScope, onScopeDispose, type Ref, shallowRef } from "vue";
import { saveSettings } from "../storage/db";
import { SETTINGS_KEY } from "../storage/keys";
import { BOOT_KEY } from "../theme/defaults";
import {
	DEFAULT_PALETTE,
	DENSITIES,
	type Density,
	FONT_SIZES,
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
	/** Palette shown while the page is light / dark */
	light: PaletteId;
	dark: PaletteId;
	fontSize: FontSize;
	density: Density;
}

type Field = keyof Appearance;

export const DEFAULT_APPEARANCE: Readonly<Appearance> = Object.freeze({
	theme: "system",
	light: DEFAULT_PALETTE.light,
	dark: DEFAULT_PALETTE.dark,
	fontSize: "medium",
	density: "compact",
});

/** Where each appearance field is stored in Settings */
const SETTING_OF = {
	theme: "theme",
	light: "themeLight",
	dark: "themeDark",
	fontSize: "fontSize",
	density: "density",
} as const satisfies Record<Field, keyof Settings>;

function oneOf<T extends string>(
	value: unknown,
	allowed: readonly T[],
	fallback: T,
): T {
	return allowed.includes(value as T) ? (value as T) : fallback;
}

function validPalette(id: unknown, scheme: Scheme): PaletteId {
	const p = typeof id === "string" ? paletteById(id) : undefined;
	return p && p.scheme === scheme ? p.id : DEFAULT_PALETTE[scheme];
}

/**
 * An appearance from loosely typed fields (stored settings, the cache, a
 * restored backup): unknown or mismatched values fall back to the defaults,
 * so a palette this build does not have never reaches <html>.
 */
export function sanitizeAppearance(
	a: {
		[K in Field]?: unknown;
	},
): Appearance {
	return {
		theme: oneOf(a.theme, ["system", "light", "dark"], "system"),
		light: validPalette(a.light, "light"),
		dark: validPalette(a.dark, "dark"),
		fontSize: oneOf(a.fontSize, FONT_SIZES, "medium"),
		density: oneOf(a.density, DENSITIES, "compact"),
	};
}

export function appearanceFromSettings(
	settings: Partial<Settings>,
): Appearance {
	return sanitizeAppearance({
		theme: settings.theme,
		light: settings.themeLight,
		dark: settings.themeDark,
		fontSize: settings.fontSize,
		density: settings.density,
	});
}

/**
 * Theme state is per document: one appearance, one set of <html>
 * attributes, one `prefers-color-scheme` listener and one settings
 * listener, however many components ask for it.
 *
 * - `initTheme()` once at each surface root (more calls are harmless).
 * - `useThemeState()` wherever the theme is read or changed.
 */

const appearance = shallowRef<Appearance>(readBootCache());
const currentTheme = shallowRef<ThemePreference>(appearance.value.theme);
const resolvedTheme = shallowRef<Scheme>("dark");

/** Live `initTheme()` callers; the listeners exist while this is > 0 */
let initCount = 0;
let systemQuery: MediaQueryList | null = null;
/**
 * Fields changed on this page since the stored settings were last read: a
 * slower first read must not undo them.
 */
const changedHere = new Set<Field>();
/** Bumped by each settings change from another page, so a slower first read can't undo it */
let storageVersion = 0;

function readBootCache(): Appearance {
	try {
		const raw = globalThis.localStorage?.getItem(BOOT_KEY);
		if (raw) return sanitizeAppearance(JSON.parse(raw));
	} catch {
		// Fall through to the defaults
	}
	return { ...DEFAULT_APPEARANCE };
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

/** Shows `stored`, keeping fields this page changed since the read began */
function adoptStored(stored: Appearance) {
	const next = { ...stored };
	for (const field of changedHere) {
		(next as Record<Field, unknown>)[field] = appearance.value[field];
	}
	applyAppearance(next);
	writeBootCache(next);
}

function onSystemThemeChange() {
	if (currentTheme.value === "system") applyAppearance(appearance.value);
}

/**
 * Appearances this page saved whose storage change has not come back yet,
 * oldest first. Each save comes back through `chrome.storage.onChanged`;
 * applying an older one while a newer choice is on screen (quick arrow keys
 * in Options) would flash the previous palette for a frame.
 */
const ownWrites: string[] = [];
const keyOf = (a: Appearance) =>
	[a.theme, a.light, a.dark, a.fontSize, a.density].join("|");

/** The settings were saved: by this page (an echo) or another one */
function onStorageChanged(
	changes: Record<string, chrome.storage.StorageChange>,
	area: string,
) {
	const change = changes[SETTINGS_KEY];
	if (area !== "local" || !change?.newValue) return;
	const incoming = appearanceFromSettings(change.newValue as Partial<Settings>);
	const echo = ownWrites.indexOf(keyOf(incoming));
	if (echo !== -1) {
		// This page's own save: drop it and the ones before it; show nothing
		// unless it is the latest (then it is already on screen)
		ownWrites.splice(0, echo + 1);
		if (ownWrites.length > 0) return;
	} else {
		ownWrites.length = 0;
	}
	storageVersion++;
	changedHere.clear();
	adoptStored(incoming);
}

async function loadStoredAppearance() {
	changedHere.clear();
	const version = storageVersion;
	const local = globalThis.chrome?.storage?.local;
	if (!local) return;
	let stored: Appearance;
	try {
		// Not getSettings(): it answers a failed read with the defaults, which
		// would replace the cached appearance
		const result = await local.get(SETTINGS_KEY);
		stored = appearanceFromSettings(
			(result[SETTINGS_KEY] ?? {}) as Partial<Settings>,
		);
	} catch {
		// Keep the cached appearance; the next load tries again
		return;
	}
	// A change from another page arrived meanwhile and is newer than this read
	if (version !== storageVersion) return;
	adoptStored(stored);
}

function releaseTheme() {
	if (initCount === 0 || --initCount > 0) return;
	systemQuery?.removeEventListener?.("change", onSystemThemeChange);
	systemQuery = null;
	globalThis.chrome?.storage?.onChanged?.removeListener(onStorageChanged);
}

/**
 * Starts theming this document. The first live call applies the cached
 * appearance at once, then reads the stored settings, and follows OS
 * light/dark changes and settings saved by other pages; later calls only
 * add a reference. Called inside a component setup (or any effect scope),
 * the reference is dropped when that scope is disposed, and the listeners
 * are removed when the last one goes. Called outside a scope, it is never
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
	globalThis.chrome?.storage?.onChanged?.addListener(onStorageChanged);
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
	/** Shows a change at once and stores only the fields it names. */
	setAppearance(patch: Partial<Appearance>): Promise<void>;
	/** Switches to the opposite of what is shown ("system" when the OS shows that). */
	toggle(): void;
}

async function setAppearance(patch: Partial<Appearance>): Promise<void> {
	const next = sanitizeAppearance({ ...appearance.value, ...patch });
	const settingsPatch: Partial<Settings> = {};
	for (const field of Object.keys(patch) as Field[]) {
		changedHere.add(field);
		(settingsPatch as Record<string, unknown>)[SETTING_OF[field]] = next[field];
	}
	// An unchanged value raises no storage change: nothing to wait for
	const key = keyOf(next);
	const expectsEcho = key !== keyOf(appearance.value);
	applyAppearance(next);
	writeBootCache(next);
	if (expectsEcho) ownWrites.push(key);
	try {
		await saveSettings(settingsPatch);
	} catch (err) {
		// Not stored: no echo will come back for it
		const at = ownWrites.lastIndexOf(key);
		if (expectsEcho && at !== -1) ownWrites.splice(at, 1);
		console.warn("[Tabist] Failed to save appearance:", err);
	}
}

function setTheme(theme: ThemePreference): Promise<void> {
	return setAppearance({ theme });
}

/**
 * Switches to the opposite of what is shown. When that is what the OS shows,
 * it goes back to following the OS ("system"), so a click there and back
 * leaves the preference where it started.
 */
function toggle(): void {
	const target: Scheme = resolvedTheme.value === "dark" ? "light" : "dark";
	setTheme(target === getSystemTheme() ? "system" : target);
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
		setAppearance,
		toggle,
	};
}
