<script setup lang="ts">
/**
 * The timeline (index tab): owns the saved sessions, the open windows, the
 * filters, the selection, the feed's progressive mount and the command
 * registry, provides them to the shell components, and installs the
 * page's key layers (Esc clears the selection; the keymap, e.g. mod+K).
 */
import { Calendar, CopyMinus, X } from "@lucide/vue";
import { computed, onMounted, provide, type ShallowRef, shallowRef } from "vue";
import { createCommandRegistry } from "../commands/registry";
import { useActiveWindow } from "../composables/useActiveWindow";
import { useBatchActions } from "../composables/useBatchActions";
import { useFocusRelease } from "../composables/useFocusRelease";
import { KEY_LAYER, useKeyLayer } from "../composables/useKeyLayer";
import { registryBindings, useKeymap } from "../composables/useKeymap";
import {
	liveSourceId,
	type SlimTab,
	useOpenWindows,
	windowName,
} from "../composables/useOpenWindows";
import { useSessions } from "../composables/useSessions";
import { useTabSelection } from "../composables/useTabSelection";
import { initTheme } from "../composables/useTheme";
import { describeReadError } from "../utils/errors";
import type { SessionFilter } from "../utils/sessions";
import ActionMenuHost from "./components/ActionMenuHost.vue";
import DuplicatesView from "./components/duplicates/DuplicatesView.vue";
import KeyHints from "./components/KeyHints.vue";
import BatchActionBar from "./components/shell/BatchActionBar.vue";
import DateFilterPopover from "./components/shell/DateFilterPopover.vue";
import DuplicatesNavItem from "./components/shell/DuplicatesNavItem.vue";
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
import { useDuplicatesView } from "./composables/useDuplicatesView";
import { useFeedMount } from "./composables/useFeedMount";
import { useHostWindow } from "./composables/useHostWindow";
import { useOpenedMarks } from "./composables/useOpenedMarks";
import { createSessionCommands } from "./composables/useSessionCommands";
import { useStorageErrorToasts } from "./composables/useStorageErrorToasts";
import { useTimelineFilters } from "./composables/useTimelineFilters";
import { useWindowCommands } from "./composables/useWindowCommands";
import { COMMAND_REGISTRY } from "./context/commands";
import { FEED_MOUNT } from "./context/feedMount";
import { SESSION_COMMANDS } from "./context/sessionCommands";
import { TAB_SELECTION } from "./context/tabSelection";
import { TAG_INDEX } from "./context/tagIndex";
import { provideToast } from "./context/toast";

initTheme();

/** The view's heading for screen readers, as the rail names each view */
const VIEW_TITLES: Record<SessionFilter, string> = {
	all: "Activity",
	active: "Open Windows",
	pinned: "Pinned",
	nightly: "Nightly sleep",
	starred: "Starred",
};

// Keep useSessions() early in synchronous setup, after the prefetch (see
// useSessions)
const store = useSessions();
const { sessions, loadError } = store;
// A failed read shows through loadError (toast and error state)
const refreshSessions = () => store.refresh().catch(() => {});

const toast = provideToast();
useStorageErrorToasts(loadError, toast);

// Every normal window, live; the one hosting the index tab comes first
const openWindows = useOpenWindows();
const hostWindowId = useHostWindow();
const indexTab = useActiveWindow();
const { isCurrentTabPinned } = indexTab;
const windows = useWindowCommands({
	refreshWindow: openWindows.refreshWindow,
	indexTab,
	toast,
});

/** The window hosting the index tab (the focused one until it resolves) */
const hostId = computed(
	() => hostWindowId.value ?? openWindows.focusedWindowId.value,
);
const hostWindow = computed(() =>
	openWindows.windows.value.find((w) => w.windowId === hostId.value),
);
const otherWindows = computed(() =>
	openWindows.windows.value.filter((w) => w.windowId !== hostId.value),
);
/** Tabs open across every window, the host's first (the Duplicates view's) */
const openTabs = computed(() => openWindows.allTabs(hostId.value));
/**
 * The rail's total: a number, so a title or favicon change in some window
 * (which replaces that window's list) does not re-render the shell
 */
