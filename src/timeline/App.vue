<script setup lang="ts">
/**
 * The timeline (index tab): owns the saved sessions, the live window, the
 * filters, the selection and the feed's progressive mount, provides them to
 * the shell components, and keeps the page-wide keys (Esc, mod+K).
 */
import { Calendar, CopyMinus, X } from "@lucide/vue";
import { computed, onMounted, onUnmounted, provide, shallowRef } from "vue";
import { useActiveWindow } from "../composables/useActiveWindow";
import { useBatchActions } from "../composables/useBatchActions";
import { useSessions } from "../composables/useSessions";
import { useTabSelection } from "../composables/useTabSelection";
import { initTheme } from "../composables/useTheme";
import { describeReadError } from "../utils/errors";
import DeduplicationModal from "./components/DeduplicationModal.vue";
import BatchActionBar from "./components/shell/BatchActionBar.vue";
import DateFilterPopover from "./components/shell/DateFilterPopover.vue";
import FeedEmptyState, {
	type FeedEmptyKind,
} from "./components/shell/FeedEmptyState.vue";
import LiveWindowSection from "./components/shell/LiveWindowSection.vue";
import RailFooter from "./components/shell/RailFooter.vue";
import SearchBar from "./components/shell/SearchBar.vue";
import SessionFeed from "./components/shell/SessionFeed.vue";
import TagNav from "./components/shell/TagNav.vue";
import ToastHost from "./components/shell/ToastHost.vue";
import ViewNav from "./components/shell/ViewNav.vue";
import TimelineScrobbler from "./components/TimelineScrobbler.vue";
import { useDuplicateCount } from "./composables/useDuplicateCount";
import { useFeedMount } from "./composables/useFeedMount";
import { useHostWindow } from "./composables/useHostWindow";
import { useOpenedMarks } from "./composables/useOpenedMarks";
import { createSessionCommands } from "./composables/useSessionCommands";
import { useStorageErrorToasts } from "./composables/useStorageErrorToasts";
import { useTimelineFilters } from "./composables/useTimelineFilters";
import { useWindowCommands } from "./composables/useWindowCommands";
import { FEED_MOUNT } from "./context/feedMount";
import { SELECTION_MODE } from "./context/selection";
import { SESSION_COMMANDS } from "./context/sessionCommands";
import {
	TAB_SELECTION,
	type TabSelectionContext,
} from "./context/tabSelection";
import { TAG_INDEX } from "./context/tagIndex";
import { provideToast } from "./context/toast";

initTheme();

// Keep useSessions() early in synchronous setup, after the prefetch (see
// useSessions)
const store = useSessions();
const { sessions, loadError } = store;
// A failed read shows through loadError (toast and error state)
const refreshSessions = () => store.refresh().catch(() => {});

const toast = provideToast();
useStorageErrorToasts(loadError, toast);

const activeWindow = useActiveWindow();
const { tabs: activeWindowTabs, isCurrentTabPinned } = activeWindow;
const windows = useWindowCommands({ activeWindow, toast });
const hostWindowId = useHostWindow();

const filters = useTimelineFilters(sessions);
const {
	searchQuery,
	selectedFilter,
	selectedTag,
	isNarrowed,
	showsLiveWindow,
	visibleIds,
	allGroups,
	groupedSessions,
	shownGroups,
	selectView,
} = filters;
const {
	dateFrom,
	dateTo,
	presetLabel: datePresetLabel,
	hasDateFilter,
	label: dateFilterLabel,
	clear: clearDateFilter,
	setPreset: setDatePreset,
	onCustomChange: handleCustomDateChange,
} = filters.date;

const opened = useOpenedMarks();

// Every tag across all sessions, with the number of sessions carrying it
const tagIndex = computed<ReadonlyMap<string, number>>(() => {
	const map = new Map<string, number>();
	for (const s of sessions.value) {
		for (const t of s.tags) map.set(t, (map.get(t) || 0) + 1);
	}
	return map;
});
provide(TAG_INDEX, tagIndex);

// Multi-tab selection across saved sessions and the live window
const selection = useTabSelection(sessions, activeWindowTabs);
const { selected: selectedTabs, selectedTabIds } = selection;
const selectedCount = computed(() => selectedTabs.size);
const batch = useBatchActions({
	selection,
	store,
	toast: toast.trigger,
	refreshActiveWindow: activeWindow.refresh,
});

// Cards read this only when a row is clicked, so selecting the first tab
// doesn't re-render every card the way a prop would
provide(SELECTION_MODE, () => selectedTabs.size > 0);

// For the live window's rows: keyed by source and tab id, as those rows have
// always been (saved cards read `selectedTabIds`, by tab id only: D2)
const tabSelection: TabSelectionContext = {
	isSelected: (sourceId, tabId) => selection.isSelected(sourceId, tabId),
	toggle(sourceId, tabId, opts) {
		const id = String(tabId);
		// A range extends within a saved session; anywhere else it toggles
		const index = opts?.range
			? (store.find(sourceId)?.tabs.findIndex((t) => t.id === id) ?? -1)
			: -1;
		if (index >= 0) selection.selectRange(sourceId, index);
		else selection.toggle(sourceId, id);
	},
	clear: selection.clear,
	count: selectedCount,
};
provide(TAB_SELECTION, tabSelection);

const feed = useFeedMount({ sessions, groups: allGroups });
provide(FEED_MOUNT, feed.context);

