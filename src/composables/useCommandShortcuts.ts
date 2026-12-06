import {
	getCurrentScope,
	onScopeDispose,
	type ShallowRef,
	shallowRef,
} from "vue";

/** One manifest command and the keys the user gave it. */
export interface CommandShortcut {
	/** The manifest key, e.g. "save_window" or "_execute_side_panel" */
	readonly name: string;
	/** The manifest's description ("" for `_execute_action`) */
	readonly description: string;
	/** As Chrome reports it ("Alt+Shift+S", "⌥⇧S"); "" when unassigned */
	readonly shortcut: string;
}

export interface CommandShortcuts {
	/**
	 * The manifest commands the browser reports, in its order. It can leave
	 * some out: Chromium 157 does not list `_execute_side_panel`, so that
	 * command has no shortcut the user could see or change.
	 */
	commands: Readonly<ShallowRef<readonly CommandShortcut[]>>;
	/** False until the first read answers; render badges only once true */
	loaded: Readonly<ShallowRef<boolean>>;
	/** The command as the browser reports it; undefined when it is not listed */
	command(name: string): CommandShortcut | undefined;
	/** The command's shortcut as Chrome reports it; "" when unassigned or not listed */
	shortcutFor(name: string): string;
}

/** Where the browser lets the user assign and change extension shortcuts */
export const SHORTCUT_SETTINGS_URL = "chrome://extensions/shortcuts";

/**
 * Opens the browser's shortcut settings in a new tab (a page can't link to
 * a chrome:// URL).
 */
export function openShortcutSettings(): Promise<unknown> {
	if (typeof chrome === "undefined" || !chrome.tabs?.create) {
		return Promise.resolve();
	}
	return chrome.tabs.create({ url: SHORTCUT_SETTINGS_URL });
}

// Per document: one list and one pair of listeners however many components
// ask, as with useTheme
const commands = shallowRef<readonly CommandShortcut[]>([]);
const loaded = shallowRef(false);
/** Live scoped callers; the refresh listeners exist while this is > 0 */
let users = 0;
let pending: Promise<void> | null = null;

function sameCommands(
	a: readonly CommandShortcut[],
	b: readonly CommandShortcut[],
): boolean {
	return (
		a.length === b.length &&
		a.every(
			(c, i) =>
				c.name === b[i].name &&
				c.shortcut === b[i].shortcut &&
				c.description === b[i].description,
		)
	);
}

async function read(): Promise<void> {
	try {
		const all =
			typeof chrome !== "undefined" && chrome.commands?.getAll
				? await chrome.commands.getAll()
				: [];
		const next = all.flatMap((c) =>
			c.name
				? [
						Object.freeze({
							name: c.name,
							description: c.description ?? "",
							shortcut: c.shortcut ?? "",
						}),
					]
				: [],
		);
		// Same list: keep its identity so nothing re-renders
		if (!sameCommands(commands.value, next)) {
			commands.value = Object.freeze(next);
		}
	} catch (err) {
		// Keep the last list; an unread one shows every command as unassigned
		console.warn("[Tabist] Couldn't read keyboard shortcuts:", err);
	}
	loaded.value = true;
}

/** One `getAll()` at a time; callers during a read share it */
function refresh(): Promise<void> {
	pending ??= read().finally(() => {
		pending = null;
	});
	return pending;
}

// No event reports a changed shortcut: re-read when the page comes back
// from chrome://extensions/shortcuts
function onVisibilityChange() {
	if (document.visibilityState === "visible") void refresh();
}

function onFocus() {
	void refresh();
}

function acquire() {
	if (users++ > 0) return;
	if (typeof window !== "undefined") {
		document.addEventListener("visibilitychange", onVisibilityChange);
		window.addEventListener("focus", onFocus);
	}
	void refresh();
}

function release() {
	if (users === 0 || --users > 0) return;
	if (typeof window !== "undefined") {
		document.removeEventListener("visibilitychange", onVisibilityChange);
		window.removeEventListener("focus", onFocus);
	}
}

function command(name: string): CommandShortcut | undefined {
	return commands.value.find((c) => c.name === name);
}

function shortcutFor(name: string): string {
	return command(name)?.shortcut ?? "";
}

/**
 * The user's keyboard shortcuts for the manifest's commands, read with
 * `chrome.commands.getAll()` (no permission needed) and re-read when the
 * page regains visibility or focus. State is shared per document; inside a
 * component (or effect scope) the listeners are removed with the last one.
 */
export function useCommandShortcuts(): CommandShortcuts {
	if (getCurrentScope()) {
		acquire();
		onScopeDispose(release);
	} else if (!loaded.value) {
		void refresh();
	}
	return { commands, loaded, command, shortcutFor };
}
