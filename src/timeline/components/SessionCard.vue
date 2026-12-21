<script lang="ts">
import { colorName } from "../../commands/navHelp";
import { t, tFormat, tnFormat, uiLocale } from "../../i18n";
import { TAB_GROUP_COLORS, type TabGroupColor } from "../../types/session";

// Labels every card and row shares, looked up once for the page (rows
// render 2.5k times)
const L = {
	collapseSession: t("timeline_collapseSession"),
	expandSession: t("timeline_expandSession"),
	sessionTitle: t("timeline_sessionTitle"),
	doubleClickRename: t("timeline_doubleClickRename"),
	setColor: t("timeline_setColor"),
	sessionColor: t("timeline_sessionColor"),
	starred: t("timeline_starred"),
	pinned: t("timeline_pinned"),
	nightlySleep: t("timeline_nightlySleep"),
	matchesOnly: t("timeline_matchesOnly"),
	showAll: t("timeline_showAll"),
	tagPlaceholder: t("timeline_tagPlaceholder"),
	newTag: t("timeline_newTag"),
	addTag: t("commands_addTag"),
	tagGhost: t("timeline_tagGhost"),
	restoreTip: t("commands_restore_desc"),
	restore: t("common_restore"),
	syncKarakeep: t("commands_syncKarakeep"),
	moreActions: t("timeline_moreActions"),
	moreSessionActions: t("timeline_moreSessionActions"),
	openedToday: t("timeline_openedToday"),
	opened: t("timeline_opened"),
	notePlaceholder: t("timeline_notePlaceholder"),
	tabNote: t("timeline_tabNote"),
	starTab: t("commands_starTab"),
	unstarTab: t("timeline_unstarTab"),
	editNote: t("timeline_editNote"),
	addNote: t("timeline_addNote"),
	openInNewWindow: t("timeline_openInNewWindow"),
	removeFromSession: t("commands_removeFromSession"),
};
const selectNamed = tFormat("timeline_selectNamed");
const removeTagNamed = tFormat("timeline_removeTagNamed");
const colorNamed = tFormat("commands_colorNamed");
const tabCount = tnFormat("common_tabs");
const tabsOf = tnFormat("timeline_tabsOf", 2);
const showMatchesOnly = tFormat("timeline_showMatchesOnlyCount");
const showAllTabs = tnFormat("timeline_showAllTabs");

/** Colour names as they read mid-sentence ("Color: blue") */
const COLOR_WORDS = Object.fromEntries(
	TAB_GROUP_COLORS.map((c) => [c, colorName(c).toLocaleLowerCase(uiLocale())]),
) as Record<TabGroupColor, string>;

// A session's date and time ("Dec 6, 09:30")
const SESSION_DATE = new Intl.DateTimeFormat(uiLocale(), {
	month: "short",
	day: "numeric",
	hour: "2-digit",
	minute: "2-digit",
});
</script>

<script setup lang="ts">
import {
	BookmarkPlus,
	Check,
	ChevronDown,
	ChevronRight,
	ExternalLink,
	FileText,
	Globe,
	Moon,
	MoreHorizontal,
	Pin,
	Plus,
	SquareArrowOutUpRight,
	Star,
	X,
} from "@lucide/vue";
import {
	computed,
	inject,
	nextTick,
	onBeforeUnmount,
	onMounted,
	shallowRef,
	useTemplateRef,
} from "vue";
import { CARD_EDIT_EVENT, type CardEditDetail } from "../../commands/cardEdit";
import { enterSession, forgetReturnRow } from "../../commands/nav";
import {
	type MenuOpening,
	useMenuTrigger,
} from "../../composables/useMenuTrigger";
import { useUrlBudget } from "../../composables/useUrlBudget";
import type { Session, TabItem } from "../../types/session";
import MenuSurface from "../../ui/MenuSurface.vue";
import { openedTabKey } from "../../utils/opened";
import { sessionDisplayTitle } from "../../utils/sessions";
import { useCardContainment } from "../composables/useCardContainment";
import {
	ACTIONS_ALWAYS_SHOWN,
	ROW_HIDDEN,
	ROW_MATCH,
	useSessionRows,
} from "../composables/useSessionRows";
import { useTabDragDrop } from "../composables/useTabDragDrop";
import { FEED_MOUNT } from "../context/feedMount";
import { TIMELINE_SEARCH } from "../context/search";
import { SESSION_COMMANDS } from "../context/sessionCommands";
import { TAB_SELECTION } from "../context/tabSelection";
import ExportMenu from "./ExportMenu.vue";
import ColorSwatchPicker from "./session/ColorSwatchPicker.vue";
import InlineTextInput from "./session/InlineTextInput.vue";
import type { SessionMenuAction } from "./session/menuAction";
import SessionActionsMenu from "./session/SessionActionsMenu.vue";
import TagAutocomplete from "./session/TagAutocomplete.vue";
import { vHighlight } from "./session/vHighlight";

/**
 * One saved session: its sticky header (title, tags, actions) and one inline
 * row per tab. Commands go straight to `SESSION_COMMANDS` and selection to
 * `TAB_SELECTION` (both provided by the timeline root), so the card has no
 * emits and the feed relays nothing.
 */
const props = defineProps<{
	session: Session;
	searchQuery?: string;
	/** Opened rows by `openedTabKey`; a reactive Map edited in place */
	openedTabs?: ReadonlyMap<string, number>;
	/** Render only the first rows (the timeline mounts long lists gradually) */
	rowLimit?: number;
}>();

