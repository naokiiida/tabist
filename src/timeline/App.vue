<script setup lang="ts">
import {
	Activity,
	Calendar,
	Check,
	CheckSquare,
	ChevronDown,
	ChevronRight,
	Clock,
	Compass,
	Copy,
	CopyMinus,
	Download,
	ExternalLink,
	FolderInput,
	Globe,
	LayoutGrid,
	Moon,
	Pin,
	Plus,
	Save,
	Search,
	Settings as SettingsIcon,
	SquareArrowOutUpRight,
	Star,
	Sun,
	Tag,
	Trash2,
	Undo2,
	Upload,
	X,
	Zap,
} from "@lucide/vue";
import { computed, nextTick, onMounted, onUnmounted, ref } from "vue";
import { useTheme } from "../composables/useTheme";
import {
	deleteSession,
	getSessions,
	saveSession,
	saveSessions,
	subscribeToSessions,
	updateSession,
} from "../storage/db";
import type {
	ExportFormat,
	SelectedTabRef,
	Session,
	TabGroupColor,
} from "../types/session";
import { formatTabs } from "../utils/export";
import { parseImportData } from "../utils/importer";
import {
	LEGACY_OPENED_URLS_KEY,
	OPENED_TABS_KEY,
	type OpenedTabs,
	openedTabKey,
	pruneOpenedTabs,
} from "../utils/opened";
import { shortenUrl, toLocalDateKey } from "../utils/url";
import DeduplicationModal, {
	computeDuplicateGroups,
} from "./components/DeduplicationModal.vue";
import SessionCard from "./components/SessionCard.vue";
import TimelineScrobbler, {
	type TimelineGroup,
} from "./components/TimelineScrobbler.vue";

const { theme, resolvedTheme, setTheme, toggleTheme } = useTheme();

const sessions = ref<Session[]>([]);
const searchQuery = ref("");
const selectedFilter = ref<"all" | "active" | "pinned" | "nightly" | "starred">(
	"all",
);
const selectedTag = ref<string | null>(null);
// Inclusive local-date range, YYYY-MM-DD; empty strings mean unbounded
const dateFrom = ref("");
const dateTo = ref("");
const datePresetLabel = ref("");
const showDatePicker = ref(false);
const hasDateFilter = computed(() => !!(dateFrom.value || dateTo.value));
const dateFilterLabel = computed(() => {
	if (datePresetLabel.value) return datePresetLabel.value;
	if (dateFrom.value && dateFrom.value === dateTo.value) return dateFrom.value;
	if (dateFrom.value && dateTo.value)
		return `${dateFrom.value} – ${dateTo.value}`;
	if (dateFrom.value) return `after ${dateFrom.value}`;
	if (dateTo.value) return `before ${dateTo.value}`;
	return "";
});

function clearDateFilter() {
	dateFrom.value = "";
	dateTo.value = "";
	datePresetLabel.value = "";
}

// Rows opened from the index today, marked so you keep your place.
// Kept in chrome.storage.session so a discarded/reloaded index tab remembers;
// marks expire at local midnight and are cleared by the nightly sleep.
const openedTabs = ref<OpenedTabs>({});
const openedTabKeys = computed(() => new Set(Object.keys(openedTabs.value)));

function persistOpenedTabs() {
	chrome.storage?.session
		?.set({ [OPENED_TABS_KEY]: openedTabs.value })
		.catch(() => {});
}

async function loadOpenedTabs() {
	try {
		const res = await chrome.storage?.session?.get(OPENED_TABS_KEY);
		openedTabs.value = pruneOpenedTabs(res?.[OPENED_TABS_KEY]);
		chrome.storage.session.remove(LEGACY_OPENED_URLS_KEY).catch(() => {});
	} catch {
		// storage.session unavailable: keep in-memory only
	}
}

// Runs on the poll tick so an index tab left open past midnight un-dims
function expireOpenedTabs() {
	const pruned = pruneOpenedTabs(openedTabs.value);
	if (Object.keys(pruned).length === openedTabKeys.value.size) return;
	openedTabs.value = pruned;
	persistOpenedTabs();
}

function handleOpenedTabsChanged(
	changes: Record<string, chrome.storage.StorageChange>,
	areaName: string,
) {
	if (areaName !== "session" || !(OPENED_TABS_KEY in changes)) return;
	openedTabs.value = pruneOpenedTabs(changes[OPENED_TABS_KEY].newValue);
}

// Large active windows start collapsed so saved sessions stay in view
const ACTIVE_WINDOW_COLLAPSE_THRESHOLD = 15;
const activeWindowExpandedOverride = ref<boolean | null>(null);
const isActiveWindowExpanded = computed(
	() =>
		activeWindowExpandedOverride.value ??
		activeWindowTabs.value.length <= ACTIVE_WINDOW_COLLAPSE_THRESHOLD,
);
const tagSearch = ref("");
const showTagsSection = ref(true);
const fileInput = ref<HTMLInputElement | null>(null);

// Active browser window tabs
const activeWindowTabs = ref<chrome.tabs.Tab[]>([]);
const isCurrentTabPinned = ref(true);

// Deduplication
const showDedupModal = ref(false);

const duplicateGroups = computed(() => {
	return computeDuplicateGroups(activeWindowTabs.value, sessions.value);
});
const duplicateCount = computed(() => duplicateGroups.value.length);

async function refreshSessions() {
	sessions.value = await getSessions();
}

// Multi-Tab Selection
const selectedTabs = ref<Map<string, SelectedTabRef>>(new Map());
const showBatchMoveMenu = ref(false);

const selectedTabIds = computed(() => {
	const set = new Set<string>();
	for (const item of selectedTabs.value.values()) {
		set.add(item.tabId);
	}
	return set;
});

function handleToggleSelectTab(sessionId: string, tabId: string) {
	const key = `${sessionId}:${tabId}`;
	if (selectedTabs.value.has(key)) {
		selectedTabs.value.delete(key);
	} else {
		let url = "";
		let title = "";
		if (sessionId === "active") {
			const activeTab = activeWindowTabs.value.find(
				(t) => String(t.id) === tabId,
			);
			if (activeTab) {
				url = activeTab.url || "";
				title = activeTab.title || url;
			}
		} else {
			const session = sessions.value.find((s) => s.id === sessionId);
			const tab = session?.tabs.find((t) => t.id === tabId);
			if (tab) {
				url = tab.url;
				title = tab.title || url;
			}
		}
		if (url) {
			selectedTabs.value.set(key, {
				sessionId,
				tabId,
				url,
				title,
				activeWindowTabId: sessionId === "active" ? Number(tabId) : undefined,
			});
		}
	}
}

function handleSelectTabRange(
	sessionId: string,
	_tabId: string,
	targetIndex: number,
) {
	const session = sessions.value.find((s) => s.id === sessionId);
	if (!session) return;
	let lastIndex = -1;
	session.tabs.forEach((t, idx) => {
		if (selectedTabs.value.has(`${sessionId}:${t.id}`)) {
			lastIndex = idx;
		}
	});
	if (lastIndex === -1) lastIndex = 0;
	const start = Math.min(lastIndex, targetIndex);
	const end = Math.max(lastIndex, targetIndex);
	for (let i = start; i <= end; i++) {
		const t = session.tabs[i];
		selectedTabs.value.set(`${sessionId}:${t.id}`, {
			sessionId,
			tabId: t.id,
			url: t.url,
			title: t.title || t.url,
		});
	}
}

function handleToggleSelectSession(sessionId: string) {
	const session = sessions.value.find((s) => s.id === sessionId);
	if (!session) return;
	const allSelected = session.tabs.every((t) =>
		selectedTabs.value.has(`${sessionId}:${t.id}`),
	);
	if (allSelected) {
		session.tabs.forEach((t) => {
			selectedTabs.value.delete(`${sessionId}:${t.id}`);
		});
	} else {
		session.tabs.forEach((t) => {
			selectedTabs.value.set(`${sessionId}:${t.id}`, {
				sessionId,
				tabId: t.id,
				url: t.url,
				title: t.title || t.url,
			});
		});
	}
}

function handleActiveTabClick(tab: chrome.tabs.Tab, event: MouseEvent) {
	if (
		event.shiftKey ||
		event.metaKey ||
		event.ctrlKey ||
		selectedTabs.value.size > 0
	) {
		event.preventDefault();
		handleToggleSelectTab("active", String(tab.id));
		return;
	}
	handleActivateActiveTab(tab.id);
}

function clearSelection() {
	selectedTabs.value.clear();
	showBatchMoveMenu.value = false;
}

// Batch Actions
async function handleBatchOpenInWindow() {
	const items = Array.from(selectedTabs.value.values());
	if (items.length === 0) return;
	const urls = items.map((t) => t.url);
	if (typeof chrome !== "undefined" && chrome.windows?.create) {
		await chrome.windows.create({ url: urls });
	} else {
		for (const u of urls) window.open(u, "_blank");
	}
	clearSelection();
	triggerToast(`Opened ${items.length} tab(s) in new window`);
}

const showBatchCopyMenu = ref(false);
const BATCH_COPY_FORMATS: { id: ExportFormat; label: string }[] = [
	{ id: "markdown-list", label: "Markdown list" },
	{ id: "markdown-table", label: "Markdown table" },
	{ id: "text-list", label: "Plain text" },
	{ id: "csv", label: "CSV" },
];

