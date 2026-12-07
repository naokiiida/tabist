import {
	AppWindow,
	BookmarkPlus,
	CalendarDays,
	ExternalLink,
	ListChecks,
	ListChevronsUpDown,
	Moon,
	PanelRight,
	Pin,
	Save,
	Search,
	Settings,
	SquareCheck,
	Star,
	Trash2,
	X,
	Zap,
} from "@lucide/vue";
import type { Component } from "vue";

/**
 * Static metadata of every user-facing command: titles, icons, default
 * shortcuts. Data only, importable by any page. The service worker must
 * not import it (it pulls in `@lucide/vue`).
 *
 * The browser actions run in the service worker (by message); every other
 * group is an in-page command of the timeline, whose behaviour lives in the
 * runtime registry (`createCommandRegistry`, `src/commands/registry.ts`).
 */

/** What a command acts on */
export type Target = "session" | "tab" | "live-tab" | "selection" | "global";

export type CommandGroup =
	| "browser"
	| "session"
	| "tab"
	| "selection"
	| "navigation"
	| "view";

/** Commands registered in `public/manifest.json` `commands` */
export type ChromeCommand =
	| "save_window"
	| "sleep_window"
	| "open_timeline"
	| "_execute_side_panel";

export interface CommandMeta {
	/** Stable id; for browser actions, the service-worker message action */
	readonly id: string;
	/** Button / palette label */
	readonly title: string;
	/** One-line explanation (popup hint, tooltip) */
	readonly description?: string;
	/** A constant component; never put a CommandMeta into ref()/reactive() */
	readonly icon: Component;
	readonly group: CommandGroup;
	readonly targets: readonly Target[];
	/** In-page keymap defaults (grammar in `src/commands/keymap.ts`) */
	readonly defaultKeys?: readonly string[];
	/** The manifest command that triggers it from anywhere in the browser */
	readonly chromeCommand?: ChromeCommand;
	/** The manifest's `suggested_key.default`, e.g. "Alt+Shift+P" */
	readonly manifestDefault?: string;
	/** The popup button's modifier class, e.g. "btn-save" */
	readonly className?: string;
}

// Frozen: Vue never proxies a frozen object, so a meta (and its icon
// component) stays raw even if it ends up inside reactive state
function define(meta: CommandMeta): CommandMeta {
	return Object.freeze({ ...meta, targets: Object.freeze([...meta.targets]) });
}

export const COMMAND_META: readonly CommandMeta[] = Object.freeze([
	define({
		id: "save_window",
		title: "Save window",
		description: "Keep these tabs as a session",
		icon: Save,
		group: "browser",
		targets: ["global"],
		chromeCommand: "save_window",
		manifestDefault: "Alt+Shift+S",
		className: "btn-save",
	}),
	define({
		id: "sleep_window",
		title: "Sleep window",
		description: "Save, close these tabs, start fresh",
		icon: Moon,
		group: "browser",
		targets: ["global"],
		chromeCommand: "sleep_window",
		manifestDefault: "Alt+Shift+Z",
		className: "btn-sleep",
	}),
	define({
		id: "discard_tabs",
		title: "Free memory",
		description: "Unload background tabs without closing them",
		icon: Zap,
		group: "browser",
		targets: ["global"],
		className: "btn-discard",
	}),
	define({
		id: "open_side_panel",
		title: "Side panel",
		description: "Your sessions beside the page",
		icon: PanelRight,
		group: "browser",
		targets: ["global"],
		chromeCommand: "_execute_side_panel",
		manifestDefault: "Alt+Shift+P",
		className: "btn-sidepanel",
	}),
	define({
		id: "open_timeline",
		title: "Timeline",
		description: "Browse, search and restore sessions",
		icon: CalendarDays,
		group: "browser",
		targets: ["global"],
		chromeCommand: "open_timeline",
		manifestDefault: "Alt+Shift+O",
		className: "btn-timeline",
	}),
	define({
		id: "open_options",
		title: "Settings",
		description: "Settings (Dedicated Tab)",
		icon: Settings,
		group: "browser",
		targets: ["global"],
		className: "btn-gear",
	}),

	// Timeline commands: a saved session…
	define({
		id: "session.restore",
		title: "Restore",
		description: "Reopen every tab in a new window",
		icon: ExternalLink,
		group: "session",
		targets: ["session"],
	}),
	define({
		id: "session.toggle_full",
		title: "Show full session",
		description:
			"Every tab of a session the search filters, or its matches only",
		icon: ListChevronsUpDown,
		group: "session",
		targets: ["session"],
	}),
	define({
		id: "session.toggle_star",
		title: "Star",
		icon: Star,
		group: "session",
		targets: ["session"],
	}),
	define({
		id: "session.toggle_pin",
		title: "Pin",
		icon: Pin,
		group: "session",
		targets: ["session"],
	}),
	define({
		id: "session.select_all",
		title: "Select all tabs",
		icon: ListChecks,
		group: "session",
		targets: ["session"],
	}),
	define({
		id: "session.sync_karakeep",
		title: "Sync to Karakeep",
		icon: BookmarkPlus,
		group: "session",
		targets: ["session"],
	}),
	define({
		id: "session.delete",
		title: "Delete session",
		icon: Trash2,
		group: "session",
		targets: ["session"],
	}),

	// …one of its tabs…
	define({
		id: "tab.open",
		title: "Open in background",
		icon: ExternalLink,
		group: "tab",
		targets: ["tab"],
	}),
	define({
		id: "tab.open_foreground",
		title: "Open and switch to it",
		icon: AppWindow,
		group: "tab",
		targets: ["tab"],
	}),
	define({
		id: "tab.toggle_select",
		title: "Select",
		icon: SquareCheck,
		group: "tab",
		targets: ["tab"],
	}),
	define({
		id: "tab.toggle_star",
		title: "Star tab",
		icon: Star,
		group: "tab",
		targets: ["tab"],
	}),
	define({
		id: "tab.remove",
		title: "Remove from session",
		icon: X,
		group: "tab",
		targets: ["tab"],
	}),

	// …the selection, and the page
	define({
		id: "selection.clear",
		title: "Clear selection",
		description: "Esc while tabs are selected",
		icon: X,
		group: "selection",
		targets: ["selection", "global"],
	}),
	define({
		id: "focus_search",
		title: "Search",
		description: "Search sessions and tabs",
		icon: Search,
		group: "navigation",
		targets: ["global"],
		// ⌘K on macOS, Ctrl+K elsewhere. Before v0.9.0 either modifier worked
		// on every platform; on macOS Ctrl+K now keeps a text field's own
		// meaning (delete to end of line)
		defaultKeys: ["$mod+k"],
	}),
]);

/**
 * The browser-level actions, in popup order. The last one, `open_options`,
 * is the header gear (`.btn-gear`) on the popup and side panel, not an
 * `.action-btn`; render the popup's action list from `POPUP_ACTIONS`.
 */
export const BROWSER_ACTIONS: readonly CommandMeta[] = Object.freeze(
	COMMAND_META.filter((c) => c.group === "browser"),
);

/**
 * The popup's `.action-btn` list (`.btn-{save|sleep|discard|sidepanel|timeline}`):
 * `BROWSER_ACTIONS` without the `open_options` header gear.
 */
export const POPUP_ACTIONS: readonly CommandMeta[] = Object.freeze(
	BROWSER_ACTIONS.filter((c) => c.id !== "open_options"),
);
