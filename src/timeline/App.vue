<script setup lang="ts">
import {
	Activity,
	Calendar,
	Check,
	Clock,
	Compass,
	Copy,
	Download,
	ExternalLink,
	FolderSync,
	Globe,
	Layers,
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
import type { Session, TabGroupColor } from "../types/session";
import { parseImportData } from "../utils/importer";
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
const selectedDate = ref<string>(""); // YYYY-MM-DD
const showDatePicker = ref(false);
const tagSearch = ref("");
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
	pollTimer = setInterval(refreshActiveWindow, 3000);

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
	if (typeof chrome !== "undefined" && chrome.tabs?.onUpdated) {
		chrome.tabs.onUpdated.removeListener(handleTabUpdated);
	}
	window.removeEventListener("keydown", handleGlobalKeyDown);
});

function handleGlobalKeyDown(e: KeyboardEvent) {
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

		// Date filter (YYYY-MM-DD)
		if (selectedDate.value) {
			const sDate = new Date(session.createdAt).toISOString().split("T")[0];
			if (sDate !== selectedDate.value) return false;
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

	for (const s of unpinned) {
		if (s.createdAt >= startOfToday) {
			dateGroups[0].sessions.push(s);
		} else if (s.createdAt >= startOfYesterday) {
			dateGroups[1].sessions.push(s);
		} else if (s.createdAt >= startOfThisWeek) {
			dateGroups[2].sessions.push(s);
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

function triggerToast(msg: string) {
	syncToast.value = msg;
	showSyncToast.value = true;
	setTimeout(() => {
		showSyncToast.value = false;
	}, 2500);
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
	}
}

async function handleDeleteSession(sessionId: string) {
	if (confirm("Are you sure you want to delete this session?")) {
		await deleteSession(sessionId);
		triggerToast("Session deleted");
	}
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
		const newTabs = session.tabs.filter((t) => t.id !== tabId);
		if (newTabs.length === 0) {
			await deleteSession(sessionId);
		} else {
			await updateSession(sessionId, { tabs: newTabs });
		}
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

function handleOpenTab(url: string) {
	if (typeof chrome !== "undefined" && chrome.tabs?.create) {
		chrome.tabs.create({ url, active: true });
	} else {
		window.open(url, "_blank");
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

function setDatePreset(daysAgo: number) {
	if (daysAgo === -1) {
		selectedDate.value = "";
	} else {
		const d = new Date();
		d.setDate(d.getDate() - daysAgo);
		selectedDate.value = d.toISOString().split("T")[0];
	}
	showDatePicker.value = false;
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

    <!-- LEFT RAIL (Better History Style Navigation) -->
    <aside class="left-rail">
      <!-- Top Brand -->
      <div class="rail-header">
        <div class="brand">
          <img src="/icons/icon-48.png" class="brand-logo" alt="Tabist">
          <span class="brand-name">Tabist</span>
        </div>
      </div>

      <!-- Main Navigation Menu -->
      <nav class="rail-nav">
        <button
          type="button"
          class="nav-item"
          :class="{ active: selectedFilter === 'all' && selectedTag === null }"
          @click="selectedFilter = 'all'; selectedTag = null"
        >
          <Activity :size="15" class="nav-icon" />
          <span class="nav-text">Activity</span>
          <span class="nav-badge">{{ sessions.length }}</span>
        </button>

        <button
          type="button"
          class="nav-item"
          :class="{ active: selectedFilter === 'active' }"
          @click="selectedFilter = 'active'; selectedTag = null"
        >
          <Compass :size="15" class="nav-icon" />
          <span class="nav-text">Active Window</span>
          <span class="nav-badge">{{ activeWindowTabs.length }}</span>
        </button>

        <button
          type="button"
          class="nav-item"
          :class="{ active: selectedFilter === 'pinned' }"
          @click="selectedFilter = 'pinned'; selectedTag = null"
        >
          <Pin :size="15" class="nav-icon" />
          <span class="nav-text">Pinned</span>
          <span v-if="pinnedCount > 0" class="nav-badge accent">{{ pinnedCount }}</span>
        </button>

        <button
          type="button"
          class="nav-item"
          :class="{ active: selectedFilter === 'nightly' }"
          @click="selectedFilter = 'nightly'; selectedTag = null"
        >
          <Moon :size="15" class="nav-icon" />
          <span class="nav-text">Nightly Sleep</span>
          <span v-if="nightlyCount > 0" class="nav-badge">{{ nightlyCount }}</span>
        </button>

        <button
          type="button"
          class="nav-item"
          :class="{ active: selectedFilter === 'starred' }"
          @click="selectedFilter = 'starred'; selectedTag = null"
        >
          <Star :size="15" class="nav-icon" />
          <span class="nav-text">Starred</span>
          <span v-if="starredCount > 0" class="nav-badge accent">{{ starredCount }}</span>
        </button>

        <div class="nav-divider" />

        <!-- Tags Section with Quick Filter -->
        <div class="rail-section-header">
          <span>Tags</span>
        </div>

        <div v-if="allTagsWithCounts.length > 4" class="tag-search-container">
          <Search :size="12" class="tag-search-icon" />
          <input
            v-model="tagSearch"
            type="text"
            placeholder="Search tags..."
            class="tag-search-input"
          >
          <button
            v-if="tagSearch"
            type="button"
            class="tag-search-clear"
            @click="tagSearch = ''"
          >
            <X :size="10" />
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
            <Tag :size="13" class="nav-icon" />
            <span class="nav-text">#{{ item.tag }}</span>
            <span class="nav-badge">{{ item.count }}</span>
          </button>
          <div v-if="filteredTags.length === 0" class="tags-empty">
            No matching tags
          </div>
        </div>
      </nav>

      <!-- Sticky Bottom Footer (Settings, Backup, Theme) -->
      <footer class="rail-footer">
        <button
          v-if="!isCurrentTabPinned"
          type="button"
          class="footer-btn btn-pin-tab"
          title="Pin Tabist as your permanent index tab"
          @click="handlePinCurrentTab"
        >
          <Pin :size="14" />
          <span>Pin Tab</span>
        </button>

        <button
          type="button"
          class="footer-btn"
          title="Backup & Restore JSON"
          @click="handleExportAllJson"
        >
          <Download :size="14" />
          <span>Advanced Export</span>
        </button>

        <button
          type="button"
          class="footer-btn btn-settings"
          title="Open Settings in dedicated tab"
          @click="handleOpenSettings"
        >
          <SettingsIcon :size="14" />
          <span>Settings</span>
        </button>

        <div class="footer-bottom-row">
          <button
            type="button"
            class="theme-toggle-btn"
            :title="`Current: ${theme} (${resolvedTheme}). Click to toggle.`"
            @click="toggleTheme"
          >
            <Sun v-if="resolvedTheme === 'dark'" :size="14" />
            <Moon v-else :size="14" />
            <span>{{ resolvedTheme === 'dark' ? 'Dark' : 'Light' }}</span>
          </button>
          <span class="footer-stats">{{ totalTabs }} tabs</span>
        </div>
      </footer>
    </aside>

    <!-- CENTER PANE (Sticky Header & Clean Borderless Feed) -->
    <main class="center-pane">
      <!-- Sticky Top Header: Title, Search, Date Picker -->
      <header class="top-header">
        <div class="top-header-left">
          <h2 class="view-title">
            {{ selectedFilter === 'active' ? 'Active Window' : 'Activity' }}
          </h2>
        </div>

        <div class="top-header-center">
          <!-- Search Bar with ⌘K Hint -->
          <div class="search-bar">
            <Search :size="14" class="search-icon" />
            <input
              id="main-search-input"
              v-model="searchQuery"
              type="text"
              placeholder="Search title or URL"
              class="search-input"
            >
            <kbd class="search-kbd">⌘K</kbd>
            <button
              v-if="searchQuery"
              type="button"
              class="btn-clear-search"
              @click="searchQuery = ''"
            >
              <X :size="12" />
            </button>
          </div>

          <!-- Date Filter Popover (Better History style) -->
          <div class="date-picker-container">
            <button
              type="button"
              class="btn-date-toggle"
              :class="{ active: selectedDate }"
              @click="showDatePicker = !showDatePicker"
            >
              <span class="date-text">{{ selectedDate || 'All Dates' }}</span>
              <Calendar :size="14" class="date-icon" />
            </button>

            <div v-if="showDatePicker" class="date-popover-backdrop" @click="showDatePicker = false" />
            <div v-if="showDatePicker" class="date-popover">
              <div class="date-popover-title">Filter by Date</div>
              <button type="button" class="date-preset" @click="setDatePreset(-1)">All Dates</button>
              <button type="button" class="date-preset" @click="setDatePreset(0)">Today</button>
              <button type="button" class="date-preset" @click="setDatePreset(1)">Yesterday</button>
              <button type="button" class="date-preset" @click="setDatePreset(7)">Last 7 Days</button>
              <div class="date-input-row">
                <input
                  v-model="selectedDate"
                  type="date"
                  class="native-date-input"
                  @change="showDatePicker = false"
                >
              </div>
            </div>
          </div>

          <!-- Find Duplicates Button -->
          <button
            type="button"
            class="btn-find-duplicates"
            :class="{ 'has-duplicates': duplicateCount > 0 }"
            title="Scan for duplicate tabs across open windows and sessions"
            @click="showDedupModal = true"
          >
            <Layers :size="14" class="dedup-btn-icon" />
            <span class="dedup-btn-label">Find Duplicates</span>
            <span v-if="duplicateCount > 0" class="dedup-btn-badge">{{ duplicateCount }}</span>
          </button>
        </div>

        <div class="top-header-right">
          <!-- Clean space: settings gear is strictly at bottom-left sticky! -->
          <button
            v-if="!isCurrentTabPinned"
            type="button"
            class="header-pin-btn"
            title="Pin Tabist as your permanent index tab"
            @click="handlePinCurrentTab"
          >
            <Pin :size="13" />
            <span>Pin Tab</span>
          </button>
          <div v-if="selectedDate" class="active-date-badge">
            <span>{{ selectedDate }}</span>
            <button type="button" class="clear-date-btn" @click="selectedDate = ''">
              <X :size="11" />
            </button>
          </div>
        </div>
      </header>

      <!-- FEED CONTENT -->
      <div class="feed-content">
        <!-- 1. ACTIVE WINDOW INSPECTOR (Contextual Header & Action Buttons) -->
        <section
          v-if="selectedFilter === 'all' || selectedFilter === 'active'"
          class="active-window-section"
          :class="{ 'is-drop-active': isActiveWindowDragOver }"
          @dragover.prevent="handleActiveWindowDragOver"
          @dragleave="handleActiveWindowDragLeave"
          @drop.prevent="handleActiveWindowDrop"
        >
          <header class="section-sticky-header active-window-header">
            <div class="header-title-area">
              <h3 class="section-heading">Active Window</h3>
              <span class="active-badge">{{ activeWindowTabs.length }} tabs open</span>
            </div>

            <!-- Action buttons where Better History put [Export CSV] [Export HTML] -->
            <div class="contextual-action-group">
              <button
                type="button"
                class="btn-action btn-save"
                title="Snapshot active window tabs into saved session (Alt+Shift+S)"
                @click="handleSaveWindow"
              >
                <Save :size="13" />
                <span>Save Window</span>
              </button>

              <button
                type="button"
                class="btn-action btn-sleep"
                title="Archive active window tabs and reset to fresh window (Alt+Shift+Z)"
                @click="handleSleepWindow"
              >
                <Moon :size="13" />
                <span>Sleep Window</span>
              </button>

              <button
                type="button"
                class="btn-action btn-discard"
                title="Discard inactive background tabs to reclaim memory"
                @click="handleDiscardTabs"
              >
                <Zap :size="13" />
                <span>Reclaim RAM</span>
              </button>
            </div>
          </header>

          <!-- Active Tabs List -->
          <div v-if="activeWindowTabs.length > 0" class="active-tabs-list">
            <div
              v-for="tab in activeWindowTabs"
              :key="tab.id"
              class="active-tab-row"
              @click="handleActivateActiveTab(tab.id)"
            >
              <div class="tab-leading">
                <img
                  v-if="tab.favIconUrl"
                  :src="tab.favIconUrl"
                  class="tab-favicon"
                  alt=""
                  @error="($event.target as HTMLElement).style.display = 'none'"
                >
                <Globe v-else :size="14" class="tab-fallback-icon" />
              </div>

              <div class="tab-body">
                <div class="tab-main-line">
                  <span class="tab-title" :title="tab.title || tab.url">{{ tab.title || tab.url }}</span>
                  <span v-if="tab.active" class="current-indicator">Current</span>
                </div>
                <div class="tab-sub-line" :title="tab.url">
                  {{ tab.url }}
                </div>
              </div>

              <div class="tab-trailing">
                <button
                  v-if="tab.id"
                  type="button"
                  class="btn-detach-active-tab"
                  title="Detach Tab to New Window"
                  @click.stop="handleDetachActiveTab(tab.id)"
                >
                  <SquareArrowOutUpRight :size="12" />
                </button>
                <button
                  type="button"
                  class="btn-close-active-tab"
                  title="Close Tab"
                  @click.stop="handleCloseActiveTab(tab.id)"
                >
                  <X :size="12" />
                </button>
              </div>
            </div>
          </div>
        </section>

        <!-- 2. CHRONOLOGICAL SAVED SESSIONS (Clean Borderless Feed) -->
        <section v-if="selectedFilter !== 'active'" class="sessions-stream">
          <!-- Empty State -->
          <div v-if="groupedSessions.length === 0" class="empty-state">
            <Compass :size="48" class="empty-icon" />
            <h2>No sessions found</h2>
            <p v-if="searchQuery || selectedTag || selectedDate">
              Try adjusting your search query, tag, or date filter.
            </p>
            <p v-else>
              Click <strong>Save Window</strong> above or press <strong>Alt+Shift+S</strong> to snapshot your first session.
            </p>
          </div>

          <!-- Grouped Sessions -->
          <div
            v-for="group in groupedSessions"
            :id="group.id"
            :key="group.id"
            class="timeline-group"
          >
            <!-- Group milestone header -->
            <div class="group-milestone-header">
              <span class="group-title">{{ group.label }}</span>
              <span class="group-count">{{ group.sessions.length }} sessions</span>
            </div>

            <!-- Borderless Session Cards with Sticky Headers -->
            <SessionCard
              v-for="session in group.sessions"
              :key="session.id"
              :session="session"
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
            />
          </div>
        </section>
      </div>
    </main>

    <!-- Deduplication Modal -->
    <DeduplicationModal
      v-if="showDedupModal"
      :active-window-tabs="activeWindowTabs"
      :sessions="sessions"
      @close="showDedupModal = false"
      @refresh-active="refreshActiveWindow"
      @refresh-sessions="refreshSessions"
    />

    <!-- RIGHT RAIL (Better History Date Milestones & Google Photos Scrobbler) -->
    <TimelineScrobbler :groups="groupedSessions" />

    <!-- Global Floating Toast Notification -->
    <transition name="fade">
      <div v-if="showSyncToast" class="global-toast">
        <Check :size="14" class="toast-check" />
        <span>{{ syncToast }}</span>
      </div>
    </transition>
  </div>
</template>

<style>
@import "../styles/theme.css";

/* App Shell Layout */
.tabist-root {
  display: flex;
  min-height: 100vh;
  background-color: var(--bg-app);
  color: var(--text-primary);
}

/* LEFT RAIL */
.left-rail {
  width: 220px;
  min-width: 220px;
  background: var(--bg-sidebar);
  border-right: 1px solid var(--border-color);
  display: flex;
  flex-direction: column;
  position: sticky;
  top: 0;
  height: 100vh;
  z-index: 20;
}

.rail-header {
  padding: 16px 18px 14px;
  display: flex;
  align-items: center;
  border-bottom: 1px solid var(--border-subtle);
}

.brand {
  display: flex;
  align-items: center;
  gap: 9px;
}

.brand-logo {
  width: 22px;
  height: 22px;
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
  padding: 12px 10px;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.nav-item {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 10px;
  background: transparent;
  border: none;
  color: var(--text-secondary);
  border-radius: 6px;
  font-size: 13px;
  font-weight: 500;
  cursor: pointer;
  text-align: left;
  transition: all 0.12s ease;
  width: 100%;
}

.nav-item:hover {
  background: var(--bg-surface-hover);
  color: var(--text-primary);
}

.nav-item.active {
  background: var(--bg-active-pill);
  color: var(--accent);
  font-weight: 600;
}

.nav-icon {
  flex-shrink: 0;
  color: inherit;
  opacity: 0.85;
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

.nav-badge.accent {
  color: var(--accent);
  font-weight: 600;
}

.nav-divider {
  height: 1px;
  background: var(--border-subtle);
  margin: 10px 4px;
}

.rail-section-header {
  padding: 4px 10px 6px;
  font-size: 10px;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  color: var(--text-muted);
  font-weight: 700;
}

.tag-search-container {
  position: relative;
  margin: 0 4px 6px;
}

.tag-search-input {
  width: 100%;
  background: var(--bg-input);
  border: 1px solid var(--border-subtle);
  border-radius: 4px;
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

.tags-empty {
  font-size: 11px;
  color: var(--text-muted);
  padding: 6px 10px;
}

/* Sticky Bottom Rail Footer */
.rail-footer {
  padding: 10px;
  border-top: 1px solid var(--border-subtle);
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
  transition: all 0.12s ease;
  width: 100%;
}

.footer-btn:hover {
  background: var(--bg-surface-hover);
  color: var(--text-primary);
}

.btn-pin-tab {
  color: var(--accent);
  background: var(--bg-active-pill);
  font-weight: 600;
}

.btn-pin-tab:hover {
  background: var(--bg-surface-hover);
  color: var(--accent-hover);
}

.footer-bottom-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 4px 6px 0;
  margin-top: 4px;
  border-top: 1px solid var(--border-subtle);
}

.theme-toggle-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  background: transparent;
  border: none;
  color: var(--text-muted);
  font-size: 11px;
  cursor: pointer;
  padding: 2px 4px;
  border-radius: 4px;
}

.theme-toggle-btn:hover {
  color: var(--text-primary);
  background: var(--bg-surface-hover);
}

.footer-stats {
  font-size: 10px;
  color: var(--text-muted);
}

/* CENTER PANE */
.center-pane {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  padding-right: 56px; /* space for right scrobbler */
}

/* STICKY TOP HEADER */
.top-header {
  position: sticky;
  top: 0;
  height: var(--header-height);
  z-index: 30;
  background: var(--bg-surface-glass);
  backdrop-filter: blur(14px);
  -webkit-backdrop-filter: blur(14px);
  border-bottom: 1px solid var(--border-color);
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 24px;
  gap: 16px;
}

.top-header-left {
  display: flex;
  align-items: center;
  min-width: 120px;
}

.view-title {
  font-size: 16px;
  font-weight: 600;
  margin: 0;
  color: var(--text-primary);
  letter-spacing: -0.01em;
}

.top-header-center {
  display: flex;
  align-items: center;
  gap: 10px;
  flex: 1;
  max-width: 580px;
}

.search-bar {
  position: relative;
  flex: 1;
  display: flex;
  align-items: center;
}

.search-icon {
  position: absolute;
  left: 10px;
  color: var(--text-muted);
  pointer-events: none;
}

.search-input {
  width: 100%;
  background: var(--bg-input);
  border: 1px solid var(--border-color);
  border-radius: 6px;
  padding: 6px 52px 6px 32px;
  font-size: 13px;
  color: var(--text-primary);
  outline: none;
  transition: all 0.15s ease;
}

.search-input:focus {
  border-color: var(--accent);
  box-shadow: 0 0 0 2px var(--focus-ring);
}

.search-kbd {
  position: absolute;
  right: 28px;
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
  position: absolute;
  right: 6px;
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

/* Date Picker Popover */
.date-picker-container {
  position: relative;
}

.btn-date-toggle {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  background: var(--bg-input);
  border: 1px solid var(--border-color);
  color: var(--text-secondary);
  padding: 6px 10px;
  border-radius: 6px;
  font-size: 12px;
  cursor: pointer;
  transition: all 0.12s ease;
  white-space: nowrap;
}

.btn-date-toggle:hover {
  border-color: var(--border-hover);
  color: var(--text-primary);
}

.btn-date-toggle.active {
  border-color: var(--accent);
  color: var(--accent);
  background: var(--bg-active-pill);
}

.date-popover-backdrop {
  position: fixed;
  inset: 0;
  z-index: 99;
}

.date-popover {
  position: absolute;
  top: calc(100% + 6px);
  right: 0;
  z-index: 100;
  width: 200px;
  background: var(--bg-surface);
  border: 1px solid var(--border-color);
  border-radius: 6px;
  box-shadow: 0 6px 20px rgba(0, 0, 0, 0.2);
  padding: 6px 0;
  display: flex;
  flex-direction: column;
}

.date-popover-title {
  padding: 6px 12px;
  font-size: 10px;
  text-transform: uppercase;
  color: var(--text-muted);
  font-weight: 700;
  border-bottom: 1px solid var(--border-subtle);
}

.date-preset {
  padding: 7px 12px;
  background: transparent;
  border: none;
  color: var(--text-primary);
  font-size: 12px;
  text-align: left;
  cursor: pointer;
  transition: background 0.12s;
}

.date-preset:hover {
  background: var(--bg-surface-hover);
  color: var(--accent);
}

.date-input-row {
  padding: 6px 12px;
  border-top: 1px solid var(--border-subtle);
}

.native-date-input {
  width: 100%;
  background: var(--bg-input);
  border: 1px solid var(--border-color);
  color: var(--text-primary);
  padding: 4px;
  border-radius: 4px;
  font-size: 12px;
}

/* Find Duplicates Button */
.btn-find-duplicates {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  background: var(--bg-input);
  border: 1px solid var(--border-color);
  color: var(--text-secondary);
  padding: 6px 10px;
  border-radius: 6px;
  font-size: 12px;
  cursor: pointer;
  transition: all 0.12s ease;
  white-space: nowrap;
}

.btn-find-duplicates:hover {
  border-color: var(--border-hover);
  color: var(--text-primary);
  background: var(--bg-surface-hover);
}

.btn-find-duplicates.has-duplicates {
  border-color: rgba(56, 189, 248, 0.4);
  color: var(--accent);
}

.dedup-btn-icon {
  flex-shrink: 0;
}

.dedup-btn-label {
  font-weight: 500;
}

.dedup-btn-badge {
  background: var(--accent);
  color: #ffffff;
  font-size: 10px;
  font-weight: 600;
  padding: 1px 6px;
  border-radius: 10px;
  line-height: 1.2;
}

.top-header-right {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 120px;
  justify-content: flex-end;
}

.header-pin-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 5px 10px;
  background: var(--bg-surface-elevated);
  border: 1px solid var(--border-subtle);
  border-radius: 6px;
  font-size: 12px;
  font-weight: 500;
  color: var(--accent);
  cursor: pointer;
  transition: all 0.15s ease;
}

.header-pin-btn:hover {
  background: var(--bg-surface-hover);
  border-color: var(--accent);
  color: var(--accent-hover);
}

.active-date-badge {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  background: var(--bg-active-pill);
  color: var(--accent);
  font-size: 11px;
  padding: 3px 8px;
  border-radius: 4px;
}

.clear-date-btn {
  background: transparent;
  border: none;
  color: inherit;
  cursor: pointer;
  padding: 0;
  display: flex;
}

/* FEED CONTENT */
.feed-content {
  display: flex;
  flex-direction: column;
}

/* 1. ACTIVE WINDOW SECTION */
.active-window-section {
  display: flex;
  flex-direction: column;
  border-bottom: 2px solid var(--border-color);
  background: transparent;
  transition: all 0.15s ease;
}

.active-window-section.is-drop-active {
  outline: 2px dashed var(--accent);
  outline-offset: -2px;
  background: var(--bg-surface-hover);
}

.section-sticky-header {
  position: sticky;
  top: var(--header-height);
  z-index: 15;
  background: var(--bg-surface-glass);
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
  padding: 12px 24px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  border-bottom: 1px solid var(--border-subtle);
}

.header-title-area {
  display: flex;
  align-items: baseline;
  gap: 10px;
}

.section-heading {
  margin: 0;
  font-size: 15px;
  font-weight: 600;
  color: var(--text-primary);
}

.active-badge {
  font-size: 12px;
  color: var(--text-muted);
}

/* Contextual Action Buttons in Active Window Header */
.contextual-action-group {
  display: flex;
  align-items: center;
  gap: 8px;
}

.btn-action {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 5px 10px;
  background: transparent;
  color: var(--text-primary);
  border: 1px solid var(--border-color);
  border-radius: 5px;
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  transition: all 0.15s ease;
}

.btn-action:hover {
  background: var(--bg-surface-hover);
  border-color: var(--border-hover);
}

.btn-save:hover {
  color: var(--accent);
  border-color: var(--accent);
}

.btn-sleep:hover {
  color: #c084fc;
  border-color: #c084fc;
}

.btn-discard:hover {
  color: #34d399;
  border-color: #34d399;
}

/* Active Tabs List */
.active-tabs-list {
  display: flex;
  flex-direction: column;
}

.active-tab-row {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 8px 24px 8px 58px;
  border-bottom: 1px solid var(--border-subtle);
  cursor: pointer;
  transition: background 0.12s ease;
}

.active-tab-row:hover {
  background: var(--bg-surface-hover);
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

.tab-body {
  display: flex;
  flex-direction: column;
  min-width: 0;
  flex: 1;
  gap: 2px;
}

.tab-main-line {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.tab-title {
  font-size: 13px;
  font-weight: 500;
  color: var(--text-primary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.active-tab-row:hover .tab-title {
  color: var(--accent);
}

.current-indicator {
  font-size: 10px;
  background: var(--bg-active-pill);
  color: var(--accent);
  padding: 1px 5px;
  border-radius: 3px;
  font-weight: 600;
  text-transform: uppercase;
}

.tab-sub-line {
  font-size: 11px;
  color: var(--text-muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.tab-trailing {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
}

.btn-close-active-tab {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  background: transparent;
  border: none;
  color: var(--text-muted);
  border-radius: 3px;
  cursor: pointer;
  opacity: 0;
  transition: all 0.12s ease;
}

.active-tab-row:hover .btn-close-active-tab {
  opacity: 1;
}

.btn-close-active-tab:hover {
  background: var(--danger-bg);
  color: var(--danger);
}

/* 2. CHRONOLOGICAL SESSIONS STREAM */
.sessions-stream {
  display: flex;
  flex-direction: column;
}

.group-milestone-header {
  padding: 14px 24px 6px;
  font-size: 11px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: var(--text-muted);
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.empty-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 80px 24px;
  text-align: center;
  color: var(--text-muted);
}

.empty-icon {
  margin-bottom: 16px;
  opacity: 0.4;
  color: var(--accent);
}

.empty-state h2 {
  font-size: 18px;
  color: var(--text-primary);
  margin: 0 0 8px;
}

.empty-state p {
  font-size: 13px;
  max-width: 400px;
  line-height: 1.5;
  margin: 0;
}

/* Floating Toast */
.global-toast {
  position: fixed;
  bottom: 24px;
  left: 50%;
  transform: translateX(-50%);
  background: var(--bg-surface-elevated);
  border: 1px solid var(--border-color);
  color: var(--text-primary);
  padding: 8px 16px;
  border-radius: 6px;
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

.fade-enter-active,
.fade-leave-active {
  transition: opacity 0.2s ease, transform 0.2s ease;
}

.fade-enter-from,
.fade-leave-to {
  opacity: 0;
  transform: translate(-50%, 8px);
}
</style>
