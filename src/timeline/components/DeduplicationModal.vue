<script lang="ts">
import type { Session, TabItem } from "../../types/session";

export interface DuplicateOccurrence {
	type: "active" | "session";
	sourceTitle: string;
	sessionId?: string;
	tabId?: number; // Chrome Tab ID for active tabs
	sessionTabId?: string; // Session TabItem ID for session tabs
	title: string;
	url: string;
	favIconUrl?: string;
	active?: boolean;
}

export interface DuplicateGroup {
	normalizedUrl: string;
	displayUrl: string;
	title: string;
	/**
	 * An open tab's live icon, if any. Saved tabs keep no data: icons, so
	 * the header otherwise draws getFaviconUrl(displayUrl).
	 */
	favIconUrl?: string;
	occurrences: DuplicateOccurrence[];
	activeCount: number;
	sessionCount: number;
}

/**
 * Normalizes a URL for comparison:
 * - Trims whitespace
 * - Parses URL to lowercase hostname
 * - Strips URL hash fragment
 * - Strips trailing slashes
 */
// URLs repeat across sessions and every edit recounts duplicates: parse each
// distinct URL once
const normalized = new Map<string, string>();

export function normalizeUrl(rawUrl: string): string {
	let norm = normalized.get(rawUrl);
	if (norm === undefined) {
		norm = parseNormalizedUrl(rawUrl);
		normalized.set(rawUrl, norm);
	}
	return norm;
}

function parseNormalizedUrl(rawUrl: string): string {
	if (!rawUrl) return "";
	const trimmed = rawUrl.trim();
	try {
		const parsed = new URL(trimmed);
		parsed.hash = "";
		if (parsed.pathname.length > 1 && parsed.pathname.endsWith("/")) {
			parsed.pathname = parsed.pathname.slice(0, -1);
		}
		let res = parsed.toString();
		if (res.endsWith("/")) {
			res = res.slice(0, -1);
		}
		return res;
	} catch {
		let url = trimmed;
		const hashIdx = url.indexOf("#");
		if (hashIdx !== -1) {
			url = url.slice(0, hashIdx);
		}
		while (url.endsWith("/")) {
			url = url.slice(0, -1);
		}
		return url.toLowerCase();
	}
}

/**
 * Scans active tabs and saved sessions to find duplicate URLs
 * that appear 2 or more times across open tabs or saved sessions.
 */
export function computeDuplicateGroups(
	activeTabs: chrome.tabs.Tab[] = [],
	sessions: Session[] = [],
): DuplicateGroup[] {
	const map = new Map<string, DuplicateGroup>();

	// 1. Scan active window tabs
	for (const tab of activeTabs) {
		if (!tab.url) continue;
		const norm = normalizeUrl(tab.url);
		if (!norm) continue;

		let group = map.get(norm);
		if (!group) {
			group = {
				normalizedUrl: norm,
				displayUrl: tab.url,
				title: tab.title || tab.url,
				favIconUrl: tab.favIconUrl,
				occurrences: [],
				activeCount: 0,
				sessionCount: 0,
			};
			map.set(norm, group);
		}

		if (tab.title && (!group.title || group.title === group.displayUrl)) {
			group.title = tab.title;
		}
		if (tab.favIconUrl && !group.favIconUrl) {
			group.favIconUrl = tab.favIconUrl;
		}

		group.occurrences.push({
			type: "active",
			sourceTitle: "Active Window",
			tabId: tab.id,
			title: tab.title || tab.url,
			url: tab.url,
			favIconUrl: tab.favIconUrl,
			active: tab.active,
		});
		group.activeCount++;
	}

	// 2. Scan saved sessions
	for (const session of sessions) {
		for (const tab of session.tabs) {
			if (!tab.url) continue;
			const norm = normalizeUrl(tab.url);
			if (!norm) continue;

			let group = map.get(norm);
			if (!group) {
				group = {
					normalizedUrl: norm,
					displayUrl: tab.url,
					title: tab.title || tab.url,
					occurrences: [],
					activeCount: 0,
					sessionCount: 0,
				};
				map.set(norm, group);
			}

			if (tab.title && (!group.title || group.title === group.displayUrl)) {
				group.title = tab.title;
			}
			group.occurrences.push({
				type: "session",
				sourceTitle: session.title || "Untitled Session",
				sessionId: session.id,
				sessionTabId: tab.id,
				title: tab.title || tab.url,
				url: tab.url,
			});
			group.sessionCount++;
		}
	}

	return Array.from(map.values())
		.filter((g) => g.occurrences.length >= 2)
		.sort((a, b) => b.occurrences.length - a.occurrences.length);
}
</script>

