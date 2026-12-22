<script lang="ts">
import { t, tFormat } from "../../../i18n";

// Looked up once for every window and row
const L = {
	thisWindow: t("timeline_thisWindow"),
	focused: t("timeline_focused"),
	current: t("timeline_current"),
	save: t("common_save"),
	sleep: t("timeline_sleep"),
	saveTip: t("timeline_saveTip"),
	sleepTip: t("timeline_sleepTip"),
	discardTip: t("timeline_discardTip"),
	moveToNewWindow: t("timeline_moveToNewWindow"),
	closeTab: t("timeline_closeTab"),
	emptyHint: t("timeline_windowEmptyHint"),
};
const collapseNamed = tFormat("timeline_collapseNamed");
const expandNamed = tFormat("timeline_expandNamed");
const openCount = tFormat("timeline_openCount");
const selectNamed = tFormat("timeline_selectNamed");
const withShortcut = tFormat("common_withShortcut", 2);
</script>

<script setup lang="ts">
/**
 * One open browser window, live: Save / Sleep / Reclaim, one row per open
 * tab, and a drop target that opens a dragged saved row in it. The window
 * hosting the index tab ("This window") starts expanded unless it is large;
 * every other window starts collapsed, its rows not rendered until opened.
 *
 * Stays mounted while hidden (`visible`), so a collapse the user chose
 * survives a search; the section itself is only rendered when visible.
 */
import {
	ChevronDown,
	ChevronRight,
	Globe,
	Moon,
	Save,
	SquareArrowOutUpRight,
	X,
	Zap,
} from "@lucide/vue";
import { computed, inject, ref, useTemplateRef } from "vue";
import { useCommandShortcuts } from "../../../composables/useCommandShortcuts";
import {
	type LiveWindow,
	type SlimTab,
	windowName,
} from "../../../composables/useOpenWindows";
import { useUrlBudget } from "../../../composables/useUrlBudget";
import { formatShortcut } from "../../../utils/shortcut";
import { decodeTabDrag } from "../../../utils/tabDrag";
import { isTagDrag } from "../../../utils/tagDrag";
import { shortenUrlParts, type UrlLabelParts } from "../../../utils/url";
import {
	TAB_SELECTION,
	type TabSelectionContext,
} from "../../context/tabSelection";

// Windows with more tabs than this start collapsed
const COLLAPSE_THRESHOLD = 15;

const NO_TABS: readonly SlimTab[] = [];

const {
	source,
	windowId,
	isHost = false,
	focused = false,
	visible,
} = defineProps<{
	/** The window's live tabs (without the index tab); absent until listed */
	source?: LiveWindow;
	/** The window's id (until it resolves, the source's window stands in) */
	windowId?: number;
	/** The window hosting the index tab: "This window", expanded */
	isHost?: boolean;
	/** The browser's focused window */
	focused?: boolean;
	/** Shown in the current view (the unfiltered feed or Open Windows) */
	visible: boolean;
}>();

const emit = defineEmits<{
	"save-window": [];
	"sleep-window": [];
	"discard-tabs": [];
	/** Switch to the tab */
	activate: [tabId: number | undefined];
	close: [tabId: number | undefined];
	/** Move the tab to a window of its own */
	detach: [tabId: number | undefined];
	/** A saved row (or a link) was dropped on the window */
	"open-url": [url: string];
}>();

const tabs = computed(() => source?.tabs.value ?? NO_TABS);
/**
 * Listed, with no tab besides the index tab: one quiet line instead of a
 * filled band. It stays, as the drop target that opens a saved row here and
 * the place Save and Sleep live (disabled: there is nothing to keep yet).
 */
const isEmpty = computed(() => !!source && tabs.value.length === 0);
const heading = computed(() =>
	isHost || !source ? L.thisWindow : windowName(source),
);
const sectionWindowId = computed(() => windowId ?? source?.windowId);

const selection = injectSelection();

