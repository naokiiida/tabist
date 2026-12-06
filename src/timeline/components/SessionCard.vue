<script lang="ts">
import type { InjectionKey as Key } from "vue";

/** Provided by the timeline: true while any tab is selected */
export const SELECTION_MODE: Key<() => boolean> = Symbol("selection-mode");
</script>

<script setup lang="ts">
import {
	BookmarkPlus,
	Check,
	CheckSquare,
	ChevronDown,
	ChevronRight,
	ExternalLink,
	FileText,
	Globe,
	Moon,
	MoreHorizontal,
	Palette,
	Pencil,
	Pin,
	Plus,
	SquareArrowOutUpRight,
	Star,
	Tag,
	Trash2,
	X,
} from "@lucide/vue";
import {
	computed,
	inject,
	nextTick,
	onUnmounted,
	ref,
	useTemplateRef,
	watch,
} from "vue";
import {
	cancelListRelayout,
	requestListRelayout,
} from "../../composables/useListRelayout";
import { useNearViewport } from "../../composables/useNearViewport";
import {
	type Session,
	TAB_GROUP_COLORS,
	type TabGroupColor,
	type TabItem,
} from "../../types/session";
import { getFaviconUrl } from "../../utils/favicon";
import { openedTabKey } from "../../utils/opened";
import { sessionOwnMatches, tabMatches } from "../../utils/sessions";
import {
	type HighlightPart,
	highlightParts,
	shortenUrl,
} from "../../utils/url";
import ExportMenu from "./ExportMenu.vue";

const props = defineProps<{
	session: Session;
	selectedTabIds?: Set<string>;
	searchQuery?: string;
	/** Opened rows by `openedTabKey`; a reactive Map edited in place */
	openedTabs?: ReadonlyMap<string, number>;
	/** Render only the first rows (the timeline mounts long lists gradually) */
	rowLimit?: number;
}>();

// Whether any tab is selected (clicks then toggle selection). Injected as a
// getter so it isn't a prop: a prop flip would re-render every card.
const isSelectionMode = inject(SELECTION_MODE, () => false);

const emit = defineEmits<{
	(e: "restore", sessionId: string): void;
	(e: "delete", sessionId: string): void;
	(e: "update-title", sessionId: string, newTitle: string): void;
	(e: "toggle-pin", sessionId: string): void;
	(e: "toggle-star-session", sessionId: string): void;
	(
		e: "update-color",
		sessionId: string,
		color: TabGroupColor | undefined,
	): void;
	(e: "sync-karakeep", sessionId: string): void;
	(e: "add-tag", sessionId: string, tag: string): void;
	(e: "remove-tag", sessionId: string, tag: string): void;
	(e: "remove-tab", sessionId: string, tabId: string): void;
	(
		e: "open-tab",
		url: string,
		background: boolean,
		sessionId: string,
		tabId: string,
	): void;
	(e: "update-tab-note", sessionId: string, tabId: string, note: string): void;
	(e: "toggle-star-tab", sessionId: string, tabId: string): void;
	(
		e: "move-tab",
		payload: {
			sourceSessionId: string;
			targetSessionId: string;
			tabId: string;
			targetIndex: number;
		},
	): void;
	(e: "toggle-select-tab", sessionId: string, tabId: string): void;
	(
		e: "select-tab-range",
		sessionId: string,
		tabId: string,
		index: number,
	): void;
	(e: "toggle-select-session", sessionId: string): void;
}>();

const COLOR_HEX_MAP: Record<TabGroupColor, string> = {
	blue: "#38bdf8",
	green: "#34d399",
	yellow: "#fbbf24",
	red: "#f87171",
	purple: "#c084fc",
	orange: "#fb923c",
	cyan: "#22d3ee",
	pink: "#f472b6",
	grey: "#94a3b8",
};

const isExpanded = ref(true);
const isEditingTitle = ref(false);
const titleInput = ref(props.session.title);
const titleInputField = useTemplateRef<HTMLInputElement>("titleInputField");
const isAddingTag = ref(false);
const tagInput = ref("");
const tagInputField = useTemplateRef<HTMLInputElement>("tagInputField");

const showColorPicker = ref(false);

const editingNoteTabId = ref<string | null>(null);
const noteInput = ref("");
// Inside the tabs v-for, so Vue fills an array (one editor is open at a time)
const noteInputField = useTemplateRef<HTMLInputElement[]>("noteInputField");

function isTabOpened(tabId: string): boolean {
	return !!props.openedTabs?.has(openedTabKey(props.session.id, tabId));
}

function isTabSelected(tabId: string): boolean {
	return props.selectedTabIds ? props.selectedTabIds.has(tabId) : false;
}

const isAllSelected = computed(() => {
	if (!props.session.tabs || props.session.tabs.length === 0) return false;
	return props.session.tabs.every((tab) => isTabSelected(tab.id));
});

// Auto-applied tags that carry no information beyond the moon icon
const AUTO_TAGS = new Set(["nightly", "daily-backup"]);

const visibleTags = computed(() =>
	props.session.isNightly
		? props.session.tags.filter((t) => !AUTO_TAGS.has(t))
		: props.session.tags,
);

const normalizedQuery = computed(() =>
	(props.searchQuery ?? "").trim().toLowerCase(),
);

interface TabRow {
	tab: TabItem;
	/** Position in `session.tabs` (drag/drop and range selection use it) */
	index: number;
	faviconUrl: string;
	titleParts: HighlightPart[];
	urlParts: HighlightPart[];
}

