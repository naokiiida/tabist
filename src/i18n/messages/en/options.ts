/** The Options page (src/options/). */
export const options = {
	options_pageTitle: "Tabist Settings",
	options_brandSubtitle: "Settings & Preferences",
	options_openTimelineTab: "Open Timeline Tab",
	options_saved: "Settings saved automatically!",

	options_section_sleep_label: "Nightly Sleep",
	options_section_sleep_title: "Nightly Sleep & Fresh Window",
	options_section_karakeep_label: "Karakeep Sync",
	options_section_karakeep_title: "Karakeep (Hoarder) Self-Hosted Sync",
	options_section_shortcuts_label: "Shortcuts & Omnibox",
	options_section_shortcuts_title: "Keyboard Shortcuts & Omnibox Search",
	options_section_keyboard_label: "Keyboard Navigation",
	options_section_keyboard_title: "Keyboard Navigation in the Timeline",
	options_section_backup_label: "Backup & Portability",
	options_section_backup_title: "Data Backup & Import / Export",
	options_section_performance_label: "Performance & Tabs",
	options_section_performance_title: "Performance & Memory Discarding",
	options_section_appearance_label: "Appearance & Theme",
	options_section_appearance_title: "Appearance & Visual Theme",

	options_sleep_desc:
		"Automatically snapshots all open tabs into a dated session while you sleep and resets your browser, so you wake up to an uncluttered fresh window every morning.",
	options_sleep_testConfirm:
		"This will archive current window tabs and open a fresh window. Proceed?",
	options_sleep_archiving: "Archiving...",
	options_sleep_testNow: "Test Sleep Routine Now",

	options_keyboard_desc:
		"Move through the timeline and act on sessions without the mouse. Rows take keyboard focus, so Tab, Enter and the browser's own shortcuts keep working whether vim keys are on or off. Add a key by recording it, remove one from its chip, and reset a row to get its defaults back.",

	options_backup_desc:
		"Export all your session history into standard JSON or import backups from Tabist or Tablerone.",
	options_copy_title: "Copy & Export",
	options_copy_desc:
		'Applies to "Copy as" on sessions and selected tabs. Saved sessions, backups and Karakeep always keep the original URLs.',
	options_copy_cleanUrls: "Clean URLs when copying",
	options_copy_cleanUrlsHint:
		"Removes tracking parameters (utm_*, fbclid, gclid, …) and unwraps redirect links",

	options_export_title: "Export Sessions Backup",
	options_export_desc:
		"Download a complete JSON snapshot containing all your sessions, tabs, and tags.",
	options_export_button: "Export All Sessions (JSON)",
	options_export_failed: "Export failed: $1",
	options_import_title: "Import Sessions Backup",
	options_import_desc:
		"Import backup JSON files from Tabist or your legacy Tablerone archives.",
	options_import_button: "Import JSON File",
	options_import_failed: "Import failed: $1",
	options_import_formatTablerone: "Tablerone backup",
	options_import_formatTabistSession: "Tabist session",
	options_import_formatTabistBackup: "Tabist backup",
	options_import_done_one: "Successfully imported $1 session from $2.",
	options_import_done_other: "Successfully imported $1 sessions from $2.",
	options_import_doneSettings_one:
		"Successfully imported $1 session and settings from $2.",
	options_import_doneSettings_other:
		"Successfully imported $1 sessions and settings from $2.",

	options_drive_title: "Google Drive Backup",
	options_drive_desc:
		"Uploads your backups once a day to a private app folder in your Google Drive (only Tabist can see it) and keeps the newest backups. You can browse, download, or restore them directly below.",
	options_drive_daily: "Back up daily",
	options_drive_dailyHint: "Skipped when nothing changed since the last backup",
	options_drive_includeSettings: "Include settings & configuration",
	options_drive_includeSettingsHint:
		"Back up your Tabist preferences (sleep schedule, theme, Karakeep config) alongside sessions",
	options_drive_keep: "Backups to keep:",
	options_drive_backingUp: "Backing up...",
	options_drive_backUpNow: "Back up now",
	options_drive_loading: "Loading...",
	options_drive_refresh: "Refresh backups",
	options_drive_browse: "Browse Drive backups",
	options_drive_reconnect: "Reconnect Google",
	options_drive_disconnect: "Disconnect",
	options_drive_empty: "No backups found in Google Drive.",
	options_drive_restoreSettings: "Also restore settings if included in backup",
	options_drive_restoreSettingsHint:
		"Older session-only backups always restore sessions without changing settings",
	options_drive_download: "Download",
	options_drive_restoring: "Restoring...",
	options_drive_loadFailed: "Failed to load backups from Google Drive.",
	options_drive_downloaded: "Downloaded $1.",
	options_drive_downloadFailed: "Failed to download $1.",
	options_drive_restoreConfirm:
		"Restore sessions from $1? Matching session IDs will be overwritten.",
	options_drive_restoreConfirmSettings:
		"Restore sessions (and settings if included) from $1? Matching session IDs will be overwritten.",
	options_drive_restored_one: "Restored $1 session from $2.",
	options_drive_restored_other: "Restored $1 sessions from $2.",
	options_drive_restoredSettings_one:
		"Restored $1 session and settings from $2.",
	options_drive_restoredSettings_other:
		"Restored $1 sessions and settings from $2.",
	options_drive_restoreFailed: "Failed to restore $1.",

	options_legacy_summary: "Developer",
	options_legacy_desc:
		"Write current sessions to the v0.2 storage format, so an older Tabist build loaded later shows them.",
	options_legacy_button: "Write v0.2 Backup",
	options_legacy_confirm:
		"Overwrite the v0.2 storage backup with your current sessions? Only needed before loading an older Tabist build.",
	options_legacy_done_one: "Wrote $1 session in the v0.2 format.",
	options_legacy_done_other: "Wrote $1 sessions in the v0.2 format.",

	options_karakeep_desc:
		"Optionally sync session tabs directly to your self-hosted Karakeep (Hoarder) instance via its REST API.",
	options_karakeep_enable: "Enable Karakeep Sync",
	options_karakeep_enableHint:
		"Allows one-click or automatic push of session tabs to your self-hosted instance",
	options_karakeep_autoSync: "Auto-sync sessions",
	options_karakeep_autoSyncHint:
		"When off, sessions only sync manually via Sync to Karakeep or Sync All Sessions Now",
	options_karakeep_autoSyncTipLabel: "When auto-sync triggers",
	options_karakeep_autoSyncTip:
		"Automatically pushes to Karakeep on Save Window, Sleep Window, and Nightly Sleep. Turn off for manual-only sync.",
	options_karakeep_url: "Karakeep Instance URL:",
	options_karakeep_key: "API Key / Token:",
	options_karakeep_keyPlaceholder: "Bearer token or API key",
	options_karakeep_list: "Root List (Icon & Name):",
	options_karakeep_iconTitle: "List emoji icon",
	options_karakeep_nestNamed: "Nest explicitly named sessions as sub-lists",
	options_karakeep_nestPinned: "Nest pinned sessions or tabs as sub-lists",
	options_karakeep_tag: "Additional Tag(s) (Optional):",
	options_karakeep_tagPlaceholder: "e.g. tabist, reading",
	options_karakeep_connecting: "Connecting...",
	options_karakeep_test: "Test Karakeep Connection & List",
	options_karakeep_syncing: "Syncing...",
	options_karakeep_syncAll: "Sync All Sessions Now",
	options_karakeep_noRuntime: "Extension runtime is unavailable.",
	/** $1 "3 tabs", $2 "2 sessions" */
	options_karakeep_synced: "Synced $1 across $2.",
	options_karakeep_syncedWarnings: "Synced $1 across $2 with warnings: $3",
	options_karakeep_syncFailed: "Karakeep sync failed.",

	options_appearance_desc:
		"Customize the look and feel of Tabist across Timeline, Side Panel, and Popup surfaces.",
	options_theme_system: "System Default",
	options_theme_systemDesc:
		"Automatically matches your OS dark/light mode preference",
	options_theme_light: "Light Mode",
	options_theme_lightDesc: "Clean white and high-contrast gray palette",
	options_theme_dark: "Dark Mode",
	options_theme_darkDesc: "Deep charcoal slate palette for reduced eye strain",

	/** $1 and $2 are API names shown as code */
	options_perf_desc:
		"Tabist uses native Chromium memory reclamation ($1) and native Tab Groups ($2) for extreme performance without URL hijacking.",
	options_perf_pinTitle: "General / Tabs & Window Management",
	options_perf_pinDesc:
		"Keep Tabist permanently accessible as a pinned index tab in your browser window.",
	options_perf_pinButton: "Pin Tabist as Index Tab",
	options_perf_pinned: "Tabist Timeline pinned as your permanent index tab!",
	options_perf_pinCallout:
		"Pinning Tabist gives you 1-click muscle-memory access to your full browsing scrollback, session organizer, and memory discarder.",
	options_perf_discardTitle: "Reclaim Tab Memory (Tab Discarding)",
	options_perf_discardDesc:
		"Free up 95% of background tab RAM instantly without closing tabs or tampering with URLs and history. When you click a discarded tab, Chromium cleanly restores it natively.",
	options_perf_reclaiming: "Reclaiming...",
	options_perf_discardNow: "Discard Inactive Tabs Now",
	options_perf_reclaimed_one: "Reclaimed memory from $1 inactive tab!",
	options_perf_reclaimed_other: "Reclaimed memory from $1 inactive tabs!",
	options_perf_groupsTitle: "Native Tab Groups Support",
	options_perf_groupsDesc:
		"Tabist automatically detects colored, titled tab groups when saving your window. When you restore a session, Chromium tab groups are reconstructed with their native colors, titles, and collapsed states.",

	options_shortcuts_desc:
		"Tabist integrates directly with Chromium native keyboard shortcuts and the address bar command line. Your browser manages the shortcuts: set or change them in its shortcut settings and they show here.",
	options_shortcuts_saveWindow: "Save Window",
	options_shortcuts_saveWindowDesc:
		"Snapshots all open tabs of current window into a session",
	options_shortcuts_sleepWindow: "Sleep Window",
	options_shortcuts_sleepWindowDesc:
		"Archives current window tabs and leaves a fresh clean tab",
	options_shortcuts_openTimeline: "Open Timeline",
	options_shortcuts_openTimelineDesc:
		"Opens or switches to the full visual Timeline index tab",
	options_shortcuts_toggleSidePanel: "Toggle Side Panel",
	options_shortcuts_toggleSidePanelDesc:
		"Opens the Tabist companion side panel docked beside your active tab",
	options_shortcuts_openSidePanel: "Open Side Panel",
	options_shortcuts_openSidePanelDesc:
		"Opens the side panel in the current window; never closes it",
	options_shortcuts_openPopup: "Open Popup",
	options_shortcuts_openPopupDesc: "Opens the Tabist toolbar popup",
	options_shortcuts_notSet: "Not set",
	options_shortcuts_setFor: "Set a shortcut for $1",
	options_shortcuts_set: "Set shortcut",
	options_shortcuts_omnibox: "Omnibox Address Bar Search",
	options_shortcuts_omniboxDesc:
		"Type in URL bar to instantly find and restore saved tabs",
	options_shortcuts_keySpace: "Space",
	options_shortcuts_keyQuery: "<query>",
	options_shortcuts_customize: "Customize Shortcuts in Chrome Settings",

	options_keymap_vim: "Vim keys",
	options_keymap_vimHint:
		"Single-key shortcuts on the timeline: j/k to move, o to open, dd to delete, and the leader sequences. Turn off if they get in the way of speech input or other tools.",
	options_keymap_leader: "Leader key",
	/** $1 the keys of an example sequence */
	options_keymap_leaderHint:
		"Starts the leader sequences below ($1 restores a session); a menu of the next keys shows if you pause. While a button or a text field has focus it keeps its usual meaning.",
	options_keymap_leaderSpace: "Space",
	options_keymap_leaderComma: "Comma ( , )",
	options_keymap_leaderBackslash: "Backslash ( \\ )",
	options_keymap_conflicts_one:
		"$1 key conflict: the rows marked below say which key wins.",
	options_keymap_conflicts_other:
		"$1 key conflicts: the rows marked below say which key wins.",
	/** $1 keys, $2 the other command */
	options_keymap_conflictSameWinner:
		"$1 is also bound to “$2”, which no longer gets it",
	options_keymap_conflictSameLoser: "$1 is taken by “$2”",
	/** $1 the shorter keys, $2 the longer keys, $3 the other command */
	options_keymap_conflictPrefixShadowed: "$1 never runs: it starts $2 (“$3”)",
	options_keymap_conflictPrefixShadowing: "$1 keeps $2 (“$3”) from running",
	options_keymap_invalid: "$1 can't be a shortcut: nothing was added to $2",
	options_keymap_duplicate: "$1 is already a key for $2",
	options_keymap_added: "Added $1 to $2",
	options_keymap_cancelled: "Recording cancelled",
	options_keymap_recording: "Recording: $1",
	options_keymap_remove: "Remove $1 from $2",
	options_keymap_builtIn: "Built in: always on",
	/** $1 the command, $2 what was typed so far */
	options_keymap_recordingLabel: "Recording a key for $1: $2, or Esc to cancel",
	options_keymap_recordingSoFar: "$1 so far",
	options_keymap_recordingPress: "press it",
	options_keymap_addFor: "Add a key for $1",
	options_keymap_pressKeys: "Press keys…",
	options_keymap_add: "Add",
	options_keymap_resetRow: "Reset $1 to its default keys",
	options_keymap_resetDefault: "Reset to default",
	options_keymap_browserGroup: "Anywhere in the browser",
	options_keymap_changeFor:
		"Change the shortcut for $1 in the browser's settings",
	options_keymap_changeInBrowser: "Change in browser",
	options_keymap_resetAll: "Reset all keys",
	options_keymap_sessionsAndTabs: "Sessions and tabs",
	options_keymap_color: "Color: $1",
	options_color_blue: "Blue",
	options_color_green: "Green",
	options_color_yellow: "Yellow",
	options_color_red: "Red",
	options_color_purple: "Purple",
	options_color_orange: "Orange",
	options_color_cyan: "Cyan",
	options_color_pink: "Pink",
	options_color_grey: "Grey",
};