function injectSelection(): TabSelectionContext {
	const context = inject(TAB_SELECTION, null);
	if (!context) throw new Error("LiveWindowSection needs TAB_SELECTION");
	return context;
}

// Save / Sleep tooltips name the user's own shortcut, for their platform
// ("⌥⇧S" on macOS, "Alt+Shift+S" elsewhere); none when unassigned
const { shortcutFor } = useCommandShortcuts();

function tipWithShortcut(tip: string, command: string): string {
	const keys = formatShortcut(shortcutFor(command));
	return keys ? withShortcut(tip, keys) : tip;
}

const saveTip = computed(() => tipWithShortcut(L.saveTip, "save_window"));
const sleepTip = computed(() => tipWithShortcut(L.sleepTip, "sleep_window"));

const expandedOverride = ref<boolean | null>(null);
const isExpanded = computed(
	() =>
		expandedOverride.value ??
		(isHost && tabs.value.length <= COLLAPSE_THRESHOLD),
);
const isDragOver = ref(false);

const isSelected = (tab: SlimTab) =>
	!!source && selection.isSelected(source.id, tab.id);

function toggleSelected(tab: SlimTab) {
	if (source) selection.toggle(source.id, tab.id);
}

const sectionEl = useTemplateRef<HTMLElement>("sectionEl");
// The saved rows' budget (shared by every card), so a URL open here and
// saved in a session shares one label-cache entry instead of rebuilding it
// at two lengths in turn
const urlBudget = useUrlBudget(sectionEl);

// Each row's URL as a head that gives up its width first and a tail (the
// part that identifies the page) that stays whole; built only while the
// rows are shown, and again when a label's sanitizer lands
const urlLabels = computed(() => {
	const labels = new Map<number, UrlLabelParts>();
	if (!isExpanded.value) return labels;
	const budget = urlBudget.value;
	for (const tab of tabs.value) {
		labels.set(tab.id, shortenUrlParts(tab.url, tab.title, budget));
	}
	return labels;
});

// A plain click switches to the tab; with a modifier, or while anything is
// selected, it toggles the tab's selection instead
function handleRowClick(tab: SlimTab, event: MouseEvent) {
	if (
		event.shiftKey ||
		event.metaKey ||
		event.ctrlKey ||
		selection.count.value > 0
	) {
		event.preventDefault();
		toggleSelected(tab);
		return;
	}
	emit("activate", tab.id);
}

function handleDragOver(e: DragEvent) {
	// A rail tag goes on a saved session, not on a window: no drop here
	if (isTagDrag(e.dataTransfer)) return;
	e.preventDefault();
	if (e.dataTransfer) {
		e.dataTransfer.dropEffect = "copy";
		isDragOver.value = true;
	}
}

function handleDragLeave(e: DragEvent) {
	const currentTarget = e.currentTarget as HTMLElement | null;
	if (
		currentTarget &&
		!currentTarget.contains(e.relatedTarget as Node | null)
	) {
		isDragOver.value = false;
	}
}

function handleDrop(e: DragEvent) {
	isDragOver.value = false;
	if (!e.dataTransfer || isTagDrag(e.dataTransfer)) return;
	const url =
		decodeTabDrag(e.dataTransfer)?.url || e.dataTransfer.getData("text/plain");
	if (url) emit("open-url", url);
}
</script>