// Everything a row derives from its tab, built once per session/query
// change rather than on every re-render (selection, drag, menus…). Rows
// whose highlighting didn't change keep their parts arrays, so `v-memo`
// skips them while typing a search.
const rows = computed<TabRow[]>((prev) => {
	// Highlights wait until the card comes near the screen: marking every
	// match on the page made each keystroke rebuild thousands of rows
	const q = rowActionsReady.value ? normalizedQuery.value : "";
	return props.session.tabs.map((tab, index) => {
		const old = prev?.[index]?.tab === tab ? prev[index] : undefined;
		const titleParts = highlightParts(tab.title || tab.url, q);
		const urlParts = highlightParts(
			shortenUrl(tab.url, { title: tab.title }),
			q,
		);
		return {
			tab,
			index,
			faviconUrl: old?.faviconUrl ?? getFaviconUrl(tab.url),
			titleParts:
				old && sameParts(old.titleParts, titleParts)
					? old.titleParts
					: titleParts,
			urlParts:
				old && sameParts(old.urlParts, urlParts) ? old.urlParts : urlParts,
		};
	});
});

function sameParts(a: HighlightPart[], b: HighlightPart[]): boolean {
	return (
		a.length === b.length &&
		a.every((p, i) => p.text === b[i].text && p.match === b[i].match)
	);
}

// Per-row actions are invisible until the row is hovered or focused, yet
// they are ~40% of the list's DOM. Build them, and point favicons at their
// URL, only for cards that come near the viewport (and keep them), so they
// exist before the pointer gets there.
// Touch screens show them at rest, so build them everywhere there.
const ACTIONS_ALWAYS_SHOWN =
	typeof matchMedia !== "undefined" && matchMedia("(hover: none)").matches;
const tabsListEl = useTemplateRef<HTMLElement>("tabsListEl");
const nearViewport = useNearViewport(tabsListEl);
const rowActionsReady = computed(
	() => ACTIONS_ALWAYS_SHOWN || nearViewport.value,
);

// While searching, rows that don't match are hidden unless the session
// itself matched. Hidden, not removed: clearing the search then reveals them
// instead of building them again.
const hiddenTabIds = computed<Set<string> | null>(() => {
	const q = normalizedQuery.value;
	if (!q || sessionOwnMatches(props.session, q)) return null;
	const hidden = new Set<string>();
	for (const tab of props.session.tabs) {
		if (!tabMatches(tab, q)) hidden.add(tab.id);
	}
	return hidden;
});

const hiddenTabCount = computed(() => hiddenTabIds.value?.size ?? 0);

const mountedRows = computed(() =>
	props.rowLimit === undefined
		? rows.value
		: rows.value.slice(0, props.rowLimit),
);

// The header is 40 px and every row 30 px, so the card's height is known
// without laying it out (its 12 px padding comes on top of the content
// size): off-screen cards skip style, layout and paint (content-visibility)
// yet the page, scrollbar and scrobbler stay exact.
const ROW_HEIGHT = 30;
const HEADER_HEIGHT = 40;
const shownRowCount = computed(() => {
	const hidden = hiddenTabIds.value;
	if (!hidden) return mountedRows.value.length;
	let n = 0;
	for (const r of mountedRows.value) if (!hidden.has(r.tab.id)) n++;
	return n;
});

const cardHeight = computed(
	() =>
		`${HEADER_HEIGHT + (isExpanded.value ? shownRowCount.value * ROW_HEIGHT : 0)}px`,
);

// A card that has been rendered keeps its last rendered height while it is
// off-screen, even after its rows change, and ignores the estimate. Cards
// that came near the screen (so may have been rendered) are rendered once
// more in idle time when their row count changes.
const relayoutList = ref(false);
watch(shownRowCount, () => {
	if (nearViewport.value) requestListRelayout(relayoutList);
});
onUnmounted(() => cancelListRelayout(relayoutList));

// Auto-named nightly snapshots: the group heading and moon already say
// "nightly", so show just the window part of the title
const displayTitle = computed(() => {
	const { title, isNightly, isExplicitlyNamed } = props.session;
	if (!isNightly || isExplicitlyNamed) return title;
	return title.match(/\((Window \d+)\)\s*$/)?.[1] ?? title;
});

const showMoreMenu = ref(false);
const moreButton = useTemplateRef<HTMLButtonElement>("moreButton");
const moreMenu = useTemplateRef<HTMLElement>("moreMenu");

function menuItems(): HTMLElement[] {
	return Array.from(
		moreMenu.value?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [],
	);
}

async function toggleMoreMenu() {
	if (showMoreMenu.value) {
		closeMoreMenu();
		return;
	}
	showMoreMenu.value = true;
	await nextTick();
	menuItems()[0]?.focus();
}

function closeMoreMenu(returnFocus = false) {
	showMoreMenu.value = false;
	showColorPicker.value = false;
	if (returnFocus) moreButton.value?.focus();
}

function handleMenuKeydown(event: KeyboardEvent) {
	const items = menuItems();
	const current = items.indexOf(document.activeElement as HTMLElement);
	if (event.key === "Escape") {
		event.preventDefault();
		event.stopPropagation();
		closeMoreMenu(true);
	} else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
		event.preventDefault();
		const step = event.key === "ArrowDown" ? 1 : -1;
		items[(current + step + items.length) % items.length]?.focus();
	} else if (event.key === "Home" || event.key === "End") {
		event.preventDefault();
		items[event.key === "Home" ? 0 : items.length - 1]?.focus();
	} else if (event.key === "Tab") {
		closeMoreMenu();
	}
}

function menuAction(fn: () => void) {
	fn();
	closeMoreMenu();
}