const openTabCount = computed(() =>
	openWindows.windows.value.reduce((n, w) => n + w.tabs.value.length, 0),
);
/**
 * What the dedup badge counts: the previous list while every URL is the
 * same, since titles, favicons and the active tab cannot change the count;
 * so a page load elsewhere does not rescan every saved URL
 */
const dedupTabs = computed<readonly SlimTab[]>((prev) => {
	const next = openTabs.value;
	const sameUrls =
		prev?.length === next.length && prev.every((t, i) => t.url === next[i].url);
	return sameUrls ? prev : next;
});

/** A window's name where its tabs are listed (the Duplicates view's rows) */
function windowTitle(windowId: number | undefined): string {
	if (windowId === undefined || windowId === hostId.value) return "This window";
	const win = openWindows.source(liveSourceId(windowId));
	return win ? windowName(win) : "Open window";
}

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

// Multi-tab selection across saved sessions and the open windows, keyed by
// (source, tab): every row reads it through TAB_SELECTION
const selection = useTabSelection(
	sessions,
	(id) => openWindows.source(id)?.tabs.value,
);
const selectedCount = selection.count;
provide(TAB_SELECTION, selection);
const batch = useBatchActions({
	selection,
	store,
	toast: toast.trigger,
	liveSource: openWindows.source,
});

const feed = useFeedMount({ sessions, groups: allGroups });
provide(FEED_MOUNT, feed.context);

const sessionCommands = createSessionCommands({ store, toast, opened });
provide(SESSION_COMMANDS, sessionCommands);

// One registry: a click, a key and a menu item run the same command
const commands = createCommandRegistry({
	session: sessionCommands,
	selection,
	feed: feed.context,
	toast,
	findSession: store.find,
});
provide(COMMAND_REGISTRY, commands);

// Esc clears the selection, below a modal (which closes first) and above
// the feed's keys. Keys typed into a text field stay the field's (Esc
// cancels a rename without also dropping the selection)
useKeyLayer(KEY_LAYER.SELECTION, (event) => {
	if (event.key !== "Escape") return;
	return commands.run("selection.clear", { kind: "selection" });
});
// Last of all, Esc leaves a text field or a control outside the feed, so
// the vim keys resume from the feed's last cursor row; with nothing left
// to leave, it clears the search
useFocusRelease({
	clearSearch() {
		if (!searchQuery.value) return false;
		searchQuery.value = "";
		return true;
	},
});
useKeymap(commands, registryBindings(commands), {
	selectionActive: () => selectedCount.value > 0,
});

const duplicateCount = useDuplicateCount({
	// The count reads only the fields slim tabs carry (countDuplicateGroups
	// takes any OpenTabLike); the option is typed for full chrome tabs
	activeWindowTabs: dedupTabs as unknown as ShallowRef<chrome.tabs.Tab[]>,
	sessions,
	allMounted: feed.context.allMounted,
});
// Covers the feed; a search, tag, date or view picked meanwhile shows it again
const duplicates = useDuplicatesView([
	searchQuery,
	selectedFilter,
	selectedTag,
	dateFrom,
	dateTo,
]);
const showDuplicates = duplicates.isOpen;

/**
 * The view shows the saved-session feed (and so its timeline scrubber).
 * The views that are not a feed, all excluded in this one condition:
 * - Open Windows ("active")
 * - Duplicates (a page over the views)
 */