function required<T>(value: T | null, name: string): T {
	if (!value) throw new Error(`SessionCard needs ${name} from the timeline`);
	return value;
}

const commands = required(inject(SESSION_COMMANDS, null), "SESSION_COMMANDS");
// Read per row (inside v-memo) for this card's own source only, so selecting
// a row re-renders this card and no other
const selection = required(inject(TAB_SELECTION, null), "TAB_SELECTION");
// The filters' epoch: "show full session" lasts until a filter changes
const search = inject(TIMELINE_SEARCH, null);
const feedMount = inject(FEED_MOUNT, null);

// The header's hover-only affordances (the actions and "+ tag") stay out of
// the first screen's frame: they are invisible at rest, and a card of the
// first screen paints sooner without their icons and menus. They join in
// the task after that paint; later cards build them at once.
const headerExtrasReady = computed(
	() => ACTIONS_ALWAYS_SHOWN || (feedMount?.firstScreenPainted.value ?? true),
);

const isExpanded = shallowRef(true);
const isEditingTitle = shallowRef(false);
const isAddingTag = shallowRef(false);

const editingNoteTabId = shallowRef<string | null>(null);
// Inside the tabs v-for, so Vue fills an array (one editor is open at a time)
const noteEditor = useTemplateRef<{ commit(): void }[]>("noteEditor");

function isTabOpened(tabId: string): boolean {
	return !!props.openedTabs?.has(openedTabKey(props.session.id, tabId));
}

function isTabSelected(tabId: string): boolean {
	return selection.isSelected(props.session.id, tabId);
}

const isAllSelected = computed(() => {
	if (!props.session.tabs || props.session.tabs.length === 0) return false;
	return props.session.tabs.every((tab) => isTabSelected(tab.id));
});

// Auto-applied tags that carry no information beyond the moon icon
const AUTO_TAGS = new Set(["nightly", "daily-backup"]);

const visibleTags = computed(() =>
	props.session.isNightly
		? props.session.tags.filter((tag) => !AUTO_TAGS.has(tag))
		: props.session.tags,
);

// Not offered by the tag autocomplete: the session's own tags, and the
// auto-applied ones (they belong to nightly sessions only)
const unsuggestedTags = computed(() => [...props.session.tags, ...AUTO_TAGS]);

const cardEl = useTemplateRef<HTMLElement>("cardEl");
// Shared by every card; steps of 8 characters, so it changes rarely
const urlBudget = useUrlBudget(cardEl);

const tabsListEl = useTemplateRef<HTMLElement>("tabsListEl");
const {
	nearViewport,
	rowActionsReady,
	mountedRows,
	filteredTabCount,
	shownRowCount,
	rowsView,
	toggleRowsView,
	rowFilter,
} = useSessionRows({
	session: () => props.session,
	searchQuery: () => props.searchQuery,
	rowLimit: () => props.rowLimit,
	listEl: tabsListEl,
	urlBudget,
	filterEpoch: () => search?.filterEpoch.value ?? 0,
});

const { cardHeight, relayoutList, lifted, lift } = useCardContainment({
	cardEl,
	nearViewport,
	shownRowCount,
	isExpanded,
});

// Tooltips open below, so only the header's and the last rows' can leave
// the card: hovering anything else leaves it contained, so a pointer resting
// over a scrolling feed does not lift every card that passes under it
const TOOLTIPS_ESCAPE =
	".session-sticky-header, .tab-item:nth-last-child(-n + 2 of :not(.is-filtered-out))";

function handleCardPointerOver(event: PointerEvent) {
	if (lifted.value) return;
	if ((event.target as Element).closest(TOOLTIPS_ESCAPE)) lift();
}

const displayTitle = computed(() => sessionDisplayTitle(props.session));

// ─── The session cursor (the header; see commands/nav.ts) ─────────────

// No reactive focus state: the header is focusable (tabindex -1) and CSS
// tints the card while it has focus (:focus)
const headerEl = useTemplateRef<HTMLElement>("headerEl");

// A click on the header focuses it by itself; one on the card's background
// (around and between the rows, not on a row) does it here. A click never
// resumes the row an earlier `h` left: `l` / Esc start afresh
function handleCardClick(event: MouseEvent) {
	forgetReturnRow();
	const target = event.target;
	if (target === cardEl.value || target === tabsListEl.value) {
		headerEl.value?.focus({ preventScroll: true });
	}
}

// Enter on the focused session goes down into its rows, as `l` does
function enterRows() {
	if (cardEl.value) void enterSession(cardEl.value);
}

// ─── Full session / matches only (while the search filters it) ────────

const ROW = ".tab-item";

/**
 * The row a switch keeps in place: the focused one, else the first one on
 * screen below the sticky headers.
 */
function anchorRow(): HTMLElement | null {
	const active = document.activeElement?.closest<HTMLElement>(ROW);
	if (active && tabsListEl.value?.contains(active)) return active;
	const cover = headerEl.value?.getBoundingClientRect().bottom ?? 0;
	for (const row of tabsListEl.value?.querySelectorAll<HTMLElement>(ROW) ??
		[]) {
		const box = row.getBoundingClientRect();
		if (box.height > 0 && box.bottom > cover) {
			return box.top < window.innerHeight ? row : null;
		}
	}
	return null;
}