function handleTabClick(tab: TabItem, index: number, event: MouseEvent) {
	if (event.shiftKey) {
		event.preventDefault();
		emit("select-tab-range", props.session.id, tab.id, index);
		return;
	}
	if (isSelectionMode()) {
		event.preventDefault();
		emit("toggle-select-tab", props.session.id, tab.id);
		return;
	}
	// Plain click and Cmd/Ctrl-click both open in the background so the
	// index tab stays in front while you pick several tabs in a row.
	event.preventDefault();
	emit("open-tab", tab.url, true, props.session.id, tab.id);
}

function handleTabKeydown(tab: TabItem, event: KeyboardEvent) {
	if (event.key === "Enter") {
		event.preventDefault();
		event.stopPropagation();
		// Shift+Enter opens and switches to the tab
		emit("open-tab", tab.url, !event.shiftKey, props.session.id, tab.id);
	}
}

function handleCheckboxClick(tab: TabItem, index: number, event: MouseEvent) {
	event.stopPropagation();
	if (event.shiftKey) {
		emit("select-tab-range", props.session.id, tab.id, index);
		return;
	}
	emit("toggle-select-tab", props.session.id, tab.id);
}

const formattedDate = computed(() => {
	const d = new Date(props.session.createdAt);
	return d.toLocaleDateString(undefined, {
		month: "short",
		day: "numeric",
		hour: "2-digit",
		minute: "2-digit",
	});
});

async function startAddingTag() {
	isAddingTag.value = true;
	tagInput.value = "";
	await nextTick();
	tagInputField.value?.focus();
}

async function startEditing() {
	isEditingTitle.value = true;
	titleInput.value = props.session.title;
	await nextTick();
	titleInputField.value?.focus();
}

// Esc closes an editor without committing; removing the focused input then
// fires a blur, which must not commit it either (as with the note editor)
function saveTitle() {
	if (!isEditingTitle.value) return;
	isEditingTitle.value = false;
	const trimmed = titleInput.value.trim();
	if (trimmed && trimmed !== props.session.title) {
		emit("update-title", props.session.id, trimmed);
	}
}