async function handleBatchExport(format: ExportFormat = "markdown-list") {
	showBatchCopyMenu.value = false;
	const items = Array.from(selectedTabs.value.values());
	if (items.length === 0) return;
	const tabsToExport = items.map((t) => ({
		id: t.tabId,
		url: t.url,
		title: t.title,
	}));
	const text = formatTabs(tabsToExport, format);
	const label =
		BATCH_COPY_FORMATS.find((f) => f.id === format)?.label ?? format;
	try {
		await navigator.clipboard.writeText(text);
		triggerToast(`Copied ${items.length} tab(s) as ${label}`);
	} catch (err) {
		console.error("Clipboard copy failed:", err);
	}
	clearSelection();
}

async function handleBatchDelete() {
	const items = Array.from(selectedTabs.value.values());
	if (items.length === 0) return;

	// 1. Close active tabs if any
	const activeTabIds = items
		.filter((t) => t.sessionId === "active" && t.activeWindowTabId)
		.map((t) => t.activeWindowTabId as number);
	if (
		activeTabIds.length > 0 &&
		typeof chrome !== "undefined" &&
		chrome.tabs?.remove
	) {
		try {
			await chrome.tabs.remove(activeTabIds);
			await refreshActiveWindow();
		} catch (err) {
			console.error("Failed to close active tabs:", err);
		}
	}

	// 2. Remove tabs from saved sessions
	const sessionTabMap = new Map<string, string[]>();
	for (const item of items) {
		if (item.sessionId !== "active") {
			const list = sessionTabMap.get(item.sessionId) || [];
			list.push(item.tabId);
			sessionTabMap.set(item.sessionId, list);
		}
	}
	const snapshot = snapshotSessions(sessionTabMap.keys());

	for (const [sId, tabIdsToRemove] of sessionTabMap.entries()) {
		const session = sessions.value.find((s) => s.id === sId);
		if (session) {
			const newTabs = session.tabs.filter(
				(t) => !tabIdsToRemove.includes(t.id),
			);
			if (newTabs.length === 0) {
				await deleteSession(sId);
			} else {
				await updateSession(sId, { tabs: newTabs });
			}
		}
	}

	triggerToast(
		`Deleted ${items.length} tab(s)`,
		snapshot.length > 0 ? () => saveSessions(snapshot) : undefined,
	);
	clearSelection();
}

async function handleBatchMove(targetSessionId: string) {
	showBatchMoveMenu.value = false;
	const items = Array.from(selectedTabs.value.values());
	if (items.length === 0) return;

	const newTabItems = items.map((t) => ({
		id: t.tabId,
		url: t.url,
		title: t.title,
	}));

	if (targetSessionId === "new") {
		const newSession: Session = {
			id:
				typeof crypto !== "undefined" && crypto.randomUUID
					? crypto.randomUUID()
					: Date.now().toString(),
			title: `Batch Session (${new Date().toLocaleDateString()})`,
			createdAt: Date.now(),
			updatedAt: Date.now(),
			tabs: newTabItems,
			tags: [],
		};
		await saveSession(newSession);
	} else {
		const target = sessions.value.find((s) => s.id === targetSessionId);
		if (target) {
			const existingUrls = new Set(target.tabs.map((t) => t.url));
			const tabsToAdd = newTabItems.filter((t) => !existingUrls.has(t.url));
			await updateSession(targetSessionId, {
				tabs: [...target.tabs, ...tabsToAdd],
			});
		}
	}

	// Remove from source sessions (excluding active tabs)
	for (const item of items) {
		if (item.sessionId !== "active" && item.sessionId !== targetSessionId) {
			const source = sessions.value.find((s) => s.id === item.sessionId);
			if (source) {
				const remaining = source.tabs.filter((t) => t.id !== item.tabId);
				if (remaining.length === 0) {
					await deleteSession(item.sessionId);
				} else {
					await updateSession(item.sessionId, { tabs: remaining });
				}
			}
		}
	}

	triggerToast(`Moved ${items.length} tab(s)`);
	clearSelection();
}

let unsubscribe: (() => void) | null = null;
let pollTimer: ReturnType<typeof setInterval> | null = null;

function checkTabPinned() {
	if (typeof chrome !== "undefined" && chrome.tabs?.getCurrent) {
		chrome.tabs.getCurrent((tab) => {
			if (tab) {
				isCurrentTabPinned.value = !!tab.pinned;
			}
		});
	}
}

function handlePinCurrentTab() {
	if (typeof chrome !== "undefined" && chrome.tabs?.getCurrent) {
		chrome.tabs.getCurrent((tab) => {
			if (tab?.id) {
				chrome.tabs.update(tab.id, { pinned: true }, (updatedTab) => {
					if (updatedTab) {
						isCurrentTabPinned.value = !!updatedTab.pinned;
					} else {
						isCurrentTabPinned.value = true;
					}
					triggerToast("Tabist Timeline pinned as your permanent index tab!");
				});
			}
		});
	}
}

function handleTabUpdated(
	_tabId: number,
	changeInfo: chrome.tabs.TabChangeInfo,
) {
	if (typeof changeInfo.pinned !== "undefined") {
		checkTabPinned();
	}
}

async function refreshActiveWindow() {
	if (typeof chrome !== "undefined" && chrome.tabs?.query) {
		try {
			const tabs = await chrome.tabs.query({ currentWindow: true });
			activeWindowTabs.value = tabs.filter(
				(t) => t.url && !t.url.includes(chrome.runtime?.id || "---"),
			);
		} catch {
			// fallback
		}
	}
}

onMounted(async () => {
	sessions.value = await getSessions();
	unsubscribe = subscribeToSessions((newSessions) => {
		sessions.value = newSessions;
	});

	await refreshActiveWindow();
	loadOpenedTabs();
	chrome.storage?.onChanged?.addListener(handleOpenedTabsChanged);
	pollTimer = setInterval(() => {
		refreshActiveWindow();
		expireOpenedTabs();
	}, 3000);

	checkTabPinned();
	if (typeof chrome !== "undefined" && chrome.tabs?.onUpdated) {
		chrome.tabs.onUpdated.addListener(handleTabUpdated);
	}

	// Keyboard shortcut: Cmd+K or Ctrl+K to focus search
	window.addEventListener("keydown", handleGlobalKeyDown);
});

onUnmounted(() => {
	if (unsubscribe) unsubscribe();
	if (pollTimer) clearInterval(pollTimer);
	chrome.storage?.onChanged?.removeListener(handleOpenedTabsChanged);
	if (typeof chrome !== "undefined" && chrome.tabs?.onUpdated) {
		chrome.tabs.onUpdated.removeListener(handleTabUpdated);
	}
	window.removeEventListener("keydown", handleGlobalKeyDown);
});

function handleGlobalKeyDown(e: KeyboardEvent) {
	if (e.key === "Escape") {
		if (selectedTabs.value.size > 0) {
			clearSelection();
			return;
		}
		if (showDedupModal.value) {
			showDedupModal.value = false;
			return;
		}
	}
	if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
		e.preventDefault();
		const el = document.getElementById("main-search-input");
		el?.focus();
	}
}

// All unique tags across all sessions with counts
const allTagsWithCounts = computed(() => {
	const map = new Map<string, number>();
	for (const s of sessions.value) {
		for (const t of s.tags) {
			map.set(t, (map.get(t) || 0) + 1);
		}
	}
	const list = Array.from(map.entries()).map(([tag, count]) => ({
		tag,
		count,
	}));
	list.sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));
	return list;
});

const filteredTags = computed(() => {
	const q = tagSearch.value.trim().toLowerCase();
	if (!q) return allTagsWithCounts.value;
	return allTagsWithCounts.value.filter((item) =>
		item.tag.toLowerCase().includes(q),
	);
});

// Pinned, Nightly & Starred session counts
const pinnedCount = computed(
	() => sessions.value.filter((s) => s.pinned).length,
);
const nightlyCount = computed(
	() => sessions.value.filter((s) => s.isNightly).length,
);
const starredCount = computed(
	() =>
		sessions.value.filter((s) => s.starred || s.tabs.some((t) => t.starred))
			.length,
);

// Filtered sessions
const filteredSessions = computed(() => {
	const query = searchQuery.value.trim().toLowerCase();
	return sessions.value.filter((session) => {
		// Category Filter
		if (selectedFilter.value === "pinned" && !session.pinned) return false;
		if (selectedFilter.value === "nightly" && !session.isNightly) return false;
		if (
			selectedFilter.value === "starred" &&
			!(session.starred || session.tabs.some((t) => t.starred))
		) {
			return false;
		}

		// Tag filter
		if (selectedTag.value && !session.tags.includes(selectedTag.value)) {
			return false;
		}

		// Date range filter (local time)
		if (hasDateFilter.value) {
			const sDate = toLocalDateKey(session.createdAt);
			if (dateFrom.value && sDate < dateFrom.value) return false;
			if (dateTo.value && sDate > dateTo.value) return false;
		}

		// Search query filter
		if (!query) return true;
		const matchesTitle = session.title.toLowerCase().includes(query);
		const matchesTag = session.tags.some((t) =>
			t.toLowerCase().includes(query),
		);
		const matchesTab = session.tabs.some(
			(t) =>
				t.title.toLowerCase().includes(query) ||
				t.url.toLowerCase().includes(query),
		);
		return matchesTitle || matchesTag || matchesTab;
	});
});