/** The closest row to `row` (after it first) that is on show */
function nearestShownRow(row: HTMLElement): HTMLElement | null {
	const shown = (el: Element | null) =>
		el instanceof HTMLElement && el.matches(ROW) && el.checkVisibility();
	for (let el = row.nextElementSibling; el; el = el.nextElementSibling) {
		if (shown(el)) return el as HTMLElement;
	}
	for (
		let el = row.previousElementSibling;
		el;
		el = el.previousElementSibling
	) {
		if (shown(el)) return el as HTMLElement;
	}
	return null;
}

/**
 * Shows the full session, or its matches again. The row you were on stays
 * where it was on screen (rows appearing above it would push it down); a
 * focused row the matches hide hands the focus to the nearest match.
 */
async function toggleRows() {
	if (!rowsView.value) return;
	const anchor = anchorRow();
	const top = anchor?.getBoundingClientRect().top;
	const hadFocus = !!anchor?.contains(document.activeElement);
	toggleRowsView();
	await nextTick();
	if (!anchor || top === undefined) return;
	let kept: HTMLElement | null = anchor;
	if (!anchor.checkVisibility()) {
		kept = nearestShownRow(anchor);
		if (hadFocus) {
			kept
				?.querySelector<HTMLElement>("a.tab-title")
				?.focus({ preventScroll: true });
		}
	}
	if (kept) window.scrollBy({ top: kept.getBoundingClientRect().top - top });
}

// ─── "More actions" menu (the ⋯ button) ───────────────────────────────

// Opened by a mouse press (press, drag onto an item, release), a click or
// Enter/Space (useMenuTrigger); each opening mounts a fresh menu
const moreMenu = shallowRef<MenuOpening | null>(null);
const moreButton = useTemplateRef<HTMLButtonElement>("moreButton");

function closeMoreMenu() {
	moreMenu.value = null;
}

const moreTrigger = useMenuTrigger({
	isOpen: () => !!moreMenu.value,
	open: (how) => {
		moreMenu.value = how;
	},
	close: closeMoreMenu,
});

// ─── Colour menu (the header dot) ─────────────────────────────────────

// The menu is anchored to the dot (not opened at a point): it follows the
// dot when the feed scrolls, flips above it near the viewport bottom
// without ever covering it, and its press-and-drag takes the press point
// from the pointer, so a click held still never picks a swatch
interface ColorMenuState extends MenuOpening {
	/** Each opening mounts a fresh menu (MenuSurface fixes its gesture then) */
	key: number;
}

const colorMenu = shallowRef<ColorMenuState | null>(null);
const colorButton = useTemplateRef<HTMLButtonElement>("colorButton");
let colorMenuSeq = 0;

function openColorMenu({ pressDrag, pressAt, keyboard }: MenuOpening) {
	if (!colorButton.value) return;
	colorMenu.value = {
		pressDrag,
		pressAt,
		keyboard,
		key: ++colorMenuSeq,
	};
	// MenuSurface focused the first swatch; the current colour is the one
	if (keyboard) {
		void nextTick().then(() =>
			cardEl.value
				?.querySelector<HTMLElement>(".color-menu [aria-checked='true']")
				?.focus(),
		);
	}
}

function closeColorMenu() {
	colorMenu.value = null;
}

const colorTrigger = useMenuTrigger({
	isOpen: () => !!colorMenu.value,
	open: openColorMenu,
	close: closeColorMenu,
});

function pickColor(color: TabGroupColor | null) {
	const keyboard = colorMenu.value?.keyboard;
	closeColorMenu();
	commands.updateColor(props.session.id, color ?? undefined);
	if (keyboard) colorButton.value?.focus({ preventScroll: true });
}

// ─── Edits asked for from outside (keyboard commands) ─────────────────

function isColor(value: unknown): value is TabGroupColor | null {
	return value === null || TAB_GROUP_COLORS.includes(value as TabGroupColor);
}

function handleCardEdit(event: Event) {
	const detail = (event as CustomEvent<CardEditDetail | undefined>).detail;
	switch (detail?.kind) {
		case "rename":
			startEditing();
			break;
		case "tag":
			startAddingTag();
			break;
		case "color":
			if (isColor(detail.color)) {
				commands.updateColor(props.session.id, detail.color ?? undefined);
			}
			break;
		case "rows":
			void toggleRows();
			break;
	}
}

onMounted(() =>
	cardEl.value?.addEventListener(CARD_EDIT_EVENT, handleCardEdit),
);
onBeforeUnmount(() =>
	cardEl.value?.removeEventListener(CARD_EDIT_EVENT, handleCardEdit),
);

// Every menu item closes the menu after its action
function handleMenuAction(action: SessionMenuAction) {
	const id = props.session.id;
	switch (action.type) {
		case "toggle-rows":
			void toggleRows();
			break;
		case "toggle-star":
			commands.toggleStarSession(id);
			break;
		case "toggle-pin":
			commands.togglePin(id);
			break;
		case "rename":
			startEditing();
			break;
		case "add-tag":
			startAddingTag();
			break;
		case "set-color":
			commands.updateColor(id, action.color ?? undefined);
			break;
		case "toggle-select-session":
			selection.toggleAll(id);
			break;
		case "sync-karakeep":
			commands.syncKarakeep(id);
			break;
		case "delete":
			commands.delete(id);
			break;
	}
	closeMoreMenu();
}

function handleTabClick(tab: TabItem, event: MouseEvent) {
	event.preventDefault();
	if (event.shiftKey) {
		selection.toggle(props.session.id, tab.id, { range: true });
		return;
	}
	// While anything is selected a click toggles the row; read on click so
	// the count is not a render dependency of every card
	if (selection.count.value > 0) {
		selection.toggle(props.session.id, tab.id);
		return;
	}
	// Plain click and Cmd/Ctrl-click both open in the background so the
	// index tab stays in front while you pick several tabs in a row.
	commands.openTab(tab.url, true, props.session.id, tab.id);
}