function handleAddTag() {
	if (!isAddingTag.value) return;
	const val = tagInput.value.trim().replace(/^#/, "");
	if (val && !props.session.tags.includes(val)) {
		emit("add-tag", props.session.id, val);
	}
	tagInput.value = "";
	isAddingTag.value = false;
}

function selectColor(color: TabGroupColor | undefined) {
	showColorPicker.value = false;
	emit("update-color", props.session.id, color);
}

async function toggleNoteEditor(tab: TabItem) {
	if (editingNoteTabId.value === tab.id) {
		saveTabNote(tab.id);
	} else {
		editingNoteTabId.value = tab.id;
		noteInput.value = tab.note || "";
		await nextTick();
		noteInputField.value?.[0]?.focus();
	}
}

function saveTabNote(tabId: string) {
	if (editingNoteTabId.value === tabId) {
		emit("update-tab-note", props.session.id, tabId, noteInput.value.trim());
		editingNoteTabId.value = null;
	}
}

function cancelNoteEditor() {
	editingNoteTabId.value = null;
}

function handleDetachTab(url: string) {
	if (typeof chrome !== "undefined" && chrome.windows?.create) {
		chrome.windows.create({ url });
	} else {
		window.open(url, "_blank");
	}
}

const draggingTabId = ref<string | null>(null);
const dropTargetIndex = ref<number | null>(null);
const dropPosition = ref<"before" | "after" | null>(null);

function handleDragStart(e: DragEvent, tab: Session["tabs"][0]) {
	if (!e.dataTransfer) return;
	e.dataTransfer.effectAllowed = "move";
	const payload = {
		sessionId: props.session.id,
		tabId: tab.id,
		url: tab.url,
		title: tab.title,
	};
	e.dataTransfer.setData("application/json", JSON.stringify(payload));
	e.dataTransfer.setData("text/plain", tab.url);
	draggingTabId.value = tab.id;
}

function handleDragEnd() {
	draggingTabId.value = null;
	dropTargetIndex.value = null;
	dropPosition.value = null;
}

function handleDragOver(e: DragEvent, index: number) {
	if (!e.dataTransfer) return;
	e.dataTransfer.dropEffect = "move";
	const currentTarget = e.currentTarget as HTMLElement | null;
	if (currentTarget) {
		const rect = currentTarget.getBoundingClientRect();
		const midY = rect.top + rect.height / 2;
		dropPosition.value = e.clientY < midY ? "before" : "after";
		dropTargetIndex.value = index;
	}
}

function handleDragLeave(e: DragEvent, index: number) {
	const currentTarget = e.currentTarget as HTMLElement | null;
	if (
		currentTarget &&
		!currentTarget.contains(e.relatedTarget as Node | null)
	) {
		if (dropTargetIndex.value === index) {
			dropTargetIndex.value = null;
			dropPosition.value = null;
		}
	}
}

function handleDrop(e: DragEvent, index: number) {
	if (!e.dataTransfer) return;
	try {
		const raw = e.dataTransfer.getData("application/json");
		if (!raw) return;
		const data = JSON.parse(raw);
		if (!data?.sessionId || !data.tabId) return;

		const targetIndex = dropPosition.value === "after" ? index + 1 : index;

		emit("move-tab", {
			sourceSessionId: data.sessionId,
			targetSessionId: props.session.id,
			tabId: data.tabId,
			targetIndex,
		});
	} catch {
		// ignore invalid data
	} finally {
		dropTargetIndex.value = null;
		dropPosition.value = null;
		draggingTabId.value = null;
	}
}

function handleDropOnList(e: DragEvent) {
	if (dropTargetIndex.value !== null) return;
	if (!e.dataTransfer) return;
	try {
		const raw = e.dataTransfer.getData("application/json");
		if (!raw) return;
		const data = JSON.parse(raw);
		if (!data?.sessionId || !data.tabId) return;

		emit("move-tab", {
			sourceSessionId: data.sessionId,
			targetSessionId: props.session.id,
			tabId: data.tabId,
			targetIndex: props.session.tabs.length,
		});
	} catch {
		// ignore invalid data
	} finally {
		dropTargetIndex.value = null;
		dropPosition.value = null;
		draggingTabId.value = null;
	}
}
</script>

<template>
  <section
    class="session-card session-section"
    :class="{
      'is-nightly': session.isNightly,
      'is-pinned': session.pinned,
      'is-starred': session.starred,
      'is-menu-open': showMoreMenu,
      'is-relayout': relayoutList,
    }"
    :style="{ containIntrinsicBlockSize: cardHeight }"
    :data-color="session.color || undefined"
  >
    <!-- Sticky Section Header -->
    <header class="session-sticky-header">
      <div class="header-left">
        <button
          type="button"
          class="collapse-btn"
          :aria-expanded="isExpanded"
          :aria-label="isExpanded ? 'Collapse session' : 'Expand session'"
          @click="isExpanded = !isExpanded"
        >
          <ChevronDown v-if="isExpanded" :size="14" :stroke-width="1.75" />
          <ChevronRight v-else :size="14" :stroke-width="1.75" />
        </button>

        <input
          v-if="isEditingTitle"
          ref="titleInputField"
          v-model="titleInput"
          class="title-input"
          aria-label="Session title"
          @blur="saveTitle"
          @keydown.enter="saveTitle"
          @keydown.esc="isEditingTitle = false"
        >
        <h3
          v-else
          class="session-title"
          title="Double-click to rename"
          @dblclick="startEditing"
        >
          {{ displayTitle }}
        </h3>

        <span
          v-if="session.color"
          class="session-color-dot"
          :class="`dot-${session.color}`"
          role="img"
          :aria-label="`Color: ${session.color}`"
        />

        <!-- State icons only when ON -->
        <span class="state-icons">
          <Star
            v-if="session.starred"
            :size="12"
            :stroke-width="1.75"
            fill="currentColor"
            class="state-icon state-star"
            aria-label="Starred"
          />
          <Pin
            v-if="session.pinned"
            :size="12"
            :stroke-width="1.75"
            class="state-icon state-pin"
            aria-label="Pinned"
          />
          <Moon
            v-if="session.isNightly"
            :size="12"
            :stroke-width="1.75"
            class="state-icon state-nightly"
            aria-label="Nightly sleep"
          />
        </span>

        <span class="session-meta">
          <span class="meta-count">
            <template v-if="hiddenTabCount > 0">{{ session.tabs.length - hiddenTabCount }} of </template>{{ session.tabs.length }} tabs
          </span>
          <span class="meta-separator" aria-hidden="true">·</span>
          <span class="meta-date">{{ formattedDate }}</span>
        </span>

        <!-- Inline tags -->
        <span v-if="visibleTags.length > 0 || isAddingTag" class="tags-row">
          <span
            v-for="tag in visibleTags"
            :key="tag"
            class="tag-pill"
          >
            #{{ tag }}
            <button
              type="button"
              class="tag-remove"
              :aria-label="`Remove tag ${tag}`"
              @click.stop="emit('remove-tag', session.id, tag)"
            >
              <X :size="10" :stroke-width="1.75" />
            </button>
          </span>
          <input
            v-if="isAddingTag"
            ref="tagInputField"
            v-model="tagInput"
            placeholder="tag name…"
            class="tag-input"
            aria-label="New tag"
            @blur="handleAddTag"
            @keydown.enter="handleAddTag"
            @keydown.esc="isAddingTag = false"
          >
        </span>
      </div>

      <!-- Hover / focus revealed actions, overlaid so they take no width at rest -->
      <div class="header-actions">
        <button
          type="button"
          class="btn-action btn-restore"
          data-tip="Reopen every tab in a new window"
          @click="emit('restore', session.id)"
        >
          <ExternalLink :size="13" :stroke-width="1.75" />
          <span class="btn-label">Restore</span>
        </button>

        <ExportMenu :session="session" />

        <button
          type="button"
          class="btn-action btn-icon-only btn-karakeep"
          data-tip="Sync to Karakeep"
          aria-label="Sync to Karakeep"
          @click="emit('sync-karakeep', session.id)"
        >
          <BookmarkPlus :size="13" :stroke-width="1.75" />
        </button>

        <div class="more-menu-container">
          <button
            ref="moreButton"
            type="button"
            class="btn-action btn-icon-only btn-more"
            data-tip="More actions"
            data-tip-align="end"
            aria-label="More session actions"
            aria-haspopup="menu"
            :aria-expanded="showMoreMenu"
            @click="toggleMoreMenu"
          >
            <MoreHorizontal :size="14" :stroke-width="1.75" />
          </button>

          <div
            v-if="showMoreMenu"
            class="menu-backdrop"
            @click="closeMoreMenu()"
          />
          <div
            v-if="showMoreMenu"
            ref="moreMenu"
            class="more-menu"
            role="menu"
            aria-label="Session actions"
            @keydown="handleMenuKeydown"
          >
            <button
              type="button"
              role="menuitem"
              class="menu-item btn-star"
              :class="{ active: session.starred }"
              @click="menuAction(() => emit('toggle-star-session', session.id))"
            >
              <Star :size="13" :stroke-width="1.75" :fill="session.starred ? 'currentColor' : 'none'" />
              <span>{{ session.starred ? 'Unstar session' : 'Star session' }}</span>
            </button>
            <button
              type="button"
              role="menuitem"
              class="menu-item btn-pin"
              :class="{ active: session.pinned }"
              @click="menuAction(() => emit('toggle-pin', session.id))"
            >
              <Pin :size="13" :stroke-width="1.75" />
              <span>{{ session.pinned ? 'Unpin from top' : 'Pin to top' }}</span>
            </button>
            <button
              type="button"
              role="menuitem"
              class="menu-item btn-rename"
              @click="menuAction(startEditing)"
            >
              <Pencil :size="13" :stroke-width="1.75" />
              <span>Rename</span>
            </button>
            <button
              type="button"
              role="menuitem"
              class="menu-item btn-add-tag"
              @click="menuAction(startAddingTag)"
            >
              <Tag :size="13" :stroke-width="1.75" />
              <span>Add tag</span>
            </button>
            <button
              type="button"
              role="menuitem"
              class="menu-item btn-color"
              :class="{ active: !!session.color }"
              :aria-expanded="showColorPicker"
              @click="showColorPicker = !showColorPicker"
            >
              <span
                v-if="session.color"
                class="color-indicator-dot"
                :style="{ backgroundColor: COLOR_HEX_MAP[session.color] }"
              />
              <Palette v-else :size="13" :stroke-width="1.75" />
              <span>Color</span>
            </button>
            <div v-if="showColorPicker" class="color-picker-dropdown">
              <div class="color-options-grid">
                <button
                  v-for="color in TAB_GROUP_COLORS"
                  :key="color"
                  type="button"
                  class="color-swatch-btn"
                  :class="{ active: session.color === color }"
                  :style="{ backgroundColor: COLOR_HEX_MAP[color] }"
                  :title="color"
                  :aria-label="`Color ${color}`"
                  @click="menuAction(() => selectColor(color))"
                />
              </div>
              <button
                v-if="session.color"
                type="button"
                class="color-clear-btn"
                @click="menuAction(() => selectColor(undefined))"
              >
                <X :size="11" :stroke-width="1.75" />
                <span>Clear color</span>
              </button>
            </div>
            <button
              type="button"
              role="menuitem"
              class="menu-item btn-select-session"
              :class="{ active: isAllSelected }"
              @click="menuAction(() => emit('toggle-select-session', session.id))"
            >
              <CheckSquare :size="13" :stroke-width="1.75" />
              <span>{{ isAllSelected ? 'Deselect all tabs' : 'Select all tabs' }}</span>
            </button>
            <button
              type="button"
              role="menuitem"
              class="menu-item btn-sync-karakeep"
              @click="menuAction(() => emit('sync-karakeep', session.id))"
            >
              <BookmarkPlus :size="13" :stroke-width="1.75" />
              <span>Sync to Karakeep</span>
            </button>
            <div class="menu-separator" role="separator" />
            <button
              type="button"
              role="menuitem"
              class="menu-item btn-delete"
              @click="menuAction(() => emit('delete', session.id))"
            >
              <Trash2 :size="13" :stroke-width="1.75" />
              <span>Delete session</span>
            </button>
          </div>
        </div>
      </div>
    </header>

    <!-- Tab List: one line per tab -->
    <div
      v-if="isExpanded"
      ref="tabsListEl"
      class="tabs-list"
      @dragover.prevent
      @drop.prevent="handleDropOnList"
    >
      <!-- v-memo lists everything a row renders: add new per-row state to it -->
      <div
        v-for="{ tab, index, faviconUrl, titleParts, urlParts } in mountedRows"
        :key="tab.id"
        v-memo="[
          tab, index, titleParts, urlParts, faviconUrl,
          !!hiddenTabIds?.has(tab.id),
          isTabSelected(tab.id),
          isTabOpened(tab.id),
          draggingTabId === tab.id,
          dropTargetIndex === index ? dropPosition : null,
          editingNoteTabId === tab.id ? noteInput : null,
          rowActionsReady,
        ]"
        class="tab-item"
        :class="{
          'is-dragging': draggingTabId === tab.id,
          'drop-target-before': dropTargetIndex === index && dropPosition === 'before',
          'drop-target-after': dropTargetIndex === index && dropPosition === 'after',
          'is-selected': isTabSelected(tab.id),
          'is-opened': isTabOpened(tab.id),
          'is-starred': tab.starred,
          'is-filtered-out': hiddenTabIds?.has(tab.id),
        }"
        draggable="true"
        @dragstart="handleDragStart($event, tab)"
        @dragend="handleDragEnd"
        @dragover.prevent="handleDragOver($event, index)"
        @dragleave="handleDragLeave($event, index)"
        @drop.prevent.stop="handleDrop($event, index)"
        @click="handleTabClick(tab, index, $event)"
      >
        <div class="tab-checkbox-wrapper" @click.stop>
          <input
            type="checkbox"
            class="tab-checkbox"
            :checked="isTabSelected(tab.id)"
            :aria-label="`Select ${tab.title || tab.url}`"
            @click="handleCheckboxClick(tab, index, $event)"
          >
        </div>

        <div class="tab-leading">
          <!-- Setting src costs even for lazy images: only near the viewport -->
          <img
            :src="rowActionsReady ? faviconUrl : undefined"
            class="tab-favicon"
            alt=""
            loading="lazy"
            @error="($event.target as HTMLElement).style.display = 'none'"
          >
          <Globe :size="14" :stroke-width="1.75" class="tab-favicon-fallback" />
          <span
            v-if="isTabOpened(tab.id)"
            class="opened-indicator"
            title="Opened in background today"
          >
            <Check :size="8" :stroke-width="3.5" aria-hidden="true" />
            <span class="sr-only">Opened</span>
          </span>
        </div>

        <div class="tab-body">
          <a
            class="tab-title"
            :href="tab.url"
            :title="tab.title || tab.url"
            draggable="false"
            @keydown="handleTabKeydown(tab, $event)"
          ><template
            v-for="(part, i) in titleParts"
            :key="i"
          ><mark v-if="part.match">{{ part.text }}</mark><template v-else>{{ part.text }}</template></template></a>
          <span class="tab-url" :title="tab.url"><template
            v-for="(part, i) in urlParts"
            :key="i"
          ><mark v-if="part.match">{{ part.text }}</mark><template v-else>{{ part.text }}</template></template></span>
          <span
            v-if="tab.groupTitle"
            class="group-badge"
            :class="`group-${tab.groupColor || 'blue'}`"
          >
            {{ tab.groupTitle }}
          </span>

          <!-- Per-tab note: inline snippet or editor -->
          <span
            v-if="tab.note && editingNoteTabId !== tab.id"
            class="tab-note-snippet"
            :title="tab.note"
            @click.stop="toggleNoteEditor(tab)"
          >
            <FileText :size="11" :stroke-width="1.75" class="tab-note-icon" />
            <span class="tab-note-text">{{ tab.note }}</span>
          </span>
          <span
            v-if="editingNoteTabId === tab.id"
            class="tab-note-editor"
            @click.stop
          >
            <input
              ref="noteInputField"
              v-model="noteInput"
              type="text"
              placeholder="Note… (Enter to save, Esc to cancel)"
              class="tab-note-input"
              aria-label="Tab note"
              @blur="saveTabNote(tab.id)"
              @keydown.enter.prevent="saveTabNote(tab.id)"
              @keydown.esc.prevent="cancelNoteEditor"
            >
          </span>
        </div>

        <div class="tab-trailing">
          <!-- A starred tab's star shows at rest, so it is always built -->
          <button
            v-if="rowActionsReady || tab.starred"
            type="button"
            class="btn-tab-action btn-tab-star"
            :class="{ active: tab.starred }"
            :data-tip="tab.starred ? 'Unstar tab' : 'Star tab'"
            :aria-label="tab.starred ? 'Unstar tab' : 'Star tab'"
            :aria-pressed="!!tab.starred"
            @click.stop="emit('toggle-star-tab', session.id, tab.id)"
          >
            <Star :size="12" :stroke-width="1.75" :fill="tab.starred ? 'currentColor' : 'none'" />
          </button>
          <template v-if="rowActionsReady">
          <button
            type="button"
            class="btn-tab-action btn-tab-note"
            :class="{ 'has-note': !!tab.note, active: editingNoteTabId === tab.id }"
            :data-tip="tab.note ? 'Edit note' : 'Add note'"
            :aria-label="tab.note ? 'Edit note' : 'Add note'"
            @click.stop="toggleNoteEditor(tab)"
          >
            <FileText :size="12" :stroke-width="1.75" />
          </button>
          <button
            type="button"
            class="btn-tab-action btn-detach-tab"
            data-tip="Open in new window"
            aria-label="Open in new window"
            @click.stop="handleDetachTab(tab.url)"
          >
            <SquareArrowOutUpRight :size="12" :stroke-width="1.75" />
          </button>
          <button
            type="button"
            class="btn-tab-action btn-remove-tab"
            data-tip="Remove from session"
            data-tip-align="end"
            aria-label="Remove from session"
            @click.stop="emit('remove-tab', session.id, tab.id)"
          >
            <X :size="12" :stroke-width="1.75" />
          </button>
          </template>
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
.session-section {
  display: flex;
  flex-direction: column;
  background: transparent;
  padding: 0 0 12px;
  margin: 0;
  content-visibility: auto;
}