<script setup lang="ts">
import {
	Check,
	Compass,
	Folder,
	Globe,
	Layers,
	Trash2,
	X,
	Zap,
} from "@lucide/vue";
import { computed, onMounted, onUnmounted, reactive, ref } from "vue";
import {
	type SessionPatch,
	updateSession,
	updateSessions,
} from "../../storage/db";
import { getFaviconUrl } from "../../utils/favicon";

const props = defineProps<{
	activeWindowTabs: chrome.tabs.Tab[];
	sessions: Session[];
}>();

const emit = defineEmits<{
	(e: "close"): void;
	(e: "refresh-active"): void;
	(e: "refresh-sessions"): void;
}>();

const actionMessage = ref<string | null>(null);
// Groups whose header icon failed to load: they show the Globe instead
const brokenIcons = reactive(new Set<string>());
const isProcessing = ref(false);

const duplicateGroups = computed(() => {
	return computeDuplicateGroups(props.activeWindowTabs, props.sessions);
});

// Calculate duplicate open tabs that can be closed (leaving 1 open)
const duplicateOpenTabsCount = computed(() => {
	return duplicateGroups.value.reduce((total, group) => {
		return total + Math.max(0, group.activeCount - 1);
	}, 0);
});

// Calculate duplicate tabs within individual sessions
const duplicateSessionTabsCount = computed(() => {
	let count = 0;
	for (const session of props.sessions) {
		const seen = new Set<string>();
		for (const tab of session.tabs) {
			const norm = normalizeUrl(tab.url);
			if (seen.has(norm)) {
				count++;
			} else {
				seen.add(norm);
			}
		}
	}
	return count;
});

function flashMessage(msg: string) {
	actionMessage.value = msg;
	setTimeout(() => {
		if (actionMessage.value === msg) {
			actionMessage.value = null;
		}
	}, 3000);
}

// Action: Close Duplicate Open Tabs (keeps 1 open, removes secondary)
async function handleCloseDuplicateOpenTabs() {
	if (isProcessing.value) return;
	isProcessing.value = true;

	try {
		const tabIdsToRemove: number[] = [];

		for (const group of duplicateGroups.value) {
			const activeOccs = group.occurrences.filter(
				(o) => o.type === "active" && typeof o.tabId === "number",
			);
			if (activeOccs.length > 1) {
				// Keep current active tab if one is active, otherwise keep the first one
				const activeIdx = activeOccs.findIndex((o) => o.active);
				const keep = activeIdx >= 0 ? activeOccs[activeIdx] : activeOccs[0];
				for (const occ of activeOccs) {
					if (occ !== keep && typeof occ.tabId === "number") {
						tabIdsToRemove.push(occ.tabId);
					}
				}
			}
		}

		if (tabIdsToRemove.length > 0) {
			if (typeof chrome !== "undefined" && chrome.tabs?.remove) {
				await chrome.tabs.remove(tabIdsToRemove);
			}
			flashMessage(
				`Closed ${tabIdsToRemove.length} duplicate open tab${tabIdsToRemove.length > 1 ? "s" : ""}`,
			);
			emit("refresh-active");
		} else {
			flashMessage("No duplicate open tabs to close");
		}
	} catch (err) {
		console.error("Failed to close duplicate open tabs:", err);
		flashMessage("Error closing duplicate tabs");
	} finally {
		isProcessing.value = false;
	}
}

