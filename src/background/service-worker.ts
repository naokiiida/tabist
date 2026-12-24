import {
	downloadBackupNow,
	listBackupsNow,
	restoreBackupNow,
	runBackupNow,
} from "../backup";
import { BACKUP_ALARM, BackupError } from "../backup/types";
import { t } from "../i18n";
import {
	ensureMigrated,
	getSession,
	getSessions,
	getSettings,
	repairIndex,
	saveSession,
} from "../storage/db";
import { INDEX_KEY, isSessionKey, SETTINGS_KEY } from "../storage/keys";
import { BADGE_COLORS } from "../theme/badge";
import type {
	MessagePayload,
	Session,
	Settings,
	TabGroupColor,
	TabGroupInfo,
	TabItem,
} from "../types/session";
import { storableFavIconUrl } from "../utils/favicon";
import {
	syncAllSessionsToKarakeep,
	syncSessionToKarakeep,
} from "../utils/karakeep";
import { deriveSessionTitle } from "../utils/naming";
import { OPENED_TABS_KEY } from "../utils/opened";
import {
	getMatcher,
	type RankedMatch,
	rankMatches,
	searchKey,
} from "../utils/search";
import { findSameDayCopy } from "../utils/sessionRepeats";
import { createCommandGate } from "./commandGate";

const DAILY_SLEEP_ALARM = "tabist_daily_sleep_alarm";

/**
 * Migrates session storage to schema v2 if needed, then puts orphan
 * session keys back into the index (docs/plans/2026-11-19-per-session-
 * storage.md §5.3, §6.1). On an update the v1 backup is fingerprinted in
 * full, to merge back edits made by a v0.2.x build after a rollback.
 */
async function prepareStorage(thorough: boolean): Promise<void> {
	try {
		await ensureMigrated({ thorough });
		const { restored, pruned } = await repairIndex();
		if (restored.length || pruned.length) {
			console.warn(
				`[Tabist] Repaired the session index: restored ${restored.length}, pruned ${pruned.length}`,
			);
		}
	} catch (err) {
		console.error("[Tabist] Failed to prepare session storage:", err);
	}
}

// Setup alarms, context menus, and badge on installation or startup
chrome.runtime.onInstalled.addListener(async (details) => {
	await prepareStorage(details.reason === "update");
	await configureDailySleepAlarm();
	await configureBackupAlarm();
	setupContextMenus();
	await updateActionBadge();
});

chrome.runtime.onStartup.addListener(async () => {
	await prepareStorage(false);
	await configureDailySleepAlarm();
	await configureBackupAlarm();
	setupContextMenus();
	await updateActionBadge();
});

// Configure the daily sleep alarm based on user settings
export async function configureDailySleepAlarm(): Promise<void> {
	await chrome.alarms.clear(DAILY_SLEEP_ALARM);
	const settings = await getSettings();

	if (!settings.scheduledSleepEnabled || !settings.scheduledSleepTime) {
		return;
	}

	const [targetHour, targetMinute] = settings.scheduledSleepTime
		.split(":")
		.map((n) => Number.parseInt(n, 10));

	const now = new Date();
	const nextScheduled = new Date();
	nextScheduled.setHours(targetHour, targetMinute, 0, 0);

	// If the time already passed today, schedule for tomorrow
	if (nextScheduled.getTime() <= now.getTime()) {
		nextScheduled.setDate(nextScheduled.getDate() + 1);
	}

	const delayInMinutes = Math.max(
		1,
		(nextScheduled.getTime() - now.getTime()) / (1000 * 60),
	);

	chrome.alarms.create(DAILY_SLEEP_ALARM, {
		delayInMinutes,
		periodInMinutes: 24 * 60, // repeat daily
	});
	console.log(
		`[Tabist] Scheduled daily sleep set for: ${nextScheduled.toISOString()}`,
	);
}

/**
 * Keeps one daily backup alarm while backups are enabled. An existing alarm
 * is left alone, so restarting the browser or saving unrelated settings
 * never pushes the next run back.
 */
export async function configureBackupAlarm(): Promise<void> {
	const { backupEnabled } = await getSettings();
	if (!backupEnabled) {
		await chrome.alarms.clear(BACKUP_ALARM);
		return;
	}
	if (await chrome.alarms.get(BACKUP_ALARM)) return;
	chrome.alarms.create(BACKUP_ALARM, {
		delayInMinutes: 5,
		periodInMinutes: 24 * 60,
	});
}