function handleTabKeydown(tab: TabItem, event: KeyboardEvent) {
	if (event.key === "Enter") {
		event.preventDefault();
		event.stopPropagation();
		// Shift+Enter opens and switches to the tab
		commands.openTab(tab.url, !event.shiftKey, props.session.id, tab.id);
	}
}

function handleCheckboxClick(tab: TabItem, event: MouseEvent) {
	event.stopPropagation();
	selection.toggle(props.session.id, tab.id, { range: event.shiftKey });
}

const formattedDate = computed(() =>
	SESSION_DATE.format(props.session.createdAt),
);

/** "12 tabs", or "3 of 12 tabs" while the search hides some */
const countLabel = computed(() => {
	const total = props.session.tabs.length;
	const hidden = filteredTabCount.value;
	return hidden > 0 ? tabsOf(total, total - hidden) : tabCount(total);
});

/** What the rows toggle switches to, spelled out for screen readers */
const rowsToggleLabel = computed(() =>
	rowsView.value === "all"
		? showMatchesOnly(countLabel.value)
		: showAllTabs(props.session.tabs.length),
);

// The editors focus themselves when mounted. Esc closes one without
// committing, and the blur that follows does not commit it either.
// Opened from the focused session (r, t), an editor gives the session the
// focus back when it closes with its own focus (Enter, Esc), so the next
// key still acts on the session; not when the focus went elsewhere
let editorFromSession = false;

function noteEditorOrigin() {
	editorFromSession =
		!!headerEl.value && document.activeElement === headerEl.value;
}

async function editorClosed() {
	if (!editorFromSession) return;
	editorFromSession = false;
	await nextTick();
	const active = document.activeElement;
	if (!active || active === document.body) {
		headerEl.value?.focus({ preventScroll: true });
	}
}

function startAddingTag() {
	noteEditorOrigin();
	isAddingTag.value = true;
}

function startEditing() {
	noteEditorOrigin();
	isEditingTitle.value = true;
}

function saveTitle(value: string) {
	if (!isEditingTitle.value) return;
	isEditingTitle.value = false;
	const trimmed = value.trim();
	if (trimmed && trimmed !== props.session.title) {
		commands.updateTitle(props.session.id, trimmed);
	}
	void editorClosed();
}

function cancelTitle() {
	isEditingTitle.value = false;
	void editorClosed();
}

