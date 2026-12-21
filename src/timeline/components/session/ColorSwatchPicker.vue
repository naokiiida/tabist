<script setup lang="ts">
/**
 * The session colour swatches. Rendered inside a menu (the card's "More
 * actions" menu, or the colour menu its header dot opens): each swatch is a
 * `menuitemradio`, so MenuSurface's roving focus and press-and-drag reach
 * it. Swatches are painted with the theme's `--group-*` tokens, the same
 * colours as the header dot.
 *
 * The swatches are a grid, so on a swatch the arrow keys move in two
 * dimensions: Left/Right in reading order (wrapping), Up/Down by row. Up
 * from the first row and Down from the last leave the grid for the menu
 * item before or after it, as MenuSurface's roving focus would. Every other
 * key (Home/End, Esc, Tab) is left to MenuSurface.
 */
import { X } from "@lucide/vue";
import { useTemplateRef } from "vue";
import { colorName } from "../../../commands/navHelp";
import { t, tFormat, uiLocale } from "../../../i18n";
import { TAB_GROUP_COLORS, type TabGroupColor } from "../../../types/session";
import { MENU_ITEM_SELECTOR } from "../../../ui/MenuSurface.vue";

const { selected } = defineProps<{
	/** The session's current colour */
	selected?: TabGroupColor;
}>();

const emit = defineEmits<{
	/** A swatch was picked, or `null` for "Clear color" */
	select: [color: TabGroupColor | null];
}>();

/** Each swatch's name ("blue", lower case as in a sentence) and label */
const colorSwatch = tFormat("timeline_colorSwatch");
const SWATCHES = TAB_GROUP_COLORS.map((color) => {
	const name = colorName(color).toLocaleLowerCase(uiLocale());
	return { color, name, label: colorSwatch(name) };
});
const CLEAR_COLOR = t("commands_help_clearColor");

/** Swatches per row: matches `grid-template-columns` below */
const COLUMNS = 5;

const grid = useTemplateRef<HTMLElement>("grid");

function swatches(): HTMLElement[] {
	return Array.from(
		grid.value?.querySelectorAll<HTMLElement>(".color-swatch-btn") ?? [],
	);
}

/** The enabled menu item before (-1) or after (+1) the grid, wrapping */
function itemBeside(step: -1 | 1): HTMLElement | undefined {
	const menu = grid.value?.closest<HTMLElement>('[role="menu"]');
	const own = swatches();
	if (!menu || own.length === 0) return undefined;
	const items = Array.from(
		menu.querySelectorAll<HTMLElement>(MENU_ITEM_SELECTOR),
	).filter((el) => !(el as HTMLButtonElement).disabled);
	const edge = items.indexOf(own[step === 1 ? own.length - 1 : 0]);
	if (edge === -1) return undefined;
	return items[(edge + step + items.length) % items.length];
}

function handleKeydown(event: KeyboardEvent) {
	if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
	const own = swatches();
	const current = own.indexOf(event.target as HTMLElement);
	if (current === -1) return;
	const count = own.length;
	const lastRow = Math.floor((count - 1) / COLUMNS);
	const row = Math.floor(current / COLUMNS);
	let next: HTMLElement | undefined;
	switch (event.key) {
		case "ArrowRight":
			next = own[(current + 1) % count];
			break;
		case "ArrowLeft":
			next = own[(current - 1 + count) % count];
			break;
		case "ArrowDown":
			// The same column one row down, else the last swatch of a short
			// last row, else out of the grid
			next =
				row < lastRow
					? own[Math.min(current + COLUMNS, count - 1)]
					: itemBeside(1);
			break;
		case "ArrowUp":
			next = row > 0 ? own[current - COLUMNS] : itemBeside(-1);
			break;
		default:
			return;
	}
	if (!next) return;
	// MenuSurface would move the focus a second time (linearly)
	event.preventDefault();
	event.stopPropagation();
	next.focus();
}
</script>

<template>
  <div class="color-picker-dropdown">
    <div ref="grid" class="color-options-grid" @keydown="handleKeydown">
      <button
        v-for="{ color, name, label } in SWATCHES"
        :key="color"
        type="button"
        role="menuitemradio"
        class="color-swatch-btn"
        :class="[`swatch-${color}`, { active: selected === color }]"
        :aria-checked="selected === color"
        :title="name"
        :aria-label="label"
        @click="emit('select', color)"
      />
    </div>
    <button
      v-if="selected"
      type="button"
      role="menuitem"
      class="color-clear-btn"
      @click="emit('select', null)"
    >
      <X :size="11" :stroke-width="1.75" />
      <span>{{ CLEAR_COLOR }}</span>
    </button>
  </div>
</template>

<style scoped>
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
  background: var(--swatch);
  cursor: pointer;
  transition: transform 0.15s ease, border-color 0.15s ease;
  padding: 0;
}

.swatch-grey { --swatch: var(--group-grey); }
.swatch-blue { --swatch: var(--group-blue); }
.swatch-red { --swatch: var(--group-red); }
.swatch-yellow { --swatch: var(--group-yellow); }
.swatch-green { --swatch: var(--group-green); }
.swatch-pink { --swatch: var(--group-pink); }
.swatch-purple { --swatch: var(--group-purple); }
.swatch-cyan { --swatch: var(--group-cyan); }
.swatch-orange { --swatch: var(--group-orange); }

.color-swatch-btn:hover,
.color-swatch-btn:focus-visible {
  transform: scale(1.2);
}

.color-swatch-btn:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 1px;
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
  font-size: var(--text-xs);
  padding: 2px 0;
  cursor: pointer;
}

.color-clear-btn:hover,
.color-clear-btn:focus-visible {
  color: var(--text-primary);
}
</style>
