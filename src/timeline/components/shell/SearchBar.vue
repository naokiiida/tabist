<script lang="ts">
import { t, tnFormat, uiLocale } from "../../../i18n";

// One formatter per module for every match's date ("Dec 6")
const MATCH_DATE = new Intl.DateTimeFormat(uiLocale(), {
	month: "short",
	day: "numeric",
});

const L = {
	placeholder: t("timeline_searchPlaceholder"),
	search: t("commands_search_desc"),
	clear: t("common_clearSearch"),
	topMatches: t("common_topMatches"),
	starred: t("timeline_starred"),
	open: t("timeline_hintOpen"),
	openSwitch: t("timeline_hintOpenSwitch"),
	showInTimeline: t("timeline_hintShowInTimeline"),
};
const sessionCount = tnFormat("common_sessions");

const LISTBOX_ID = "search-top-matches";
</script>

<script setup lang="ts">
/**
 * The header search field (`#main-search-input`, focused by mod+K from the
 * root's key handler) and its "Top matches" list: the best pages for the
 * query, one per URL (`TIMELINE_SEARCH`). In the field, ↑/↓ pick a match,
 * Enter opens it in the background (Shift+Enter switches to it) and
 * mod+Enter shows it in the timeline; Esc closes the list. Enter first turns
 * a finished operator (`tag:work`) into its chip. Chips that narrow the
 * search go in `prefix`, extra controls in `suffix`.
 */
import { Search, Star, X } from "@lucide/vue";
import {
	computed,
	inject,
	nextTick,
	onScopeDispose,
	shallowRef,
	useTemplateRef,
	watch,
} from "vue";
import { isMacPlatform } from "../../../commands/keymap";
import { getFaviconUrl } from "../../../utils/favicon";
import type { RankedMatch } from "../../../utils/search";
import { FEED_MOUNT } from "../../context/feedMount";
import { TIMELINE_SEARCH } from "../../context/search";
import { SESSION_COMMANDS } from "../../context/sessionCommands";

/** The search text (raw, untrimmed) */
const query = defineModel<string>({ required: true });

defineSlots<{
	/** Before the input, e.g. the active date filter chip */
	prefix?(): unknown;
	/** After the clear button, e.g. the date filter popover */
	suffix?(): unknown;
}>();

// Without the timeline's search the field is a plain filter box
const search = inject(TIMELINE_SEARCH, null);
const feed = inject(FEED_MOUNT, null);
const commands = inject(SESSION_COMMANDS, null);

const MOD_LABEL = isMacPlatform() ? "⌘" : "Ctrl+";

const input = useTemplateRef<HTMLInputElement>("input");
const focused = shallowRef(false);
/** Esc (or showing a match) closed the list until the text changes */
const dismissed = shallowRef(false);
const activeIndex = shallowRef(0);

const NO_MATCHES: readonly RankedMatch[] = [];

/** What the list shows; set by `syncList`, never read from the ranking live */
const matches = shallowRef<readonly RankedMatch[]>(NO_MATCHES);
const open = computed(() => matches.value.length > 0);
const activeId = computed(() =>
	open.value ? `top-match-${activeIndex.value}` : undefined,
);

/**
 * Shows the matches for the field as it is now. Ranks only while the list
 * can show: typing with the field blurred (a test fill, the omnibox's
 * `?q=`) never ranks.
 */
function syncList() {
	cancelListUpdate();
	matches.value =
		search && focused.value && !dismissed.value && query.value.trim()
			? search.topMatches.value
			: NO_MATCHES;
	// The list can shrink under the active row while typing
	if (activeIndex.value >= matches.value.length) activeIndex.value = 0;
}

// The list follows the text a frame late: a keystroke paints the feed's
// filtering first, then ranking and the list run in the task after that
// paint (rAF runs before it; a task queued from rAF runs after)
let listFrame = 0;
let listTimer: ReturnType<typeof setTimeout> | undefined;

function cancelListUpdate() {
	if (listFrame) cancelAnimationFrame(listFrame);
	clearTimeout(listTimer);
	listFrame = 0;
	listTimer = undefined;
}

function scheduleListUpdate() {
	cancelListUpdate();
	listFrame = requestAnimationFrame(() => {
		listFrame = 0;
		listTimer = setTimeout(syncList);
	});
}

/** Brings a list still waiting for its frame up to date (keys act on it) */
function flushList() {
	if (listFrame || listTimer) syncList();
}

onScopeDispose(cancelListUpdate);

/** The caret in the field while it has the focus, else null */
function caret(): number | null {
	const el = input.value;
	return el && document.activeElement === el ? el.selectionStart : null;
}

watch(query, () => {
	// A space after an operator turns it into its chip while typing; the
	// token at the caret (editing mid-text) is still being typed
	search?.commitOperators(false, caret());
	dismissed.value = false;
	activeIndex.value = 0;
	scheduleListUpdate();
});