// Grouped by chronological buckets
const groupedSessions = computed<TimelineGroup[]>(() => {
	const pinned = filteredSessions.value.filter((s) => s.pinned);
	const unpinned = filteredSessions.value.filter((s) => !s.pinned);

	const now = new Date();
	const startOfToday = new Date(
		now.getFullYear(),
		now.getMonth(),
		now.getDate(),
	).getTime();
	const startOfYesterday = startOfToday - 24 * 60 * 60 * 1000;
	const startOfThisWeek = startOfToday - 7 * 24 * 60 * 60 * 1000;

	const groups: TimelineGroup[] = [];

	if (pinned.length > 0) {
		groups.push({
			id: "group-pinned",
			label: "📌 Pinned",
			sessions: pinned,
			timestamp: Date.now() + 86400000,
		});
	}

	const dateGroups: TimelineGroup[] = [
		{
			id: "group-last-night",
			label: "Last Night",
			sessions: [],
			timestamp: startOfToday + 1,
		},
		{
			id: "group-today",
			label: "Today",
			sessions: [],
			timestamp: startOfToday,
		},
		{
			id: "group-yesterday",
			label: "Yesterday",
			sessions: [],
			timestamp: startOfYesterday,
		},
		{
			id: "group-this-week",
			label: "This Week",
			sessions: [],
			timestamp: startOfThisWeek,
		},
	];

	const olderGroupsMap = new Map<string, TimelineGroup>();

	// The 03:00 nightly snapshot belongs to "last night", not "today"
	const lastNightCutoff = startOfToday + 6 * 60 * 60 * 1000;

	for (const s of unpinned) {
		if (
			s.isNightly &&
			s.createdAt >= startOfToday - 6 * 60 * 60 * 1000 &&
			s.createdAt < lastNightCutoff
		) {
			dateGroups[0].sessions.push(s);
		} else if (s.createdAt >= startOfToday) {
			dateGroups[1].sessions.push(s);
		} else if (s.createdAt >= startOfYesterday) {
			dateGroups[2].sessions.push(s);
		} else if (s.createdAt >= startOfThisWeek) {
			dateGroups[3].sessions.push(s);
		} else {
			const d = new Date(s.createdAt);
			const monthYear = d.toLocaleDateString("en-US", {
				month: "long",
				year: "numeric",
			});
			const id = `group-${d.getFullYear()}-${d.getMonth() + 1}`;
			let group = olderGroupsMap.get(monthYear);
			if (!group) {
				const startOfMonth = new Date(
					d.getFullYear(),
					d.getMonth(),
					1,
				).getTime();
				group = { id, label: monthYear, sessions: [], timestamp: startOfMonth };
				olderGroupsMap.set(monthYear, group);
			}
			group.sessions.push(s);
		}
	}

	// Last night's snapshot leads the morning; once you have started a new
	// session today (or after noon) it drops below Today
	if (dateGroups[1].sessions.length > 0 || now.getHours() >= 12) {
		const [lastNight, today] = dateGroups;
		dateGroups[0] = { ...today };
		dateGroups[1] = { ...lastNight, timestamp: startOfToday - 1 };
	}

	for (const g of dateGroups) {
		if (g.sessions.length > 0) {
			groups.push(g);
		}
	}

	for (const g of olderGroupsMap.values()) {
		if (g.sessions.length > 0) {
			groups.push(g);
		}
	}

	return groups;
});

const totalTabs = computed(() => {
	return sessions.value.reduce((acc, s) => acc + s.tabs.length, 0);
});

const syncToast = ref("");
const showSyncToast = ref(false);
const toastUndo = ref<(() => Promise<void>) | null>(null);
let toastTimer: ReturnType<typeof setTimeout> | null = null;

// Consecutive undoable removals stack into one toast, e.g. "3 tabs removed"
const undoCount = ref(0);
const undoNoun = ref("");

function triggerToast(msg: string, undo?: () => Promise<void>) {
	syncToast.value = msg;
	toastUndo.value = undo ?? null;
	if (!undo) undoCount.value = 0;
	showSyncToast.value = true;
	startToastTimer();
}

function triggerUndoToast(
	noun: string,
	label: string,
	undo: () => Promise<void>,
) {
	const previous = showSyncToast.value ? toastUndo.value : null;
	if (previous && undoNoun.value === noun) {
		undoCount.value += 1;
		// Newest change first, so older snapshots win where they overlap
		triggerToast(`${undoCount.value} ${noun}s removed`, async () => {
			await undo();
			await previous();
		});
	} else {
		undoCount.value = 1;
		triggerToast(label, undo);
	}
	undoNoun.value = noun;
}

function startToastTimer() {
	if (toastTimer) clearTimeout(toastTimer);
	toastTimer = setTimeout(
		() => {
			showSyncToast.value = false;
			toastUndo.value = null;
			undoCount.value = 0;
		},
		toastUndo.value ? 6000 : 2500,
	);
}

function pauseToastTimer() {
	if (toastTimer) clearTimeout(toastTimer);
}

async function handleToastUndo() {
	const undo = toastUndo.value;
	toastUndo.value = null;
	undoCount.value = 0;
	showSyncToast.value = false;
	if (undo) {
		await undo();
		triggerToast("Restored");
	}
}

function snapshotSessions(ids: Iterable<string>): Session[] {
	const set = new Set(ids);
	return sessions.value
		.filter((s) => set.has(s.id))
		.map((s) => JSON.parse(JSON.stringify(s)) as Session);
}

// Actions
function handleSaveWindow() {
	if (typeof chrome !== "undefined" && chrome.runtime?.sendMessage) {
		chrome.runtime.sendMessage({ action: "save_window" }, (res) => {
			if (res?.success) {
				triggerToast("Window saved successfully!");
				refreshActiveWindow();
			}
		});
	}
}

function handleSleepWindow() {
	if (typeof chrome !== "undefined" && chrome.runtime?.sendMessage) {
		chrome.runtime.sendMessage({ action: "sleep_window" }, (res) => {
			if (res?.success) {
				triggerToast("Window archived (sleeping)!");
				refreshActiveWindow();
			}
		});
	}
}

function handleDiscardTabs() {
	if (typeof chrome !== "undefined" && chrome.runtime?.sendMessage) {
		chrome.runtime.sendMessage(
			{ action: "discard_tabs" },
			(res: { count?: number }) => {
				triggerToast(
					`⚡ Reclaimed memory from ${res?.count ?? 0} inactive tab(s)!`,
				);
			},
		);
	}
}

function handleOpenSettings() {
	if (typeof chrome !== "undefined" && chrome.runtime?.openOptionsPage) {
		chrome.runtime.openOptionsPage();
	} else if (typeof chrome !== "undefined" && chrome.runtime?.sendMessage) {
		chrome.runtime.sendMessage({ action: "open_options" });
	}
}

function handleRestoreSession(sessionId: string) {
	if (typeof chrome !== "undefined" && chrome.runtime?.sendMessage) {
		chrome.runtime.sendMessage({ action: "restore_session", sessionId });
		const count = sessions.value.find((s) => s.id === sessionId)?.tabs.length;
		triggerToast(`Restoring ${count ?? ""} tabs in a new window`);
	}
}

async function handleDeleteSession(sessionId: string) {
	const snapshot = snapshotSessions([sessionId]);
	await deleteSession(sessionId);
	triggerUndoToast("session", "Session deleted", () => saveSessions(snapshot));
}

async function handleUpdateTitle(sessionId: string, newTitle: string) {
	await updateSession(sessionId, { title: newTitle, isExplicitlyNamed: true });
}

async function handleTogglePin(sessionId: string) {
	const session = sessions.value.find((s) => s.id === sessionId);
	if (!session) return;
	await updateSession(sessionId, { pinned: !session.pinned });
}

function handleSyncKarakeep(sessionId: string) {
	if (typeof chrome !== "undefined" && chrome.runtime?.sendMessage) {
		chrome.runtime.sendMessage(
			{ action: "sync_karakeep", sessionId },
			(res: { success?: boolean; syncedCount?: number; error?: string }) => {
				if (res?.success) {
					triggerToast(`✓ Synced ${res.syncedCount} tab(s) to Karakeep!`);
				} else {
					triggerToast(res?.error || "Karakeep sync failed");
				}
			},
		);
	}
}

async function handleAddTag(sessionId: string, tag: string) {
	const session = sessions.value.find((s) => s.id === sessionId);
	if (session && !session.tags.includes(tag)) {
		await updateSession(sessionId, { tags: [...session.tags, tag] });
	}
}

async function handleRemoveTag(sessionId: string, tag: string) {
	const session = sessions.value.find((s) => s.id === sessionId);
	if (session) {
		await updateSession(sessionId, {
			tags: session.tags.filter((t) => t !== tag),
		});
	}
}

async function handleRemoveTab(sessionId: string, tabId: string) {
	const session = sessions.value.find((s) => s.id === sessionId);
	if (session) {
		const snapshot = snapshotSessions([sessionId]);
		const newTabs = session.tabs.filter((t) => t.id !== tabId);
		if (newTabs.length === 0) {
			await deleteSession(sessionId);
		} else {
			await updateSession(sessionId, { tabs: newTabs });
		}
		triggerUndoToast(
			"tab",
			newTabs.length === 0 ? "Tab removed (session emptied)" : "Tab removed",
			() => saveSessions(snapshot),
		);
	}
}

async function handleUpdateTabNote(
	sessionId: string,
	tabId: string,
	note: string,
) {
	const session = sessions.value.find((s) => s.id === sessionId);
	if (session) {
		const newTabs = session.tabs.map((t) =>
			t.id === tabId ? { ...t, note: note || undefined } : t,
		);
		await updateSession(sessionId, { tabs: newTabs });
	}
}

async function handleToggleStarSession(sessionId: string) {
	const session = sessions.value.find((s) => s.id === sessionId);
	if (session) {
		await updateSession(sessionId, { starred: !session.starred });
	}
}

async function handleToggleStarTab(sessionId: string, tabId: string) {
	const session = sessions.value.find((s) => s.id === sessionId);
	if (session) {
		const newTabs = session.tabs.map((t) =>
			t.id === tabId ? { ...t, starred: !t.starred } : t,
		);
		await updateSession(sessionId, { tabs: newTabs });
	}
}