/* Containment clips to the card and stacks it on its own: lift it while
   menus, tooltips, focus rings or drop markers may reach past the edges.
   Tooltips open below, so only the header's and the last rows' can; lifting
   it on any hover made every card under a scrolling pointer restyle. */
.session-section.is-relayout,
.session-section.is-menu-open,
.session-section:has(
    .session-sticky-header:hover,
    .tab-item:nth-last-child(-n + 2 of :not(.is-filtered-out)):hover
  ),
.session-section:focus-within,
.session-section:has(.drop-target-before, .drop-target-after) {
  content-visibility: visible;
}

/* The hairline between sessions lives in the timeline (App.vue) */

/* Sticky Header: background only, no borders */
.session-sticky-header {
  position: sticky;
  top: var(--header-height);
  z-index: 10;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  min-height: 40px;
  padding: 6px 16px 6px 0;
  background: var(--bg-surface-glass);
  backdrop-filter: blur(12px);
}

.session-section.is-menu-open .session-sticky-header {
  z-index: 25;
}

.header-left {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  flex: 1;
}

.collapse-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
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

.session-title {
  margin: 0;
  font-size: 14px;
  font-weight: 600;
  color: var(--text-primary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  min-width: 0;
  flex-shrink: 1;
}

/* Session color: a small dot beside the title, on the same axis as the text */
.session-color-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  flex-shrink: 0;
  background: var(--session-color, var(--group-grey));
}