function handleAddTag(value: string) {
	if (!isAddingTag.value) return;
	const val = value.trim().replace(/^#/, "");
	if (val && !props.session.tags.includes(val)) {
		commands.addTag(props.session.id, val);
	}
	isAddingTag.value = false;
	void editorClosed();
}

function cancelAddTag() {
	isAddingTag.value = false;
	void editorClosed();
}

function toggleNoteEditor(tab: TabItem) {
	if (editingNoteTabId.value === tab.id) {
		noteEditor.value?.[0]?.commit();
	} else {
		editingNoteTabId.value = tab.id;
	}
}

function saveTabNote(tabId: string, note: string) {
	if (editingNoteTabId.value === tabId) {
		commands.updateTabNote(props.session.id, tabId, note.trim());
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

const {
	draggingTabId,
	dropTargetIndex,
	dropPosition,
	onRowDragStart,
	onRowDragEnd,
	onRowDragOver,
	onRowDragLeave,
	onRowDrop,
	onListDrop,
} = useTabDragDrop({
	session: () => props.session,
	onMove: (move) => commands.moveTab(move),
});
</script>

<template>
  <section
    ref="cardEl"
    class="session-card session-section"
    :class="{
      'is-nightly': session.isNightly,
      'is-pinned': session.pinned,
      'is-starred': session.starred,
      'is-menu-open': !!moreMenu || !!colorMenu,
      'is-lifted': lifted,
      'is-relayout': relayoutList,
      'is-collapsed': !isExpanded,
    }"
    :style="{ containIntrinsicBlockSize: cardHeight }"
    :data-color="session.color || undefined"
    :data-session-id="session.id"
    :data-rows="rowsView ?? undefined"
    @pointerover="handleCardPointerOver"
    @pointerdown="lift"
    @focusin="lift"
    @dragenter="lift"
    @click="handleCardClick"
  >
    <!-- Sticky Section Header: also the session cursor (focused by a
         click on it or on the card's background, or by the vim keys) -->
    <header
      ref="headerEl"
      class="session-sticky-header"
      tabindex="-1"
      role="group"
      aria-roledescription="session"
      :aria-label="displayTitle"
      @keydown.enter.self.prevent="enterRows"
    >
      <div class="header-left">
        <button
          type="button"
          class="collapse-btn"
          :aria-expanded="isExpanded"
          :aria-label="isExpanded ? L.collapseSession : L.expandSession"
          @click="isExpanded = !isExpanded"
        >
          <ChevronDown v-if="isExpanded" :size="14" :stroke-width="1.75" />
          <ChevronRight v-else :size="14" :stroke-width="1.75" />
        </button>

        <InlineTextInput
          v-if="isEditingTitle"
          :initial="session.title"
          class="title-input"
          :aria-label="L.sessionTitle"
          @commit="saveTitle"
          @cancel="cancelTitle"
        />
        <h3
          v-else
          class="session-title"
          :title="L.doubleClickRename"
          @dblclick="startEditing"
        >
          {{ displayTitle }}
        </h3>

        <!-- The colour dot opens the swatch menu; without a colour it is an
             empty ring, shown on hover or focus only and taking no space
             at rest -->
        <span
          class="color-control"
          :class="{ 'is-unset': !session.color, 'is-open': !!colorMenu }"
        >
          <button
            ref="colorButton"
            type="button"
            :class="
              session.color
                ? ['session-color-dot', `dot-${session.color}`]
                : 'session-color-ring'
            "
            :aria-label="session.color ? colorNamed(COLOR_WORDS[session.color]) : L.setColor"
            aria-haspopup="menu"
            :aria-expanded="!!colorMenu"
            @pointerdown="colorTrigger.onPointerdown"
            @click="colorTrigger.onClick"
          />
          <MenuSurface
            v-if="colorMenu"
            :key="colorMenu.key"
            :label="L.sessionColor"
            menu-class="color-menu"
            :anchor="colorButton"
            :press-drag="colorMenu.pressDrag"
            :press-origin="colorMenu.pressAt"
            :autofocus="colorMenu.keyboard ? 'first' : 'none'"
            :return-focus-to="colorButton"
            @close="closeColorMenu"
          >
            <ColorSwatchPicker :selected="session.color" @select="pickColor" />
          </MenuSurface>
        </span>

        <!-- State icons only when ON -->
        <span class="state-icons">
          <Star
            v-if="session.starred"
            :size="12"
            :stroke-width="1.75"
            fill="currentColor"
            class="state-icon state-star"
            :aria-label="L.starred"
          />
          <Pin
            v-if="session.pinned"
            :size="12"
            :stroke-width="1.75"
            class="state-icon state-pin"
            :aria-label="L.pinned"
          />
          <Moon
            v-if="session.isNightly"
            :size="12"
            :stroke-width="1.75"
            class="state-icon state-nightly"
            :aria-label="L.nightlySleep"
          />
        </span>

        <span class="session-meta">
          <span class="meta-count">
            {{ countLabel }}
          </span>
          <!-- While the search hides some rows: the full session, or back -->
          <template v-if="rowsView">
            <span class="meta-separator" aria-hidden="true">·</span>
            <button
              type="button"
              class="meta-rows-toggle"
              :aria-label="rowsToggleLabel"
              @click="toggleRows"
            >
              {{ rowsView === 'all' ? L.matchesOnly : L.showAll }}
            </button>
          </template>
          <span class="meta-separator" aria-hidden="true">·</span>
          <span class="meta-date">{{ formattedDate }}</span>
        </span>

        <!-- Inline tags, then the new-tag editor -->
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
              :aria-label="removeTagNamed(tag)"
              @click.stop="commands.removeTag(session.id, tag)"
            >
              <X :size="10" :stroke-width="1.75" />
            </button>
          </span>
          <TagAutocomplete
            v-if="isAddingTag"
            :exclude="unsuggestedTags"
            :placeholder="L.tagPlaceholder"
            class="tag-input"
            :aria-label="L.newTag"
            @commit="handleAddTag"
            @cancel="cancelAddTag"
          />
        </span>

        <!-- The "+ tag" ghost pill: hover or focus only, taking no space at
             rest. Outside the tags row and not shrinking, so many tags clip
             before it does -->
        <button
          v-if="!isAddingTag && headerExtrasReady"
          type="button"
          class="tag-ghost"
          :aria-label="L.addTag"
          @click="startAddingTag"
        >
          <Plus :size="10" :stroke-width="1.75" aria-hidden="true" />
          <span>{{ L.tagGhost }}</span>
        </button>
      </div>

      <!-- Hover / focus revealed actions, overlaid so they take no width at rest -->
      <div v-if="headerExtrasReady" class="header-actions">
        <button
          type="button"
          class="btn-action btn-restore"
          :data-tip="L.restoreTip"
          @click="commands.restore(session.id)"
        >
          <ExternalLink :size="13" :stroke-width="1.75" />
          <span class="btn-label">{{ L.restore }}</span>
        </button>

        <ExportMenu :session="session" />

        <button
          type="button"
          class="btn-action btn-icon-only btn-karakeep"
          :data-tip="L.syncKarakeep"
          :aria-label="L.syncKarakeep"
          @click="commands.syncKarakeep(session.id)"
        >
          <BookmarkPlus :size="13" :stroke-width="1.75" />
        </button>

        <div class="more-menu-container">
          <button
            ref="moreButton"
            type="button"
            class="btn-action btn-icon-only btn-more"
            :data-tip="L.moreActions"
            data-tip-align="end"
            :aria-label="L.moreSessionActions"
            aria-haspopup="menu"
            :aria-expanded="!!moreMenu"
            @pointerdown="moreTrigger.onPointerdown"
            @click="moreTrigger.onClick"
          >
            <MoreHorizontal :size="14" :stroke-width="1.75" />
          </button>

          <SessionActionsMenu
            v-if="moreMenu"
            :press-drag="moreMenu.pressDrag"
            :press-origin="moreMenu.pressAt"
            :keyboard="moreMenu.keyboard"
            :session="session"
            :all-selected="isAllSelected"
            :rows-view="rowsView"
            :return-focus-to="moreButton"
            @action="handleMenuAction"
            @close="closeMoreMenu"
          />
        </div>
      </div>
    </header>

    <!-- Tab List: one line per tab -->
    <div
      v-if="isExpanded"
      ref="tabsListEl"
      class="tabs-list"
      @dragover.prevent
      @drop.prevent="onListDrop"
    >
      <!-- v-memo lists everything a row renders: add new per-row state to it -->
      <div
        v-for="{ tab, index, faviconUrl, titleParts, urlHead, urlTail } in mountedRows"
        :key="tab.id"
        v-memo="[
          tab, index, titleParts, urlHead, urlTail, urlBudget, faviconUrl,
          rowFilter(tab.id),
          isTabSelected(tab.id),
          isTabOpened(tab.id),
          draggingTabId === tab.id,
          dropTargetIndex === index ? dropPosition : null,
          editingNoteTabId === tab.id,
          rowActionsReady,
        ]"
        class="tab-item"
        :data-tab-id="tab.id"
        :class="{
          'is-dragging': draggingTabId === tab.id,
          'drop-target-before': dropTargetIndex === index && dropPosition === 'before',
          'drop-target-after': dropTargetIndex === index && dropPosition === 'after',
          'is-selected': isTabSelected(tab.id),
          'is-opened': isTabOpened(tab.id),
          'is-starred': tab.starred,
          'is-filtered-out': rowFilter(tab.id) === ROW_HIDDEN,
          'is-match': rowFilter(tab.id) === ROW_MATCH,
        }"
        draggable="true"
        @dragstart="onRowDragStart($event, tab)"
        @dragend="onRowDragEnd"
        @dragover.prevent="onRowDragOver($event, index)"
        @dragleave="onRowDragLeave($event, index)"
        @drop.prevent="onRowDrop($event, index)"
        @click="handleTabClick(tab, $event)"
      >
        <div class="tab-checkbox-wrapper" @click.stop>
          <input
            type="checkbox"
            class="tab-checkbox"
            :checked="isTabSelected(tab.id)"
            :aria-label="selectNamed(tab.title || tab.url)"
            @click="handleCheckboxClick(tab, $event)"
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
            :title="L.openedToday"
          >
            <Check :size="8" :stroke-width="3.5" aria-hidden="true" />
            <span class="sr-only">{{ L.opened }}</span>
          </span>
        </div>

        <div class="tab-body">
          <a
            class="tab-title"
            :href="tab.url"
            :title="tab.title || tab.url"
            draggable="false"
            @keydown="handleTabKeydown(tab, $event)"
            v-highlight="titleParts"
          ></a>
          <!-- The head gives up width first; the tail (identity) stays whole -->
          <span class="tab-url" :title="tab.url"><span
            v-highlight="urlHead"
            class="url-head"
          ></span><span
            v-if="urlTail.length > 0"
            v-highlight="urlTail"
            class="url-tail"
          ></span></span>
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
            <InlineTextInput
              ref="noteEditor"
              :initial="tab.note || ''"
              type="text"
              :placeholder="L.notePlaceholder"
              class="tab-note-input"
              :aria-label="L.tabNote"
              @keydown.enter.prevent
              @keydown.esc.prevent
              @commit="saveTabNote(tab.id, $event)"
              @cancel="cancelNoteEditor"
            />
          </span>
        </div>

        <div class="tab-trailing">
          <!-- A starred tab's star shows at rest, so it is always built -->
          <button
            v-if="rowActionsReady || tab.starred"
            type="button"
            class="btn-tab-action btn-tab-star"
            :class="{ active: tab.starred }"
            :data-tip="tab.starred ? L.unstarTab : L.starTab"
            :aria-label="tab.starred ? L.unstarTab : L.starTab"
            :aria-pressed="!!tab.starred"
            @click.stop="commands.toggleStarTab(session.id, tab.id)"
          >
            <Star :size="12" :stroke-width="1.75" :fill="tab.starred ? 'currentColor' : 'none'" />
          </button>
          <template v-if="rowActionsReady">
          <button
            type="button"
            class="btn-tab-action btn-tab-note"
            :class="{ 'has-note': !!tab.note, active: editingNoteTabId === tab.id }"
            :data-tip="tab.note ? L.editNote : L.addNote"
            :aria-label="tab.note ? L.editNote : L.addNote"
            @click.stop="toggleNoteEditor(tab)"
          >
            <FileText :size="12" :stroke-width="1.75" />
          </button>
          <button
            type="button"
            class="btn-tab-action btn-detach-tab"
            :data-tip="L.openInNewWindow"
            :aria-label="L.openInNewWindow"
            @click.stop="handleDetachTab(tab.url)"
          >
            <SquareArrowOutUpRight :size="12" :stroke-width="1.75" />
          </button>
          <button
            type="button"
            class="btn-tab-action btn-remove-tab"
            :data-tip="L.removeFromSession"
            data-tip-align="end"
            :aria-label="L.removeFromSession"
            @click.stop="commands.removeTab(session.id, tab.id)"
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
   `is-lifted` (see useCardContainment) comes with hovering the header or
   the last rows, a press, focus or a drag, and stays until the card is
   off-screen: dropping an on-screen card back to `auto` makes Chromium skip
   its contents until the next rendering update, and a press hit-tested in
   between lands on section.session-card instead of the row. Lifting on
   `:hover` did that when the pointer moved from the header to another row,
   and the row lost its click whenever the page was busy. The other lifts
   cover cards before or without an interaction. */
.session-section.is-lifted,
.session-section.is-relayout,
.session-section.is-menu-open,
.session-section:focus-within,
.session-section:has(.drop-target-before, .drop-target-after) {
  content-visibility: visible;
}

/* The hairline between sessions lives in the feed (SessionFeed.vue) */

/* A rail tag dragged over the card (useTagDrop sets data-tag-drop): "add"
   as the live window shows a drop; "present" (it has the tag) stays muted,
   and the drop is refused */
.session-section[data-tag-drop] {
  outline-offset: -2px;
  border-radius: var(--radius-lg);
}

.session-section[data-tag-drop="add"] {
  outline: 2px dashed var(--accent);
}

.session-section[data-tag-drop="add"] .session-sticky-header {
  background: var(--bg-active-pill);
}

.session-section[data-tag-drop="present"] {
  outline: 2px dashed var(--border-subtle);
}

/* Sticky Header: background only, no borders */
.session-sticky-header {
  position: sticky;
  top: var(--header-height);
  z-index: 10;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  min-height: var(--card-header-h);
  padding: 6px 16px 6px 0;
  background: var(--bg-surface-glass);
  backdrop-filter: blur(12px);
}

.session-section.is-menu-open .session-sticky-header {
  z-index: 25;
}

/* The session cursor: a focused header (a click, or the vim keys) tints
   its card, the header and the rows below it; hovering never does. A row
   with the cursor shows only its title's ring, so the two read apart. From
   the keyboard the header also gets a ring, inside its edges */
.session-sticky-header:focus {
  outline: none;
  border-radius: var(--radius-md) var(--radius-md) 0 0;
  background:
    linear-gradient(var(--bg-session-focus), var(--bg-session-focus)),
    var(--bg-surface-glass);
}

.session-sticky-header:focus + .tabs-list {
  background: var(--bg-session-focus);
  border-radius: 0 0 var(--radius-md) var(--radius-md);
}

.session-sticky-header:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: -2px;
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
  border-radius: var(--radius-sm);
  flex-shrink: 0;
}

