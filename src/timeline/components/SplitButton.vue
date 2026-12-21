<script lang="ts">
import { t, tFormat } from "../../i18n";
import type { ExportFormat } from "../../types/session";

/** One format a split button's menu offers. */
export interface CopyFormatOption {
	id: ExportFormat;
	/** The menu label */
	label: string;
}

/** How long the primary button is held before it opens the menu instead. */
export const HOLD_TO_OPEN_MS = 300;

/** The chip on the primary button naming the format it copies. */
const CHIP_LABELS: Readonly<Record<ExportFormat, string>> = {
	"markdown-list": t("timeline_chip_markdownList"),
	"markdown-table": t("timeline_chip_markdownTable"),
	"text-list": t("timeline_chip_textList"),
	"text-table": t("timeline_chip_textTable"),
	"html-list": t("timeline_chip_htmlList"),
	"html-table": t("timeline_chip_htmlTable"),
	csv: "CSV",
	json: "JSON",
};

const COPY = t("common_copy");
const COPY_AS = t("timeline_copyAs");
const copyAsTip = tFormat("timeline_copyAsTip");
const copyNamed = tFormat("timeline_copyNamed");
</script>

<script setup lang="ts" generic="T extends CopyFormatOption">
/**
 * "Copy" split button: the primary part copies in the last-used format
 * (`useCopyPreference`, shared by every copy control on the page) and names
 * it in a chip; the chevron opens the "Copy as" menu. Holding the primary
 * button for `HOLD_TO_OPEN_MS` opens the menu at the pointer instead of
 * copying, as a press-and-drag menu: dragging onto an item and releasing
 * picks it (MenuSurface `pressDrag`), a release without a drag leaves it
 * open. The chevron opens it on a mouse press the same way (useMenuTrigger),
 * under this control.
 *
 * Copying is the `copy` event: it is emitted synchronously inside the click,
 * so the owner's clipboard write keeps its user gesture. The choice is
 * recorded afterwards, without awaiting it. Counts only order the menu.
 *
 * The owner renders each menu item (with its own classes and styles) in the
 * `item` slot and calls `select`; the menu itself is a MenuSurface the owner
 * styles through `:deep(.menuClass)` from an element around this one, which
 * also positions the chevron's menu (this root is not a containing block)
 * unless `anchored` makes it a popover under this control. A held-open menu
 * is always a popover at the pointer.
 */
import { ChevronDown, Copy } from "@lucide/vue";
import { computed, onScopeDispose, shallowRef, useTemplateRef } from "vue";
import { useCopyPreference } from "../../composables/useCopyPreference";
import {
	type MenuOpening,
	useMenuTrigger,
} from "../../composables/useMenuTrigger";
import MenuSurface, { type MenuPoint } from "../../ui/MenuSurface.vue";

const {
	formats,
	menuLabel,
	menuClass,
	backdropClass,
	variant = "compact",
	chevronClass,
	tipPos,
	anchored = false,
} = defineProps<{
	/** The formats the menu lists, in default order (passed back to `item`) */
	formats: readonly T[];
	/** `aria-label` of the menu */
	menuLabel: string;
	/** Class of the menu element (see MenuSurface) */
	menuClass: string;
	/** Class of the menu's full-screen backdrop; omitted = none */
	backdropClass?: string;
	/** `compact`: the session card header; `pill`: the batch bar */
	variant?: "compact" | "pill";
	/** Extra classes for the chevron (existing selectors, e.g. `btn-icon`) */
	chevronClass?: string;
	/** `data-tip-pos` of the primary button's tooltip */
	tipPos?: "top";
	/**
	 * The chevron opens the menu as a popover under this control, right
	 * edges aligned (MenuSurface `anchor`), so no clipping or
	 * `backdrop-filter` ancestor traps it. Off (default): the owner's CSS
	 * places it.
	 */
	anchored?: boolean;
}>();

/** Whether the menu is open; the owner may bind it to close it itself. */
const isOpen = defineModel<boolean>("open", { default: false });

const emit = defineEmits<{
	/** Copy in `format` now: write the clipboard synchronously in the handler */
	copy: [format: ExportFormat];
}>();

defineSlots<{
	/** Rendered once per format inside the menu, most-copied first */
	item(props: { format: T; select: () => void }): unknown;
	/** Optional content above the items */
	header?(): unknown;
}>();

const preference = useCopyPreference();
const root = useTemplateRef<HTMLElement>("root");
const primaryButton = useTemplateRef<HTMLButtonElement>("primary");
const chevronButton = useTemplateRef<HTMLButtonElement>("chevron");

const chip = computed(() => CHIP_LABELS[preference.last.value]);
const tip = computed(() => copyAsTip(chip.value));