.dot-grey { --session-color: var(--group-grey); }
.dot-blue { --session-color: var(--group-blue); }
.dot-red { --session-color: var(--group-red); }
.dot-yellow { --session-color: var(--group-yellow); }
.dot-green { --session-color: var(--group-green); }
.dot-pink { --session-color: var(--group-pink); }
.dot-purple { --session-color: var(--group-purple); }
.dot-cyan { --session-color: var(--group-cyan); }
.dot-orange { --session-color: var(--group-orange); }

.title-input {
  background: var(--bg-input);
  border: 1px solid var(--accent);
  color: var(--text-primary);
  font-size: 14px;
  font-weight: 600;
  padding: 2px 6px;
  border-radius: 4px;
  outline: none;
  min-width: 240px;
}

.state-icons {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  flex-shrink: 0;
}

.state-icons:empty {
  display: none;
}

.state-star {
  color: var(--star);
}

.state-pin {
  color: var(--accent);
}

.state-nightly {
  color: #a78bfa;
}

.session-meta {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 12px;
  color: var(--text-muted);
  white-space: nowrap;
  flex-shrink: 0;
  font-variant-numeric: tabular-nums;
}

.meta-separator {
  opacity: 0.6;
}

/* Inline tags */
.tags-row {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
  overflow: hidden;
}