async function handleUpdateSessionColor(
	sessionId: string,
	color: TabGroupColor | undefined,
) {
	await updateSession(sessionId, { color });
}

function handleOpenTab(
	url: string,
	background = true,
	sessionId?: string,
	tabId?: string,
) {
	if (typeof chrome !== "undefined" && chrome.tabs?.create) {
		chrome.tabs.create({ url, active: !background });
	} else {
		window.open(url, "_blank");
	}
	if (sessionId && tabId) {
		openedTabs.value = {
			...pruneOpenedTabs(openedTabs.value),
			[openedTabKey(sessionId, tabId)]: Date.now(),
		};
		persistOpenedTabs();
	}
}

function handleCloseActiveTab(tabId?: number) {
	if (typeof chrome !== "undefined" && chrome.tabs?.remove && tabId) {
		chrome.tabs.remove(tabId, () => {
			refreshActiveWindow();
		});
	}
}

async function handleDetachActiveTab(tabId?: number) {
	if (!tabId) return;
	if (typeof chrome !== "undefined" && chrome.windows?.create) {
		try {
			await chrome.windows.create({ tabId });
			await refreshActiveWindow();
		} catch (err) {
			console.error("Failed to detach tab to new window:", err);
		}
	}
}

const isActiveWindowDragOver = ref(false);

function handleActiveWindowDragOver(e: DragEvent) {
	if (e.dataTransfer) {
		e.dataTransfer.dropEffect = "copy";
		isActiveWindowDragOver.value = true;
	}
}

function handleActiveWindowDragLeave(e: DragEvent) {
	const currentTarget = e.currentTarget as HTMLElement | null;
	if (
		currentTarget &&
		!currentTarget.contains(e.relatedTarget as Node | null)
	) {
		isActiveWindowDragOver.value = false;
	}
}

async function handleActiveWindowDrop(e: DragEvent) {
	isActiveWindowDragOver.value = false;
	if (!e.dataTransfer) return;
	try {
		const raw = e.dataTransfer.getData("application/json");
		let url = "";
		if (raw) {
			const data = JSON.parse(raw);
			url = data?.url || "";
		}
		if (!url) {
			url = e.dataTransfer.getData("text/plain");
		}
		if (url) {
			if (typeof chrome !== "undefined" && chrome.tabs?.create) {
				await chrome.tabs.create({ url, active: true });
				await refreshActiveWindow();
			} else {
				window.open(url, "_blank");
			}
		}
	} catch {
		// ignore invalid data
	}
}

async function handleMoveTab(payload: {
	sourceSessionId: string;
	targetSessionId: string;
	tabId: string;
	targetIndex: number;
}) {
	const { sourceSessionId, targetSessionId, tabId, targetIndex } = payload;

	if (sourceSessionId === targetSessionId) {
		const session = sessions.value.find((s) => s.id === sourceSessionId);
		if (!session) return;
		const fromIndex = session.tabs.findIndex((t) => t.id === tabId);
		if (fromIndex === -1) return;

		const tabs = [...session.tabs];
		const [movedTab] = tabs.splice(fromIndex, 1);

		let insertionIndex = targetIndex;
		if (fromIndex < targetIndex) {
			insertionIndex -= 1;
		}
		insertionIndex = Math.max(0, Math.min(insertionIndex, tabs.length));

		if (insertionIndex === fromIndex) return;

		tabs.splice(insertionIndex, 0, movedTab);
		await updateSession(sourceSessionId, { tabs });
	} else {
		const sourceSession = sessions.value.find((s) => s.id === sourceSessionId);
		const targetSession = sessions.value.find((s) => s.id === targetSessionId);
		if (!sourceSession || !targetSession) return;

		const fromIndex = sourceSession.tabs.findIndex((t) => t.id === tabId);
		if (fromIndex === -1) return;

		const sourceTabs = [...sourceSession.tabs];
		const [movedTab] = sourceTabs.splice(fromIndex, 1);

		const targetTabs = [...targetSession.tabs];
		const insertionIndex = Math.max(
			0,
			Math.min(targetIndex, targetTabs.length),
		);
		targetTabs.splice(insertionIndex, 0, movedTab);

		if (sourceTabs.length === 0) {
			await deleteSession(sourceSessionId);
		} else {
			await updateSession(sourceSessionId, { tabs: sourceTabs });
		}
		await updateSession(targetSessionId, { tabs: targetTabs });
	}
}

function handleActivateActiveTab(tabId?: number) {
	if (typeof chrome !== "undefined" && chrome.tabs?.update && tabId) {
		chrome.tabs.update(tabId, { active: true });
	}
}

// Backup JSON
function handleExportAllJson() {
	const dataStr = JSON.stringify(sessions.value, null, 2);
	const blob = new Blob([dataStr], { type: "application/json" });
	const url = URL.createObjectURL(blob);
	const a = document.createElement("a");
	a.href = url;
	a.download = `tabist-backup-${new Date().toISOString().split("T")[0]}.json`;
	a.click();
	URL.revokeObjectURL(url);
}

function triggerImport() {
	fileInput.value?.click();
}

async function handleFileImport(e: Event) {
	const target = e.target as HTMLInputElement;
	const file = target.files?.[0];
	if (!file) return;

	try {
		const text = await file.text();
		const result = parseImportData(text);
		await saveSessions(result.sessions);
		triggerToast(`Imported ${result.sessions.length} sessions!`);
	} catch (err) {
		alert(`Import failed: ${err instanceof Error ? err.message : String(err)}`);
	} finally {
		target.value = "";
	}
}

type DatePreset =
	| "all"
	| "today"
	| "yesterday"
	| "last7"
	| "thisMonth"
	| "lastMonth";

const DATE_PRESETS: { id: DatePreset; label: string }[] = [
	{ id: "all", label: "All dates" },
	{ id: "today", label: "Today" },
	{ id: "yesterday", label: "Yesterday" },
	{ id: "last7", label: "Last 7 days" },
	{ id: "thisMonth", label: "This month" },
	{ id: "lastMonth", label: "Last month" },
];

function setDatePreset(preset: DatePreset) {
	const now = new Date();
	const day = (offset: number) =>
		toLocalDateKey(
			new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset),
		);
	const label = DATE_PRESETS.find((p) => p.id === preset)?.label ?? "";
	switch (preset) {
		case "all":
			clearDateFilter();
			break;
		case "today":
			dateFrom.value = dateTo.value = day(0);
			break;
		case "yesterday":
			dateFrom.value = dateTo.value = day(-1);
			break;
		case "last7":
			dateFrom.value = day(-6);
			dateTo.value = day(0);
			break;
		case "thisMonth":
			dateFrom.value = toLocalDateKey(
				new Date(now.getFullYear(), now.getMonth(), 1),
			);
			dateTo.value = day(0);
			break;
		case "lastMonth":
			dateFrom.value = toLocalDateKey(
				new Date(now.getFullYear(), now.getMonth() - 1, 1),
			);
			dateTo.value = toLocalDateKey(
				new Date(now.getFullYear(), now.getMonth(), 0),
			);
			break;
	}
	datePresetLabel.value = preset === "all" ? "" : label;
	showDatePicker.value = false;
}

function handleCustomDateChange() {
	datePresetLabel.value = "";
	if (dateFrom.value && dateTo.value && dateFrom.value > dateTo.value) {
		[dateFrom.value, dateTo.value] = [dateTo.value, dateFrom.value];
	}
}
</script>

