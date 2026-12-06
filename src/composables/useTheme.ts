import { getCurrentScope, onScopeDispose, type Ref, shallowRef } from "vue";
import { getSettings, saveSettings } from "../storage/db";

export type ThemePreference = "system" | "light" | "dark";

/**
 * Theme state is per document: one preference, one `html[data-theme]`, one
 * `prefers-color-scheme` listener, however many components ask for it.
 *
 * - `initTheme()` once at each surface root (more calls are harmless).
 * - `useThemeState()` wherever the theme is read or changed.
 */

const currentTheme = shallowRef<ThemePreference>("system");
const resolvedTheme = shallowRef<"light" | "dark">("dark");

/** Live `initTheme()` callers; the OS listener exists while this is > 0 */
let initCount = 0;
let systemQuery: MediaQueryList | null = null;
// Bumped by setTheme so a slower initial settings read can't undo a choice
let themeVersion = 0;

function getSystemTheme(): "light" | "dark" {
	if (
		typeof window !== "undefined" &&
		window.matchMedia?.("(prefers-color-scheme: light)").matches
	) {
		return "light";
	}
	return "dark";
}

function applyTheme(theme: ThemePreference) {
	currentTheme.value = theme;
	const resolved = theme === "system" ? getSystemTheme() : theme;
	resolvedTheme.value = resolved;
	if (typeof document !== "undefined") {
		document.documentElement.setAttribute("data-theme", resolved);
	}
}

function onSystemThemeChange() {
	if (currentTheme.value === "system") {
		applyTheme("system");
	}
}

async function loadStoredTheme() {
	const version = themeVersion;
	let stored: ThemePreference = "system";
	try {
		const settings = await getSettings();
		stored = settings.theme || "system";
	} catch {
		// Fall back to the OS preference
	}
	if (version === themeVersion) applyTheme(stored);
}

function releaseTheme() {
	if (initCount === 0 || --initCount > 0) return;
	systemQuery?.removeEventListener?.("change", onSystemThemeChange);
	systemQuery = null;
}

/**
 * Starts theming this document. The first live call reads the stored
 * preference, sets `html[data-theme]` and follows OS light/dark changes;
 * later calls only add a reference. Called inside a component setup (or any
 * effect scope), the reference is dropped when that scope is disposed, and
 * the OS listener is removed when the last one goes. Called outside a
 * scope, it is never released.
 */
export function initTheme(): void {
	if (getCurrentScope()) onScopeDispose(releaseTheme);
	if (initCount++ > 0) return;

	void loadStoredTheme();
	if (typeof window !== "undefined" && window.matchMedia) {
		systemQuery = window.matchMedia("(prefers-color-scheme: dark)");
		systemQuery.addEventListener?.("change", onSystemThemeChange);
	}
}

export interface ThemeState {
	/** The stored preference ("system" follows the OS) */
	theme: Readonly<Ref<ThemePreference>>;
	/** What is shown now */
	resolved: Readonly<Ref<"light" | "dark">>;
	/** Shows `theme` at once and stores it (a `{ theme }` settings patch). */
	setTheme(theme: ThemePreference): Promise<void>;
	/** Switches to the explicit opposite of what is shown. */
	toggle(): void;
}

async function setTheme(theme: ThemePreference): Promise<void> {
	themeVersion++;
	applyTheme(theme);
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
		setTheme,
		toggle,
	};
}

/**
 * @deprecated Compatibility facade for surfaces not yet migrated:
 * `initTheme()` + `useThemeState()` under the old names. Removed in R3.
 */
export function useTheme() {
	initTheme();
	const state = useThemeState();
	return {
		theme: state.theme,
		resolvedTheme: state.resolved,
		setTheme: state.setTheme,
		toggleTheme: state.toggle,
	};
}