.collapse-btn:hover {
  background: var(--bg-surface-hover);
  color: var(--text-primary);
}

.session-title {
  margin: 0;
  font-size: var(--text-lg);
  font-weight: 600;
  color: var(--text-primary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  min-width: 0;
  flex-shrink: 1;
}

/* Session color: a small dot beside the title, on the same axis as the
   text. It is the button of the colour menu (click, or press-drag-release
   onto a swatch); without a colour an empty ring takes its place on hover */
.color-control {
  display: inline-flex;
  align-items: center;
  flex-shrink: 0;
}

.session-color-dot,
.session-color-ring {
  position: relative;
  width: 8px;
  height: 8px;
  padding: 0;
  border-radius: 50%;
  flex-shrink: 0;
  cursor: pointer;
}

.session-color-dot {
  border: none;
  background: var(--session-color, var(--group-grey));
}

.session-color-ring {
  border: 1px solid var(--text-muted);
  background: transparent;
  transition: opacity 0.12s ease, border-color 0.12s ease;
}

/* A target larger than the 8px dot */
.session-color-dot::before,
.session-color-ring::before {
  content: "";
  position: absolute;
  inset: -6px;
  border-radius: 50%;
}

.session-color-dot:hover,
.color-control.is-open .session-color-dot {
  box-shadow: 0 0 0 2px var(--bg-app), 0 0 0 3px var(--session-color);
}

.session-color-ring:hover,
.color-control.is-open .session-color-ring {
  border-color: var(--text-primary);
}

.session-color-dot:focus-visible,
.session-color-ring:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}