<template>
  <div class="tabist-root">
    <!-- Hidden file input for backup import -->
    <input
      ref="fileInput"
      type="file"
      accept=".json"
      style="display: none"
      @change="handleFileImport"
    >

    <!-- LEFT RAIL -->
    <aside class="left-rail">
      <div class="rail-header">
        <div class="brand">
          <img src="/icons/icon-48.png" class="brand-logo" alt="Tabist">
          <span class="brand-name">Tabist</span>
        </div>
      </div>

      <nav class="rail-nav" aria-label="Views">
        <button
          type="button"
          class="nav-item"
          :class="{ active: selectedFilter === 'all' && selectedTag === null }"
          @click="selectedFilter = 'all'; selectedTag = null"
        >
          <Activity :size="15" :stroke-width="1.75" class="nav-icon" />
          <span class="nav-text">Activity</span>
          <span class="nav-badge">{{ sessions.length }}</span>
        </button>

        <button
          type="button"
          class="nav-item"
          :class="{ active: selectedFilter === 'active' }"
          @click="selectedFilter = 'active'; selectedTag = null"
        >
          <Compass :size="15" :stroke-width="1.75" class="nav-icon" />
          <span class="nav-text">Active Window</span>
          <span class="nav-badge">{{ activeWindowTabs.length }}</span>
        </button>

        <button
          type="button"
          class="nav-item"
          :class="{ active: selectedFilter === 'pinned' }"
          @click="selectedFilter = 'pinned'; selectedTag = null"
        >
          <Pin :size="15" :stroke-width="1.75" class="nav-icon" />
          <span class="nav-text">Pinned</span>
          <span v-if="pinnedCount > 0" class="nav-badge">{{ pinnedCount }}</span>
        </button>

        <button
          type="button"
          class="nav-item"
          :class="{ active: selectedFilter === 'nightly' }"
          @click="selectedFilter = 'nightly'; selectedTag = null"
        >
          <Moon :size="15" :stroke-width="1.75" class="nav-icon" />
          <span class="nav-text">Nightly Sleep</span>
          <span v-if="nightlyCount > 0" class="nav-badge">{{ nightlyCount }}</span>
        </button>

        <button
          type="button"
          class="nav-item"
          :class="{ active: selectedFilter === 'starred' }"
          @click="selectedFilter = 'starred'; selectedTag = null"
        >
          <Star :size="15" :stroke-width="1.75" class="nav-icon" />
          <span class="nav-text">Starred</span>
          <span v-if="starredCount > 0" class="nav-badge">{{ starredCount }}</span>
        </button>

        <!-- Tags -->
        <template v-if="allTagsWithCounts.length > 0">
          <button
            type="button"
            class="rail-section-header"
            :aria-expanded="showTagsSection"
            @click="showTagsSection = !showTagsSection"
          >
            <ChevronDown v-if="showTagsSection" :size="12" :stroke-width="1.75" />
            <ChevronRight v-else :size="12" :stroke-width="1.75" />
            <span>Tags</span>
          </button>

          <template v-if="showTagsSection">
            <div v-if="allTagsWithCounts.length > 4" class="tag-search-container">
              <Search :size="12" :stroke-width="1.75" class="tag-search-icon" />
              <input
                v-model="tagSearch"
                type="text"
                placeholder="Filter tags"
                class="tag-search-input"
                aria-label="Filter tags"
              >
              <button
                v-if="tagSearch"
                type="button"
                class="tag-search-clear"
                aria-label="Clear tag filter"
                @click="tagSearch = ''"
              >
                <X :size="10" :stroke-width="1.75" />
              </button>
            </div>

            <div class="tags-list-nav">
              <button
                v-for="item in filteredTags"
                :key="item.tag"
                type="button"
                class="nav-item tag-item"
                :class="{ active: selectedTag === item.tag }"
                @click="selectedTag = selectedTag === item.tag ? null : item.tag"
              >
                <Tag :size="13" :stroke-width="1.75" class="nav-icon" />
                <span class="nav-text">{{ item.tag }}</span>
                <span class="nav-badge">{{ item.count }}</span>
              </button>
              <div v-if="filteredTags.length === 0" class="tags-empty">
                No matching tags
              </div>
            </div>
          </template>
        </template>
      </nav>

      <footer class="rail-footer">
        <button
          v-if="!isCurrentTabPinned"
          type="button"
          class="footer-btn btn-pin-tab"
          data-tip="Keep Tabist open as a pinned tab"
          data-tip-pos="top"
          data-tip-align="start"
          @click="handlePinCurrentTab"
        >
          <Pin :size="14" :stroke-width="1.75" />
          <span>Pin as index tab</span>
        </button>

        <div class="footer-icon-row">
          <button
            type="button"
            class="footer-icon-btn btn-settings"
            data-tip="Settings"
            data-tip-pos="top"
            data-tip-align="start"
            aria-label="Settings"
            @click="handleOpenSettings"
          >
            <SettingsIcon :size="15" :stroke-width="1.75" />
          </button>
          <button
            type="button"
            class="footer-icon-btn btn-backup"
            data-tip="Download JSON backup"
            data-tip-pos="top"
            aria-label="Download JSON backup"
            @click="handleExportAllJson"
          >
            <Download :size="15" :stroke-width="1.75" />
          </button>
          <button
            type="button"
            class="footer-icon-btn btn-import"
            data-tip="Import backup"
            data-tip-pos="top"
            aria-label="Import backup"
            @click="triggerImport"
          >
            <Upload :size="15" :stroke-width="1.75" />
          </button>
          <button
            type="button"
            class="footer-icon-btn theme-toggle-btn"
            :data-tip="resolvedTheme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'"
            data-tip-pos="top"
            :aria-label="resolvedTheme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'"
            @click="toggleTheme"
          >
            <Sun v-if="resolvedTheme === 'dark'" :size="15" :stroke-width="1.75" />
            <Moon v-else :size="15" :stroke-width="1.75" />
          </button>
          <span class="footer-stats">{{ totalTabs }} tabs</span>
        </div>
      </footer>
    </aside>

    <!-- CENTER PANE -->
    <main class="center-pane">
      <header class="top-header">
        <h2 class="view-title sr-only">
          {{ selectedFilter === 'active' ? 'Active Window' : 'Activity' }}
        </h2>

        <div class="top-header-center">
          <div class="search-bar">
            <Search :size="14" :stroke-width="1.75" class="search-icon" />

            <!-- Active date filter chip lives inside the search field -->
            <span v-if="hasDateFilter" class="date-chip">
              <Calendar :size="11" :stroke-width="1.75" />
              <span>{{ dateFilterLabel }}</span>
              <button
                type="button"
                class="clear-date-btn"
                aria-label="Clear date filter"
                @click="clearDateFilter"
              >
                <X :size="10" :stroke-width="1.75" />
              </button>
            </span>

            <input
              id="main-search-input"
              v-model="searchQuery"
              type="text"
              placeholder="Search titles, URLs and notes"
              class="search-input"
              aria-label="Search sessions and tabs"
            >
            <button
              v-if="searchQuery"
              type="button"
              class="btn-clear-search"
              aria-label="Clear search"
              @click="searchQuery = ''"
            >
              <X :size="12" :stroke-width="1.75" />
            </button>
            <kbd v-else class="search-kbd">⌘K</kbd>

            <div class="date-picker-container">
              <button
                type="button"
                class="btn-date-toggle"
                :class="{ active: hasDateFilter }"
                data-tip="Filter by date"
                data-tip-align="end"
                aria-label="Filter by date"
                aria-haspopup="dialog"
                :aria-expanded="showDatePicker"
                @click="showDatePicker = !showDatePicker"
              >
                <Calendar :size="14" :stroke-width="1.75" />
              </button>

              <div v-if="showDatePicker" class="date-popover-backdrop" @click="showDatePicker = false" />
              <div
                v-if="showDatePicker"
                class="date-popover"
                role="dialog"
                aria-label="Filter by date"
                @keydown.esc="showDatePicker = false"
              >
                <button
                  v-for="p in DATE_PRESETS"
                  :key="p.id"
                  type="button"
                  class="date-preset"
                  :class="{ active: datePresetLabel === p.label || (p.id === 'all' && !hasDateFilter) }"
                  @click="setDatePreset(p.id)"
                >
                  {{ p.label }}
                </button>
                <div class="date-range-row">
                  <label class="date-range-field">
                    <span>From</span>
                    <input
                      v-model="dateFrom"
                      type="date"
                      class="native-date-input"
                      @change="handleCustomDateChange"
                    >
                  </label>
                  <label class="date-range-field">
                    <span>To</span>
                    <input
                      v-model="dateTo"
                      type="date"
                      class="native-date-input"
                      @change="handleCustomDateChange"
                    >
                  </label>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div class="top-header-right">
          <button
            type="button"
            class="btn-find-duplicates"
            :class="{ 'has-duplicates': duplicateCount > 0 }"
            :data-tip="duplicateCount > 0 ? `${duplicateCount} duplicate URLs — review` : 'Find duplicate tabs'"
            data-tip-align="end"
            :aria-label="duplicateCount > 0 ? `${duplicateCount} duplicate URLs` : 'Find duplicate tabs'"
            @click="showDedupModal = true"
          >
            <CopyMinus :size="14" :stroke-width="1.75" class="dedup-btn-icon" />
            <span v-if="duplicateCount > 0" class="dedup-btn-badge">{{ duplicateCount }}</span>
          </button>
        </div>
      </header>

      <div class="feed-content">
        <!-- 1. ACTIVE WINDOW (the only place for Save / Sleep / Reclaim) -->
        <section
          v-if="(selectedFilter === 'all' && !searchQuery && !hasDateFilter && !selectedTag) || selectedFilter === 'active'"
          class="active-window-section"
          :class="{ 'is-drop-active': isActiveWindowDragOver, 'is-collapsed': !isActiveWindowExpanded }"
          @dragover.prevent="handleActiveWindowDragOver"
          @dragleave="handleActiveWindowDragLeave"
          @drop.prevent="handleActiveWindowDrop"
        >
          <header class="section-sticky-header active-window-header">
            <div class="header-title-area">
              <button
                type="button"
                class="collapse-btn"
                :aria-expanded="isActiveWindowExpanded"
                :aria-label="isActiveWindowExpanded ? 'Collapse active window' : 'Expand active window'"
                @click="activeWindowExpandedOverride = !isActiveWindowExpanded"
              >
                <ChevronDown v-if="isActiveWindowExpanded" :size="14" :stroke-width="1.75" />
                <ChevronRight v-else :size="14" :stroke-width="1.75" />
              </button>
              <h3 class="section-heading">Active Window</h3>
              <span class="active-badge">{{ activeWindowTabs.length }} open</span>
              <span v-if="!isActiveWindowExpanded" class="favicon-strip" aria-hidden="true">
                <template v-for="tab in activeWindowTabs.slice(0, 16)" :key="tab.id">
                  <img v-if="tab.favIconUrl" :src="tab.favIconUrl" class="strip-favicon" alt="">
                </template>
              </span>
            </div>

            <div class="contextual-action-group">
              <button
                type="button"
                class="btn-action btn-save"
                data-tip="Save these tabs as a session (⌥⇧S)"
                @click="handleSaveWindow"
              >
                <Save :size="13" :stroke-width="1.75" />
                <span>Save</span>
              </button>
              <button
                type="button"
                class="btn-action btn-sleep"
                data-tip="Save, close these tabs and start fresh (⌥⇧Z)"
                @click="handleSleepWindow"
              >
                <Moon :size="13" :stroke-width="1.75" />
                <span>Sleep</span>
              </button>
              <button
                type="button"
                class="btn-action btn-icon-only btn-discard"
                data-tip="Free memory from background tabs"
                data-tip-align="end"
                aria-label="Free memory from background tabs"
                @click="handleDiscardTabs"
              >
                <Zap :size="13" :stroke-width="1.75" />
              </button>
            </div>
          </header>

          <div
            v-if="isActiveWindowExpanded && activeWindowTabs.length > 0"
            class="active-tabs-list"
            :class="{ 'selection-active': selectedTabs.size > 0 }"
          >
            <div
              v-for="tab in activeWindowTabs"
              :key="tab.id"
              class="active-tab-row"
              :class="{ 'is-selected': tab.id && selectedTabs.has(`active:${tab.id}`), 'is-current': tab.active }"
              @click="handleActiveTabClick(tab, $event)"
            >
              <div class="tab-checkbox-wrapper" @click.stop>
                <input
                  v-if="tab.id"
                  type="checkbox"
                  class="tab-checkbox"
                  :checked="selectedTabs.has(`active:${tab.id}`)"
                  :aria-label="`Select ${tab.title || tab.url}`"
                  @click="handleToggleSelectTab('active', String(tab.id))"
                >
              </div>

              <div class="tab-leading">
                <img
                  v-if="tab.favIconUrl"
                  :src="tab.favIconUrl"
                  class="tab-favicon"
                  alt=""
                  @error="($event.target as HTMLElement).style.display = 'none'"
                >
                <Globe v-else :size="14" :stroke-width="1.75" class="tab-fallback-icon" />
              </div>

              <div class="tab-body">
                <a
                  class="tab-title"
                  :href="tab.url"
                  :title="tab.title || tab.url"
                  @click.prevent
                  @keydown.enter.prevent="handleActivateActiveTab(tab.id)"
                >{{ tab.title || tab.url }}</a>
                <span class="tab-url" :title="tab.url">{{ shortenUrl(tab.url || '', { title: tab.title }) }}</span>
                <span v-if="tab.active" class="current-indicator">current</span>
              </div>

              <div class="tab-trailing">
                <button
                  v-if="tab.id"
                  type="button"
                  class="btn-tab-action btn-detach-active-tab"
                  data-tip="Move to new window"
                  aria-label="Move to new window"
                  @click.stop="handleDetachActiveTab(tab.id)"
                >
                  <SquareArrowOutUpRight :size="12" :stroke-width="1.75" />
                </button>
                <button
                  type="button"
                  class="btn-tab-action btn-close-active-tab"
                  data-tip="Close tab"
                  data-tip-align="end"
                  aria-label="Close tab"
                  @click.stop="handleCloseActiveTab(tab.id)"
                >
                  <X :size="12" :stroke-width="1.75" />
                </button>
              </div>
            </div>
          </div>
        </section>

        <!-- 2. SAVED SESSIONS -->
        <section v-if="selectedFilter !== 'active'" class="sessions-stream">
          <div v-if="groupedSessions.length === 0" class="empty-state">
            <Compass :size="40" :stroke-width="1.5" class="empty-icon" />
            <h2 v-if="searchQuery || selectedTag || hasDateFilter">No matches</h2>
            <h2 v-else-if="selectedFilter === 'nightly'">No nightly sessions yet</h2>
            <h2 v-else>No saved sessions yet</h2>
            <p v-if="searchQuery || selectedTag || hasDateFilter">
              Try a different search, tag or date range.
            </p>
            <p v-else-if="selectedFilter === 'nightly'">
              Tabist can archive your window every night and give you a fresh start.
              Set the time in <button type="button" class="link-btn" @click="handleOpenSettings">Settings</button>.
            </p>
            <p v-else>
              Use <strong>Save</strong> in the Active Window above (or <kbd>⌥⇧S</kbd>) to keep your current tabs as a session.
              <strong>Sleep</strong> (<kbd>⌥⇧Z</kbd>) saves them and closes the window for a fresh start.
            </p>
          </div>

          <div
            v-for="group in groupedSessions"
            :id="group.id"
            :key="group.id"
            class="timeline-group"
          >
            <div class="group-milestone-header">
              <span class="group-title">{{ group.label.replace('📌 ', '') }}</span>
              <span class="group-count">
                {{ group.sessions.reduce((n, s) => n + s.tabs.length, 0) }} tabs
              </span>
            </div>

            <SessionCard
              v-for="session in group.sessions"
              :key="session.id"
              :session="session"
              :selected-tab-ids="selectedTabIds"
              :selection-mode-active="selectedTabs.size > 0"
              :search-query="searchQuery"
              :opened-tab-keys="openedTabKeys"
              @restore="handleRestoreSession"
              @delete="handleDeleteSession"
              @update-title="handleUpdateTitle"
              @toggle-pin="handleTogglePin"
              @toggle-star-session="handleToggleStarSession"
              @update-color="handleUpdateSessionColor"
              @sync-karakeep="handleSyncKarakeep"
              @add-tag="handleAddTag"
              @remove-tag="handleRemoveTag"
              @remove-tab="handleRemoveTab"
              @open-tab="handleOpenTab"
              @update-tab-note="handleUpdateTabNote"
              @toggle-star-tab="handleToggleStarTab"
              @move-tab="handleMoveTab"
              @toggle-select-tab="handleToggleSelectTab"
              @select-tab-range="handleSelectTabRange"
              @toggle-select-session="handleToggleSelectSession"
            />
          </div>
        </section>
      </div>
    </main>

    <DeduplicationModal
      v-if="showDedupModal"
      :active-window-tabs="activeWindowTabs"
      :sessions="sessions"
      @close="showDedupModal = false"
      @refresh-active="refreshActiveWindow"
      @refresh-sessions="refreshSessions"
    />

    <!-- Floating Batch Action Bar -->
    <transition name="slide-up">
      <div v-if="selectedTabs.size > 0" class="batch-action-bar">
        <div class="batch-count-badge">
          <CheckSquare :size="14" :stroke-width="1.75" />
          <span>{{ selectedTabs.size }} tab{{ selectedTabs.size > 1 ? 's' : '' }} selected</span>
        </div>

        <div class="batch-actions-group">
          <button
            type="button"
            class="btn-batch btn-batch-window"
            @click="handleBatchOpenInWindow"
          >
            <ExternalLink :size="13" :stroke-width="1.75" />
            <span>Open in window</span>
          </button>

          <div class="batch-move-dropdown-wrapper">
            <button
              type="button"
              class="btn-batch btn-batch-move"
              @click="showBatchMoveMenu = !showBatchMoveMenu"
            >
              <FolderInput :size="13" :stroke-width="1.75" />
              <span>Move to…</span>
            </button>
            <div v-if="showBatchMoveMenu" class="batch-move-menu" @click.stop>
              <button
                type="button"
                class="move-menu-item"
                @click="handleBatchMove('new')"
              >
                <Plus :size="12" :stroke-width="1.75" />
                <span>New session</span>
              </button>
              <div class="move-menu-divider" />
              <button
                v-for="s in sessions"
                :key="s.id"
                type="button"
                class="move-menu-item"
                @click="handleBatchMove(s.id)"
              >
                <span class="move-session-title">{{ s.title }}</span>
                <span class="move-session-count">({{ s.tabs.length }})</span>
              </button>
            </div>
          </div>

          <div class="batch-move-dropdown-wrapper">
            <button
              type="button"
              class="btn-batch btn-batch-export"
              aria-haspopup="menu"
              :aria-expanded="showBatchCopyMenu"
              @click="showBatchCopyMenu = !showBatchCopyMenu"
            >
              <Copy :size="13" :stroke-width="1.75" />
              <span>Copy as…</span>
            </button>
            <div v-if="showBatchCopyMenu" class="batch-move-menu" role="menu" @click.stop>
              <button
                v-for="f in BATCH_COPY_FORMATS"
                :key="f.id"
                type="button"
                role="menuitem"
                class="move-menu-item batch-copy-item"
                @click="handleBatchExport(f.id)"
              >
                {{ f.label }}
              </button>
            </div>
          </div>

          <button
            type="button"
            class="btn-batch btn-batch-delete"
            @click="handleBatchDelete"
          >
            <Trash2 :size="13" :stroke-width="1.75" />
            <span>Delete</span>
          </button>

          <button
            type="button"
            class="btn-batch-close"
            data-tip="Clear selection (Esc)"
            data-tip-pos="top"
            data-tip-align="end"
            aria-label="Clear selection"
            @click="clearSelection"
          >
            <X :size="14" :stroke-width="1.75" />
          </button>
        </div>
      </div>
    </transition>

    <TimelineScrobbler :groups="groupedSessions" />

    <transition name="fade">
      <div
        v-if="showSyncToast"
        class="global-toast"
        role="status"
        @mouseenter="pauseToastTimer"
        @mouseleave="startToastTimer"
        @focusin="pauseToastTimer"
        @focusout="startToastTimer"
      >
        <Check :size="14" :stroke-width="1.75" class="toast-check" />
        <span>{{ syncToast }}</span>
        <button
          v-if="toastUndo"
          type="button"
          class="toast-undo-btn"
          @click="handleToastUndo"
        >
          <Undo2 :size="13" :stroke-width="1.75" />
          <span>Undo</span>
        </button>
      </div>
    </transition>
  </div>
