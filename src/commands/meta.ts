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
import { t } from "../i18n";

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
		title: t("commands_saveWindow"),
		description: t("commands_saveWindow_desc"),
		icon: Save,
		group: "browser",
		targets: ["global"],
		chromeCommand: "save_window",
		manifestDefault: "Alt+Shift+S",
		className: "btn-save",
	}),
	define({
		id: "sleep_window",
		title: t("commands_sleepWindow"),
		description: t("commands_sleepWindow_desc"),
		icon: Moon,
		group: "browser",
		targets: ["global"],
		chromeCommand: "sleep_window",
		manifestDefault: "Alt+Shift+Z",
		className: "btn-sleep",
	}),
	define({
		id: "discard_tabs",
		title: t("commands_discardTabs"),
		description: t("commands_discardTabs_desc"),
		icon: Zap,
		group: "browser",
		targets: ["global"],
		className: "btn-discard",
	}),
	define({
		id: "open_side_panel",
		title: t("commands_sidePanel"),
		description: t("commands_sidePanel_desc"),
		icon: PanelRight,
		group: "browser",
		targets: ["global"],
		chromeCommand: "_execute_side_panel",
		manifestDefault: "Alt+Shift+P",
		className: "btn-sidepanel",
	}),
	define({
		id: "open_timeline",
		title: t("commands_timeline"),
		description: t("commands_timeline_desc"),
		icon: CalendarDays,
		group: "browser",
		targets: ["global"],
		chromeCommand: "open_timeline",
		manifestDefault: "Alt+Shift+O",
		className: "btn-timeline",
	}),
	define({
		id: "open_options",
		title: t("common_settings"),
		description: t("commands_options_desc"),
		icon: Settings,
		group: "browser",
		targets: ["global"],
		className: "btn-gear",
	}),

	// Timeline commands: a saved session…
	define({
		id: "session.restore",
		title: t("common_restore"),
		description: t("commands_restore_desc"),
		icon: ExternalLink,
		group: "session",
		targets: ["session"],
	}),
	define({
		id: "session.toggle_full",
		title: t("commands_showFullSession"),
		description: t("commands_showFullSession_desc"),
		icon: ListChevronsUpDown,
		group: "session",
		targets: ["session"],
	}),
	define({
		id: "session.toggle_star",
		title: t("commands_star"),
		icon: Star,
		group: "session",
		targets: ["session"],
	}),
	define({
		id: "session.toggle_pin",
		title: t("commands_pin"),
		icon: Pin,
		group: "session",
		targets: ["session"],
	}),
	define({
		id: "session.select_all",
		title: t("commands_selectAllTabs"),
		icon: ListChecks,
		group: "session",
		targets: ["session"],
	}),
	define({
		id: "session.sync_karakeep",
		title: t("commands_syncKarakeep"),
		icon: BookmarkPlus,
		group: "session",
		targets: ["session"],
	}),
	define({
		id: "session.delete",
		title: t("commands_deleteSession"),
		icon: Trash2,
		group: "session",
		targets: ["session"],
	}),

	// …one of its tabs…
	define({
		id: "tab.open",
		title: t("commands_openBackground"),
		icon: ExternalLink,
		group: "tab",
		targets: ["tab"],
	}),
	define({
		id: "tab.open_foreground",
		title: t("commands_openForeground"),
		icon: AppWindow,
		group: "tab",
		targets: ["tab"],
	}),
	define({
		id: "tab.toggle_select",
		title: t("commands_select"),
		icon: SquareCheck,
		group: "tab",
		targets: ["tab"],
	}),
	define({
		id: "tab.toggle_star",
		title: t("commands_starTab"),
		icon: Star,
		group: "tab",
		targets: ["tab"],
	}),
	define({
		id: "tab.remove",
		title: t("commands_removeFromSession"),
		icon: X,
		group: "tab",
		targets: ["tab"],
	}),

	// …the selection, and the page
	define({
		id: "selection.clear",
		title: t("commands_clearSelection"),
		description: t("commands_clearSelection_desc"),
		icon: X,
		group: "selection",
		targets: ["selection", "global"],
	}),
	define({
		id: "focus_search",
		title: t("commands_search"),
		description: t("commands_search_desc"),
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
