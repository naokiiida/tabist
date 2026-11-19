<script setup lang="ts">
import {
	CalendarDays,
	Check,
	ChevronDown,
	ChevronRight,
	ExternalLink,
	Globe,
	Moon,
	Pin,
	Save,
	Search,
	Settings as SettingsIcon,
	Trash2,
	TriangleAlert,
	X,
	Zap,
} from "@lucide/vue";
import { computed, onMounted, onUnmounted, ref, shallowRef } from "vue";
import { useTheme } from "../composables/useTheme";
import { deleteSession, followSessions } from "../storage/db";
import type { Session } from "../types/session";
import { getFaviconUrl } from "../utils/favicon";

useTheme();

// Replaced, never mutated: storage changes arrive per session and keep the
// identity of the sessions they don't touch
const sessions = shallowRef<Session[]>([]);
const loadError = ref("");
const searchQuery = ref("");
const statusToast = ref("");
const expandedSessionIds = ref<Set<string>>(new Set());

function showLoadError(err: unknown) {
	loadError.value = `Couldn't load sessions: ${err instanceof Error ? err.message : String(err)}`;
}

const follower = followSessions({
	get: () => sessions.value,
	set: (next) => {
		sessions.value = next;
		loadError.value = "";
	},
	onError: showLoadError,
});

onMounted(() => {
	// A failure is shown through loadError
	follower.refresh().catch(() => {});
});

onUnmounted(follower.stop);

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
            <Save :size="13" />
          </button>
          <button
            type="button"
            class="btn-icon"
            title="Sleep Window (Alt+Shift+Z)"
            @click="handleSleepWindow"
          >
            <Moon :size="13" />
          </button>
          <button
            type="button"
            class="btn-icon"
            title="Discard Inactive Tabs (Reclaim RAM)"
            @click="handleDiscardTabs"
          >
            <Zap :size="13" />
          </button>
          <button
            type="button"
            class="btn-icon"
            title="Open Timeline Tab (Alt+Shift+O)"
            @click="handleOpenTimeline"
          >
            <CalendarDays :size="13" />
          </button>
          <button
            type="button"
            class="btn-icon"
            title="Settings"
            @click="handleOpenOptions"
          >
            <SettingsIcon :size="13" />
          </button>
        </div>
      </div>

      <!-- Quick Search Bar -->
      <div class="search-bar">
        <Search :size="13" class="search-icon" />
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
          <X :size="11" />
        </button>
      </div>

      <!-- Toast Feedback -->
      <transition name="fade">
        <div v-if="statusToast" class="status-banner">
          <Check :size="12" />
          <span>{{ statusToast }}</span>
        </div>
      </transition>
    </header>

    <!-- Sessions Stream -->
    <main class="sidepanel-content">
      <div class="stats-bar">
        <span>{{ filteredSessions.length }} sessions</span>
        <span>{{ totalTabs }} tabs</span>
      </div>

      <div v-if="loadError && sessions.length === 0" class="empty-panel load-error" role="alert">
        <TriangleAlert :size="32" class="empty-icon" />
        <p>{{ loadError }}</p>
      </div>
      <div v-else-if="filteredSessions.length === 0" class="empty-panel">
        <CalendarDays :size="32" class="empty-icon" />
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
            <span class="expand-icon">
              <ChevronDown v-if="expandedSessionIds.has(session.id)" :size="13" />
              <ChevronRight v-else :size="13" />
            </span>
            <div class="card-title-col">
              <span class="card-title" :title="session.title">{{ session.title }}</span>
              <span class="card-meta">
                {{ new Date(session.createdAt).toLocaleDateString(undefined, { month: "short", day: "numeric" }) }}
                • {{ session.tabs.length }} tabs
                <span v-if="session.pinned" class="pinned-tag"><Pin :size="10" /></span>
                <span v-if="session.isNightly" class="nightly-tag"><Moon :size="10" /></span>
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
              <ExternalLink :size="11" />
              <span>Restore</span>
            </button>
            <button
              type="button"
              class="btn-delete"
              title="Delete session"
              @click="handleDeleteSession(session.id)"
            >
              <Trash2 :size="11" />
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
              class="tab-fav"
              alt=""
              loading="lazy"
              @error="($event.target as HTMLElement).style.display = 'none'"
            >
            <Globe :size="13" class="tab-fallback" />
            <span class="tab-name" :title="tab.title || tab.url">{{ tab.title || tab.url }}</span>
          </div>
        </div>
      </div>
    </main>
  </div>
</template>

<style>
@import "../styles/theme.css";

