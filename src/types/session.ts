import type { Density, FontSize } from "../theme/defaults";
export type TabGroupColor =
	| "grey"
	| "blue"
	| "red"
	| "yellow"
	| "green"
	| "pink"
	| "purple"
	| "cyan"
	| "orange";

export const TAB_GROUP_COLORS: TabGroupColor[] = [
	"blue",
	"green",
	"yellow",
	"red",
	"purple",
	"orange",
	"cyan",
	"pink",
	"grey",
];

export interface TabGroupInfo {
	id: number;
	title?: string;
	color: TabGroupColor;
	collapsed?: boolean;
}

export interface TabItem {
	id: string;
	url: string;
	title: string;
	favIconUrl?: string;
	pinned?: boolean;
	groupId?: number;
	groupTitle?: string;
	groupColor?: TabGroupColor;
	note?: string;
	starred?: boolean;
}

export interface Session {
	id: string;
	title: string;
	createdAt: number;
	updatedAt: number;
	tabs: TabItem[];
	tags: string[];
	groups?: TabGroupInfo[];
	note?: string;
	archived?: boolean;
	isNightly?: boolean;
	pinned?: boolean;
	starred?: boolean;
	color?: TabGroupColor;
	isExplicitlyNamed?: boolean;
}

export interface SelectedTabRef {
	sessionId: string;
	tabId: string;
	url: string;
	title: string;
	activeWindowTabId?: number;
}

export interface Settings {
	scheduledSleepEnabled: boolean;
	scheduledSleepTime: string; // "HH:MM", e.g. "03:00"
	freshWindowOnSleep: boolean;
	freshWindowUrl: string; // "about:blank" | "chrome://newtab" | "timeline"
	includePinnedTabs: boolean;
	karakeepEnabled: boolean;
	karakeepAutoSync: boolean; // default true; false = manual-only sync
	karakeepApiUrl: string;
	karakeepApiKey: string;
	karakeepListName: string; // default "tabist"
	karakeepListIcon?: string; // default "📁"
	karakeepNestExplicitlyNamed: boolean; // default true
	karakeepNestPinned: boolean; // default true
	karakeepTag?: string; // optional extra tag
	theme?: "system" | "light" | "dark";
	/** Palette ids (src/theme/themes.ts) shown while light / dark; unset means the default */
	themeLight?: string;
	themeDark?: string;
	fontSize?: FontSize;
	density?: Density;
	backupEnabled: boolean; // daily Google Drive backup (docs/plans §16)
	backupGenerations: number; // newest N backups kept in Drive, default 3
	backupIncludeSettings: boolean; // include extension settings in Drive backups
	cleanUrlsOnCopy: boolean; // strip tracking params from "Copy as" output; stored URLs are never rewritten
}

export const DEFAULT_SETTINGS: Settings = {
	scheduledSleepEnabled: true,
	scheduledSleepTime: "03:00",
	freshWindowOnSleep: true,
	freshWindowUrl: "about:blank",
	includePinnedTabs: false,
	karakeepEnabled: false,
	karakeepAutoSync: true,
	karakeepApiUrl: "",
	karakeepApiKey: "",
	karakeepListName: "tabist",
	karakeepListIcon: "📁",
	karakeepNestExplicitlyNamed: true,
	karakeepNestPinned: true,
	karakeepTag: "",
	// themeLight, themeDark, fontSize and density stay unset until chosen,
	// so a saved settings object doesn't pin today's defaults (useTheme's
	// DEFAULT_APPEARANCE fills them in)
	theme: "system",
	backupEnabled: false,
	backupGenerations: 3,
	backupIncludeSettings: false,
	cleanUrlsOnCopy: false,
};

export type ExportFormat =
	| "markdown-list"
	| "markdown-table"
	| "text-list"
	| "text-table"
	| "html-list"
	| "html-table"
	| "csv"
	| "json";

export interface MessagePayload {
	action:
		| "save_window"
		| "sleep_window"
		| "restore_session"
		| "restore_tab"
		| "open_timeline"
		| "get_open_windows"
		| "sync_karakeep"
		| "sync_all_karakeep"
		| "test_alarm_sleep"
		| "backup_now"
		| "list_backups"
		| "download_backup"
		| "restore_backup"
		| "discard_tabs"
		| "open_side_panel"
		| "open_options"
		| "get_current_window";
	windowId?: number;
	sessionId?: string;
	url?: string;
	closeTabs?: boolean;
	title?: string;
	tags?: string[];
	newWindow?: boolean;
	fileId?: string;
	restoreSettings?: boolean;
}