.tag-pill {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  font-size: 11px;
  color: var(--accent-text);
  padding: 1px 4px;
  border-radius: 3px;
  white-space: nowrap;
}

.tag-remove {
  background: transparent;
  border: none;
  color: inherit;
  cursor: pointer;
  padding: 0;
  display: flex;
  align-items: center;
  opacity: 0;
  width: 0;
  overflow: hidden;
  transition: opacity 0.12s ease;
}

.tag-pill:hover .tag-remove,
.tag-remove:focus-visible {
  opacity: 1;
  width: 10px;
}

.tag-input {
  background: var(--bg-input);
  border: 1px solid var(--accent);
  color: var(--text-primary);
  font-size: 11px;
  padding: 2px 6px;
  border-radius: 3px;
  outline: none;
  width: 120px;
}

/*
 * Header actions appear on hover / keyboard focus. They are overlaid on the
 * right edge (fading the header behind them) so at rest they take no width
 * and long titles and tags are not truncated early.
 */
.header-actions {
  position: absolute;
  top: 50%;
  right: 16px;
  transform: translateY(-50%);
  display: flex;
  align-items: center;
  gap: 4px;
  padding-left: 32px;
  background: linear-gradient(
    to right,
    transparent,
    var(--bg-app) 28px
  );
  opacity: 0;
  pointer-events: none;
  transition: opacity 0.12s ease;
}

.session-section:hover .header-actions,
.session-sticky-header:focus-within .header-actions,
.session-section.is-menu-open .header-actions {
  opacity: 1;
  pointer-events: auto;
}

@media (hover: none) {
  .header-actions {
    position: static;
    transform: none;
    background: none;
    padding-left: 0;
    opacity: 1;
    pointer-events: auto;
  }
}

.btn-action {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  background: transparent;
  color: var(--text-secondary);
  border: none;
  padding: 4px 8px;
  border-radius: 5px;
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  transition: background 0.12s ease, color 0.12s ease;
}

.btn-action:hover {
  background: var(--bg-surface-hover);
  color: var(--text-primary);
}

.btn-icon-only {
  padding: 4px 6px;
}

.btn-restore {
  color: var(--accent-text);
}

/* More menu */
.more-menu-container {
  position: relative;
  display: inline-flex;
}

.menu-backdrop {
  position: fixed;
  inset: 0;
  z-index: 99;
}

.more-menu {
  position: absolute;
  top: calc(100% + 4px);
  right: 0;
  z-index: 100;
  min-width: 190px;
  background: var(--bg-surface);
  border: 1px solid var(--border-color);
  border-radius: 8px;
  padding: 4px;
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.18);
  display: flex;
  flex-direction: column;
}

.menu-item {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  padding: 6px 8px;
  background: transparent;
  border: none;
  border-radius: 5px;
  color: var(--text-primary);
  font-size: 12px;
  text-align: left;
  cursor: pointer;
}

.menu-item:hover,
.menu-item:focus-visible {
  background: var(--bg-surface-hover);
}

.menu-item.active {
  color: var(--accent-text);
}

.btn-star.active {
  color: var(--star);
}

.menu-item.btn-delete {
  color: var(--danger);
}

.menu-item.btn-delete:hover {
  background: var(--danger-bg);
}

.menu-separator {
  height: 1px;
  margin: 4px 2px;
  background: var(--border-subtle);
}

.color-indicator-dot {
  width: 12px;
  height: 12px;
  border-radius: 50%;
  display: inline-block;
  box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.2);
}

.color-picker-dropdown {
  padding: 6px 8px 8px 30px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.color-options-grid {
  display: grid;
  grid-template-columns: repeat(5, 18px);
  gap: 6px;
}

.color-swatch-btn {
  width: 18px;
  height: 18px;
  border-radius: 50%;
  border: 2px solid transparent;
  cursor: pointer;
  transition: transform 0.15s ease, border-color 0.15s ease;
  padding: 0;
}

.color-swatch-btn:hover {
  transform: scale(1.2);
}

.color-swatch-btn.active {
  border-color: var(--text-primary);
}

.color-clear-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  width: fit-content;
  background: transparent;
  border: none;
  color: var(--text-muted);
  font-size: 11px;
  padding: 2px 0;
  cursor: pointer;
}

.color-clear-btn:hover {
  color: var(--text-primary);
}

/* Tab List — one line per tab, no dividers */
.tabs-list {
  display: flex;
  flex-direction: column;
}

.tab-item {
  position: relative;
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 30px;
  padding: 3px 12px 3px 4px;
  cursor: pointer;
  border-radius: 6px;
  margin: 0 8px 0 0;
  transition: background 0.1s ease;
}