body {
  margin: 0;
  padding: 0;
  width: 100%;
  height: 100vh;
  background: var(--bg-app);
  color: var(--text-primary);
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
}
</style>

<style scoped>
.sidepanel-container {
  display: flex;
  flex-direction: column;
  height: 100vh;
  background: var(--bg-app);
}

.sidepanel-header {
  padding: 10px 12px;
  background: var(--bg-sidebar);
  border-bottom: 1px solid var(--border-color);
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.brand-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.brand {
  display: flex;
  align-items: center;
  gap: 7px;
}

.brand-logo {
  width: 18px;
  height: 18px;
}

.brand-title {
  font-weight: 700;
  font-size: 13px;
  color: var(--text-primary);
}

.header-actions {
  display: flex;
  align-items: center;
  gap: 4px;
}

.btn-icon {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  background: transparent;
  border: 1px solid var(--border-subtle);
  border-radius: 4px;
  color: var(--text-secondary);
  cursor: pointer;
  transition: all 0.12s ease;
}

.btn-icon:hover {
  background: var(--bg-surface-hover);
  color: var(--text-primary);
  border-color: var(--border-hover);
}

.search-bar {
  position: relative;
  display: flex;
  align-items: center;
}

.search-icon {
  position: absolute;
  left: 8px;
  color: var(--text-muted);
}

.search-input {
  width: 100%;
  background: var(--bg-input);
  border: 1px solid var(--border-color);
  border-radius: 5px;
  padding: 5px 24px 5px 26px;
  font-size: 11px;
  color: var(--text-primary);
  outline: none;
}

.search-input:focus {
  border-color: var(--accent);
}

.btn-clear {
  position: absolute;
  right: 5px;
  background: transparent;
  border: none;
  color: var(--text-muted);
  cursor: pointer;
  padding: 2px;
  display: flex;
}

.status-banner {
  background: var(--bg-active-pill);
  color: var(--accent);
  padding: 4px 8px;
  border-radius: 4px;
  font-size: 11px;
  display: flex;
  align-items: center;
  gap: 5px;
}

.sidepanel-content {
  flex: 1;
  overflow-y: auto;
  padding: 8px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.stats-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-shrink: 0;
  padding: 2px 4px 4px;
  font-size: 10px;
  color: var(--text-muted);
}

.empty-panel {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 40px 10px;
  text-align: center;
  color: var(--text-muted);
  font-size: 12px;
}

.empty-icon {
  opacity: 0.4;
  margin-bottom: 8px;
}

.compact-card {
  background: var(--bg-surface);
  border: 1px solid var(--border-subtle);
  border-radius: 6px;
  overflow: hidden;
  flex-shrink: 0;
  transition: border-color 0.12s ease;
}

.compact-card:hover {
  border-color: var(--border-hover);
}

.card-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 7px 8px;
  cursor: pointer;
  gap: 6px;
}

.card-info {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  flex: 1;
}

.expand-icon {
  color: var(--text-muted);
  display: flex;
}

.card-title-col {
  display: flex;
  flex-direction: column;
  min-width: 0;
  flex: 1;
}

.card-title {
  font-size: 12px;
  font-weight: 600;
  color: var(--text-primary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.card-meta {
  font-size: 10px;
  color: var(--text-muted);
}

.card-btns {
  display: flex;
  align-items: center;
  gap: 4px;
  flex-shrink: 0;
}

.btn-restore,
.btn-delete {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  background: transparent;
  border: 1px solid var(--border-subtle);
  color: var(--text-secondary);
  border-radius: 4px;
  padding: 3px 6px;
  font-size: 10px;
  cursor: pointer;
}

.btn-restore:hover {
  background: var(--bg-surface-hover);
  color: var(--accent);
}

.btn-delete:hover {
  background: var(--danger-bg);
  color: var(--danger);
  border-color: var(--danger);
}

.tab-list {
  border-top: 1px solid var(--border-subtle);
  display: flex;
  flex-direction: column;
}

.tab-row {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 5px 8px 5px 22px;
  cursor: pointer;
  transition: background 0.1s;
}

.tab-row:hover {
  background: var(--bg-surface-hover);
}

.tab-fav {
  width: 13px;
  height: 13px;
  flex-shrink: 0;
}

.tab-fallback {
  color: var(--text-muted);
  flex-shrink: 0;
}

.tab-name {
  font-size: 11px;
  color: var(--text-primary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.pinned-tag,
.nightly-tag {
  display: inline-flex;
  vertical-align: middle;
  margin-left: 2px;
}
</style>