// Action: Remove Duplicates from Sessions (deduplicates tabs within each session and updates db)
async function handleRemoveDuplicatesFromSessions() {
	if (isProcessing.value) return;
	isProcessing.value = true;

	try {
		let removedTabsCount = 0;
		// Every deduplicated session in one write
		const patches = new Map<string, SessionPatch>();

		for (const session of props.sessions) {
			const seenUrls = new Set<string>();
			const uniqueTabs: TabItem[] = [];
			let changed = false;

			for (const tab of session.tabs) {
				const norm = normalizeUrl(tab.url);
				if (seenUrls.has(norm)) {
					changed = true;
					removedTabsCount++;
				} else {
					seenUrls.add(norm);
					uniqueTabs.push(tab);
				}
			}

			if (changed) patches.set(session.id, { tabs: uniqueTabs });
		}

		// Each session keeps the first tab of every URL, so none ends up empty
		await updateSessions(patches);
		const updatedSessionsCount = patches.size;

		if (updatedSessionsCount > 0) {
			flashMessage(
				`Removed ${removedTabsCount} duplicate tab${removedTabsCount > 1 ? "s" : ""} across ${updatedSessionsCount} session${updatedSessionsCount > 1 ? "s" : ""}`,
			);
			emit("refresh-sessions");
		} else {
			flashMessage("No duplicate tabs found within sessions");
		}
	} catch (err) {
		console.error("Failed to remove duplicates from sessions:", err);
		flashMessage("Error removing duplicate session tabs");
	} finally {
		isProcessing.value = false;
	}
}

// Close a single specific open tab
async function handleCloseSpecificActiveTab(tabId?: number) {
	if (!tabId) return;
	try {
		if (typeof chrome !== "undefined" && chrome.tabs?.remove) {
			await chrome.tabs.remove(tabId);
		}
		emit("refresh-active");
	} catch (err) {
		console.error("Failed to close tab:", err);
	}
}

// Remove a single specific tab from a session
async function handleRemoveSessionTab(sessionId?: string, tabId?: string) {
	if (!sessionId || !tabId) return;
	try {
		const session = props.sessions.find((s) => s.id === sessionId);
		if (session) {
			const updatedTabs = session.tabs.filter((t) => t.id !== tabId);
			await updateSession(sessionId, { tabs: updatedTabs });
			emit("refresh-sessions");
		}
	} catch (err) {
		console.error("Failed to remove session tab:", err);
	}
}

function handleKeyDown(e: KeyboardEvent) {
	if (e.key === "Escape") {
		emit("close");
	}
}

onMounted(() => {
	window.addEventListener("keydown", handleKeyDown);
});

onUnmounted(() => {
	window.removeEventListener("keydown", handleKeyDown);
});
</script>