// Options writes the settings straight to storage; follow them from here
chrome.storage.onChanged.addListener((changes, area) => {
	const change = area === "local" ? changes[SETTINGS_KEY] : undefined;
	if (!change) return;
	configureBackupAlarm().catch((err) => {
		console.warn("[Tabist] Failed to configure the backup alarm:", err);
	});
	// Rescheduling restarts the alarm, so only when its own settings change
	const before = change.oldValue as Partial<Settings> | undefined;
	const after = change.newValue as Partial<Settings> | undefined;
	if (
		before?.scheduledSleepEnabled !== after?.scheduledSleepEnabled ||
		before?.scheduledSleepTime !== after?.scheduledSleepTime
	) {
		configureDailySleepAlarm().catch((err) => {
			console.warn("[Tabist] Failed to configure the sleep alarm:", err);
		});
	}
});

// Alarm listener
chrome.alarms.onAlarm.addListener(async (alarm) => {
	if (alarm.name === DAILY_SLEEP_ALARM) {
		console.log("[Tabist] Daily sleep alarm triggered");
		await performSleepAll(true);
	} else if (alarm.name === BACKUP_ALARM) {
		console.log("[Tabist] Backup alarm triggered");
		// Silent: a failure is recorded for Options and the toast to show
		await runBackupNow(false).catch((err) => {
			console.error("[Tabist] Scheduled backup failed:", err);
		});
	}
});

// Context Menus Setup
export function setupContextMenus(): void {
	if (!chrome.contextMenus) return;
	chrome.contextMenus.removeAll().then(() => {
		chrome.contextMenus.create({
			id: "tabist_save_window",
			title: t("background_menuSaveWindow"),
			contexts: ["action", "page"],
		});
		chrome.contextMenus.create({
			id: "tabist_sleep_window",
			title: t("background_menuSleepWindow"),
			contexts: ["action", "page"],
		});
		chrome.contextMenus.create({
			id: "tabist_discard_tabs",
			title: t("background_menuDiscardTabs"),
			contexts: ["action", "page"],
		});
		chrome.contextMenus.create({
			id: "tabist_open_sidepanel",
			title: t("background_menuOpenSidePanel"),
			contexts: ["action", "page"],
		});
		chrome.contextMenus.create({
			id: "tabist_open_timeline",
			title: t("background_menuOpenTimeline"),
			contexts: ["action", "page"],
		});
	});
}

chrome.contextMenus?.onClicked.addListener((info, tab) => {
	if (info.menuItemId === "tabist_open_sidepanel") {
		openSidePanel(
			tab?.windowId ?? (tab?.id ? { tabId: tab.id } : undefined),
		).catch((err) => {
			console.warn(
				"[Tabist] Failed to open side panel from context menu:",
				err,
			);
		});
		return;
	}
	if (info.menuItemId === "tabist_save_window") {
		chrome.windows.getLastFocused({ populate: true }).then((focused) => {
			if (focused?.id) saveWindowSession(focused.id, false);
		});
	} else if (info.menuItemId === "tabist_sleep_window") {
		chrome.windows.getLastFocused({ populate: true }).then((focused) => {
			if (focused?.id) sleepWindowSession(focused.id);
		});
	} else if (info.menuItemId === "tabist_discard_tabs") {
		discardInactiveTabs(tab?.windowId);
	} else if (info.menuItemId === "tabist_open_timeline") {
		openTimelineTab();
	}
});

// Action Badge Tracking & Dynamic Tab Count
let badgeFlashTimeout: ReturnType<typeof setTimeout> | null = null;

export async function updateActionBadge(): Promise<void> {
	if (!chrome.action) return;
	try {
		const focused = await chrome.windows.getLastFocused({ populate: true });
		if (!focused?.tabs) {
			await chrome.action.setBadgeText({ text: "" });
			return;
		}
		const validTabs = focused.tabs.filter(
			(t) => t.url && !t.url.includes(chrome.runtime.id),
		);
		await chrome.action.setBadgeText({ text: String(validTabs.length) });
		await chrome.action.setBadgeBackgroundColor({ color: BADGE_COLORS.count });
	} catch {
		// Ignore if window focus query unavailable
	}
}

export function flashActionBadge(
	text: string,
	color: string = BADGE_COLORS.success,
	durationMs = 2000,
): void {
	if (!chrome.action) return;
	if (badgeFlashTimeout) {
		clearTimeout(badgeFlashTimeout);
		badgeFlashTimeout = null;
	}
	chrome.action.setBadgeText({ text }).catch(() => {});
	chrome.action.setBadgeBackgroundColor({ color }).catch(() => {});
	badgeFlashTimeout = setTimeout(() => {
		updateActionBadge().catch(() => {});
	}, durationMs);
}

