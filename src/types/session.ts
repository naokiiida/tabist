export interface TabItem {
	id: string;
	url: string;
	title: string;
	favIconUrl?: string;
	pinned?: boolean;
}

export interface Session {
	id: string;
	title: string;
	createdAt: number;
	updatedAt: number;
	tabs: TabItem[];
	tags: string[];
	note?: string;
	archived?: boolean;
	isNightly?: boolean;
	pinned?: boolean;
	isExplicitlyNamed?: boolean;
}

export interface Settings {
	scheduledSleepEnabled: boolean;
	scheduledSleepTime: string; // "HH:MM", e.g. "03:00"
	freshWindowOnSleep: boolean;
	freshWindowUrl: string; // "about:blank" | "chrome://newtab" | "timeline"
	includePinnedTabs: boolean;
	karakeepEnabled: boolean;
	karakeepApiUrl: string;
	karakeepApiKey: string;
	karakeepListName: string; // default "tabist"
	karakeepListIcon?: string; // default "📁"
	karakeepNestExplicitlyNamed: boolean; // default true
	karakeepNestPinned: boolean; // default true
	karakeepTag?: string; // optional extra tag
}

export const DEFAULT_SETTINGS: Settings = {
	scheduledSleepEnabled: true,
	scheduledSleepTime: "03:00",
	freshWindowOnSleep: true,
	freshWindowUrl: "about:blank",
	includePinnedTabs: false,
	karakeepEnabled: false,
	karakeepApiUrl: "",
	karakeepApiKey: "",
	karakeepListName: "tabist",
	karakeepListIcon: "📁",
	karakeepNestExplicitlyNamed: true,
	karakeepNestPinned: true,
	karakeepTag: "",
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
		| "test_alarm_sleep";
	windowId?: number;
	sessionId?: string;
	url?: string;
	closeTabs?: boolean;
	title?: string;
	tags?: string[];
	newWindow?: boolean;
}
