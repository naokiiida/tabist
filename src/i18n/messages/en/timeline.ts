/**
 * The timeline (index tab, src/timeline): rail, header, feed, session cards
 * and their menus, open windows, search, scrubber, key hints and toasts.
 * The Duplicates view is in duplicates.ts.
 */
export const timeline = {
	timeline_pageTitle: "Tabist Timeline",

	// Rail
	timeline_viewsNav: "Views",
	timeline_view_activity: "Activity",
	timeline_view_openWindows: "Open Windows",
	timeline_view_nightly: "Nightly",
	/** Read after "Nightly" by screen readers only */
	timeline_view_nightlySrSuffix: " sleep",
	timeline_nightlySleep: "Nightly sleep",
	timeline_duplicates: "Duplicates",
	timeline_tags: "Tags",
	timeline_filterTags: "Filter tags",
	timeline_clearTagFilter: "Clear tag filter",
	timeline_noMatchingTags: "No matching tags",
	timeline_perfMetrics: "Performance metrics",
	timeline_pinIndexTab: "Pin as index tab",
	timeline_pinIndexTabTip: "Keep Tabist open as a pinned tab",
	timeline_downloadBackup: "Download JSON backup",
	timeline_importBackup: "Import backup",
	timeline_themeLight: "Switch to light theme",
	timeline_themeDark: "Switch to dark theme",
	timeline_imported_one: "Imported $1 session!",
	timeline_imported_other: "Imported $1 sessions!",

	// Nightly sleep chip and popover
	timeline_sleepOff: "Off",
	timeline_sleepChipTip: "Edit the sleep schedule",
	timeline_sleepChipLabel: "Nightly sleep: $1. Edit schedule",
	timeline_sleepSchedule: "Nightly sleep schedule",
	timeline_nextSleepIn: "Next sleep in $1",
	timeline_allSettings: "All settings",
	timeline_countdownHoursMinutes: "$1h $2m",
	timeline_countdownHours: "$1h",
	timeline_countdownMinutes: "$1m",

	// Header: search and date filter
	timeline_searchPlaceholder: "Search titles, URLs and notes",
	timeline_clearDateFilter: "Clear date filter",
	timeline_filterByDate: "Filter by date",
	timeline_dateFrom: "From",
	timeline_dateTo: "To",
	timeline_hintOpen: "open",
	timeline_hintOpenSwitch: "open and switch",
	timeline_hintShowInTimeline: "show in timeline",

	// Empty states
	timeline_loadFailed: "Couldn't load sessions",
	timeline_tryAgain: "Try again",
	timeline_emptyFiltered: "No matches",
	timeline_emptyFilteredHint: "Try a different search, tag or date range.",
	timeline_emptyNightly: "No nightly sessions yet",
	timeline_emptyNightlyHint:
		"Tabist can archive your window every night and give you a fresh start.",
	/** $1: the sleep time chip, $2: a "Settings" link */
	timeline_emptyNightlySettings: "Nightly sleep $1 · more options in $2.",
	timeline_emptyNone: "No saved sessions yet",
	/** The product line (logo kit copy.md), over the empty feed */
	timeline_tagline: "Saved tonight, fresh by morning.",
	/**
	 * $1: "Save" in bold, $2: " (or ⌥⇧S)" when it has a shortcut, $3:
	 * "Sleep" in bold, with " (⌥⇧Z)" when it has one. Two slots never touch:
	 * chrome.i18n reads "$3$4" as a named placeholder and rejects the locale
	 */
	timeline_emptyNoneHint:
		"Use $1 in This window above$2 to keep your current tabs as a session. $3 saves them and closes the window for a fresh start.",
	timeline_orShortcut: " (or $1)",
	timeline_shortcutParen: " ($1)",

	// Open windows
	timeline_thisWindow: "This window",
	timeline_openWindow: "Open window",
	timeline_collapseNamed: "Collapse $1",
	timeline_expandNamed: "Expand $1",
	timeline_openCount: "$1 open",
	timeline_windowEmptyHint: "No other tabs. Drop a saved tab here to open it.",
	timeline_focused: "focused",
	timeline_current: "current",
	timeline_sleep: "Sleep",
	timeline_saveTip: "Save these tabs as a session",
	timeline_sleepTip: "Save, close these tabs and start fresh",
	timeline_discardTip: "Free memory from background tabs",
	timeline_selectNamed: "Select $1",
	timeline_moveToNewWindow: "Move to new window",
	timeline_closeTab: "Close tab",

	// Session card
	timeline_collapseSession: "Collapse session",
	timeline_expandSession: "Expand session",
	timeline_sessionTitle: "Session title",
	timeline_doubleClickRename: "Double-click to rename",
	timeline_setColor: "Set color",
	timeline_sessionColor: "Session color",
	timeline_starred: "Starred",
	timeline_pinned: "Pinned",
	timeline_tabsOf_one: "$2 of $1 tab",
	timeline_tabsOf_other: "$2 of $1 tabs",
	timeline_showMatchesOnlyCount: "Show matches only ($1)",
	timeline_showAllTabs_one: "Show $1 tab",
	timeline_showAllTabs_other: "Show all $1 tabs",
	timeline_matchesOnly: "matches only",
	timeline_showAll: "show all",
	timeline_removeTagNamed: "Remove tag $1",
	timeline_tagPlaceholder: "tag name…",
	timeline_newTag: "New tag",
	timeline_tagGhost: "tag",
	timeline_moreActions: "More actions",
	timeline_moreSessionActions: "More session actions",
	timeline_openedToday: "Opened in background today",
	timeline_opened: "Opened",
	timeline_notePlaceholder: "Note… (Enter to save, Esc to cancel)",
	timeline_tabNote: "Tab note",
	timeline_unstarTab: "Unstar tab",
	timeline_editNote: "Edit note",
	timeline_addNote: "Add note",
	timeline_openInNewWindow: "Open in new window",
	timeline_existingTags: "Existing tags",
	timeline_colorSwatch: "Color $1",

	// Session actions menu
	timeline_sessionActions: "Session actions",
	timeline_unstarSession: "Unstar session",
	timeline_unpinFromTop: "Unpin from top",
	timeline_deselectAllTabs: "Deselect all tabs",
	timeline_actions: "Actions",

	// Copy
	timeline_copyAs: "Copy as",
	timeline_copyAsTip: "Copy as $1; hold for other formats",
	timeline_copyNamed: "Copy $1",
	timeline_exportCopyFormat: "Export & Copy Format",
	timeline_chip_markdownList: "MD list",
	timeline_chip_markdownTable: "MD table",
	timeline_chip_textList: "Text list",
	timeline_chip_textTable: "Text table",
	timeline_chip_htmlList: "HTML list",
	timeline_chip_htmlTable: "HTML table",

	// Batch bar
	timeline_tabsSelected_one: "$1 tab selected",
	timeline_tabsSelected_other: "$1 tabs selected",
	timeline_openInWindow: "Open in window",
	timeline_moveTo: "Move to…",
	timeline_moveSelectedTo: "Move selected tabs to",
	timeline_newSession: "New session",
	timeline_copySelectedAs: "Copy selected tabs as",

	// Key hints
	timeline_leader: "Leader",
	timeline_moreCommands_one: "$1 more command",
	timeline_moreCommands_other: "$1 more commands",
	timeline_sessionsAndTabs: "Sessions and tabs",
	timeline_keysOr: "or",
	/** $1: the settings section, "Settings › Keyboard Navigation" */
	timeline_keyHintsFooter:
		"Change these keys, the leader, or turn single-key shortcuts off in $1.",
	timeline_settingsPath: "$1 › $2",
	timeline_openSettings: "Open settings",
	timeline_nextKeys: "Next keys",
	timeline_escToCancel: "Esc to cancel",

	// Toasts
	timeline_restoring_one: "Restoring $1 tab in a new window",
	timeline_restoring_other: "Restoring $1 tabs in a new window",
	timeline_sessionsRemoved_one: "$1 session removed",
	timeline_sessionsRemoved_other: "$1 sessions removed",
	timeline_tabRemoved: "Tab removed",
	timeline_tabRemovedEmptied: "Tab removed (session emptied)",
	timeline_tabsRemoved_one: "$1 tab removed",
	timeline_tabsRemoved_other: "$1 tabs removed",
	timeline_karakeepSynced_one: "Synced $1 tab to Karakeep!",
	timeline_karakeepSynced_other: "Synced $1 tabs to Karakeep!",
	timeline_karakeepSyncedWarnings_one: "Synced $1 tab with warnings: $2",
	timeline_karakeepSyncedWarnings_other: "Synced $1 tabs with warnings: $2",
	timeline_karakeepFailed: "Karakeep sync failed",
	timeline_windowSaved: "Window saved successfully!",
	timeline_reclaimed_one: "Reclaimed memory from $1 inactive tab!",
	timeline_reclaimed_other: "Reclaimed memory from $1 inactive tabs!",
	timeline_indexTabPinned:
		"Tabist Timeline pinned as your permanent index tab!",
};