// Watch tab lifecycle to update badge count
chrome.tabs.onCreated.addListener(() => {
	updateActionBadge().catch(() => {});
});
chrome.tabs.onRemoved.addListener(() => {
	updateActionBadge().catch(() => {});
});
chrome.tabs.onAttached.addListener(() => {
	updateActionBadge().catch(() => {});
});
chrome.tabs.onDetached.addListener(() => {
	updateActionBadge().catch(() => {});
});
// Track active window synchronously so user-gesture actions (e.g. opening side panel)
// never need to await an asynchronous window lookup, avoiding gesture expiration.
let lastFocusedWindowId: number | null = null;

if (chrome.windows) {
	chrome.windows.getLastFocused({ populate: false }).then((win) => {
		if (win?.id && win.id !== chrome.windows.WINDOW_ID_NONE) {
			lastFocusedWindowId = win.id;
		}
	});
	chrome.windows.onFocusChanged.addListener((windowId) => {
		if (windowId !== chrome.windows.WINDOW_ID_NONE) {
			lastFocusedWindowId = windowId;
		}
		updateActionBadge().catch(() => {});
	});
}

chrome.tabs.onActivated?.addListener((activeInfo) => {
	if (
		activeInfo.windowId &&
		activeInfo.windowId !== chrome.windows?.WINDOW_ID_NONE
	) {
		lastFocusedWindowId = activeInfo.windowId;
	}
	updateActionBadge().catch(() => {});
});

