/** The Options page (src/options/). */
export const options = {
	options_pageTitle: "Tabist Settings",
	options_openTimelineTab: "Open timeline tab",
	options_saved: "Saved",

	options_section_sleep_label: "Nightly Sleep",
	options_section_karakeep_label: "Karakeep Sync",
	options_section_shortcuts_label: "Shortcuts & Omnibox",
	options_section_keyboard_label: "Keyboard Navigation",
	options_section_backup_label: "Backup & Portability",
	options_section_performance_label: "Performance & Tabs",
	options_section_appearance_label: "Appearance",

	options_sleep_desc:
		"At the set time each night, Tabist saves the tabs of every open window as a dated session and leaves you one new window.",
	options_sleep_testConfirm:
		"This will archive current window tabs and open a fresh window. Proceed?",
	options_sleep_archiving: "Archiving...",
	options_sleep_testNow: "Test sleep routine now",

	options_keyboard_desc:
		"Move through the timeline and act on sessions without the mouse. Rows take keyboard focus, so Tab, Enter and the browser's own shortcuts keep working whether vim keys are on or off. Add a key by recording it, remove one from its chip, and reset a row to get its defaults back.",

	options_backup_desc:
		"Export your sessions as JSON, or import backups from Tabist or Tablerone.",
	options_copy_title: "Copy & Export",
	options_copy_desc:
		'Applies to "Copy as" on sessions and selected tabs. Saved sessions, backups and Karakeep always keep the original URLs.',
	options_copy_cleanUrls: "Clean URLs when copying",
	options_copy_cleanUrlsHint:
		"Removes tracking parameters (utm_*, fbclid, gclid, …) and unwraps redirect links",

	options_export_title: "Export sessions backup",
	options_export_desc:
		"Downloads every session, with its tabs and tags, as one JSON file.",
	options_export_button: "Export all sessions (JSON)",
	options_export_failed: "Export failed: $1",
	options_import_title: "Import sessions backup",
	options_import_desc: "Imports a JSON backup made by Tabist or Tablerone.",
	options_import_button: "Import JSON file",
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

	options_drive_title: "Google Drive backup",
	options_drive_desc:
		"Uploads your backups once a day to a private app folder in your Google Drive (only Tabist can see it) and keeps the newest backups. You can browse, download, or restore them directly below.",
	options_drive_daily: "Back up daily",
	options_drive_dailyHint: "Skipped when nothing changed since the last backup",
	options_drive_includeSettings: "Include settings & configuration",
	options_drive_includeSettingsHint:
		"Back up your Tabist preferences (sleep schedule, theme, Karakeep config) alongside sessions. The backup, and any copy you download, then holds your Karakeep API key as plain text.",
	options_drive_keep: "Backups to keep",
	options_drive_backingUp: "Backing up...",
	options_drive_backUpNow: "Back up now",
	options_drive_loading: "Loading...",
	options_drive_refresh: "Refresh backups",
	options_drive_browse: "Browse Drive backups",
	options_drive_reconnect: "Reconnect Google",
	options_drive_disconnect: "Disconnect",
	options_drive_disconnectNotRevoked:
		"Disconnected here, but Google may still list Tabist as connected. To remove it, open your Google Account's third-party connections.",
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
	options_legacy_button: "Write v0.2 backup",
	options_legacy_confirm:
		"Overwrite the v0.2 storage backup with your current sessions? Only needed before loading an older Tabist build.",
	options_legacy_done_one: "Wrote $1 session in the v0.2 format.",
	options_legacy_done_other: "Wrote $1 sessions in the v0.2 format.",

	options_karakeep_desc:
		"Sends session tabs to your self-hosted Karakeep (formerly Hoarder) through its REST API.",
	options_karakeep_enable: "Enable Karakeep sync",
	options_karakeep_enableHint:
		"Lets you send session tabs to your instance, by hand or automatically",
	options_karakeep_autoSync: "Auto-sync sessions",
	options_karakeep_autoSyncHint:
		"When off, sessions only sync manually via Sync to Karakeep or Sync all sessions now",
	options_karakeep_autoSyncTipLabel: "When auto-sync triggers",
	options_karakeep_autoSyncTip:
		"Automatically pushes to Karakeep on Save window, Sleep window and nightly sleep. Turn off for manual-only sync.",
	options_karakeep_url: "Karakeep instance URL",
	options_karakeep_key: "API key or token",
	options_karakeep_keyPlaceholder: "Bearer token or API key",
	options_karakeep_list: "Root list (icon and name)",
	options_karakeep_iconTitle: "List emoji icon",
	options_karakeep_nestNamed: "Nest explicitly named sessions as sub-lists",
	options_karakeep_nestPinned: "Nest pinned sessions or tabs as sub-lists",
	options_karakeep_tag: "Additional tags (optional)",
	options_karakeep_tagPlaceholder: "e.g. tabist, reading",
	options_karakeep_connecting: "Connecting...",
	options_karakeep_test: "Test Karakeep connection and list",
	options_karakeep_syncing: "Syncing...",
	options_karakeep_syncAll: "Sync all sessions now",
	options_karakeep_noRuntime: "Extension runtime is unavailable.",
	options_karakeep_syncedTabs_one: "$1 tab",
	options_karakeep_syncedTabs_other: "$1 tabs",
	/** $1 "3 tabs", $2 "2 sessions" */
	options_karakeep_synced: "Synced $1 across $2.",
	options_karakeep_syncedWarnings: "Synced $1 across $2 with warnings: $3",
	options_karakeep_syncFailed: "Karakeep sync failed.",

	options_appearance_desc:
		"Colours, text size and spacing for the timeline, side panel, popup and this page.",
	options_theme_system: "Match system",
	options_theme_systemDesc: "Follows your OS light or dark setting",
	options_theme_light: "Light",
	options_theme_lightDesc: "Always light",
	options_theme_dark: "Dark",
	options_theme_darkDesc: "Always dark",
	options_appearance_credits:
		"Catppuccin colours: © 2021 Catppuccin, MIT License.",
	options_appearance_inUse: "In use",
	options_palette_asagaoLight: "Asagao Light",
	options_palette_asagaoDark: "Asagao Dark",
	options_palette_classicLight: "Classic Light",
	options_palette_classicDark: "Classic Dark",
	options_appearance_densityComfortable: "Comfortable",
	options_appearance_densityCompact: "Compact",
	options_appearance_density: "Density",
	options_appearance_textLarge: "Large",
	options_appearance_textMedium: "Medium",
	options_appearance_textSmall: "Small",
	options_appearance_textSize: "Text size",
	options_appearance_darkThemeHint: "Used while Tabist is dark",
	options_appearance_darkTheme: "Dark theme",
	options_appearance_lightThemeHint: "Used while Tabist is light",
	options_appearance_lightTheme: "Light theme",
	options_appearance_mode: "Mode",

	/** $1 and $2 are API names shown as code */
	options_perf_desc:
		"Tabist uses Chromium's own tab discarding ($1) and tab groups ($2), and never rewrites a tab's URL.",
	options_perf_pinTitle: "Pinned timeline tab",
	options_perf_pinDesc:
		"Keep the timeline open as a pinned tab in this window.",
	options_perf_pinButton: "Pin the timeline",
	options_perf_pinned: "Timeline pinned",
	options_perf_pinCallout:
		"A pinned tab stays at the left of the tab strip, so the timeline is always one click away.",
	options_perf_discardTitle: "Free tab memory",
	options_perf_discardDesc:
		"Frees the memory of background tabs without closing them or changing their URLs or history. Chromium reloads a discarded tab when you open it.",
	options_perf_reclaiming: "Reclaiming...",
	options_perf_discardNow: "Discard inactive tabs now",
	options_perf_reclaimed_one: "Freed the memory of $1 inactive tab",
	options_perf_reclaimed_other: "Freed the memory of $1 inactive tabs",
	options_perf_groupsTitle: "Tab groups",
	options_perf_groupsDesc:
		"Saving a window keeps its tab groups' names, colours and collapsed state; restoring the session recreates them.",

	options_shortcuts_desc:
		"The browser manages these shortcuts: set or change them in its shortcut settings and they show here.",
	options_shortcuts_saveWindow: "Save window",
	options_shortcuts_saveWindowDesc:
		"Snapshots all open tabs of current window into a session",
	options_shortcuts_sleepWindow: "Sleep window",
	options_shortcuts_sleepWindowDesc:
		"Archives current window tabs and leaves a fresh clean tab",
	options_shortcuts_openTimeline: "Open timeline",
	options_shortcuts_openTimelineDesc:
		"Opens the timeline tab, or switches to it",
	options_shortcuts_toggleSidePanel: "Toggle side panel",
	options_shortcuts_toggleSidePanelDesc:
		"Opens or closes the side panel beside the current tab",
	options_shortcuts_openSidePanel: "Open side panel",
	options_shortcuts_openSidePanelDesc:
		"Opens the side panel in the current window; never closes it",
	options_shortcuts_openPopup: "Open popup",
	options_shortcuts_openPopupDesc: "Opens the Tabist toolbar popup",
	options_shortcuts_notSet: "Not set",
	options_shortcuts_setFor: "Set a shortcut for $1",
	options_shortcuts_set: "Set shortcut",
	options_shortcuts_omnibox: "Address bar search",
	options_shortcuts_omniboxDesc:
		"Type in the address bar to find and reopen saved tabs",
	options_shortcuts_keySpace: "Space",
	options_shortcuts_keyQuery: "<query>",
	options_shortcuts_customize: "Customize shortcuts in Chrome settings",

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