</template>

<style>
@import "../styles/theme.css";

/* App Shell Layout */
html {
  scrollbar-width: none; /* the timeline scrobbler is the scrollbar */
}
html::-webkit-scrollbar {
  display: none;
}

.tabist-root {
  display: flex;
  min-height: 100vh;
  background-color: var(--bg-app);
  color: var(--text-primary);
}

/* LEFT RAIL */
.left-rail {
  width: 208px;
  min-width: 208px;
  background: var(--bg-sidebar);
  display: flex;
  flex-direction: column;
  position: sticky;
  top: 0;
  height: 100vh;
  z-index: 20;
}

.rail-header {
  height: var(--header-height);
  padding: 0 18px;
  display: flex;
  align-items: center;
}

.brand {
  display: flex;
  align-items: center;
  gap: 9px;
}

.brand-logo {
  width: 20px;
  height: 20px;
}

.brand-name {
  font-size: 15px;
  font-weight: 700;
  letter-spacing: -0.01em;
  color: var(--text-primary);
}

.rail-nav {
  flex: 1;
  overflow-y: auto;
  padding: 4px 10px 12px;
  display: flex;
  flex-direction: column;
  gap: 1px;
}

.nav-item {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 7px 10px;
  background: transparent;
  border: none;
  color: var(--text-secondary);
  border-radius: 6px;
  font-size: 13px;
  font-weight: 500;
  cursor: pointer;
  text-align: left;
  width: 100%;
}