// Omnibox XML escaper
function escapeXml(unsafe: string): string {
	return unsafe
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;")
		.replace(/'/g, "&apos;");
}

// Omnibox search ("t" + space): the timeline's search (utils/search), ranked
// with frecency, typo-tolerant matches last.

const OMNIBOX_SUGGESTIONS = 6;

/*
 * A disposable cache, not state (AGENTS.md §3.1): the sessions the omnibox
 * last read, kept only so that each keystroke ranks without a storage read
 * (ranking also memoises its per-URL counts on this array). It is dropped
 * whenever a session or the index changes and rebuilt from storage on the
 * next keystroke; a restarted worker simply starts without it.
 */
let omniboxCache: Promise<Session[]> | null = null;

chrome.storage.onChanged.addListener((changes, area) => {
	if (area !== "local") return;
	if (Object.keys(changes).some((k) => k === INDEX_KEY || isSessionKey(k))) {
		omniboxCache = null;
	}
});

function omniboxSessions(): Promise<Session[]> {
	if (!omniboxCache) {
		const read = getSessions();
		omniboxCache = read;
		read.catch(() => {
			if (omniboxCache === read) omniboxCache = null;
		});
	}
	return omniboxCache;
}

/** `searchKey`s of every open tab, for `in:open` */
async function openTabKeys(): Promise<Set<string>> {
	const tabs = await chrome.tabs.query({});
	return new Set(tabs.flatMap((t) => (t.url ? [searchKey(t.url)] : [])));
}

/** The ranked saved pages for what was typed after the keyword */
async function omniboxMatches(
	text: string,
	limit: number,
): Promise<RankedMatch[]> {
	if (!text.trim()) return [];
	const sessions = await omniboxSessions();
	const openKeys = getMatcher(text).query.inOpen
		? await openTabKeys()
		: undefined;
	return rankMatches(sessions, text, { limit, fuzzy: true, openKeys });
}

/** Omnibox suggestions for `text`: the marked title, its session, the URL */
export async function omniboxSuggestions(
	text: string,
): Promise<chrome.omnibox.SuggestResult[]> {
	const matches = await omniboxMatches(text, OMNIBOX_SUGGESTIONS);
	return matches.map((m) => {
		const title = m.titleParts
			.map((p) =>
				p.match ? `<match>${escapeXml(p.text)}</match>` : escapeXml(p.text),
			)
			.join("");
		return {
			content: m.url,
			description: `${title} <dim>· ${escapeXml(m.sessionTitle)}</dim> <url>${escapeXml(m.url)}</url>`,
		};
	});
}

// For the tests and DevTools: `await tabistOmniboxSuggestions("rust")`
(
	globalThis as { tabistOmniboxSuggestions?: typeof omniboxSuggestions }
).tabistOmniboxSuggestions = omniboxSuggestions;

if (chrome.omnibox?.onInputChanged) {
	chrome.omnibox.setDefaultSuggestion?.({
		description: t("background_omniboxDefault"),
	});
	chrome.omnibox.onInputChanged.addListener((text, suggest) => {
		omniboxSuggestions(text)
			.then(suggest)
			.catch((err) => {
				console.error("[Tabist] Omnibox could not read sessions:", err);
			});
	});
}

// Schemes a suggestion (a saved tab's URL) can have; anything else typed is
// a query, even `site:github.com`, which also parses as a URL
const OPENABLE_URL = /^(?:https?|file|ftp|chrome|chrome-extension|about):/i;

/**
 * A suggestion opens its URL. Typed text opens its best match, or the
 * timeline searching for it when nothing matches.
 */
async function omniboxTarget(text: string): Promise<string> {
	const typed = text.trim();
	if (OPENABLE_URL.test(typed) && URL.canParse(typed)) return typed;
	const [best] = await omniboxMatches(typed, 1).catch(() => []);
	if (best) return best.url;
	const timeline = chrome.runtime.getURL("src/timeline/index.html");
	return `${timeline}?q=${encodeURIComponent(typed)}`;
}

if (chrome.omnibox?.onInputEntered) {
	chrome.omnibox.onInputEntered.addListener(async (text, disposition) => {
		if (!text.trim()) return;
		const url = await omniboxTarget(text);
		if (disposition === "currentTab") {
			await chrome.tabs.update({ url });
		} else {
			await chrome.tabs.create({
				url,
				active: disposition === "newForegroundTab",
			});
		}
	});
}

// Native Tab Memory Discard
export async function discardInactiveTabs(windowId?: number): Promise<number> {
	if (!chrome.tabs?.discard) return 0;
	try {
		const query: chrome.tabs.QueryInfo = windowId ? { windowId } : {};
		const tabs = await chrome.tabs.query(query);
		let discardedCount = 0;
		for (const tab of tabs) {
			if (!tab.active && !tab.discarded && typeof tab.id === "number") {
				if (tab.audible) continue;
				// Only discard web pages (avoid data:, chrome:, extension: schemes)
				if (
					!tab.url ||
					(!tab.url.startsWith("http://") && !tab.url.startsWith("https://"))
				) {
					continue;
				}
				await chrome.tabs.discard(tab.id);
				discardedCount++;
			}
		}
		flashActionBadge(`${discardedCount}⚡`, BADGE_COLORS.success, 2000);
		return discardedCount;
	} catch (e) {
		console.warn("[Tabist] Discard tabs error:", e);
		return 0;
	}
}

// Side Panel Opener
export function openSidePanel(
	target?: number | { windowId?: number; tabId?: number },
): Promise<void> {
	if (!chrome.sidePanel?.open) return Promise.resolve();

	if (typeof target === "number") {
		return chrome.sidePanel.open({ windowId: target });
	}
	if (target?.windowId) {
		return chrome.sidePanel.open({ windowId: target.windowId });
	}
	if (target?.tabId) {
		return chrome.sidePanel.open({ tabId: target.tabId });
	}
	if (typeof lastFocusedWindowId === "number") {
		return chrome.sidePanel.open({ windowId: lastFocusedWindowId });
	}

	return chrome.windows.getLastFocused().then((focused) => {
		if (focused?.id) {
			return chrome.sidePanel.open({ windowId: focused.id });
		}
	});
}

// Keyboard commands listener
// Save and sleep archive the window, so a held shortcut must not repeat them
const passCommand = createCommandGate();

chrome.commands.onCommand.addListener((command, tab) => {
	if (
		(command === "save_window" || command === "sleep_window") &&
		!passCommand(command)
	) {
		return;
	}
	if (command === "save_window") {
		chrome.windows.getLastFocused({ populate: true }).then((focused) => {
			if (focused?.id) {
				saveWindowSession(focused.id, false);
			}
		});
	} else if (command === "sleep_window") {
		chrome.windows.getLastFocused({ populate: true }).then((focused) => {
			if (focused?.id) {
				sleepWindowSession(focused.id);
			}
		});
	} else if (command === "open_timeline") {
		openTimelineTab();
	} else if (command === "toggle_side_panel") {
		openSidePanel(
			tab?.windowId ?? (tab?.id ? { tabId: tab.id } : undefined),
		).catch((err) => {
			console.warn("[Tabist] Failed to open side panel via command:", err);
		});
	}
});

function backupErrorResponse(err: unknown) {
	if (err instanceof BackupError) {
		return { success: false, error: err.message, errorKind: err.kind };
	}
	return {
		success: false,
		error: err instanceof Error ? err.message : String(err),
	};
}

// IPC Message Router
chrome.runtime.onMessage.addListener(
	(message: MessagePayload, _sender, sendResponse: (res?: unknown) => void) => {
		if (!message || typeof message.action !== "string") {
			return false;
		}

		if (message.action === "save_window") {
			saveWindowSession(
				message.windowId,
				message.closeTabs ?? false,
				message.title,
				message.tags,
			)
				.then((saved) =>
					sendResponse({
						success: !!saved,
						session: saved?.session ?? null,
						repeated: saved?.repeated ?? false,
					}),
				)
				.catch((err) => sendResponse({ success: false, error: String(err) }));
			return true;
		}

		if (message.action === "sleep_window") {
			sleepWindowSession(message.windowId)
				.then((saved) =>
					sendResponse({
						success: !!saved,
						session: saved?.session ?? null,
						repeated: saved?.repeated ?? false,
					}),
				)
				.catch((err) => sendResponse({ success: false, error: String(err) }));
			return true;
		}

		if (message.action === "test_alarm_sleep") {
			(async () => {
				const sessions = await performSleepAll(true);
				sendResponse({ success: true, count: sessions.length });
			})();
			return true;
		}

		if (message.action === "backup_now") {
			runBackupNow(false)
				.then((state) => sendResponse({ success: state.ok, state }))
				.catch((err) => sendResponse({ success: false, error: String(err) }));
			return true;
		}

		if (message.action === "list_backups") {
			listBackupsNow(false)
				.then((files) => sendResponse({ success: true, files }))
				.catch((err) => sendResponse(backupErrorResponse(err)));
			return true;
		}

		if (message.action === "download_backup") {
			if (!message.fileId) {
				sendResponse({ success: false, error: "Missing fileId" });
				return false;
			}
			downloadBackupNow(message.fileId, false)
				.then((json) => sendResponse({ success: true, json }))
				.catch((err) => sendResponse(backupErrorResponse(err)));
			return true;
		}

		if (message.action === "restore_backup") {
			if (!message.fileId) {
				sendResponse({ success: false, error: "Missing fileId" });
				return false;
			}
			restoreBackupNow(message.fileId, {
				interactive: false,
				restoreSettings: message.restoreSettings,
			})
				.then(async (result) => {
					if (result.settingsRestored) {
						await configureDailySleepAlarm();
					}
					sendResponse({ success: true, ...result });
				})
				.catch((err) => sendResponse(backupErrorResponse(err)));
			return true;
		}

		if (message.action === "discard_tabs") {
			(async () => {
				const count = await discardInactiveTabs(message.windowId);
				sendResponse({ success: true, count });
			})();
			return true;
		}

		if (message.action === "open_side_panel") {
			openSidePanel(message.windowId)
				.then(() => sendResponse({ success: true }))
				.catch((err) => {
					console.warn("[Tabist] IPC sidePanel.open error:", err);
					sendResponse({ success: false, error: String(err) });
				});
			return true;
		}

		if (message.action === "open_options") {
			(async () => {
				if (chrome.runtime.openOptionsPage) {
					await chrome.runtime.openOptionsPage();
					sendResponse({ success: true });
				} else {
					await chrome.tabs.create({
						url: chrome.runtime.getURL("src/options/index.html"),
					});
					sendResponse({ success: true });
				}
			})();
			return true;
		}

		if (message.action === "get_current_window") {
			(async () => {
				const win = message.windowId
					? await chrome.windows.get(message.windowId, { populate: true })
					: await chrome.windows.getLastFocused({ populate: true });
				sendResponse({ window: win });
			})();
			return true;
		}

		if (message.action === "sync_karakeep") {
			(async () => {
				if (!message.sessionId) {
					sendResponse({ success: false, error: "Missing sessionId" });
					return;
				}
				const session = await getSession(message.sessionId);
				if (!session) {
					sendResponse({ success: false, error: "Session not found" });
					return;
				}
				const settings = await getSettings();
				const result = await syncSessionToKarakeep(session, settings);
				sendResponse(result);
			})().catch((err) => sendResponse({ success: false, error: String(err) }));
			return true;
		}

		if (message.action === "sync_all_karakeep") {
			(async () => {
				const settings = await getSettings();
				const sessions = await getSessions();
				const result = await syncAllSessionsToKarakeep(sessions, settings);
				sendResponse(result);
			})().catch((err) => sendResponse({ success: false, error: String(err) }));
			return true;
		}

		if (message.action === "restore_session") {
			(async () => {
				if (!message.sessionId) {
					sendResponse({ success: false, error: "Missing sessionId" });
					return;
				}
				const ok = await restoreSessionTabs(
					message.sessionId,
					message.newWindow ?? true,
				);
				sendResponse({ success: ok });
			})().catch((err) => sendResponse({ success: false, error: String(err) }));
			return true;
		}

		if (message.action === "restore_tab") {
			(async () => {
				if (!message.url) {
					sendResponse({ success: false, error: "Missing url" });
					return;
				}
				await chrome.tabs.create({ url: message.url, active: true });
				sendResponse({ success: true });
			})();
			return true;
		}

		if (message.action === "open_timeline") {
			(async () => {
				await openTimelineTab();
				sendResponse({ success: true });
			})();
			return true;
		}

		return false;
	},
);

/** What saving a window did */
export interface SaveOutcome {
	/** The new session, or the one of today it would have repeated */
	session: Session;
	/** Nothing was stored: `session` already holds these links today */
	repeated: boolean;
}

/**
 * Saves the tabs of a window as a session (with Tab Groups support). When
 * a session saved today already holds the same links and tags, none is
 * stored (`repeated`): the tabs are still closed if asked.
 */
export async function saveWindowSession(
	windowId?: number,
	closeTabs = false,
	customTitle?: string,
	customTags: string[] = [],
): Promise<SaveOutcome | null> {
	const win = windowId
		? await chrome.windows.get(windowId, { populate: true })
		: await chrome.windows.getLastFocused({ populate: true });

	if (!win?.tabs || win.tabs.length === 0) {
		return null;
	}

	const settings = await getSettings();
	const validTabs = win.tabs.filter((t) => {
		if (!t.url) return false;
		if (t.pinned && !settings.includePinnedTabs) return false;
		// Ignore internal Tabist timeline, options, or popup tabs
		if (t.url.includes(chrome.runtime.id)) return false;
		return true;
	});

	if (validTabs.length === 0) return null;

	// Query tab groups if supported
	let rawGroups: chrome.tabGroups.TabGroup[] = [];
	if (chrome.tabGroups?.query && typeof win.id === "number") {
		try {
			rawGroups = await chrome.tabGroups.query({ windowId: win.id });
		} catch (err) {
			console.warn("[Tabist] Tab groups query failed:", err);
		}
	}
	const groupMap = new Map<number, chrome.tabGroups.TabGroup>(
		rawGroups.map((g) => [g.id, g]),
	);

	const tabItems: TabItem[] = validTabs.map((t) => {
		const tabGroup =
			t.groupId !== undefined && t.groupId > 0
				? groupMap.get(t.groupId)
				: undefined;
		return {
			id: `tab-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
			url: t.url || "",
			title: t.title || t.url || untitled(),
			favIconUrl: storableFavIconUrl(t.favIconUrl),
			pinned: t.pinned,
			groupId: tabGroup ? tabGroup.id : undefined,
			groupTitle: tabGroup?.title,
			groupColor: tabGroup?.color as TabGroupColor | undefined,
		};
	});

	const usedGroupIds = new Set(
		tabItems
			.map((t) => t.groupId)
			.filter((id): id is number => typeof id === "number"),
	);
	const sessionGroups: TabGroupInfo[] = rawGroups
		.filter((g) => usedGroupIds.has(g.id))
		.map((g) => ({
			id: g.id,
			title: g.title,
			color: g.color as TabGroupColor,
			collapsed: g.collapsed,
		}));

	const createdAt = Date.now();
	const copy = findSameDayCopy(
		await getSessions(),
		{ tabs: tabItems, tags: customTags },
		createdAt,
	);
	if (copy) {
		flashActionBadge("=", BADGE_COLORS.success, 1500);
		await closeWindowTabs(validTabs, closeTabs);
		return { session: copy, repeated: true };
	}

	// New sessions get a derived name; titles already stored are never renamed
	const sessionTitle =
		customTitle ||
		deriveSessionTitle(tabItems, createdAt, { groups: sessionGroups });

	const session: Session = {
		id: `session-${createdAt}-${Math.random().toString(36).slice(2, 7)}`,
		title: sessionTitle,
		createdAt,
		updatedAt: createdAt,
		tabs: tabItems,
		tags: customTags,
		groups: sessionGroups.length > 0 ? sessionGroups : undefined,
		isExplicitlyNamed: Boolean(customTitle),
	};

	await saveSession(session);
	flashActionBadge("✓", BADGE_COLORS.success, 1500);

	if (settings.karakeepEnabled && settings.karakeepAutoSync !== false) {
		syncSessionToKarakeep(session, settings).catch((err) =>
			console.warn("[Tabist] Karakeep sync failed:", err),
		);
	}

	await closeWindowTabs(validTabs, closeTabs);
	return { session, repeated: false };
}

async function closeWindowTabs(
	tabs: chrome.tabs.Tab[],
	close: boolean,
): Promise<void> {
	if (!close) return;
	const tabIds = tabs
		.map((t) => t.id)
		.filter((id): id is number => typeof id === "number");
	if (tabIds.length > 0) {
		await chrome.tabs.remove(tabIds);
	}
}

// The title of a tab without one (callbacks below name their tab `t`)
const untitled = () => t("common_untitled");

// Sleep window: save tabs, close them, leave fresh window/tab
export async function sleepWindowSession(
	windowId?: number,
): Promise<SaveOutcome | null> {
	const win = windowId
		? await chrome.windows.get(windowId, { populate: true })
		: await chrome.windows.getLastFocused({ populate: true });

	if (!win?.id) return null;

	const settings = await getSettings();
	const dateFormatted = new Date().toISOString().split("T")[0];

	const saved = await saveWindowSession(
		win.id,
		false,
		t("background_sleepArchiveTitle", dateFormatted),
		["sleep", "archive"],
	);

	// A repeat still sleeps: today's archive already holds these tabs
	if (!saved) return null;

	// Determine destination fresh URL
	let freshUrl = settings.freshWindowUrl;
	if (freshUrl === "timeline") {
		freshUrl = chrome.runtime.getURL("src/timeline/index.html");
	} else if (!freshUrl || freshUrl === "about:blank") {
		freshUrl = "about:blank";
	}

	// Create a clean new tab before closing existing tabs
	await chrome.tabs.create({ windowId: win.id, url: freshUrl, active: true });

	// Close old tabs
	const tabIdsToClose = (win.tabs || [])
		.filter((t) => {
			if (!t.url) return false;
			if (t.pinned && !settings.includePinnedTabs) return false;
			return true;
		})
		.map((t) => t.id)
		.filter((id): id is number => typeof id === "number");

	if (tabIdsToClose.length > 0) {
		await chrome.tabs.remove(tabIdsToClose);
	}

	flashActionBadge("🌙", BADGE_COLORS.sleep, 2000);
	return saved;
}

// Perform scheduled sleep on all open normal windows
export async function performSleepAll(isNightly = false): Promise<Session[]> {
	const settings = await getSettings();
	const windows = await chrome.windows.getAll({
		populate: true,
		windowTypes: ["normal"],
	});
	const savedSessions: Session[] = [];
	// Today's sessions, to skip a window whose snapshot one already holds
	const stored = await getSessions();

	const dateFormatted = new Date().toISOString().split("T")[0];

	for (let i = 0; i < windows.length; i++) {
		const win = windows[i];
		if (!win.id || !win.tabs || win.tabs.length === 0) continue;

		const validTabs = win.tabs.filter((t) => {
			if (!t.url) return false;
			if (t.pinned && !settings.includePinnedTabs) return false;
			if (t.url.includes(chrome.runtime.id)) return false;
			return true;
		});

		if (validTabs.length === 0) continue;

		let rawGroups: chrome.tabGroups.TabGroup[] = [];
		if (chrome.tabGroups?.query && typeof win.id === "number") {
			try {
				rawGroups = await chrome.tabGroups.query({ windowId: win.id });
			} catch (err) {
				console.warn("[Tabist] Tab groups query failed:", err);
			}
		}
		const groupMap = new Map<number, chrome.tabGroups.TabGroup>(
			rawGroups.map((g) => [g.id, g]),
		);

		const title = isNightly
			? t("background_nightlyArchiveTitle", dateFormatted, i + 1)
			: t("background_dailySleepTitle", dateFormatted, i + 1);

		const tabItems: TabItem[] = validTabs.map((t) => {
			const tabGroup =
				t.groupId !== undefined && t.groupId > 0
					? groupMap.get(t.groupId)
					: undefined;
			return {
				id: `tab-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
				url: t.url || "",
				title: t.title || t.url || untitled(),
				favIconUrl: storableFavIconUrl(t.favIconUrl),
				pinned: t.pinned,
				groupId: tabGroup ? tabGroup.id : undefined,
				groupTitle: tabGroup?.title,
				groupColor: tabGroup?.color as TabGroupColor | undefined,
			};
		});

		const usedGroupIds = new Set(
			tabItems
				.map((t) => t.groupId)
				.filter((id): id is number => typeof id === "number"),
		);
		const sessionGroups: TabGroupInfo[] = rawGroups
			.filter((g) => usedGroupIds.has(g.id))
			.map((g) => ({
				id: g.id,
				title: g.title,
				color: g.color as TabGroupColor,
				collapsed: g.collapsed,
			}));

		const tags = isNightly ? ["nightly", "daily-backup"] : ["sleep"];
		const repeated = findSameDayCopy(
			[...savedSessions, ...stored],
			{ tabs: tabItems, tags },
			Date.now(),
		);

		const session: Session = {
			id: `session-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
			title,
			createdAt: Date.now(),
			updatedAt: Date.now(),
			tabs: tabItems,
			tags,
			groups: sessionGroups.length > 0 ? sessionGroups : undefined,
			isNightly,
		};

		if (!repeated) {
			await saveSession(session);
			savedSessions.push(session);
		}

		if (
			!repeated &&
			settings.karakeepEnabled &&
			settings.karakeepAutoSync !== false
		) {
			syncSessionToKarakeep(session, settings).catch((err) =>
				console.warn("[Tabist] Karakeep sync failed:", err),
			);
		}

		if (settings.freshWindowOnSleep) {
			let freshUrl = settings.freshWindowUrl;
			if (freshUrl === "timeline") {
				freshUrl = chrome.runtime.getURL("src/timeline/index.html");
			} else if (!freshUrl) {
				freshUrl = "about:blank";
			}

			// Open fresh tab, then remove other tabs
			await chrome.tabs.create({
				windowId: win.id,
				url: freshUrl,
				active: true,
			});
			const tabIdsToClose = validTabs
				.map((t) => t.id)
				.filter((id): id is number => typeof id === "number");
			if (tabIdsToClose.length > 0) {
				await chrome.tabs.remove(tabIdsToClose);
			}
		}
	}

	// Start the new day with no rows marked as opened in the index
	await chrome.storage.session?.remove(OPENED_TABS_KEY).catch(() => {});

	flashActionBadge("🌙", BADGE_COLORS.sleep, 2000);
	return savedSessions;
}

// Restore session tabs into a new or current window (with Tab Groups support)
export async function restoreSessionTabs(
	sessionId: string,
	newWindow = true,
): Promise<boolean> {
	const session = await getSession(sessionId);
	if (!session || session.tabs.length === 0) return false;

	const validTabs = session.tabs.filter(
		(t) => t.url && !t.url.startsWith("chrome://"),
	);
	if (validTabs.length === 0) return false;

	let targetWindowId: number | undefined;
	const createdTabRecords: { originalGroupId?: number; tabId: number }[] = [];

	if (newWindow) {
		const urls = validTabs.map((t) => t.url);
		const win = await chrome.windows.create({ url: urls, focused: true });
		targetWindowId = win?.id;
		if (win?.tabs) {
			for (let i = 0; i < win.tabs.length; i++) {
				const created = win.tabs[i];
				const tabMeta = validTabs[i];
				if (typeof created.id === "number") {
					createdTabRecords.push({
						originalGroupId: tabMeta?.groupId,
						tabId: created.id,
					});
				}
			}
		}
	} else {
		for (const tab of validTabs) {
			const created = await chrome.tabs.create({
				url: tab.url,
				active: false,
			});
			if (typeof created.id === "number") {
				targetWindowId = created.windowId;
				createdTabRecords.push({
					originalGroupId: tab.groupId,
					tabId: created.id,
				});
			}
		}
	}

	// Restore Tab Groups if present and supported
	if (
		session.groups &&
		session.groups.length > 0 &&
		chrome.tabs?.group &&
		chrome.tabGroups?.update
	) {
		for (const groupDef of session.groups) {
			const groupTabIds = createdTabRecords
				.filter((r) => r.originalGroupId === groupDef.id)
				.map((r) => r.tabId);
			if (groupTabIds.length > 0) {
				try {
					const newGroupId = await chrome.tabs.group({
						tabIds: groupTabIds as [number, ...number[]],
						createProperties: targetWindowId
							? { windowId: targetWindowId }
							: undefined,
					});
					await chrome.tabGroups.update(newGroupId, {
						title: groupDef.title,
						color: groupDef.color,
						collapsed: groupDef.collapsed,
					});
				} catch (err) {
					console.warn("[Tabist] Failed to restore tab group:", err);
				}
			}
		}
	}

	return true;
}

// Open or switch to existing Timeline index tab
export async function openTimelineTab(): Promise<void> {
	const timelineUrl = chrome.runtime.getURL("src/timeline/index.html");
	const tabs = await chrome.tabs.query({});
	const existing = tabs.find((t) => t.url?.startsWith(timelineUrl));

	if (existing?.id && existing.windowId) {
		await chrome.windows.update(existing.windowId, { focused: true });
		await chrome.tabs.update(existing.id, { active: true });
	} else {
		await chrome.tabs.create({ url: timelineUrl, active: true });
	}
}