<template>
  <section
    v-if="visible"
    ref="sectionEl"
    class="active-window-section"
    :class="{
      'is-host': isHost,
      'is-focused': focused,
      'is-drop-active': isDragOver,
      'is-collapsed': !isExpanded,
      'is-empty': isEmpty,
    }"
    :data-window-id="sectionWindowId"
    @dragover="handleDragOver"
    @dragleave="handleDragLeave"
    @drop.prevent="handleDrop"
  >
    <header class="section-sticky-header active-window-header">
      <div class="header-title-area">
        <button
          v-if="!isEmpty"
          type="button"
          class="collapse-btn"
          :aria-expanded="isExpanded"
          :aria-label="(isExpanded ? collapseNamed : expandNamed)(heading)"
          @click="expandedOverride = !isExpanded"
        >
          <ChevronDown v-if="isExpanded" :size="14" :stroke-width="1.75" />
          <ChevronRight v-else :size="14" :stroke-width="1.75" />
        </button>
        <h3 class="section-heading" :title="heading">{{ heading }}</h3>
        <span v-if="isEmpty" class="empty-hint">{{ L.emptyHint }}</span>
        <span v-else class="active-badge">{{ openCount(tabs.length) }}</span>
        <span v-if="focused && !isHost" class="focused-indicator">{{ L.focused }}</span>
        <span v-if="!isExpanded" class="favicon-strip" aria-hidden="true">
          <template v-for="tab in tabs.slice(0, 16)" :key="tab.id">
            <img v-if="tab.favIconUrl" :src="tab.favIconUrl" class="strip-favicon" alt="">
          </template>
        </span>
      </div>

      <div class="contextual-action-group">
        <button
          type="button"
          class="btn-action btn-save"
          :disabled="isEmpty"
          :data-tip="isEmpty ? undefined : saveTip"
          @click="emit('save-window')"
        >
          <Save :size="13" :stroke-width="1.75" />
          <span>{{ L.save }}</span>
        </button>
        <button
          type="button"
          class="btn-action btn-sleep"
          :disabled="isEmpty"
          :data-tip="isEmpty ? undefined : sleepTip"
          @click="emit('sleep-window')"
        >
          <Moon :size="13" :stroke-width="1.75" />
          <span>{{ L.sleep }}</span>
        </button>
        <button
          type="button"
          class="btn-action btn-icon-only btn-discard"
          :disabled="isEmpty"
          :data-tip="isEmpty ? undefined : L.discardTip"
          data-tip-align="end"
          :aria-label="L.discardTip"
          @click="emit('discard-tabs')"
        >
          <Zap :size="13" :stroke-width="1.75" />
        </button>
      </div>
    </header>

    <div
      v-if="isExpanded && tabs.length > 0"
      class="active-tabs-list"
      :class="{ 'selection-active': selection.count.value > 0 }"
    >
      <div
        v-for="tab in tabs"
        :key="tab.id"
        class="active-tab-row"
        :class="{ 'is-selected': isSelected(tab), 'is-current': tab.active }"
        :data-live-tab-id="tab.id"
        @click="handleRowClick(tab, $event)"
      >
        <div class="tab-checkbox-wrapper" @click.stop>
          <input
            type="checkbox"
            class="tab-checkbox"
            :checked="isSelected(tab)"
            :aria-label="selectNamed(tab.title || tab.url)"
            @click="toggleSelected(tab)"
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
            @keydown.enter.prevent="emit('activate', tab.id)"
          >{{ tab.title || tab.url }}</a>
          <span class="tab-url" :title="tab.url"><span
            class="url-head"
          >{{ urlLabels.get(tab.id)?.head }}</span><span
            v-if="urlLabels.get(tab.id)?.tail"
            class="url-tail"
          >{{ urlLabels.get(tab.id)?.tail }}</span></span>
          <span v-if="tab.active" class="current-indicator">{{ L.current }}</span>
        </div>

        <div class="tab-trailing">
          <button
            type="button"
            class="btn-tab-action btn-detach-active-tab"
            :data-tip="L.moveToNewWindow"
            :aria-label="L.moveToNewWindow"
            @click.stop="emit('detach', tab.id)"
          >
            <SquareArrowOutUpRight :size="12" :stroke-width="1.75" />
          </button>
          <button
            type="button"
            class="btn-tab-action btn-close-active-tab"
            :data-tip="L.closeTab"
            data-tip-align="end"
            :aria-label="L.closeTab"
            @click.stop="emit('close', tab.id)"
          >
            <X :size="12" :stroke-width="1.75" />
          </button>
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
/* Header and row controls (they once shared global rules with SessionCard;
   these come first so the more specific rules below still win ties) */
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
  border-radius: var(--radius-sm);
  flex-shrink: 0;
}