.nav-item:hover {
  background: var(--bg-surface-hover);
  color: var(--text-primary);
}

.nav-item.active {
  background: var(--bg-active-pill);
  color: var(--accent-text);
  font-weight: 600;
}

.nav-icon {
  flex-shrink: 0;
  color: inherit;
}

.nav-text {
  flex: 1;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.nav-badge {
  font-size: 11px;
  color: var(--text-muted);
  font-variant-numeric: tabular-nums;
}

.rail-section-header {
  display: flex;
  align-items: center;
  gap: 4px;
  margin-top: 18px;
  padding: 4px 10px 6px;
  background: transparent;
  border: none;
  font-size: 11px;
  font-weight: 600;
  color: var(--text-muted);
  cursor: pointer;
  text-align: left;
}

.rail-section-header:hover {
  color: var(--text-primary);
}

.tag-search-container {
  position: relative;
  margin: 0 4px 6px;
}

.tag-search-input {
  width: 100%;
  background: var(--bg-input);
  border: 1px solid var(--border-subtle);
  border-radius: 5px;
  padding: 4px 20px 4px 24px;
  font-size: 11px;
  color: var(--text-primary);
  outline: none;
}

.tag-search-input:focus {
  border-color: var(--accent);
}

.tag-search-icon {
  position: absolute;
  left: 7px;
  top: 50%;
  transform: translateY(-50%);
  color: var(--text-muted);
}

.tag-search-clear {
  position: absolute;
  right: 5px;
  top: 50%;
  transform: translateY(-50%);
  background: transparent;
  border: none;
  color: var(--text-muted);
  cursor: pointer;
  padding: 2px;
}

.tags-list-nav {
  display: flex;
  flex-direction: column;
  gap: 1px;
}

.tag-item {
  padding-top: 5px;
  padding-bottom: 5px;
  font-size: 12px;
}

.tags-empty {
  font-size: 11px;
  color: var(--text-muted);
  padding: 6px 10px;
}

/* Rail Footer: one row of icon buttons */
.rail-footer {
  padding: 8px 10px 10px;
  display: flex;
  flex-direction: column;
  gap: 4px;
  background: var(--bg-sidebar);
}

.footer-btn {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 7px 10px;
  background: transparent;
  border: none;
  color: var(--text-secondary);
  border-radius: 6px;
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  text-align: left;
  width: 100%;
}

.btn-pin-tab {
  color: var(--accent-text);
  background: var(--bg-active-pill);
}

.btn-pin-tab:hover {
  background: var(--bg-surface-hover);
}

.footer-icon-row {
  display: flex;
  align-items: center;
  gap: 2px;
}

.footer-icon-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 30px;
  height: 30px;
  background: transparent;
  border: none;
  color: var(--text-muted);
  border-radius: 6px;
  cursor: pointer;
}

.footer-icon-btn:hover {
  background: var(--bg-surface-hover);
  color: var(--text-primary);
}

.footer-stats {
  margin-left: auto;
  font-size: 11px;
  color: var(--text-muted);
  font-variant-numeric: tabular-nums;
}

/* CENTER PANE */
.center-pane {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  padding-right: 44px; /* room for the thin scrobbler */
}

/* STICKY TOP HEADER: search is the focus */
.top-header {
  position: sticky;
  top: 0;
  height: var(--header-height);
  z-index: 30;
  background: var(--bg-surface-glass);
  backdrop-filter: blur(14px);
  -webkit-backdrop-filter: blur(14px);
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 0 24px 0 16px;
}

.top-header-center {
  display: flex;
  align-items: center;
  flex: 1;
  max-width: 640px;
}

.search-bar {
  position: relative;
  flex: 1;
  display: flex;
  align-items: center;
  gap: 6px;
  background: var(--bg-input);
  border: 1px solid var(--border-color);
  border-radius: 8px;
  padding: 0 4px 0 32px;
  transition: border-color 0.15s ease, box-shadow 0.15s ease;
}

.search-bar:focus-within {
  border-color: var(--accent);
  box-shadow: 0 0 0 2px var(--focus-ring);
}

.search-icon {
  position: absolute;
  left: 11px;
  color: var(--text-muted);
  pointer-events: none;
}

.search-input {
  flex: 1;
  min-width: 0;
  background: transparent;
  border: none;
  padding: 7px 0;
  font-size: 13px;
  color: var(--text-primary);
  outline: none;
}

.search-input:focus-visible {
  outline: none;
}

.search-kbd {
  background: var(--bg-surface-elevated);
  border: 1px solid var(--border-subtle);
  color: var(--text-muted);
  font-size: 10px;
  font-family: inherit;
  padding: 1px 4px;
  border-radius: 3px;
  pointer-events: none;
}

.btn-clear-search {
  background: transparent;
  border: none;
  color: var(--text-muted);
  cursor: pointer;
  padding: 3px;
  display: flex;
  align-items: center;
  border-radius: 3px;
}

.btn-clear-search:hover {
  color: var(--text-primary);
}

.date-chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  flex-shrink: 0;
  background: var(--bg-active-pill);
  color: var(--accent-text);
  font-size: 11px;
  font-weight: 500;
  padding: 2px 4px 2px 6px;
  border-radius: 4px;
  white-space: nowrap;
}

.clear-date-btn {
  background: transparent;
  border: none;
  color: inherit;
  cursor: pointer;
  padding: 1px;
  display: flex;
  border-radius: 3px;
}

/* Date Picker */
.date-picker-container {
  position: relative;
  display: flex;
}

.btn-date-toggle {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  background: transparent;
  border: none;
  color: var(--text-muted);
  border-radius: 6px;
  cursor: pointer;
}

.btn-date-toggle:hover {
  background: var(--bg-surface-hover);
  color: var(--text-primary);
}

.btn-date-toggle.active {
  color: var(--accent-text);
}

.date-popover-backdrop {
  position: fixed;
  inset: 0;
  z-index: 99;
}

.date-popover {
  position: absolute;
  top: calc(100% + 8px);
  right: -4px;
  z-index: 100;
  width: 240px;
  background: var(--bg-surface);
  border: 1px solid var(--border-color);
  border-radius: 8px;
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.18);
  padding: 4px;
  display: flex;
  flex-direction: column;
}

.date-preset {
  padding: 6px 10px;
  background: transparent;
  border: none;
  border-radius: 5px;
  color: var(--text-primary);
  font-size: 12px;
  text-align: left;
  cursor: pointer;
}

.date-preset:hover {
  background: var(--bg-surface-hover);
}

.date-preset.active {
  color: var(--accent-text);
  font-weight: 600;
}

.date-range-row {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 6px;
  padding: 8px 6px 4px;
  margin-top: 4px;
  box-shadow: inset 0 1px 0 var(--border-subtle);
}

.date-range-field {
  display: flex;
  flex-direction: column;
  gap: 2px;
  font-size: 10px;
  color: var(--text-muted);
}

.native-date-input {
  width: 100%;
  background: var(--bg-input);
  border: 1px solid var(--border-color);
  color: var(--text-primary);
  padding: 3px 4px;
  border-radius: 4px;
  font-size: 11px;
  color-scheme: light dark;
}

.top-header-right {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-left: auto;
}

/* Find Duplicates: icon only, badge when there is something to do */
.btn-find-duplicates {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 30px;
  min-width: 30px;
  justify-content: center;
  background: transparent;
  border: none;
  color: var(--text-muted);
  padding: 0 6px;
  border-radius: 6px;
  font-size: 12px;
  cursor: pointer;
}

.btn-find-duplicates:hover {
  color: var(--text-primary);
  background: var(--bg-surface-hover);
}

.btn-find-duplicates.has-duplicates {
  color: var(--accent-text);
}

.dedup-btn-icon {
  flex-shrink: 0;
}

.dedup-btn-badge {
  background: var(--accent-strong);
  color: var(--on-accent);
  font-size: 10px;
  font-weight: 600;
  padding: 1px 6px;
  border-radius: 10px;
  line-height: 1.2;
}

/* FEED CONTENT */
.feed-content {
  display: flex;
  flex-direction: column;
  width: 100%;
  max-width: 1120px;
  padding-bottom: 96px;
}

/* 1. ACTIVE WINDOW SECTION */
.active-window-section {
  display: flex;
  flex-direction: column;
  margin: 4px 16px 24px 16px;
  padding-bottom: 6px;
  background: var(--bg-sidebar);
  border-radius: 10px;
}

.active-window-section.is-collapsed {
  padding-bottom: 0;
}

.active-window-section.is-drop-active {
  outline: 2px dashed var(--accent);
  outline-offset: -2px;
}