<template>
  <div class="modal-backdrop" @click.self="emit('close')">
    <div class="modal-dialog" role="dialog" aria-modal="true" aria-labelledby="modal-title">
      <!-- Modal Header -->
      <header class="modal-header">
        <div class="modal-title-area">
          <div class="modal-icon-badge">
            <Layers :size="18" />
          </div>
          <div>
            <h3 id="modal-title" class="modal-title">Deduplication Tool</h3>
            <p class="modal-subtitle">
              Scan and resolve duplicate URLs across active open tabs and saved sessions
            </p>
          </div>
        </div>
        <button
          type="button"
          class="btn-close-modal"
          aria-label="Close dialog"
          @click="emit('close')"
        >
          <X :size="16" />
        </button>
      </header>

      <!-- Action & Summary Bar -->
      <div class="modal-summary-bar">
        <div class="summary-stats">
          <span class="stat-pill">
            <strong>{{ duplicateGroups.length }}</strong> duplicate URL{{ duplicateGroups.length === 1 ? '' : 's' }}
          </span>
          <span v-if="duplicateOpenTabsCount > 0" class="stat-pill active-pill">
            <strong>{{ duplicateOpenTabsCount }}</strong> duplicate open tab{{ duplicateOpenTabsCount === 1 ? '' : 's' }}
          </span>
          <span v-if="duplicateSessionTabsCount > 0" class="stat-pill session-pill">
            <strong>{{ duplicateSessionTabsCount }}</strong> in sessions
          </span>
        </div>

        <div class="modal-bulk-actions">
          <button
            type="button"
            class="btn-bulk btn-close-tabs"
            :disabled="duplicateOpenTabsCount === 0 || isProcessing"
            :title="duplicateOpenTabsCount > 0 ? 'Close secondary open tabs, keeping 1 open' : 'No secondary open tabs to close'"
            @click="handleCloseDuplicateOpenTabs"
          >
            <Zap :size="13" />
            <span>Close Duplicate Open Tabs ({{ duplicateOpenTabsCount }})</span>
          </button>

          <button
            type="button"
            class="btn-bulk btn-clean-sessions"
            :disabled="duplicateSessionTabsCount === 0 || isProcessing"
            :title="duplicateSessionTabsCount > 0 ? 'Remove duplicate tabs within each saved session' : 'No duplicate tabs found within sessions'"
            @click="handleRemoveDuplicatesFromSessions"
          >
            <Trash2 :size="13" />
            <span>Remove Duplicates from Sessions ({{ duplicateSessionTabsCount }})</span>
          </button>
        </div>
      </div>

      <!-- Action Toast Message -->
      <transition name="fade">
        <div v-if="actionMessage" class="modal-toast">
          <Check :size="14" />
          <span>{{ actionMessage }}</span>
        </div>
      </transition>

      <!-- Duplicate Groups Content -->
      <div class="modal-body">
        <div v-if="duplicateGroups.length === 0" class="empty-duplicates">
          <div class="empty-icon">
            <Check :size="32" />
          </div>
          <h4 class="empty-title">No duplicate URLs found</h4>
          <p class="empty-desc">
            All URLs across your active window and saved sessions are completely unique.
          </p>
        </div>

        <div v-else class="duplicate-groups-list">
          <div
            v-for="group in duplicateGroups"
            :key="group.normalizedUrl"
            class="duplicate-group-card"
          >
            <!-- Group Header -->
            <div class="group-header">
              <div class="group-leading">
                <img
                  v-if="!brokenIcons.has(group.normalizedUrl)"
                  :src="group.favIconUrl || getFaviconUrl(group.displayUrl)"
                  class="group-favicon"
                  alt=""
                  @error="brokenIcons.add(group.normalizedUrl)"
                >
                <Globe v-else :size="14" class="group-fallback-icon" />
              </div>

              <div class="group-main">
                <div class="group-title" :title="group.title">
                  {{ group.title }}
                </div>
                <div class="group-url" :title="group.normalizedUrl">
                  {{ group.normalizedUrl }}
                </div>
              </div>

              <div class="group-trailing">
                <span class="occurrence-count-badge">
                  {{ group.occurrences.length }} occurrences
                </span>
              </div>
            </div>

            <!-- Occurrences Breakdown -->
            <div class="occurrences-list">
              <div
                v-for="(occ, idx) in group.occurrences"
                :key="idx"
                class="occurrence-item"
              >
                <div
                  class="occ-badge"
                  :class="occ.type === 'active' ? 'occ-active' : 'occ-session'"
                >
                  <Compass v-if="occ.type === 'active'" :size="12" />
                  <Folder v-else :size="12" />
                  <span>{{ occ.sourceTitle }}</span>
                  <span v-if="occ.active" class="active-tag">Current</span>
                </div>

                <div class="occ-title-text" :title="occ.title || occ.url">
                  {{ occ.title || occ.url }}
                </div>

                <div class="occ-action">
                  <button
                    v-if="occ.type === 'active' && occ.tabId"
                    type="button"
                    class="btn-occ-action"
                    title="Close this open tab"
                    @click="handleCloseSpecificActiveTab(occ.tabId)"
                  >
                    <X :size="12" />
                    <span>Close</span>
                  </button>

                  <button
                    v-else-if="occ.type === 'session' && occ.sessionId && occ.sessionTabId"
                    type="button"
                    class="btn-occ-action"
                    title="Remove this tab from session"
                    @click="handleRemoveSessionTab(occ.sessionId, occ.sessionTabId)"
                  >
                    <Trash2 :size="12" />
                    <span>Remove</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- Modal Footer -->
      <footer class="modal-footer">
        <div class="footer-help">
          Duplicate tabs in active windows are matched by canonical host, path, and query parameters.
        </div>
        <button
          type="button"
          class="btn-dialog-close"
          @click="emit('close')"
        >
          Close Dialog
        </button>
      </footer>
    </div>
  </div>