.collapse-btn:hover {
  background: var(--bg-surface-hover);
  color: var(--text-primary);
}

.btn-action {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 5px 10px;
  background: transparent;
  color: var(--text-secondary);
  border: none;
  border-radius: var(--radius-md);
  font-size: var(--text-sm);
  font-weight: 500;
  cursor: pointer;
}

.btn-action:not(:disabled):hover {
  background: var(--bg-surface-hover);
  color: var(--text-primary);
}

.btn-action.btn-icon-only {
  padding: 5px 7px;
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
  border-radius: var(--radius-xs);
}

.active-window-section {
  display: flex;
  flex-direction: column;
  margin: 4px 16px 24px 16px;
  padding-bottom: 6px;
  background: var(--bg-sidebar);
  border-radius: var(--radius-lg);
}

.active-window-section.is-collapsed {
  padding-bottom: 0;
}

/* Nothing open besides the timeline: a quiet outlined line, not a band */
.active-window-section.is-empty {
  margin-bottom: 16px;
  padding-bottom: 0;
  background: transparent;
}

/* While a row is dragged over, the drop outline above shows instead */
.active-window-section.is-empty:not(.is-drop-active) {
  outline: 1px dashed var(--border-color);
  outline-offset: -1px;
}

.is-empty .section-sticky-header {
  position: static;
  padding: 4px 8px 4px 12px;
  background: transparent;
}

.is-empty .section-heading {
  font-size: var(--text-md);
  color: var(--text-secondary);
}

.empty-hint {
  font-size: var(--text-sm);
  color: var(--text-muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  min-width: 0;
}

/* Disabled (nothing to keep): neutral, not a faded accent fill */
.contextual-action-group .btn-action:disabled {
  background: transparent;
  color: var(--text-muted);
  opacity: 0.6;
  cursor: default;
  filter: none;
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
  border-radius: var(--radius-lg);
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

.section-heading {
  margin: 0;
  font-size: var(--text-lg);
  font-weight: 600;
  color: var(--text-primary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  min-width: 0;
}

.active-badge {
  font-size: var(--text-sm);
  color: var(--text-muted);
  white-space: nowrap;
}

.focused-indicator {
  font-size: var(--text-2xs);
  color: var(--accent-text);
  font-weight: 600;
  flex-shrink: 0;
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
  border-radius: var(--radius-xs);
  flex-shrink: 0;
}

.contextual-action-group {
  display: flex;
  align-items: center;
  gap: 4px;
  flex-shrink: 0;
}

.btn-save {
  background: var(--accent-strong);
  color: var(--on-accent);
}

.btn-save:not(:disabled):hover {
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
  min-height: var(--row-h);
  padding: 3px 12px 3px 8px;
  margin: 0 6px;
  border-radius: var(--radius-md);
  cursor: pointer;
}

.active-tab-row:hover {
  background: var(--bg-surface-hover);
}

.active-tab-row.is-selected {
  background: var(--bg-active-pill);
}

.active-tab-row:hover .tab-checkbox-wrapper,
.active-tab-row:focus-within .tab-checkbox-wrapper,
.active-tab-row.is-selected .tab-checkbox-wrapper,
.active-tabs-list.selection-active .tab-checkbox-wrapper {
  opacity: 1;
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
  font-size: var(--text-md);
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

/* Flex, so .url-head (url-parts.css) ellipsizes before .url-tail */
.active-tab-row .tab-url {
  display: inline-flex;
  font-size: var(--text-sm);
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
  font-size: var(--text-2xs);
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
  border-radius: var(--radius-sm);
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
</style>