/* Unset at rest: no width, and its gap in the header taken back */
.color-control.is-unset {
  width: 0;
  margin-inline-start: -8px;
}

.color-control.is-unset .session-color-ring {
  opacity: 0;
  pointer-events: none;
}

/* The menu sits in the top layer, outside the hover chain: `is-open` and
   the card's `is-menu-open` keep the ring while a menu is open */
.session-sticky-header:hover .color-control.is-unset,
.color-control.is-unset:has(:focus-visible),
.session-section.is-menu-open .color-control.is-unset {
  width: auto;
  margin-inline-start: 0;
}

.session-sticky-header:hover .color-control.is-unset .session-color-ring,
.color-control.is-unset .session-color-ring:focus-visible,
.session-section.is-menu-open .color-control.is-unset .session-color-ring {
  opacity: 1;
  pointer-events: auto;
}

/* The swatch menu: a popover at the dot (see MenuSurface); the position
   rules apply only where popovers are unsupported */
.color-control :deep(.color-menu) {
  position: absolute;
  top: calc(100% + 4px);
  left: 0;
  z-index: 100;
  background: var(--bg-surface);
  border: 1px solid var(--border-color);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-popover);
}

.color-control :deep(.color-picker-dropdown) {
  padding: 8px;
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
  font-size: var(--text-lg);
  font-weight: 600;
  padding: 2px 6px;
  border-radius: var(--radius-sm);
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
  color: var(--accent-text);
}

.state-nightly {
  color: var(--nightly);
}

.session-meta {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: var(--text-sm);
  color: var(--text-muted);
  white-space: nowrap;
  flex-shrink: 0;
  font-variant-numeric: tabular-nums;
}

.meta-separator {
  opacity: 0.6;
}

/* "show all" / "matches only": a quiet text button in the meta line */
.meta-rows-toggle {
  padding: 0 2px;
  margin: 0 -2px;
  background: transparent;
  border: none;
  border-radius: var(--radius-sm);
  color: var(--accent-text);
  font: inherit;
  cursor: pointer;
}