</template>

<style scoped>
.modal-backdrop {
  position: fixed;
  inset: 0;
  z-index: 1000;
  background-color: rgba(0, 0, 0, 0.65);
  backdrop-filter: blur(4px);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
}

.modal-dialog {
  background: var(--bg-surface);
  border: 1px solid var(--border-color);
  border-radius: 12px;
  width: 100%;
  max-width: 680px;
  max-height: 85vh;
  display: flex;
  flex-direction: column;
  box-shadow: 0 20px 48px rgba(0, 0, 0, 0.45);
  overflow: hidden;
  animation: modal-pop 0.16s ease-out;
}

@keyframes modal-pop {
  from {
    opacity: 0;
    transform: scale(0.97);
  }
  to {
    opacity: 1;
    transform: scale(1);
  }
}

/* Header */
.modal-header {
  padding: 16px 20px;
  border-bottom: 1px solid var(--border-color);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  background: var(--bg-surface);
}

.modal-title-area {
  display: flex;
  align-items: center;
  gap: 12px;
}

.modal-icon-badge {
  width: 36px;
  height: 36px;
  border-radius: 8px;
  background: var(--bg-active-pill);
  color: var(--accent);
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.modal-title {
  margin: 0;
  font-size: 16px;
  font-weight: 600;
  color: var(--text-primary);
  letter-spacing: -0.01em;
}

.modal-subtitle {
  margin: 2px 0 0;
  font-size: 12px;
  color: var(--text-muted);
}

.btn-close-modal {
  background: transparent;
  border: none;
  color: var(--text-muted);
  cursor: pointer;
  padding: 6px;
  border-radius: 6px;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: all 0.12s ease;
}

.btn-close-modal:hover {
  background: var(--bg-surface-hover);
  color: var(--text-primary);
}

/* Summary & Bulk Actions Bar */
.modal-summary-bar {
  padding: 12px 20px;
  background: var(--bg-surface-elevated);
  border-bottom: 1px solid var(--border-subtle);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}

.summary-stats {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.stat-pill {
  font-size: 12px;
  color: var(--text-secondary);
  background: var(--bg-input);
  padding: 3px 8px;
  border-radius: 6px;
  border: 1px solid var(--border-color);
}

.stat-pill strong {
  color: var(--text-primary);
}

.stat-pill.active-pill {
  border-color: rgba(56, 189, 248, 0.3);
  color: var(--accent);
}

.stat-pill.session-pill {
  border-color: rgba(245, 158, 11, 0.3);
  color: var(--warning);
}

.modal-bulk-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}

.btn-bulk {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  font-weight: 500;
  padding: 6px 10px;
  border-radius: 6px;
  border: 1px solid var(--border-color);
  background: var(--bg-surface);
  color: var(--text-secondary);
  cursor: pointer;
  transition: all 0.12s ease;
  white-space: nowrap;
}

.btn-bulk:hover:not(:disabled) {
  background: var(--bg-surface-hover);
  color: var(--text-primary);
  border-color: var(--border-hover);
}

.btn-bulk:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.btn-close-tabs:hover:not(:disabled) {
  border-color: var(--accent);
  color: var(--accent);
}

.btn-clean-sessions:hover:not(:disabled) {
  border-color: var(--danger);
  color: var(--danger);
}

/* Toast Notification */
.modal-toast {
  display: flex;
  align-items: center;
  gap: 8px;
  background: var(--bg-active-pill);
  color: var(--accent);
  border-bottom: 1px solid var(--border-subtle);
  padding: 8px 20px;
  font-size: 12px;
  font-weight: 500;
}

/* Body / List */
.modal-body {
  padding: 16px 20px;
  overflow-y: auto;
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.empty-duplicates {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 48px 24px;
  text-align: center;
}

.empty-icon {
  width: 52px;
  height: 52px;
  border-radius: 50%;
  background: rgba(52, 211, 153, 0.12);
  color: var(--success);
  display: flex;
  align-items: center;
  justify-content: center;
  margin-bottom: 14px;
}

.empty-title {
  margin: 0 0 6px;
  font-size: 15px;
  font-weight: 600;
  color: var(--text-primary);
}

.empty-desc {
  margin: 0;
  font-size: 13px;
  color: var(--text-muted);
  max-width: 380px;
  line-height: 1.45;
}

/* Duplicate Group Card */
.duplicate-group-card {
  border: 1px solid var(--border-color);
  border-radius: 8px;
  background: var(--bg-surface);
  overflow: hidden;
  transition: border-color 0.12s ease;
}

.duplicate-group-card:hover {
  border-color: var(--border-hover);
}

.group-header {
  padding: 10px 14px;
  background: var(--bg-input);
  display: flex;
  align-items: center;
  gap: 10px;
  border-bottom: 1px solid var(--border-subtle);
}

.group-leading {
  width: 18px;
  height: 18px;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.group-favicon {
  width: 16px;
  height: 16px;
  border-radius: 2px;
  object-fit: contain;
}

.group-fallback-icon {
  color: var(--text-muted);
}

.group-main {
  flex: 1;
  min-width: 0;
}

.group-title {
  font-size: 13px;
  font-weight: 600;
  color: var(--text-primary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.group-url {
  font-size: 11px;
  color: var(--text-muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.group-trailing {
  flex-shrink: 0;
}

.occurrence-count-badge {
  font-size: 11px;
  font-weight: 600;
  padding: 2px 7px;
  border-radius: 12px;
  background: var(--bg-active-pill);
  color: var(--accent);
}

/* Occurrences List */
.occurrences-list {
  padding: 6px 10px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.occurrence-item {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 6px 8px;
  border-radius: 6px;
  font-size: 12px;
  transition: background 0.1s ease;
}

.occurrence-item:hover {
  background: var(--bg-surface-hover);
}

.occ-badge {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 11px;
  font-weight: 500;
  padding: 2px 7px;
  border-radius: 4px;
  white-space: nowrap;
  flex-shrink: 0;
}

.occ-badge.occ-active {
  background: rgba(56, 189, 248, 0.12);
  color: var(--accent);
}

.occ-badge.occ-session {
  background: rgba(245, 158, 11, 0.12);
  color: var(--warning);
}

.active-tag {
  background: var(--accent);
  color: #ffffff;
  font-size: 9px;
  padding: 0 4px;
  border-radius: 3px;
  margin-left: 2px;
}

.occ-title-text {
  flex: 1;
  min-width: 0;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  color: var(--text-secondary);
}

.occ-action {
  flex-shrink: 0;
}

.btn-occ-action {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  background: transparent;
  border: 1px solid transparent;
  color: var(--text-muted);
  cursor: pointer;
  padding: 3px 6px;
  border-radius: 4px;
  font-size: 11px;
  transition: all 0.1s ease;
}

.btn-occ-action:hover {
  background: var(--danger-bg);
  color: var(--danger);
  border-color: rgba(248, 113, 113, 0.2);
}

/* Footer */
.modal-footer {
  padding: 12px 20px;
  border-top: 1px solid var(--border-color);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  background: var(--bg-surface);
}

.footer-help {
  font-size: 11px;
  color: var(--text-muted);
  flex: 1;
}

.btn-dialog-close {
  background: var(--bg-input);
  border: 1px solid var(--border-color);
  color: var(--text-primary);
  padding: 6px 14px;
  border-radius: 6px;
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  transition: all 0.12s ease;
}

.btn-dialog-close:hover {
  background: var(--bg-surface-hover);
  border-color: var(--border-hover);
}

/* Transitions */
.fade-enter-active,
.fade-leave-active {
  transition: opacity 0.15s ease;
}

.fade-enter-from,
.fade-leave-to {
  opacity: 0;
}
</style>