function dismiss() {
	dismissed.value = true;
	syncList();
}

function move(step: number) {
	const n = matches.value.length;
	if (n === 0) return;
	activeIndex.value = (activeIndex.value + step + n) % n;
}

function isMod(event: KeyboardEvent | MouseEvent): boolean {
	return isMacPlatform() ? event.metaKey : event.ctrlKey;
}

/** Opens the page in the background, or switching to it (`foreground`) */
function openMatch(match: RankedMatch, foreground: boolean) {
	if (commands) {
		commands.openTab(match.url, !foreground, match.sessionId, match.tabId);
	} else {
		window.open(match.url, "_blank");
	}
}

function flash(el: HTMLElement) {
	const color = getComputedStyle(el).getPropertyValue("--bg-active-pill");
	if (!color || typeof el.animate !== "function") return;
	el.animate([{ backgroundColor: color }, { backgroundColor: "transparent" }], {
		duration: 1200,
		easing: "ease-out",
	});
}

/** Scrolls the match's row into view in the feed and focuses it */
async function reveal(match: RankedMatch) {
	dismiss();
	search?.showInFeed(match);
	await feed?.ensureMounted(match.sessionId);
	await nextTick();
	const card = document.querySelector<HTMLElement>(
		`[data-session-id="${CSS.escape(match.sessionId)}"]`,
	);
	const row = card?.querySelector<HTMLElement>(
		`[data-tab-id="${CSS.escape(match.tabId)}"]`,
	);
	const target = row ?? card;
	if (!target) return;
	target.scrollIntoView({ block: "center" });
	(row?.querySelector<HTMLElement>(".tab-title") ?? target).focus({
		preventScroll: true,
	});
	flash(target);
}

function onKeydown(event: KeyboardEvent) {
	if (event.isComposing || !search) return;
	switch (event.key) {
		case "ArrowDown":
		case "ArrowUp":
			event.preventDefault();
			if (dismissed.value && event.key === "ArrowDown") {
				dismissed.value = false;
				syncList();
			} else {
				flushList();
				move(event.key === "ArrowDown" ? 1 : -1);
			}
			break;
		case "Enter": {
			if (search.commitOperators(true)) {
				event.preventDefault();
				return;
			}
			flushList();
			const match = matches.value[activeIndex.value] ?? matches.value[0];
			if (!match) return;
			event.preventDefault();
			if (isMod(event)) void reveal(match);
			else openMatch(match, event.shiftKey);
			break;
		}
		case "Escape":
			if (!open.value) return;
			// The list closes first; the next Esc reaches the page's layers
			dismiss();
			event.preventDefault();
			event.stopPropagation();
			break;
	}
}

function onOptionClick(match: RankedMatch, event: MouseEvent) {
	if (isMod(event)) void reveal(match);
	else openMatch(match, event.shiftKey);
}

function onFocus() {
	focused.value = true;
	syncList();
}

function onBlur() {
	focused.value = false;
	syncList();
	search?.commitOperators(true);
}
</script>

<template>
  <div class="search-bar">
    <Search :size="14" :stroke-width="1.75" class="search-icon" />

    <slot name="prefix" />

    <input
      id="main-search-input"
      ref="input"
      v-model="query"
      type="text"
      :placeholder="L.placeholder"
      class="search-input"
      :aria-label="L.search"
      role="combobox"
      aria-autocomplete="list"
      :aria-expanded="open"
      :aria-controls="open ? LISTBOX_ID : undefined"
      :aria-activedescendant="activeId"
      autocomplete="off"
      spellcheck="false"
      @focus="onFocus"
      @blur="onBlur"
      @keydown="onKeydown"
    >
    <button
      v-if="query"
      type="button"
      class="btn-clear-search"
      :aria-label="L.clear"
      @mousedown.prevent
      @click="query = ''"
    >
      <X :size="12" :stroke-width="1.75" />
    </button>
    <kbd v-else class="search-kbd">⌘K</kbd>

    <slot name="suffix" />

    <div v-if="open" class="top-matches-panel">
      <div class="top-matches-heading" aria-hidden="true">{{ L.topMatches }}</div>
      <ul :id="LISTBOX_ID" class="top-matches" role="listbox" :aria-label="L.topMatches">
        <!-- mousedown keeps the focus in the field -->
        <li
          v-for="(m, i) in matches"
          :id="`top-match-${i}`"
          :key="m.key"
          class="top-match"
          :class="{ active: i === activeIndex, fuzzy: m.fuzzy }"
          role="option"
          :aria-selected="i === activeIndex"
          @mousedown.prevent
          @mousemove="activeIndex = i"
          @click="onOptionClick(m, $event)"
        >
          <img
            :src="getFaviconUrl(m.url)"
            class="top-match-favicon"
            alt=""
            @error="($event.target as HTMLElement).style.visibility = 'hidden'"
          >
          <span class="top-match-text">
            <span class="top-match-title"><template
              v-for="(part, j) in m.titleParts"
              :key="j"
            ><mark v-if="part.match">{{ part.text }}</mark><template v-else>{{ part.text }}</template></template></span>
            <span class="top-match-meta">
              <span class="top-match-host">{{ m.host || m.url }}</span>
              <span>{{ m.sessionTitle }}</span>
              <span>{{ MATCH_DATE.format(m.createdAt) }}<template v-if="m.sessionCount > 1"> · {{ sessionCount(m.sessionCount) }}</template></span>
            </span>
          </span>
          <Star
            v-if="m.starred"
            :size="12"
            :stroke-width="1.75"
            fill="currentColor"
            class="top-match-star"
            :aria-label="L.starred"
          />
        </li>
      </ul>
      <div class="top-matches-hint" aria-hidden="true">
        <span><kbd>↵</kbd> {{ L.open }}</span>
        <span><kbd>⇧↵</kbd> {{ L.openSwitch }}</span>
        <span><kbd>{{ MOD_LABEL }}↵</kbd> {{ L.showInTimeline }}</span>
      </div>
    </div>
  </div>
