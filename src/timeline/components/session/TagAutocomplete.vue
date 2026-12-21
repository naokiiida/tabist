<script lang="ts">
/** One suggestion: an existing tag and how many sessions carry it. */
export interface TagSuggestion {
	tag: string;
	count: number;
}

/** Suggestions the list shows at most */
const MAX_SUGGESTIONS = 8;

const SUPPORTS_ANCHOR =
	typeof CSS !== "undefined" && CSS.supports?.("anchor-name: --a") === true;

/** Gap between the input and the list */
const LIST_GAP = 4;

/**
 * The tags of `index` that match `query` (a leading `#` and case ignored),
 * leaving out `exclude`: tags starting with the query before tags merely
 * containing it, then the most used first, then by name. An empty query
 * lists the most used tags.
 */
export function rankTags(
	index: ReadonlyMap<string, number>,
	query: string,
	exclude: readonly string[],
	limit = MAX_SUGGESTIONS,
): TagSuggestion[] {
	const q = query.trim().replace(/^#/, "").toLowerCase();
	const skip = new Set(exclude);
	const ranked: (TagSuggestion & { rank: number })[] = [];
	for (const [tag, count] of index) {
		if (skip.has(tag)) continue;
		const name = tag.toLowerCase();
		const rank = name.startsWith(q) ? 0 : name.includes(q) ? 1 : -1;
		if (rank >= 0) ranked.push({ tag, count, rank });
	}
	ranked.sort(
		(a, b) =>
			a.rank - b.rank || b.count - a.count || a.tag.localeCompare(b.tag),
	);
	return ranked.slice(0, limit).map(({ tag, count }) => ({ tag, count }));
}
</script>

<script setup lang="ts">
/**
 * The new-tag editor of a session card: an `InlineTextInput` (the owner's
 * class and aria-label land on its `<input>`) with a combobox listbox of
 * the tags other sessions already use (`TAG_INDEX`), most used first.
 *
 * Typing filters the list; ↑/↓ move through it and Enter picks the
 * highlighted tag (with nothing highlighted Enter commits the typed text,
 * as before). A click picks a tag without blurring the input. Esc cancels
 * the editor. The list is a manual popover in the top layer, so the
 * header's clipping and `backdrop-filter` do not trap it.
 */
import {
	computed,
	inject,
	onBeforeUnmount,
	onMounted,
	shallowRef,
	useId,
	useTemplateRef,
	watch,
} from "vue";
import { t } from "../../../i18n";
import { TAG_INDEX } from "../../context/tagIndex";
import InlineTextInput from "./InlineTextInput.vue";

defineOptions({ inheritAttrs: false });

const { exclude = [] } = defineProps<{
	/** Tags the session already has: not suggested */
	exclude?: readonly string[];
}>();

const emit = defineEmits<{
	/** The typed text or the picked tag (raw: the owner trims it) */
	commit: [value: string];
	cancel: [];
}>();

const tagIndex = inject(TAG_INDEX, null);

const editor = useTemplateRef<InstanceType<typeof InlineTextInput>>("editor");
const listEl = useTemplateRef<HTMLElement>("list");

const query = shallowRef("");
/** The highlighted suggestion; -1 = none (Enter commits the typed text) */
const activeIndex = shallowRef(-1);

const suggestions = computed(() =>
	tagIndex ? rankTags(tagIndex.value, query.value, exclude) : [],
);
const open = computed(() => suggestions.value.length > 0);
// The list also changes under the editor (TAG_INDEX updated by another
// page or the nightly sleep, `exclude` changed): the highlight may be gone
watch(suggestions, () => {
	activeIndex.value = -1;
});

const listId = `${useId()}-tag-suggestions`;
const optionId = (i: number) => `${listId}-${i}`;
const activeId = computed(() =>
	open.value && activeIndex.value >= 0
		? optionId(activeIndex.value)
		: undefined,
);

function handleInput(event: Event) {
	query.value = (event.target as HTMLInputElement).value;
	activeIndex.value = -1;
}

function pick(tag: string) {
	editor.value?.commit(tag);
}

// Capture phase: runs before the input's own Enter (commit the typed text)
function handleKeydown(event: KeyboardEvent) {
	if (!open.value) return;
	const n = suggestions.value.length;
	if (event.key === "ArrowDown" || event.key === "ArrowUp") {
		event.preventDefault();
		const down = event.key === "ArrowDown";
		const i = activeIndex.value;
		activeIndex.value =
			i === -1 ? (down ? 0 : n - 1) : (i + (down ? 1 : -1) + n) % n;
		document
			.getElementById(optionId(activeIndex.value))
			?.scrollIntoView({ block: "nearest" });
	} else if (event.key === "Enter" && activeIndex.value >= 0) {
		const active = suggestions.value[activeIndex.value];
		// Gone since it was highlighted: Enter commits the typed text
		if (!active) return;
		event.preventDefault();
		event.stopPropagation();
		pick(active.tag);
	}
}

// ─── The list as a popover under the input ───────────────────────────

const anchorName = `--tabist-tag-input-${listId.replace(/[^\w-]/g, "")}`;
const cleanups: (() => void)[] = [];

function placeUnderInput(list: HTMLElement, input: HTMLElement) {
	const r = input.getBoundingClientRect();
	list.style.setProperty("left", `${r.left}px`);
	list.style.setProperty("top", `${r.bottom + LIST_GAP}px`);
}

function place(list: HTMLElement) {
	const input = editor.value?.$el as HTMLElement | undefined;
	if (!input) return;
	list.style.setProperty("position", "fixed");
	list.style.setProperty("inset", "auto");
	list.style.setProperty("margin", "0");
	if (SUPPORTS_ANCHOR) {
		input.style.setProperty("anchor-name", anchorName);
		list.style.setProperty("position-anchor", anchorName);
		list.style.setProperty("top", "anchor(bottom)");
		list.style.setProperty("left", "anchor(left)");
		list.style.setProperty("margin-top", `${LIST_GAP}px`);
		list.style.setProperty("position-try-fallbacks", "flip-block");
		return;
	}
	const follow = () => placeUnderInput(list, input);
	follow();
	window.addEventListener("scroll", follow, { capture: true, passive: true });
	window.addEventListener("resize", follow, { passive: true });
	cleanups.push(() => {
		window.removeEventListener("scroll", follow, { capture: true });
		window.removeEventListener("resize", follow);
	});
}

let placed = false;

function syncPopover() {
	const list = listEl.value;
	if (!list || typeof list.showPopover !== "function") return;
	const showing = list.matches(":popover-open");
	if (open.value && !showing) {
		list.showPopover();
		if (!placed) {
			placed = true;
			place(list);
		}
	} else if (!open.value && showing) {
		list.hidePopover();
	}
}

watch(open, syncPopover, { flush: "post" });
onMounted(syncPopover);

onBeforeUnmount(() => {
	// Leave the top layer before leaving the DOM (see MenuSurface)
	if (listEl.value?.matches(":popover-open")) listEl.value.hidePopover();
	for (const cleanup of cleanups.splice(0)) cleanup();
});
</script>

<template>
  <span class="tag-autocomplete" @keydown.capture="handleKeydown">
    <InlineTextInput
      ref="editor"
      v-bind="$attrs"
      initial=""
      role="combobox"
      aria-autocomplete="list"
      :aria-expanded="open"
      :aria-controls="listId"
      :aria-activedescendant="activeId"
      @input="handleInput"
      @commit="emit('commit', $event)"
      @cancel="emit('cancel')"
    />
    <!-- mousedown.prevent: picking keeps the focus (no blur commit) -->
    <div
      v-show="open"
      :id="listId"
      ref="list"
      class="tag-suggestions"
      role="listbox"
      :aria-label="t('timeline_existingTags')"
      popover="manual"
      @mousedown.prevent
      @contextmenu.prevent
    >
      <div
        v-for="(s, i) in suggestions"
        :id="optionId(i)"
        :key="s.tag"
        role="option"
        class="tag-suggestion"
        :class="{ 'is-active': i === activeIndex }"
        :aria-selected="i === activeIndex"
        @pointermove="activeIndex = i"
        @click="pick(s.tag)"
      >
        <span class="tag-suggestion-name">#{{ s.tag }}</span>
        <span class="tag-suggestion-count">{{ s.count }}</span>
      </div>
    </div>
  </span>
</template>

<style scoped>
.tag-autocomplete {
  display: inline-flex;
  flex-shrink: 0;
}

.tag-input {
  background: var(--bg-input);
  border: 1px solid var(--accent);
  color: var(--text-primary);
  font-size: var(--text-xs);
  padding: 2px 6px;
  border-radius: var(--radius-sm);
  outline: none;
  width: 120px;
}

.tag-suggestions {
  min-width: 160px;
  max-height: 240px;
  overflow-y: auto;
  padding: 4px;
  background: var(--bg-surface);
  color: var(--text-primary);
  border: 1px solid var(--border-color);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-popover);
}

.tag-suggestion {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 4px 8px;
  border-radius: var(--radius-md);
  font-size: var(--text-sm);
  cursor: pointer;
}

.tag-suggestion.is-active {
  background: var(--bg-surface-hover);
}

.tag-suggestion-name {
  color: var(--accent-text);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.tag-suggestion-count {
  color: var(--text-muted);
  font-size: var(--text-xs);
  font-variant-numeric: tabular-nums;
}
</style>