const isFeedView = computed(
	() => selectedFilter.value !== "active" && !showDuplicates.value,
);
/** A rail view was picked: it also leaves the Duplicates view */
function pickView(filter: SessionFilter) {
	duplicates.dismiss();
	selectView(filter);
}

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
	await Promise.all([
		refreshSessions(),
		openWindows.refreshAll(),
		opened.load(),
	]);
	loaded.value = true;
	feed.start();
});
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
          :open-tab-count="openTabCount"
          :covered="showDuplicates"
          @select="pickView"
        />
        <DuplicatesNavItem
          :count="duplicateCount"
          :active="showDuplicates"
          @select="duplicates.open"
        />
        <TagNav
          v-model:selected="selectedTag"
          :tags="tagIndex"
          :covered="showDuplicates"
          @pick="duplicates.dismiss"
        />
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
        <h2 v-if="!showDuplicates" class="view-title sr-only">
          {{ VIEW_TITLES[selectedFilter] }}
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
            @click="duplicates.open"
          >
            <CopyMinus :size="14" :stroke-width="1.75" class="dedup-btn-icon" />
            <span v-if="duplicateCount > 0" class="dedup-btn-badge">{{ duplicateCount }}</span>
          </button>
        </div>
      </header>

      <div class="feed-content">
        <!-- 1. OPEN WINDOWS (the only place for Save / Sleep / Reclaim):
             this window on the feed, every window in Open Windows -->
        <LiveWindowSection
          :visible="showsLiveWindow && !showDuplicates"
          :source="hostWindow"
          :window-id="hostId"
          :focused="hostId === openWindows.focusedWindowId.value"
          is-host
          @save-window="windows.saveWindow(hostId)"
          @sleep-window="windows.sleepWindow(hostId)"
          @discard-tabs="windows.discardTabs(hostId)"
          @activate="windows.activateTab"
          @close="windows.closeTab($event, hostId)"
          @detach="windows.detachTab($event, hostId)"
          @open-url="windows.openUrl($event, hostId)"
        />
        <LiveWindowSection
          v-for="win in otherWindows"
          :key="win.windowId"
          :visible="selectedFilter === 'active' && !showDuplicates"
          :source="win"
          :focused="win.windowId === openWindows.focusedWindowId.value"
          @save-window="windows.saveWindow(win.windowId)"
          @sleep-window="windows.sleepWindow(win.windowId)"
          @discard-tabs="windows.discardTabs(win.windowId)"
          @activate="windows.activateTab($event, win.windowId)"
          @close="windows.closeTab($event, win.windowId)"
          @detach="windows.detachTab($event, win.windowId)"
          @open-url="windows.openUrl($event, win.windowId)"
        />

        <!-- 2. SAVED SESSIONS -->
        <SessionFeed
          v-show="isFeedView"
          :groups="allGroups"
          :shown-groups="shownGroups"
          :visible-ids="visibleIds"
          :search-query="searchQuery"
          :opened-tabs="opened.tabs"
        >
          <FeedEmptyState
            v-if="emptyKind"
            :kind="emptyKind"
            :message="emptyKind === 'error' ? describeReadError(loadError) : undefined"
            @retry="refreshSessions"
          />
        </SessionFeed>

        <!-- 3. DUPLICATES (in place of the above while on show) -->
        <DuplicatesView
          v-if="showDuplicates"
          :open-tabs="openTabs"
          :sessions="sessions"
          :window-title="windowTitle"
          @close="duplicates.close"
          :refresh-open-tabs="openWindows.refreshAll"
          @activate="windows.activateTab"
        />
      </div>
    </main>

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

    <TimelineScrobbler v-if="isFeedView" :groups="groupedSessions" />

    <ToastHost />

    <ActionMenuHost />
    <KeyHints />
  </div>
</template>

<style>
@import "../styles/theme.css";

/* App Shell Layout */
/* The timeline scrobbler is the scrollbar while it is there (it sets the
   class); every other page keeps the native one */
html.has-scrubber {
  scrollbar-width: none;
}
html.has-scrubber::-webkit-scrollbar {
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
 * Also reach the empty icons and ExportMenu's toast (under their own scoped
 * rules), so they stay global.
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
