/**
 * Manifest strings and words shared by several surfaces. `$1`..`$9` are
 * substitutions (`t(key, a, b)`); write a literal dollar sign as `$$`.
 */
export const common = {
	extName: "Tabist",
	extDescription:
		"High-performance tab session manager with timeline scrollback, nightly sleep and backup, and instant export.",
	extActionTitle: "Tabist",
	cmd_executeAction: "Open Tabist Popup",
	cmd_executeSidePanel: "Open Tabist Side Panel",
	cmd_saveWindow: "Save current window tabs to Tabist",
	cmd_sleepWindow: "Sleep & archive current window tabs (fresh window)",
	cmd_openTimeline: "Open Tabist Timeline index tab",
	cmd_toggleSidePanel: "Open Tabist Side Panel",
	common_cancel: "Cancel",
	common_save: "Save",
	common_delete: "Delete",
	common_close: "Close",
	common_copy: "Copy",
	common_copied: "Copied",
	common_rename: "Rename",
	common_restore: "Restore",
	common_open: "Open",
	common_done: "Done",
	common_settings: "Settings",
	common_undo: "Undo",
	common_untitled: "Untitled",
	common_tabs_one: "$1 tab",
	common_tabs_other: "$1 tabs",
	common_windows_one: "$1 window",
	common_windows_other: "$1 windows",
	common_sessions_one: "$1 session",
	common_sessions_other: "$1 sessions",
	/** A label with its keyboard shortcut: "Save window (⌥⇧S)" */
	common_withShortcut: "$1 ($2)",
	common_clearSearch: "Clear search",
	common_topMatches: "Top matches",
	common_sessionDeleted: "Session deleted",
	common_windowArchived: "Window archived (sleeping)!",
	common_windowAlreadySaved: "Already saved today: no new session",
};