/** `formats` with the most-copied first; ties keep their default order. */
const orderedFormats = computed(() => {
	const counts = preference.counts.value;
	return [...formats].sort((a, b) => (counts[b.id] ?? 0) - (counts[a.id] ?? 0));
});

// Where the menu opens: at the pointer after a hold, else from the chevron
const menuAt = shallowRef<MenuPoint | null>(null);
// How the menu opened: a press still held (and where it began), or the
// keyboard (the first format takes focus)
const menuOpening = shallowRef<MenuOpening>({
	pressDrag: false,
	pressAt: null,
	keyboard: false,
});
// Each opening mounts a fresh menu: MenuSurface fixes its placement, its
// invokers and the press-and-drag gesture when it mounts
const menuKey = shallowRef(0);

function copy(format: ExportFormat) {
	// The owner writes the clipboard synchronously here, inside the gesture
	emit("copy", format);
	void preference.record(format);
}

function openMenu(at: MenuPoint | null, how: MenuOpening) {
	menuAt.value = at;
	menuOpening.value = how;
	menuKey.value++;
	isOpen.value = true;
}

function closeMenu() {
	isOpen.value = false;
}

// The chevron opens the menu on a mouse press (press, drag onto a format,
// release), a click, or Enter/Space
const chevronTrigger = useMenuTrigger({
	isOpen: () => isOpen.value,
	open: (how) => openMenu(null, how),
	close: closeMenu,
});

function select(format: ExportFormat) {
	closeMenu();
	copy(format);
}

// Press and hold on the primary button
let holdTimer: ReturnType<typeof setTimeout> | undefined;
// The press under way opened the menu, so its click must not copy
let heldOpen = false;
// Clears `heldOpen` when a held press ends without a click (the release
// lands on the menu's backdrop, say). A touch click arrives in a later task
// than its pointerup, so this waits well past it; the click clears it first.
const HELD_CLICK_GRACE_MS = 600;
let heldOpenTimer: ReturnType<typeof setTimeout> | undefined;

function cancelHold() {
	if (holdTimer !== undefined) {
		clearTimeout(holdTimer);
		holdTimer = undefined;
	}
}

function clearHeldOpen() {
	heldOpen = false;
	if (heldOpenTimer !== undefined) {
		clearTimeout(heldOpenTimer);
		heldOpenTimer = undefined;
	}
	window.removeEventListener("pointerup", endHeldPress, { capture: true });
}

function endHeldPress() {
	if (heldOpenTimer !== undefined) clearTimeout(heldOpenTimer);
	heldOpenTimer = setTimeout(clearHeldOpen, HELD_CLICK_GRACE_MS);
}

function handlePrimaryPointerdown(event: PointerEvent) {
	if (event.button !== 0) return;
	cancelHold();
	clearHeldOpen();
	const point: MenuPoint = { x: event.clientX, y: event.clientY };
	holdTimer = setTimeout(() => {
		holdTimer = undefined;
		heldOpen = true;
		window.addEventListener("pointerup", endHeldPress, {
			once: true,
			capture: true,
		});
		// The button is still down: as the trigger of a press-and-drag menu
		// it becomes the popover's invoker, so its release does not
		// light-dismiss the menu (MenuSurface drag-selects for a mouse only)
		openMenu(point, { pressDrag: true, pressAt: null, keyboard: false });
	}, HOLD_TO_OPEN_MS);
}

function handlePrimaryPointercancel() {
	// A cancelled press produces no click to use the guard up
	cancelHold();
	clearHeldOpen();
}

function handlePrimaryClick() {
	cancelHold();
	if (heldOpen) {
		// The click the hold suppresses; it uses the guard up
		clearHeldOpen();
		return;
	}
	// A menu still open closes (one the owner places has no light dismiss)
	closeMenu();
	copy(preference.last.value);
}

function handlePrimaryContextmenu(event: MouseEvent) {
	// A touch hold ends in the browser's own menu; ours is already open
	if (heldOpen || holdTimer !== undefined) event.preventDefault();
}

onScopeDispose(() => {
	cancelHold();
	clearHeldOpen();
});
</script>