</template>

<style scoped>
.search-bar {
  position: relative;
  flex: 1;
  display: flex;
  align-items: center;
  gap: 6px;
  background: var(--bg-input);
  border: 1px solid var(--border-color);
  border-radius: var(--radius-lg);
  padding: 0 4px 0 32px;
  transition: border-color 0.15s ease, box-shadow 0.15s ease;
}

.search-bar:focus-within {
  border-color: var(--accent-text);
  box-shadow: 0 0 0 2px var(--focus-ring);
}

.search-icon {
  position: absolute;
  left: 11px;
  color: var(--text-muted);
  pointer-events: none;
}

.search-input {
  flex: 1;
  min-width: 0;
  background: transparent;
  border: none;
  padding: 7px 0;
  font-size: var(--text-md);
  color: var(--text-primary);
  outline: none;
}

.search-input:focus-visible {
  outline: none;
}

.search-kbd {
  background: var(--bg-surface-elevated);
  border: 1px solid var(--border-subtle);
  color: var(--text-muted);
  font-size: var(--text-2xs);
  font-family: inherit;
  padding: 1px 4px;
  border-radius: var(--radius-sm);
  pointer-events: none;
}

.btn-clear-search {
  background: transparent;
  border: none;
  color: var(--text-muted);
  cursor: pointer;
  padding: 3px;
  display: flex;
  align-items: center;
  border-radius: var(--radius-sm);
}

.btn-clear-search:hover {
  color: var(--text-primary);
}

/* Top matches: under the field, as wide as it */
.top-matches-panel {
  position: absolute;
  top: calc(100% + 6px);
  left: -1px;
  right: -1px;
  z-index: 100;
  background: var(--bg-surface);
  border: 1px solid var(--border-color);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-popover);
  padding: 4px;
}

.top-matches-heading {
  padding: 4px 8px 2px;
  font-size: calc(var(--text-2xs) * var(--caps-scale));
  font-weight: var(--caps-weight);
  letter-spacing: var(--caps-tracking);
  text-transform: uppercase;
  color: var(--caps-color);
}

.top-matches {
  list-style: none;
  margin: 0;
  padding: 0;
}

.top-match {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 6px 8px;
  border-radius: var(--radius-md);
  cursor: pointer;
}

.top-match.active {
  background: var(--bg-surface-hover);
}

.top-match-favicon {
  width: 16px;
  height: 16px;
  flex-shrink: 0;
}

.top-match-text {
  display: flex;
  flex-direction: column;
  min-width: 0;
  flex: 1;
}

.top-match-title {
  font-size: var(--text-md);
  color: var(--text-primary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.top-match.fuzzy .top-match-title {
  color: var(--text-secondary);
}

.top-match-meta {
  display: flex;
  gap: 6px;
  min-width: 0;
  font-size: var(--text-xs);
  color: var(--text-muted);
  white-space: nowrap;
}

.top-match-meta > span {
  overflow: hidden;
  text-overflow: ellipsis;
}

.top-match-meta > span + span::before {
  content: "·";
  margin-right: 6px;
}

.top-match-host {
  flex-shrink: 0;
  max-width: 40%;
}

.top-match-star {
  flex-shrink: 0;
  color: var(--star);
}

.top-matches-hint {
  display: flex;
  gap: 12px;
  padding: 6px 8px 2px;
  margin-top: 4px;
  box-shadow: inset 0 1px 0 var(--border-subtle);
  font-size: var(--text-2xs);
  color: var(--text-muted);
}

.top-matches-hint kbd {
  font-family: inherit;
  color: var(--text-secondary);
}

mark {
  background: var(--match-highlight);
  color: inherit;
  border-radius: var(--radius-xs);
  padding: 0 1px;
}
</style>
