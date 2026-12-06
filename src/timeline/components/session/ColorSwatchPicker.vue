<script setup lang="ts">
import { X } from "@lucide/vue";
import { TAB_GROUP_COLORS, type TabGroupColor } from "../../../types/session";
import { COLOR_HEX_MAP } from "./colors";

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
        class="color-swatch-btn"
        :class="{ active: selected === color }"
        :style="{ backgroundColor: COLOR_HEX_MAP[color] }"
        :title="color"
        :aria-label="`Color ${color}`"
        @click="emit('select', color)"
      />
    </div>
    <button
      v-if="selected"
      type="button"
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
</style>