.tab-item:hover {
  background: var(--bg-surface-hover);
}

.tab-item.is-dragging {
  opacity: 0.35;
}

.tab-item.drop-target-before::before,
.tab-item.drop-target-after::after {
  content: "";
  position: absolute;
  left: 24px;
  right: 24px;
  height: 2px;
  background: var(--accent);
  z-index: 10;
  pointer-events: none;
  border-radius: 1px;
}

.tab-item.drop-target-before::before {
  top: -1px;
}

.tab-item.drop-target-after::after {
  bottom: -1px;
}

.tab-item.is-selected {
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

.tab-item:hover .tab-checkbox-wrapper,
.tab-item:focus-within .tab-checkbox-wrapper,
.tab-item.is-selected .tab-checkbox-wrapper,
:global(.sessions-stream.selection-active .tab-checkbox-wrapper) {
  opacity: 1;
}

.tab-item.is-filtered-out {
  display: none;
}

.tab-leading {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 16px;
  height: 16px;
  flex-shrink: 0;
  position: relative;
}

.tab-favicon {
  width: 16px;
  height: 16px;
  border-radius: 2px;
  position: relative;
  z-index: 1;
  background: var(--bg-app);
}

.tab-favicon-fallback {
  position: absolute;
  color: var(--text-muted);
}

.tab-body {
  display: flex;
  align-items: baseline;
  gap: 10px;
  min-width: 0;
  flex: 1;
}

.tab-title {
  font-size: 13px;
  font-weight: 400;
  color: var(--text-primary);
  text-decoration: none;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  min-width: 0;
  flex: 0 1 auto;
}

.tab-title:focus-visible {
  outline-offset: 2px;
  border-radius: 2px;
}

.tab-item:hover .tab-title {
  color: var(--accent-text);
}

/*
 * Opened in background (today): the row steps back a little and the favicon
 * carries a check badge. The title stays darker than the URL so it does not
 * read as "disabled".
 */
.tab-item.is-opened .tab-title {
  color: var(--text-secondary);
}

.tab-item.is-opened .tab-favicon,
.tab-item.is-opened .tab-favicon-fallback {
  opacity: 0.6;
}

.tab-item.is-opened:hover .tab-favicon,
.tab-item.is-opened:hover .tab-favicon-fallback {
  opacity: 1;
}

.opened-indicator {
  position: absolute;
  right: -4px;
  bottom: -3px;
  z-index: 2;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 11px;
  height: 11px;
  border-radius: 50%;
  background: var(--checkbox-checked);
  color: var(--bg-app);
  box-shadow: 0 0 0 1.5px var(--bg-app);
}

.tab-url {
  font-size: 11.5px;
  color: var(--text-muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  flex: 0 1 auto;
  min-width: 80px;
  max-width: 45%;
}

.tab-item:hover .tab-url,
.tab-item.is-selected .tab-url {
  color: var(--text-secondary);
}

mark {
  background: rgba(251, 191, 36, 0.35);
  color: inherit;
  border-radius: 2px;
  padding: 0 1px;
}

.tab-note-snippet {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 11px;
  color: var(--accent-text);
  min-width: 0;
  max-width: 30%;
  flex: 0 1 auto;
  cursor: pointer;
}

.tab-note-icon {
  flex-shrink: 0;
}

.tab-note-text {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.tab-note-editor {
  flex: 1;
  min-width: 160px;
}

.tab-note-input {
  width: 100%;
  max-width: 420px;
  background: var(--bg-input);
  border: 1px solid var(--accent);
  color: var(--text-primary);
  font-size: 11px;
  padding: 2px 6px;
  border-radius: 3px;
  outline: none;
}

/* Trailing per-tab actions: revealed on hover / focus */
.tab-trailing {
  display: flex;
  align-items: center;
  gap: 2px;
  flex-shrink: 0;
}

.btn-tab-action {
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
  pointer-events: none;
  transition: opacity 0.12s ease, background 0.12s ease;
}

.tab-item:hover .btn-tab-action,
.tab-item:focus-within .btn-tab-action,
.btn-tab-action:focus-visible,
.btn-tab-star.active {
  opacity: 1;
  pointer-events: auto;
}

@media (hover: none) {
  .btn-tab-action {
    opacity: 1;
    pointer-events: auto;
  }
}

.btn-tab-action:hover {
  background: var(--bg-app);
  color: var(--text-primary);
}

/* Starred tabs keep their star visible at rest */
.btn-tab-star.active {
  opacity: 1;
  color: var(--star);
}

.btn-tab-star:hover {
  color: var(--star);
}

.btn-tab-note.has-note {
  color: var(--accent-text);
}

.btn-remove-tab:hover {
  background: var(--danger-bg);
  color: var(--danger);
}

/* Tab Group Badges */
.group-badge {
  font-size: 10px;
  padding: 0 5px;
  border-radius: 3px;
  font-weight: 600;
  flex-shrink: 0;
  --group-fg: var(--group-blue);
  color: var(--group-fg);
  background: color-mix(in srgb, var(--group-fg) var(--group-badge-tint), transparent);
}

.group-grey { --group-fg: var(--group-grey); }
.group-blue { --group-fg: var(--group-blue); }
.group-red { --group-fg: var(--group-red); }
.group-yellow { --group-fg: var(--group-yellow); }
.group-green { --group-fg: var(--group-green); }
.group-pink { --group-fg: var(--group-pink); }
.group-purple { --group-fg: var(--group-purple); }
.group-cyan { --group-fg: var(--group-cyan); }
.group-orange { --group-fg: var(--group-orange); }
</style>