.meta-rows-toggle:hover {
  text-decoration: underline;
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
  font-size: var(--text-xs);
  color: var(--accent-text);
  padding: 1px 4px;
  border-radius: var(--radius-sm);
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

/* "+ tag": hover / focus only; at rest no width, its gap taken back */
.tag-ghost {
  display: inline-flex;
  align-items: center;
  flex-shrink: 0;
  gap: 2px;
  width: 0;
  margin-inline-start: -8px;
  padding: 0;
  overflow: hidden;
  font-size: var(--text-xs);
  line-height: 16px;
  color: var(--text-muted);
  background: transparent;
  border: 0 dashed var(--border-color);
  border-radius: var(--radius-sm);
  white-space: nowrap;
  cursor: pointer;
  opacity: 0;
  pointer-events: none;
  transition: opacity 0.12s ease, color 0.12s ease, border-color 0.12s ease;
}

.session-sticky-header:hover .tag-ghost,
.tag-ghost:focus-visible,
.session-section.is-menu-open .tag-ghost {
  width: auto;
  margin-inline-start: 0;
  padding: 0 5px 0 3px;
  border-width: 1px;
  opacity: 1;
  pointer-events: auto;
}

/* After tags: the tags' own 4px gap, not the header's 8px */
.session-sticky-header:hover .tags-row + .tag-ghost,
.tags-row + .tag-ghost:focus-visible,
.session-section.is-menu-open .tags-row + .tag-ghost {
  margin-inline-start: -4px;
}

.tag-ghost:hover,
.tag-ghost:focus-visible {
  color: var(--accent-text);
  border-color: var(--accent-text);
}

/* No hover: the ring and the ghost pill always show */
@media (hover: none) {
  .color-control.is-unset {
    width: auto;
    margin-inline-start: 0;
  }

  .color-control.is-unset .session-color-ring {
    opacity: 1;
    pointer-events: auto;
  }

  .tag-ghost {
    width: auto;
    margin-inline-start: 0;
    padding: 0 5px 0 3px;
    border-width: 1px;
    opacity: 1;
    pointer-events: auto;
  }
}

/*
 * Header actions appear on hover / keyboard focus. At rest they are
 * overlaid on the right edge (invisible) so they take no width and long
 * titles and tags are not truncated early. Once shown they take their own
 * width in the header, so the title ellipsizes and the tags clip before
 * the hover-revealed colour ring and "+ tag" pill would slide under them.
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
.session-section.is-menu-open .header-actions,
/* The Copy-as menu sits in the top layer, outside the hover chain */
.header-actions:has(.split-button.is-open) {
  position: static;
  transform: none;
  background: none;
  padding-left: 0;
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
  border-radius: var(--radius-md);
  font-size: var(--text-sm);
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

.btn-action.btn-icon-only {
  padding: 5px 7px;
}

.btn-restore {
  color: var(--accent-text);
}

/* More menu */
.more-menu-container {
  position: relative;
  display: inline-flex;
}

.more-menu-container :deep(.menu-backdrop) {
  position: fixed;
  inset: 0;
  z-index: 99;
}

.more-menu-container :deep(.more-menu) {
  position: absolute;
  top: calc(100% + 4px);
  right: 0;
  z-index: 100;
  min-width: 190px;
  background: var(--bg-surface);
  border: 1px solid var(--border-color);
  border-radius: var(--radius-lg);
  padding: 4px;
  box-shadow: var(--shadow-popover);
  display: flex;
  flex-direction: column;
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
  min-height: var(--row-h);
  padding: 3px 12px 3px 4px;
  cursor: pointer;
  border-radius: var(--radius-md);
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
  border-radius: var(--radius-xs);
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

/* The full session of a filtered card: its matches keep a mark */
.tab-item.is-match {
  border-radius: 0 var(--radius-md) var(--radius-md) 0;
  box-shadow: inset 2px 0 0 var(--accent);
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
  border-radius: var(--radius-xs);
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
  font-size: var(--text-md);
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
  border-radius: var(--radius-xs);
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

/* Two spans (src/styles/url-parts.css): .url-head ends in the ellipsis,
   .url-tail keeps the page's identity whole. useUrlBudget mirrors the
   min-width and max-width here and assumes the column gets all of them:
   it does not shrink, so a long title gives way instead. */
.tab-url {
  display: flex;
  font-size: var(--text-sm);
  color: var(--text-muted);
  white-space: nowrap;
  overflow: hidden;
  flex: 0 0 auto;
  min-width: 80px;
  max-width: 45%;
}

/* When the label still overflows (the budget rounds up; wide glyphs such
   as CJK), the head gives up its width first and the tail truncates with
   its own ellipsis last, instead of being clipped mid-character. */
.tab-url .url-head {
  flex-shrink: 1000;
}

.tab-url .url-tail {
  flex-shrink: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
}

.tab-item:hover .tab-url,
.tab-item.is-selected .tab-url {
  color: var(--text-secondary);
}

/* Labels are built by v-highlight, so their marks carry no scope id */
.tab-body :deep(mark) {
  background: var(--match-highlight);
  color: inherit;
  border-radius: var(--radius-xs);
  padding: 0 1px;
}

.tab-note-snippet {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: var(--text-xs);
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
  font-size: var(--text-xs);
  padding: 2px 6px;
  border-radius: var(--radius-sm);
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
  border-radius: var(--radius-sm);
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
  font-size: var(--text-2xs);
  padding: 0 5px;
  border-radius: var(--radius-sm);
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
