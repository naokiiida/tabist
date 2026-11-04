import { getSessions, getSettings, saveSession } from "../storage/db";
import type { MessagePayload, Session, TabItem } from "../types/session";
import { syncSessionToKarakeep } from "../utils/karakeep";

const DAILY_SLEEP_ALARM = "tabist_daily_sleep_alarm";

// Setup alarms on installation or startup
chrome.runtime.onInstalled.addListener(async () => {
	await configureDailySleepAlarm();
});

chrome.runtime.onStartup.addListener(async () => {
	await configureDailySleepAlarm();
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

// Alarm listener
chrome.alarms.onAlarm.addListener(async (alarm) => {
	if (alarm.name === DAILY_SLEEP_ALARM) {
		console.log("[Tabist] Daily sleep alarm triggered");
		await performSleepAll(true);
	}
});

// Keyboard commands listener
chrome.commands.onCommand.addListener(async (command) => {
	if (command === "save_window") {
		const focused = await chrome.windows.getLastFocused({ populate: true });
		if (focused?.id) {
			await saveWindowSession(focused.id, false);
		}
	} else if (command === "sleep_window") {
		const focused = await chrome.windows.getLastFocused({ populate: true });
		if (focused?.id) {
			await sleepWindowSession(focused.id);
		}
	} else if (command === "open_timeline") {
		await openTimelineTab();
	}
});

// IPC Message Router
chrome.runtime.onMessage.addListener(
	(message: MessagePayload, _sender, sendResponse: (res?: unknown) => void) => {
		if (!message || typeof message.action !== "string") {
			return false;
		}

		if (message.action === "save_window") {
			(async () => {
				const session = await saveWindowSession(
					message.windowId,
					message.closeTabs ?? false,
					message.title,
					message.tags,
				);
				sendResponse({ success: !!session, session });
			})();
			return true;
		}

		if (message.action === "sleep_window") {
			(async () => {
				const session = await sleepWindowSession(message.windowId);
				sendResponse({ success: !!session, session });
			})();
			return true;
		}

		if (message.action === "test_alarm_sleep") {
			(async () => {
				const sessions = await performSleepAll(true);
				sendResponse({ success: true, count: sessions.length });
			})();
			return true;
		}

		if (message.action === "sync_karakeep") {
			(async () => {
				if (!message.sessionId) {
					sendResponse({ success: false, error: "Missing sessionId" });
					return;
				}
				const sessions = await getSessions();
				const session = sessions.find((s) => s.id === message.sessionId);
				if (!session) {
					sendResponse({ success: false, error: "Session not found" });
					return;
				}
				const settings = await getSettings();
				const result = await syncSessionToKarakeep(session, settings);
				sendResponse(result);
			})();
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
			})();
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

// Save tabs of a window as a session
export async function saveWindowSession(
	windowId?: number,
	closeTabs = false,
	customTitle?: string,
	customTags: string[] = [],
): Promise<Session | null> {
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
		// Ignore internal Tabist timeline or popup tabs
		if (t.url.includes(chrome.runtime.id)) return false;
		return true;
	});

	if (validTabs.length === 0) return null;

	const now = new Date();
	const dateString = now.toLocaleDateString(undefined, {
		month: "short",
		day: "numeric",
		year: "numeric",
	});
	const timeString = now.toLocaleTimeString(undefined, {
		hour: "2-digit",
		minute: "2-digit",
	});

	const sessionTitle =
		customTitle ||
		`Window - ${dateString} ${timeString} (${validTabs.length} tabs)`;

	const tabItems: TabItem[] = validTabs.map((t) => ({
		id: `tab-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
		url: t.url || "",
		title: t.title || t.url || "Untitled",
		favIconUrl: t.favIconUrl,
		pinned: t.pinned,
	}));

	const session: Session = {
		id: `session-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
		title: sessionTitle,
		createdAt: Date.now(),
		updatedAt: Date.now(),
		tabs: tabItems,
		tags: customTags,
		isExplicitlyNamed: Boolean(customTitle),
	};

	await saveSession(session);

	if (settings.karakeepEnabled) {
		syncSessionToKarakeep(session, settings).catch((err) =>
			console.warn("[Tabist] Karakeep sync failed:", err),
		);
	}

	if (closeTabs) {
		const tabIds = validTabs
			.map((t) => t.id)
			.filter((id): id is number => typeof id === "number");
		if (tabIds.length > 0) {
			await chrome.tabs.remove(tabIds);
		}
	}

	return session;
}

// Sleep window: save tabs, close them, leave fresh window/tab
export async function sleepWindowSession(
	windowId?: number,
): Promise<Session | null> {
	const win = windowId
		? await chrome.windows.get(windowId, { populate: true })
		: await chrome.windows.getLastFocused({ populate: true });

	if (!win?.id) return null;

	const settings = await getSettings();
	const dateFormatted = new Date().toISOString().split("T")[0];

	const session = await saveWindowSession(
		win.id,
		false,
		`Sleep Archive - ${dateFormatted}`,
		["sleep", "archive"],
	);

	if (!session) return null;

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

	return session;
}

// Perform scheduled sleep on all open normal windows
export async function performSleepAll(isNightly = false): Promise<Session[]> {
	const settings = await getSettings();
	const windows = await chrome.windows.getAll({
		populate: true,
		windowTypes: ["normal"],
	});
	const savedSessions: Session[] = [];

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

		const title = isNightly
			? `Nightly Archive - ${dateFormatted} (Window ${i + 1})`
			: `Daily Sleep - ${dateFormatted} (Window ${i + 1})`;

		const tabItems: TabItem[] = validTabs.map((t) => ({
			id: `tab-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
			url: t.url || "",
			title: t.title || t.url || "Untitled",
			favIconUrl: t.favIconUrl,
			pinned: t.pinned,
		}));

		const session: Session = {
			id: `session-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
			title,
			createdAt: Date.now(),
			updatedAt: Date.now(),
			tabs: tabItems,
			tags: isNightly ? ["nightly", "daily-backup"] : ["sleep"],
			isNightly,
		};

		await saveSession(session);
		savedSessions.push(session);

		if (settings.karakeepEnabled) {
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

	return savedSessions;
}

// Restore session tabs into a new or current window
export async function restoreSessionTabs(
	sessionId: string,
	newWindow = true,
): Promise<boolean> {
	const sessions = await getSessions();
	const session = sessions.find((s) => s.id === sessionId);

	if (!session || session.tabs.length === 0) return false;

	const urls = session.tabs
		.map((t) => t.url)
		.filter((u) => u && !u.startsWith("chrome://"));
	if (urls.length === 0) return false;

	if (newWindow) {
		await chrome.windows.create({ url: urls, focused: true });
	} else {
		for (const url of urls) {
			await chrome.tabs.create({ url, active: false });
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