<template>
  <div
    ref="root"
    class="split-button"
    :class="[`is-${variant}`, { 'is-open': isOpen }]"
  >
    <button
      ref="primary"
      type="button"
      class="split-part btn-copy-primary"
      :aria-label="copyNamed(chip)"
      :data-tip="tip"
      :data-tip-pos="tipPos"
      @click="handlePrimaryClick"
      @keydown="clearHeldOpen"
      @pointerdown="handlePrimaryPointerdown"
      @pointerup="cancelHold"
      @pointerleave="cancelHold"
      @pointercancel="handlePrimaryPointercancel"
      @contextmenu="handlePrimaryContextmenu"
    >
      <Copy :size="13" :stroke-width="1.75" class="split-icon" />
      <span>{{ COPY }}</span>
      <!-- The format reads as the quieter end of the label ("Copy MD list");
           the class keeps its name, which tests select -->
      <span class="copy-format-chip">{{ chip }}</span>
    </button>
    <button
      ref="chevron"
      type="button"
      class="split-part btn-copy-as"
      :class="chevronClass"
      aria-haspopup="menu"
      :aria-expanded="isOpen"
      @pointerdown="chevronTrigger.onPointerdown"
      @click="chevronTrigger.onClick"
    >
      <span class="sr-only">{{ COPY_AS }}</span>
      <ChevronDown :size="12" :stroke-width="1.75" class="chevron" />
    </button>

    <!-- Esc and Tab stay with the page (close-keys none), as before -->
    <MenuSurface
      v-if="isOpen"
      :key="menuKey"
      :label="menuLabel"
      :menu-class="menuClass"
      :backdrop-class="backdropClass"
      close-keys="none"
      :anchor="anchored ? root : null"
      :at="menuAt"
      :press-drag="menuOpening.pressDrag"
      :press-origin="menuOpening.pressAt"
      :autofocus="menuOpening.keyboard ? 'first' : 'none'"
      :return-focus-to="menuAt ? primaryButton : chevronButton"
      @close="closeMenu"
      @click.stop
    >
      <slot name="header" />
      <template v-for="fmt in orderedFormats" :key="fmt.id">
        <slot name="item" :format="fmt" :select="() => select(fmt.id)" />
      </template>
    </MenuSurface>
  </div>
</template>

<style scoped>
/* One control, read as "Copy MD list ▾": the format is the quieter end of
   the label, not a chip. Compact sits borderless among the header's other
   actions (hover lights a part, the open menu frames it); pill matches the
   batch bar's pills */
.split-button {
  display: inline-flex;
  align-items: stretch;
  border: 1px solid transparent;
  transition: border-color 0.15s ease;
}

.split-part {
  display: inline-flex;
  align-items: center;
  background: transparent;
  border: none;
  font-weight: 500;
  white-space: nowrap;
  cursor: pointer;
  transition: background 0.15s ease, color 0.15s ease;
}

.btn-copy-primary {
  touch-action: manipulation;
  user-select: none;
  -webkit-touch-callout: none;
}

/* A short rule between the parts, so the chevron reads as its own button */
.btn-copy-as {
  position: relative;
}

.btn-copy-as::before {
  content: "";
  position: absolute;
  top: 25%;
  bottom: 25%;
  left: 0;
  width: 1px;
  background: var(--border-subtle);
  transition: top 0.15s ease, bottom 0.15s ease, background 0.15s ease;
}

.copy-format-chip {
  color: var(--text-muted);
  font-weight: 400;
  transition: color 0.15s ease;
}

.split-part:hover .copy-format-chip {
  color: var(--text-secondary);
}

/* Compact: the session card header, sized like its sibling actions */
.is-compact {
  border-radius: var(--radius-md);
}

.is-compact .split-part {
  gap: 5px;
  padding: 3px 8px;
  font-size: var(--text-sm);
  color: var(--text-secondary);
}

.is-compact .btn-copy-primary {
  border-radius: var(--radius-sm) 0 0 var(--radius-sm);
}

.is-compact .btn-copy-as {
  padding: 3px 5px;
  border-radius: 0 var(--radius-sm) var(--radius-sm) 0;
}

/* Hover lights the part under the pointer, like the header's other
   actions; only the open menu frames the whole control */
.is-compact.is-open {
  border-color: var(--border-color);
}

.is-compact:hover .btn-copy-as::before,
.is-compact.is-open .btn-copy-as::before {
  top: 0;
  bottom: 0;
  background: var(--border-color);
}

.is-compact .split-part:hover {
  background: var(--bg-surface-hover);
  color: var(--text-primary);
}

/* Pill: the batch action bar */
.is-pill {
  border-color: var(--border-subtle);
  border-radius: var(--radius-full);
  background: var(--bg-surface-elevated);
}

.is-pill .split-part {
  gap: 6px;
  padding: 6px 10px 6px 12px;
  font-size: var(--text-sm);
  color: var(--text-primary);
}

.is-pill .btn-copy-primary {
  border-radius: var(--radius-full) 0 0 var(--radius-full);
}

.is-pill .btn-copy-as {
  padding: 6px 10px 6px 7px;
  border-radius: 0 var(--radius-full) var(--radius-full) 0;
}

.is-pill:hover,
.is-pill.is-open {
  border-color: var(--border-hover);
}

.is-pill .split-part:hover {
  background: var(--bg-elevated-hover);
  color: var(--accent-text);
}

.split-icon,
.chevron {
  flex-shrink: 0;
}
</style>