.section-sticky-header {
  position: sticky;
  top: var(--header-height);
  z-index: 15;
  background: var(--bg-sidebar);
  border-radius: 10px;
  padding: 8px 12px 8px 8px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.header-title-area {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.collapse-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  background: transparent;
  border: none;
  color: var(--text-muted);
  cursor: pointer;
  border-radius: 4px;
  flex-shrink: 0;
}

.collapse-btn:hover {
  background: var(--bg-surface-hover);
  color: var(--text-primary);
}

.section-heading {
  margin: 0;
  font-size: 14px;
  font-weight: 600;
  color: var(--text-primary);
  white-space: nowrap;
}

.active-badge {
  font-size: 12px;
  color: var(--text-muted);
  white-space: nowrap;
}

.favicon-strip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  margin-left: 4px;
  min-width: 0;
  overflow: hidden;
}

.strip-favicon {
  width: 14px;
  height: 14px;
  border-radius: 2px;
  flex-shrink: 0;
}

.contextual-action-group {
  display: flex;
  align-items: center;
  gap: 4px;
  flex-shrink: 0;
}

.btn-action {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 5px 10px;
  background: transparent;
  color: var(--text-secondary);
  border: none;
  border-radius: 6px;
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
}

.btn-action:hover {
  background: var(--bg-surface-hover);
  color: var(--text-primary);
}

.btn-action.btn-icon-only {
  padding: 5px 7px;
}

.btn-save {
  background: var(--accent-strong);
  color: var(--on-accent);
}

.btn-save:hover {
  background: var(--accent-strong);
  color: var(--on-accent);
  filter: brightness(1.1);
}

.btn-sleep {
  margin-left: 6px;
}

/* Active Tabs List: one line per tab */
.active-tabs-list {
  display: flex;
  flex-direction: column;
}

.active-tab-row {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 30px;
  padding: 3px 12px 3px 8px;
  margin: 0 6px;
  border-radius: 6px;
  cursor: pointer;
}

.active-tab-row:hover {
  background: var(--bg-surface-hover);
}

.active-tab-row.is-selected {
  background: var(--bg-active-pill);
}

.tab-checkbox-wrapper {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  flex-shrink: 0;
  opacity: 0;
  transition: opacity 0.12s ease;
}

.active-tab-row:hover .tab-checkbox-wrapper,
.active-tab-row:focus-within .tab-checkbox-wrapper,
.active-tab-row.is-selected .tab-checkbox-wrapper,
.active-tabs-list.selection-active .tab-checkbox-wrapper {
  opacity: 1;
}

.tab-leading {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 16px;
  height: 16px;
  flex-shrink: 0;
}

.tab-favicon {
  width: 16px;
  height: 16px;
  border-radius: 2px;
}

.tab-fallback-icon {
  color: var(--text-muted);
}

.active-tab-row .tab-body {
  display: flex;
  align-items: baseline;
  gap: 10px;
  min-width: 0;
  flex: 1;
}

.active-tab-row .tab-title {
  font-size: 13px;
  color: var(--text-primary);
  text-decoration: none;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  min-width: 0;
  flex: 0 1 auto;
}

.active-tab-row:hover .tab-title {
  color: var(--accent-text);
}

.active-tab-row .tab-url {
  font-size: 11.5px;
  color: var(--text-muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  flex: 0 1 auto;
  min-width: 80px;
  max-width: 45%;
}

.active-tab-row:hover .tab-url,
.active-tab-row.is-selected .tab-url {
  color: var(--text-secondary);
}

.current-indicator {
  font-size: 10px;
  color: var(--accent-text);
  font-weight: 600;
  flex-shrink: 0;
}

.active-tab-row .tab-trailing {
  display: flex;
  align-items: center;
  gap: 2px;
  flex-shrink: 0;
}

.active-tab-row .btn-tab-action {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  background: transparent;
  border: none;
  color: var(--text-muted);
  border-radius: 4px;
  cursor: pointer;
  opacity: 0;
}

.active-tab-row:hover .btn-tab-action,
.active-tab-row:focus-within .btn-tab-action {
  opacity: 1;
}

.active-tab-row .btn-tab-action:hover {
  background: var(--bg-app);
  color: var(--text-primary);
}

.active-tab-row .btn-close-active-tab:hover {
  background: var(--danger-bg);
  color: var(--danger);
}

@media (hover: none) {
  .active-tab-row .btn-tab-action {
    opacity: 1;
  }
}

/* 2. CHRONOLOGICAL SESSIONS STREAM */
/* 13px + 3px session color border puts session chevrons on the 16px axis */
.sessions-stream {
  display: flex;
  flex-direction: column;
  padding-left: 13px;
}

.timeline-group + .timeline-group {
  margin-top: 20px;
}

.group-milestone-header {
  display: flex;
  align-items: baseline;
  gap: 8px;
  padding: 10px 24px 6px 3px;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--text-secondary);
}

.group-count {
  font-weight: 500;
  letter-spacing: 0;
  text-transform: none;
  color: var(--text-muted);
}

.empty-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 72px 24px;
  text-align: center;
  color: var(--text-muted);
}

.empty-icon {
  margin-bottom: 14px;
  opacity: 0.5;
  color: var(--accent);
}

.empty-state h2 {
  font-size: 16px;
  color: var(--text-primary);
  margin: 0 0 8px;
}

.empty-state p {
  font-size: 13px;
  max-width: 420px;
  line-height: 1.6;
  margin: 0;
}

.empty-state kbd {
  font-family: inherit;
  font-size: 11px;
  background: var(--bg-surface-elevated);
  border: 1px solid var(--border-subtle);
  border-radius: 3px;
  padding: 0 4px;
}

.link-btn {
  background: none;
  border: none;
  padding: 0;
  color: var(--accent-text);
  font: inherit;
  cursor: pointer;
  text-decoration: underline;
}

/* Floating Toast (with optional Undo) */
.global-toast {
  position: fixed;
  bottom: 24px;
  left: 50%;
  transform: translateX(-50%);
  background: var(--tooltip-bg);
  color: var(--tooltip-fg);
  padding: 8px 10px 8px 14px;
  border-radius: 8px;
  box-shadow: 0 6px 20px rgba(0, 0, 0, 0.25);
  font-size: 13px;
  font-weight: 500;
  display: flex;
  align-items: center;
  gap: 8px;
  z-index: 999;
}

.toast-check {
  color: var(--success);
}

.toast-undo-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  margin-left: 6px;
  background: transparent;
  border: none;
  color: #7dd3fc;
  font: inherit;
  font-weight: 600;
  padding: 2px 6px;
  border-radius: 4px;
  cursor: pointer;
}

.toast-undo-btn:hover {
  background: rgba(127, 127, 127, 0.2);
}

.fade-enter-active,
.fade-leave-active {
  transition: opacity 0.2s ease, transform 0.2s ease;
}

.fade-enter-from,
.fade-leave-to {
  opacity: 0;
  transform: translate(-50%, 8px);
}

/* Floating Batch Action Bar */
.batch-action-bar {
  position: fixed;
  bottom: 28px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 100;
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 8px 16px 8px 20px;
  background: var(--bg-surface-glass);
  backdrop-filter: blur(16px);
  -webkit-backdrop-filter: blur(16px);
  border: 1px solid var(--border-color);
  border-radius: 9999px;
  box-shadow: 0 10px 25px -5px rgba(0, 0, 0, 0.2), 0 8px 10px -6px rgba(0, 0, 0, 0.15);
}

.batch-count-badge {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
  font-weight: 600;
  color: var(--text-primary);
  white-space: nowrap;
}

.batch-actions-group {
  display: flex;
  align-items: center;
  gap: 8px;
}

.btn-batch {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 12px;
  background: var(--bg-surface-elevated);
  border: 1px solid var(--border-subtle);
  border-radius: 9999px;
  font-size: 12px;
  font-weight: 500;
  color: var(--text-primary);
  cursor: pointer;
  transition: all 0.15s ease;
  white-space: nowrap;
}

.btn-batch:hover {
  background: var(--bg-surface-hover);
  border-color: var(--border-hover);
  color: var(--accent-text);
}

.btn-batch-delete:hover {
  border-color: #f87171;
  color: #f87171;
  background: rgba(248, 113, 113, 0.1);
}

.btn-batch-close {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  background: transparent;
  border: 1px solid transparent;
  border-radius: 50%;
  color: var(--text-muted);
  cursor: pointer;
  transition: all 0.15s ease;
}

.btn-batch-close:hover {
  background: var(--bg-surface-hover);
  color: var(--text-primary);
}

.batch-move-dropdown-wrapper {
  position: relative;
}

.batch-move-menu {
  position: absolute;
  bottom: calc(100% + 8px);
  left: 0;
  min-width: 200px;
  max-height: 260px;
  overflow-y: auto;
  background: var(--bg-surface-elevated);
  border: 1px solid var(--border-color);
  border-radius: 8px;
  box-shadow: 0 10px 20px rgba(0, 0, 0, 0.2);
  padding: 4px;
  display: flex;
  flex-direction: column;
  gap: 2px;
  z-index: 101;
}

.move-menu-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 7px 10px;
  background: transparent;
  border: none;
  border-radius: 6px;
  font-size: 12px;
  color: var(--text-primary);
  cursor: pointer;
  text-align: left;
  transition: background 0.12s ease;
}

.move-menu-item:hover {
  background: var(--bg-surface-hover);
  color: var(--accent-text);
}

.move-session-title {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  flex: 1;
}

.move-session-count {
  font-size: 11px;
  color: var(--text-muted);
}

.move-menu-divider {
  height: 1px;
  background: var(--border-subtle);
  margin: 4px 0;
}

/* Slide up animation */
.slide-up-enter-active,
.slide-up-leave-active {
  transition: all 0.25s cubic-bezier(0.16, 1, 0.3, 1);
}

.slide-up-enter-from,
.slide-up-leave-to {
  transform: translate(-50%, 20px);
  opacity: 0;
}
</style>
