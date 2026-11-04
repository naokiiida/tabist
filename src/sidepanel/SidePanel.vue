<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from "vue";
import { deleteSession, getSessions, subscribeToSessions } from "../storage/db";
import type { Session } from "../types/session";
import { getFaviconUrl } from "../utils/favicon";

const sessions = ref<Session[]>([]);
const searchQuery = ref("");
const statusToast = ref("");
const expandedSessionIds = ref<Set<string>>(new Set());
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

function toggleExpand(id: string) {
	if (expandedSessionIds.value.has(id)) {
		expandedSessionIds.value.delete(id);
	} else {
		expandedSessionIds.value.add(id);
	}
}

const filteredSessions = computed(() => {
	const query = searchQuery.value.trim().toLowerCase();
	if (!query) return sessions.value;
	return sessions.value.filter((session) => {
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

const totalTabs = computed(() => {
	return sessions.value.reduce((acc, s) => acc + s.tabs.length, 0);
});

function showToast(msg: string) {
	statusToast.value = msg;
	setTimeout(() => {
		statusToast.value = "";
	}, 2000);
}

function handleSaveWindow() {
	if (typeof chrome !== "undefined" && chrome.runtime?.sendMessage) {
		chrome.runtime.sendMessage(
			{ action: "save_window" },
			(res: { success?: boolean }) => {
				if (res?.success) showToast("✓ Window saved!");
			},
		);
	}
}

function handleSleepWindow() {
	if (typeof chrome !== "undefined" && chrome.runtime?.sendMessage) {
		chrome.runtime.sendMessage(
			{ action: "sleep_window" },
			(res: { success?: boolean }) => {
				if (res?.success) showToast("🌙 Window sleeping!");
			},
		);
	}
}

function handleDiscardTabs() {
	if (typeof chrome !== "undefined" && chrome.runtime?.sendMessage) {
		chrome.runtime.sendMessage(
			{ action: "discard_tabs" },
			(res: { count?: number }) => {
				showToast(`⚡ Reclaimed ${res?.count ?? 0} tabs!`);
			},
		);
	}
}

function handleOpenTimeline() {
	if (typeof chrome !== "undefined" && chrome.runtime?.sendMessage) {
		chrome.runtime.sendMessage({ action: "open_timeline" });
	}
}

function handleOpenOptions() {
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
	if (confirm("Delete this session?")) {
		await deleteSession(sessionId);
		showToast("Session deleted");
	}
}

function handleOpenTab(url: string) {
	if (typeof chrome !== "undefined" && chrome.tabs?.create) {
		chrome.tabs.create({ url, active: true });
	} else {
		window.open(url, "_blank");
	}
}
</script>

<template>
  <div class="sidepanel-container">
    <!-- Header -->
    <header class="sidepanel-header">
      <div class="brand-row">
        <div class="brand">
          <img src="/icons/icon-48.png" class="brand-logo" alt="">
          <span class="brand-title">Tabist</span>
        </div>
        <div class="header-actions">
          <button
            type="button"
            class="btn-icon"
            title="Save Window (Alt+Shift+S)"
            @click="handleSaveWindow"
          >
            💾
          </button>
          <button
            type="button"
            class="btn-icon"
            title="Sleep Window (Alt+Shift+Z)"
            @click="handleSleepWindow"
          >
            🌙
          </button>
          <button
            type="button"
            class="btn-icon"
            title="Discard Inactive Tabs (Reclaim RAM)"
            @click="handleDiscardTabs"
          >
            ⚡
          </button>
          <button
            type="button"
            class="btn-icon"
            title="Open Timeline Tab (Alt+Shift+O)"
            @click="handleOpenTimeline"
          >
            🗂️
          </button>
          <button
            type="button"
            class="btn-icon"
            title="Settings"
            @click="handleOpenOptions"
          >
            ⚙️
          </button>
        </div>
      </div>

      <!-- Quick Search Bar -->
      <div class="search-bar">
        <span class="search-icon">🔍</span>
        <input
          v-model="searchQuery"
          type="text"
          placeholder="Search sessions or tabs..."
          class="search-input"
        >
        <button
          v-if="searchQuery"
          type="button"
          class="btn-clear"
          @click="searchQuery = ''"
        >
          ✕
        </button>
      </div>

      <!-- Toast Feedback -->
      <transition name="fade">
        <div v-if="statusToast" class="status-banner">
          {{ statusToast }}
        </div>
      </transition>
    </header>

    <!-- Sessions Stream -->
    <main class="sidepanel-content">
      <div class="stats-bar">
        <span>{{ filteredSessions.length }} sessions</span>
        <span>{{ totalTabs }} tabs archived</span>
      </div>

      <div v-if="filteredSessions.length === 0" class="empty-panel">
        <span class="empty-icon">🗂️</span>
        <p>No matching sessions found</p>
      </div>

      <div
        v-for="session in filteredSessions"
        :key="session.id"
        class="compact-card"
        :class="{ 'is-pinned': session.pinned, 'is-nightly': session.isNightly }"
      >
        <div class="card-top" @click="toggleExpand(session.id)">
          <div class="card-info">
            <span class="expand-icon">{{ expandedSessionIds.has(session.id) ? "▼" : "▶" }}</span>
            <div class="card-title-col">
              <span class="card-title" :title="session.title">{{ session.title }}</span>
              <span class="card-meta">
                {{ new Date(session.createdAt).toLocaleDateString(undefined, { month: "short", day: "numeric" }) }}
                • {{ session.tabs.length }} tabs
                <span v-if="session.pinned" class="pinned-tag">📌</span>
                <span v-if="session.isNightly" class="nightly-tag">🌙</span>
              </span>
            </div>
          </div>

          <div class="card-btns" @click.stop>
            <button
              type="button"
              class="btn-restore"
              title="Restore window"
              @click="handleRestoreSession(session.id)"
            >
              ↗ Restore
            </button>
            <button
              type="button"
              class="btn-delete"
              title="Delete session"
              @click="handleDeleteSession(session.id)"
            >
              ✕
            </button>
          </div>
        </div>

        <!-- Expanded Tabs List -->
        <div v-if="expandedSessionIds.has(session.id)" class="tab-list">
          <div
            v-for="tab in session.tabs"
            :key="tab.id"
            class="tab-row"
            @click="handleOpenTab(tab.url)"
          >
            <img
              :src="getFaviconUrl(tab.url)"
              class="tab-favicon"
              alt=""
              loading="lazy"
              @error="($event.target as HTMLElement).style.opacity = '0.3'"
            >
            <span class="tab-name" :title="tab.title || tab.url">{{ tab.title || tab.url }}</span>
            <span
              v-if="tab.groupTitle"
              class="group-badge"
              :class="`group-${tab.groupColor || 'blue'}`"
            >
              {{ tab.groupTitle }}
            </span>
          </div>
        </div>
      </div>
    </main>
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
}

html, body {
  margin: 0;
  padding: 0;
  background-color: var(--bg-app);
  color: var(--text-primary);
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
  font-size: 13px;
  -webkit-font-smoothing: antialiased;
}

* {
  box-sizing: border-box;
}
</style>

<style scoped>
.sidepanel-container {
  display: flex;
  flex-direction: column;
  height: 100vh;
}

.sidepanel-header {
  position: sticky;
  top: 0;
  background: var(--bg-surface, #1a1d24);
  border-bottom: 1px solid var(--border-color, #2c303c);
  padding: 10px 12px;
  display: flex;
  flex-direction: column;
  gap: 8px;
  z-index: 10;
}

.brand-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.brand {
  display: flex;
  align-items: center;
  gap: 6px;
}

.brand-logo {
  width: 20px;
  height: 20px;
  border-radius: 4px;
}

.brand-title {
  font-size: 14px;
  font-weight: 700;
  background: linear-gradient(135deg, #38bdf8 0%, #818cf8 100%);
  -webkit-background-clip: text;
  -webkit-text-fill-color: transparent;
}

.header-actions {
  display: flex;
  align-items: center;
  gap: 4px;
}

.btn-icon {
  background: var(--bg-surface-elevated, #262a34);
  border: 1px solid var(--border-color, #383c48);
  color: var(--text-primary, #f1f5f9);
  padding: 4px 6px;
  border-radius: 4px;
  font-size: 12px;
  cursor: pointer;
}

.btn-icon:hover {
  background: var(--accent-color, #0284c7);
}

.search-bar {
  display: flex;
  align-items: center;
  background: var(--bg-input, #0e1014);
  border: 1px solid var(--border-color, #2c303c);
  border-radius: 6px;
  padding: 4px 8px;
  gap: 6px;
}

.search-icon {
  font-size: 11px;
  opacity: 0.6;
}

.search-input {
  flex: 1;
  background: none;
  border: none;
  color: var(--text-primary, #f1f5f9);
  font-size: 12px;
  outline: none;
}

.btn-clear {
  background: none;
  border: none;
  color: var(--text-muted, #8b92a5);
  font-size: 10px;
  cursor: pointer;
  padding: 0;
}

.status-banner {
  background: #10b981;
  color: #fff;
  padding: 4px 8px;
  border-radius: 4px;
  font-size: 11px;
  font-weight: 500;
  text-align: center;
}

.sidepanel-content {
  flex: 1;
  overflow-y: auto;
  padding: 10px;
}

.stats-bar {
  display: flex;
  justify-content: space-between;
  font-size: 11px;
  color: var(--text-muted, #8b92a5);
  margin-bottom: 8px;
  padding: 0 4px;
}

.empty-panel {
  text-align: center;
  padding: 30px 10px;
  color: var(--text-muted, #8b92a5);
}

.empty-icon {
  font-size: 28px;
  margin-bottom: 6px;
  display: block;
}

.compact-card {
  background: var(--bg-surface, #1a1d24);
  border: 1px solid var(--border-color, #2c303c);
  border-radius: 6px;
  margin-bottom: 8px;
  overflow: hidden;
}

.compact-card.is-pinned {
  border-left: 3px solid #f59e0b;
}

.compact-card.is-nightly {
  border-left: 3px solid #8b5cf6;
}

.card-top {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 8px 10px;
  cursor: pointer;
}

.card-top:hover {
  background: var(--bg-surface-hover, #2f3442);
}

.card-info {
  display: flex;
  align-items: center;
  gap: 8px;
  flex: 1;
  overflow: hidden;
}

.expand-icon {
  font-size: 9px;
  color: var(--text-muted, #8b92a5);
}

.card-title-col {
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.card-title {
  font-size: 12px;
  font-weight: 600;
  color: var(--text-primary, #f1f5f9);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.card-meta {
  font-size: 10px;
  color: var(--text-muted, #8b92a5);
}

.card-btns {
  display: flex;
  align-items: center;
  gap: 4px;
}

.btn-restore {
  background: rgba(2, 132, 199, 0.15);
  border: 1px solid rgba(2, 132, 199, 0.3);
  color: #38bdf8;
  padding: 3px 6px;
  border-radius: 4px;
  font-size: 11px;
  cursor: pointer;
}

.btn-restore:hover {
  background: #0284c7;
  color: #fff;
}

.btn-delete {
  background: none;
  border: none;
  color: var(--text-muted, #8b92a5);
  padding: 3px 5px;
  cursor: pointer;
  font-size: 11px;
}

.btn-delete:hover {
  color: #ef4444;
}

.tab-list {
  background: var(--bg-surface-sub, #16181f);
  border-top: 1px solid var(--border-color, #2c303c);
  display: flex;
  flex-direction: column;
}

.tab-row {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 10px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.03);
  cursor: pointer;
}

.tab-row:hover {
  background: var(--bg-surface-hover, #2f3442);
}

.tab-favicon {
  width: 14px;
  height: 14px;
  border-radius: 2px;
  flex-shrink: 0;
}

.tab-name {
  font-size: 11px;
  color: var(--text-primary, #f1f5f9);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  flex: 1;
}

.group-badge {
  font-size: 9px;
  padding: 1px 4px;
  border-radius: 3px;
  text-transform: uppercase;
  font-weight: 600;
}

.group-blue { background: rgba(59, 130, 246, 0.2); color: #60a5fa; }
.group-red { background: rgba(239, 68, 68, 0.2); color: #f87171; }
.group-yellow { background: rgba(245, 158, 11, 0.2); color: #fbbf24; }
.group-green { background: rgba(16, 185, 129, 0.2); color: #34d399; }
.group-purple { background: rgba(139, 92, 246, 0.2); color: #c4b5fd; }
.group-cyan { background: rgba(6, 182, 212, 0.2); color: #22d3ee; }
.group-orange { background: rgba(249, 115, 22, 0.2); color: #fb923c; }
.group-grey { background: rgba(148, 163, 184, 0.2); color: #cbd5e1; }
</style>
