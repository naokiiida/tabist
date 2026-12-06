<script setup lang="ts">
/**
 * The session colour swatches. Rendered inside a menu (the card's "More
 * actions" menu, or the colour menu its header dot opens): each swatch is a
 * `menuitemradio`, so MenuSurface's roving focus and press-and-drag reach
 * it. Swatches are painted with the theme's `--group-*` tokens, the same
 * colours as the header dot.
 */
import { X } from "@lucide/vue";
import { TAB_GROUP_COLORS, type TabGroupColor } from "../../../types/session";

const { selected } = defineProps<{
	/** The session's current colour */
	selected?: TabGroupColor;
}>();

const emit = defineEmits<{
	/** A swatch was picked, or `null` for "Clear color" */
	select: [color: TabGroupColor | null];
}>();
</script>

<template>
  <div class="color-picker-dropdown">
    <div class="color-options-grid">
      <button
        v-for="color in TAB_GROUP_COLORS"
        :key="color"
        type="button"
        role="menuitemradio"
        class="color-swatch-btn"
        :class="[`swatch-${color}`, { active: selected === color }]"
        :aria-checked="selected === color"
        :title="color"
        :aria-label="`Color ${color}`"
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
      <span>Clear color</span>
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
  font-size: 11px;
  padding: 2px 0;
  cursor: pointer;
}

.color-clear-btn:hover,
.color-clear-btn:focus-visible {
  color: var(--text-primary);
}
</style>
