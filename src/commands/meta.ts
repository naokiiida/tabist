import {
	CalendarDays,
	Moon,
	PanelRight,
	Save,
	Settings,
	Zap,
} from "@lucide/vue";
import type { Component } from "vue";

/**
 * Static metadata of every user-facing command: titles, icons, default
 * shortcuts. Data only, importable by any page. The service worker must
 * not import it (it pulls in `@lucide/vue`).
 *
 * R1 ships the browser actions; roadmap F1 appends session/tab commands and
 * builds the runtime registry (`createCommandRegistry`) from this table.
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
	/** In-page keymap defaults (roadmap F1) */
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