provide(SESSION_COMMANDS, createSessionCommands({ store, toast, opened }));

const duplicateCount = useDuplicateCount({
	activeWindowTabs,
	sessions,
	allMounted: feed.context.allMounted,
});
const showDedupModal = shallowRef(false);

// Until storage answers there is nothing to show, not "no sessions yet"
const loaded = shallowRef(false);

const emptyKind = computed<FeedEmptyKind | null>(() => {
	if (!loaded.value) return null;
	if (loadError.value && sessions.value.length === 0) return "error";
	if (groupedSessions.value.length > 0) return null;
	if (isNarrowed.value) return "filtered";
	return selectedFilter.value === "nightly" ? "nightly" : "none";
});

onMounted(async () => {
	// All feed the first screen; asking at once saves round trips and lays
	// the page out once instead of pushing the sessions down afterwards
	await Promise.all([refreshSessions(), activeWindow.refresh(), opened.load()]);
	loaded.value = true;
	feed.start();

	// Keyboard shortcut: Cmd+K or Ctrl+K to focus search
	window.addEventListener("keydown", handleGlobalKeyDown);
});

onUnmounted(() => {
	window.removeEventListener("keydown", handleGlobalKeyDown);
});

function handleGlobalKeyDown(e: KeyboardEvent) {
	if (e.key === "Escape") {
		if (selectedTabs.size > 0) {
			selection.clear();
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
</script>

<template>
  <div class="tabist-root">
    <!-- LEFT RAIL -->
    <aside class="left-rail">
      <div class="rail-header">
        <div class="brand">
          <img src="/icons/icon-48.png" class="brand-logo" alt="Tabist">
          <span class="brand-name">Tabist</span>
        </div>
      </div>

      <nav class="rail-nav" aria-label="Views">
        <ViewNav
          :filter="selectedFilter"
          :tag="selectedTag"
          :sessions="sessions"
          :live-tab-count="activeWindowTabs.length"
          @select="selectView"
        />
        <TagNav v-model:selected="selectedTag" :tags="tagIndex" />
      </nav>

      <RailFooter
        :sessions="sessions"
        :index-tab-pinned="isCurrentTabPinned"
        @pin="windows.pinIndexTab"
      />
    </aside>

    <!-- CENTER PANE -->
    <main class="center-pane">
      <header class="top-header">
        <h2 class="view-title sr-only">
          {{ selectedFilter === 'active' ? 'Active Window' : 'Activity' }}
        </h2>

        <div class="top-header-center">
          <SearchBar v-model="searchQuery">
            <!-- Active date filter chip lives inside the search field -->
            <template #prefix>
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
            </template>
            <template #suffix>
              <DateFilterPopover
                v-model:from="dateFrom"
                v-model:to="dateTo"
                :preset-label="datePresetLabel"
                :active="hasDateFilter"
                @preset="setDatePreset"
                @custom-change="handleCustomDateChange"
              />
            </template>
          </SearchBar>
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
        <LiveWindowSection
          :visible="showsLiveWindow"
          :tabs="activeWindowTabs"
          :window-id="hostWindowId"
          @save-window="windows.saveWindow"
          @sleep-window="windows.sleepWindow"
          @discard-tabs="windows.discardTabs"
          @activate="windows.activateTab"
          @close="windows.closeTab"
          @detach="windows.detachTab"
          @open-url="windows.openUrl"
        />

        <!-- 2. SAVED SESSIONS -->
        <SessionFeed
          v-show="selectedFilter !== 'active'"
          :groups="allGroups"
          :shown-groups="shownGroups"
          :visible-ids="visibleIds"
          :search-query="searchQuery"
          :selected-tab-ids="selectedTabIds"
          :opened-tabs="opened.tabs"
          :selection-active="selectedCount > 0"
          @toggle-select-tab="selection.toggle"
          @select-tab-range="(sessionId, _tabId, index) => selection.selectRange(sessionId, index)"
          @toggle-select-session="selection.toggleSession"
        >
          <FeedEmptyState
            v-if="emptyKind"
            :kind="emptyKind"
            :message="emptyKind === 'error' ? describeReadError(loadError) : undefined"
            @retry="refreshSessions"
          />
        </SessionFeed>
      </div>
    </main>

    <DeduplicationModal
      v-if="showDedupModal"
      :active-window-tabs="activeWindowTabs"
      :sessions="sessions"
      @close="showDedupModal = false"
      @refresh-active="activeWindow.refresh"
      @refresh-sessions="refreshSessions"
    />

    <!-- Floating Batch Action Bar -->
    <BatchActionBar
      :count="selectedCount"
      :sessions="sessions"
      @open-in-window="batch.openInWindow"
      @move="batch.moveTo"
      @copy="batch.copyAs"
      @delete="batch.remove"
      @clear="selection.clear"
    />

    <TimelineScrobbler :groups="groupedSessions" />

    <ToastHost />
  </div>
</template>

<style>
@import "../styles/theme.css";
@import "./shared.css";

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

/* Rail items: ViewNav's and TagNav's (.tag-item) */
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

/* The date chip is rendered here, into SearchBar's prefix slot */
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

/*
 * Also reach DeduplicationModal's empty icon and the toasts of ExportMenu
 * and the dedup modal (under their own scoped rules), so they stay global.
 */
.empty-icon {
  margin-bottom: 14px;
  opacity: 0.5;
  color: var(--accent);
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
