<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from "vue";
import {
	deleteSession,
	getSessions,
	saveSession,
	saveSessions,
	subscribeToSessions,
	updateSession,
} from "../storage/db";
import type { Session } from "../types/session";
import { parseImportData } from "../utils/importer";
import SessionCard from "./components/SessionCard.vue";
import TimelineScrobbler, {
	type TimelineGroup,
} from "./components/TimelineScrobbler.vue";

const sessions = ref<Session[]>([]);
const searchQuery = ref("");
const selectedTag = ref<string | null>(null);
const fileInput = ref<HTMLInputElement | null>(null);

let unsubscribe: (() => void) | null = null;

onMounted(async () => {
	sessions.value = await getSessions();
	unsubscribe = subscribeToSessions((newSessions) => {
		sessions.value = newSessions;
	});
});

onUnmounted(() => {
	if (unsubscribe) unsubscribe();
});

// All unique tags across all sessions
const allTags = computed(() => {
	const set = new Set<string>();
	for (const s of sessions.value) {
		for (const t of s.tags) {
			set.add(t);
		}
	}
	return Array.from(set).sort();
});

// Filtered sessions
const filteredSessions = computed(() => {
	const query = searchQuery.value.trim().toLowerCase();
	return sessions.value.filter((session) => {
		// Tag filter
		if (selectedTag.value && !session.tags.includes(selectedTag.value)) {
			return false;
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

// Actions
function handleSaveWindow() {
	if (typeof chrome !== "undefined" && chrome.runtime?.sendMessage) {
		chrome.runtime.sendMessage({ action: "save_window" });
	}
}

function handleSleepWindow() {
	if (typeof chrome !== "undefined" && chrome.runtime?.sendMessage) {
		chrome.runtime.sendMessage({ action: "sleep_window" });
	}
}

function handleDiscardTabs() {
	if (typeof chrome !== "undefined" && chrome.runtime?.sendMessage) {
		chrome.runtime.sendMessage(
			{ action: "discard_tabs" },
			(res: { count?: number }) => {
				syncToast.value = `⚡ Reclaimed memory from ${res?.count ?? 0} inactive tab(s)!`;
				showSyncToast.value = true;
				setTimeout(() => {
					showSyncToast.value = false;
				}, 2500);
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
					syncToast.value = `✓ Synced ${res.syncedCount} tab(s) to Karakeep!`;
				} else {
					syncToast.value = res?.error || "Karakeep sync failed";
				}
				showSyncToast.value = true;
				setTimeout(() => {
					showSyncToast.value = false;
				}, 3000);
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

function handleOpenTab(url: string) {
	if (typeof chrome !== "undefined" && chrome.tabs?.create) {
		chrome.tabs.create({ url, active: true });
	} else {
		window.open(url, "_blank");
	}
}

// Export all JSON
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

// Trigger file input for JSON import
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
		const formatLabel =
			result.format === "tablerone"
				? "Tablerone backup"
				: result.format === "tabist-single"
					? "Tabist session"
					: "Tabist backup";
		alert(
			`Successfully imported ${result.sessions.length} sessions from ${formatLabel}.`,
		);
	} catch (err) {
		alert(`Import failed: ${err instanceof Error ? err.message : String(err)}`);
	} finally {
		target.value = "";
	}
}
</script>

<template>
  <div class="app-container">
    <!-- Hidden file input for backup import -->
    <input
      ref="fileInput"
      type="file"
      accept=".json"
      style="display: none"
      @change="handleFileImport"
    >

    <!-- Header Navigation -->
    <header class="app-header">
      <div class="header-left">
        <div class="brand">
          <img src="/icons/icon-48.png" class="brand-logo" alt="Tabist">
          <h1 class="brand-name">Tabist</h1>
        </div>
        <div class="stats-badge">
          {{ sessions.length }} sessions • {{ totalTabs }} tabs
        </div>
      </div>

      <div class="header-center">
        <div class="search-box">
          <span class="search-icon">🔍</span>
          <input
            v-model="searchQuery"
            type="text"
            placeholder="Search sessions, tabs, or tags..."
            class="search-input"
          >
          <button
            v-if="searchQuery"
            type="button"
            class="btn-clear-search"
            @click="searchQuery = ''"
          >
            ✕
          </button>
        </div>
      </div>

      <div class="header-right">
        <button
          type="button"
          class="btn-nav btn-save"
          title="Save active window tabs as session"
          @click="handleSaveWindow"
        >
          <span>💾</span> Save Window
        </button>

        <button
          type="button"
          class="btn-nav btn-sleep"
          title="Archive active window and reset to fresh tab"
          @click="handleSleepWindow"
        >
          <span>🌙</span> Sleep Window
        </button>

        <button
          type="button"
          class="btn-nav btn-discard"
          title="Discard inactive background tabs to reclaim memory"
          @click="handleDiscardTabs"
        >
          <span>⚡</span> Reclaim RAM
        </button>

        <button
          type="button"
          class="btn-nav btn-settings"
          title="Settings (Dedicated Tab)"
          @click="handleOpenSettings"
        >
          <span>⚙️</span>
        </button>
      </div>
    </header>

    <!-- Tag Filter Bar -->
    <nav v-if="allTags.length > 0" class="tag-filter-bar">
      <button
        type="button"
        class="filter-tag-pill"
        :class="{ active: selectedTag === null }"
        @click="selectedTag = null"
      >
        All
      </button>
      <button
        v-for="tag in allTags"
        :key="tag"
        type="button"
        class="filter-tag-pill"
        :class="{ active: selectedTag === tag }"
        @click="selectedTag = selectedTag === tag ? null : tag"
      >
        #{{ tag }}
      </button>
    </nav>

    <!-- Main Content Stream -->
    <main class="timeline-main">
      <div v-if="groupedSessions.length === 0" class="empty-state">
        <div class="empty-icon">🗂️</div>
        <h2>No sessions found</h2>
        <p v-if="searchQuery || selectedTag">
          Try clearing your search query or tag filter.
        </p>
        <p v-else>
          Click <strong>Save Window</strong> or use <strong>Alt+Shift+S</strong> to snapshot your first session.
        </p>
      </div>

      <div
        v-for="group in groupedSessions"
        :id="group.id"
        :key="group.id"
        class="timeline-group"
      >
        <div class="group-header">
          <span class="group-title">{{ group.label }}</span>
          <span class="group-count">{{ group.sessions.length }} sessions</span>
        </div>

        <SessionCard
          v-for="session in group.sessions"
          :key="session.id"
          :session="session"
          @restore="handleRestoreSession"
          @delete="handleDeleteSession"
          @update-title="handleUpdateTitle"
          @toggle-pin="handleTogglePin"
          @sync-karakeep="handleSyncKarakeep"
          @add-tag="handleAddTag"
          @remove-tag="handleRemoveTag"
          @remove-tab="handleRemoveTab"
          @open-tab="handleOpenTab"
        />
      </div>
    </main>

    <!-- Google Photos like Timeline Scrobbler next to scroll bar -->
    <TimelineScrobbler :groups="groupedSessions" />

    <!-- Global Floating Toast -->
    <transition name="fade">
      <div v-if="showSyncToast" class="global-toast">
        {{ syncToast }}
      </div>
    </transition>
  </div>
</template>

<style>
:root {
  --bg-app: #12141a;
  --bg-surface: #1a1d24;
  --bg-surface-header: #20242d;
  --bg-surface-sub: #16181f;
  --bg-surface-elevated: #262a34;
  --bg-surface-hover: #2f3442;
  --bg-input: #0e1014;
  --border-color: #2c303c;
  --border-hover: #3d4354;
  --text-primary: #f1f5f9;
  --text-muted: #8b92a5;
  --accent-color: #0284c7;
  --accent-hover: #0369a1;
  --scrollbar-thumb: #334155;
  --scrollbar-track: #0e1014;
}

html,
body {
  margin: 0;
  padding: 0;
  background-color: var(--bg-app);
  color: var(--text-primary);
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
  -webkit-font-smoothing: antialiased;
  scrollbar-color: var(--scrollbar-thumb) var(--scrollbar-track);
  scrollbar-width: thin;
}

@supports not (scrollbar-color: auto) {
  ::-webkit-scrollbar {
    width: 8px;
    height: 8px;
  }
  ::-webkit-scrollbar-thumb {
    background: var(--scrollbar-thumb);
    border-radius: 4px;
  }
  ::-webkit-scrollbar-track {
    background: var(--scrollbar-track);
  }
}

* {
  box-sizing: border-box;
}
</style>

<style scoped>
.app-container {
  display: flex;
  flex-direction: column;
  min-height: 100vh;
}

.app-header {
  position: sticky;
  top: 0;
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 12px 24px;
  background: var(--bg-surface, #1a1d24);
  border-bottom: 1px solid var(--border-color, #2c303c);
  z-index: 50;
  backdrop-filter: blur(8px);
}

.header-left {
  display: flex;
  align-items: center;
  gap: 14px;
}

.brand {
  display: flex;
  align-items: center;
  gap: 8px;
}

.brand-logo {
  width: 28px;
  height: 28px;
  border-radius: 6px;
}

.brand-name {
  margin: 0;
  font-size: 18px;
  font-weight: 700;
  letter-spacing: -0.3px;
  background: linear-gradient(135deg, #38bdf8 0%, #818cf8 100%);
  -webkit-background-clip: text;
  -webkit-text-fill-color: transparent;
}

.stats-badge {
  font-size: 12px;
  color: var(--text-muted, #8b92a5);
  background: var(--bg-surface-sub, #16181f);
  padding: 3px 8px;
  border-radius: 12px;
  border: 1px solid var(--border-color, #2c303c);
}

.header-center {
  flex: 1;
  max-width: 480px;
  margin: 0 20px;
}

.search-box {
  display: flex;
  align-items: center;
  background: var(--bg-input, #0e1014);
  border: 1px solid var(--border-color, #2c303c);
  border-radius: 8px;
  padding: 6px 12px;
  gap: 8px;
  transition: border-color 0.15s ease;
}

.search-box:focus-within {
  border-color: var(--accent-color, #0284c7);
}

.search-icon {
  font-size: 13px;
  opacity: 0.6;
}

.search-input {
  flex: 1;
  background: none;
  border: none;
  color: var(--text-primary, #f1f5f9);
  font-size: 13px;
  outline: none;
}

.btn-clear-search {
  background: none;
  border: none;
  color: var(--text-muted, #8b92a5);
  cursor: pointer;
  padding: 0;
  font-size: 12px;
}

.header-right {
  display: flex;
  align-items: center;
  gap: 10px;
}

.btn-nav {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  background: var(--bg-surface-elevated, #262a34);
  border: 1px solid var(--border-color, #383c48);
  color: var(--text-primary, #f0f2f5);
  padding: 7px 14px;
  border-radius: 6px;
  font-size: 13px;
  font-weight: 500;
  cursor: pointer;
  transition: all 0.15s ease;
}

.btn-save:hover {
  background: #0284c7;
  border-color: #0284c7;
  color: #fff;
}

.btn-sleep:hover {
  background: #7c3aed;
  border-color: #7c3aed;
  color: #fff;
}

.btn-discard:hover {
  background: #059669;
  border-color: #059669;
  color: #fff;
}

.btn-settings {
  padding: 7px 10px;
}

.btn-settings:hover {
  background: var(--bg-surface-hover, #2f3442);
}

.tag-filter-bar {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 10px 24px;
  background: var(--bg-surface-sub, #16181f);
  border-bottom: 1px solid var(--border-color, #2c303c);
  overflow-x: auto;
}

.filter-tag-pill {
  background: var(--bg-surface-elevated, #262a34);
  border: 1px solid var(--border-color, #383c48);
  color: var(--text-muted, #8b92a5);
  padding: 4px 10px;
  border-radius: 12px;
  font-size: 12px;
  cursor: pointer;
  transition: all 0.15s ease;
  white-space: nowrap;
}

.filter-tag-pill:hover,
.filter-tag-pill.active {
  background: var(--accent-color, #0284c7);
  border-color: var(--accent-color, #0284c7);
  color: #fff;
}

.timeline-main {
  flex: 1;
  max-width: 900px;
  width: 100%;
  margin: 0 auto;
  padding: 24px 16px;
}

.timeline-group {
  margin-bottom: 28px;
}

.group-header {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  margin-bottom: 12px;
  padding-bottom: 6px;
  border-bottom: 1px solid var(--border-color, #2c303c);
}

.group-title {
  font-size: 15px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.5px;
  color: var(--text-muted, #94a3b8);
}

.group-count {
  font-size: 12px;
  color: var(--text-muted, #64748b);
}

.empty-state {
  text-align: center;
  padding: 60px 20px;
  color: var(--text-muted, #8b92a5);
}

.empty-icon {
  font-size: 48px;
  margin-bottom: 12px;
}

.empty-state h2 {
  font-size: 20px;
  color: var(--text-primary, #f1f5f9);
  margin-bottom: 8px;
}

.empty-state p {
  font-size: 14px;
}

.global-toast {
  position: fixed;
  bottom: 24px;
  right: 24px;
  background: #1e293b;
  border: 1px solid #38bdf8;
  color: #f1f5f9;
  padding: 10px 18px;
  border-radius: 8px;
  font-size: 13px;
  font-weight: 500;
  box-shadow: 0 10px 25px rgba(0, 0, 0, 0.4);
  z-index: 1000;
}
</style>
