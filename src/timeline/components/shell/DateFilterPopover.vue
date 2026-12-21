<script setup lang="ts">
/**
 * The calendar button in the search field and its popover: date presets
 * and a custom From/To range. Owns whether the popover is open; the range
 * itself belongs to the owner's date filter.
 */
import { Calendar } from "@lucide/vue";
import { ref, useTemplateRef } from "vue";
import {
	DATE_PRESETS,
	type DatePreset,
} from "../../../composables/useDateFilter";
import { KEY_LAYER, useKeyLayer } from "../../../composables/useKeyLayer";
import { t } from "../../../i18n";

const FILTER_BY_DATE = t("timeline_filterByDate");

/** Range start, YYYY-MM-DD; "" is unbounded */
const from = defineModel<string>("from", { required: true });
/** Range end, YYYY-MM-DD; "" is unbounded */
const to = defineModel<string>("to", { required: true });

const { presetLabel, active } = defineProps<{
	/** Label of the preset in use, "" for a custom range */
	presetLabel: string;
	/** A date range is set */
	active: boolean;
}>();

const emit = defineEmits<{
	/** A preset was picked (the popover closes) */
	preset: [preset: DatePreset];
	/** From or To was edited by hand */
	"custom-change": [];
}>();

const open = ref(false);
const toggleButton = useTemplateRef<HTMLButtonElement>("toggle");

// Esc closes the open popover on the MENU layer, above the selection's Esc:
// one press closes the popover and keeps the selection, wherever the focus
// is (the toggle, a preset, a date field or the search input)
useKeyLayer(
	KEY_LAYER.MENU,
	(event) => {
		if (event.key !== "Escape" || !open.value) return;
		open.value = false;
		toggleButton.value?.focus();
		return true;
	},
	{ allowInInputs: true },
);

function pickPreset(preset: DatePreset) {
	emit("preset", preset);
	open.value = false;
}
</script>

<template>
  <div class="date-picker-container">
    <button
      ref="toggle"
      type="button"
      class="btn-date-toggle"
      :class="{ active }"
      :data-tip="FILTER_BY_DATE"
      data-tip-align="end"
      :aria-label="FILTER_BY_DATE"
      aria-haspopup="dialog"
      :aria-expanded="open"
      @click="open = !open"
    >
      <Calendar :size="14" :stroke-width="1.75" />
    </button>

    <div v-if="open" class="date-popover-backdrop" @click="open = false" />
    <div
      v-if="open"
      class="date-popover"
      role="dialog"
      :aria-label="FILTER_BY_DATE"
    >
      <button
        v-for="p in DATE_PRESETS"
        :key="p.id"
        type="button"
        class="date-preset"
        :class="{ active: presetLabel === p.label || (p.id === 'all' && !active) }"
        @click="pickPreset(p.id)"
      >
        {{ p.label }}
      </button>
      <div class="date-range-row">
        <label class="date-range-field">
          <span>{{ t("timeline_dateFrom") }}</span>
          <input
            v-model="from"
            type="date"
            class="native-date-input"
            @change="emit('custom-change')"
          >
        </label>
        <label class="date-range-field">
          <span>{{ t("timeline_dateTo") }}</span>
          <input
            v-model="to"
            type="date"
            class="native-date-input"
            @change="emit('custom-change')"
          >
        </label>
      </div>
    </div>
  </div>
</template>

<style scoped>
.date-picker-container {
  position: relative;
  display: flex;
}

.btn-date-toggle {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  background: transparent;
  border: none;
  color: var(--text-muted);
  border-radius: var(--radius-md);
  cursor: pointer;
}

.btn-date-toggle:hover {
  background: var(--bg-surface-hover);
  color: var(--text-primary);
}

.btn-date-toggle.active {
  color: var(--accent-text);
}

.date-popover-backdrop {
  position: fixed;
  inset: 0;
  z-index: 99;
}

.date-popover {
  position: absolute;
  top: calc(100% + 8px);
  right: -4px;
  z-index: 100;
  width: 240px;
  background: var(--bg-surface);
  border: 1px solid var(--border-color);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-popover);
  padding: 4px;
  display: flex;
  flex-direction: column;
}

.date-preset {
  padding: 6px 10px;
  background: transparent;
  border: none;
  border-radius: var(--radius-md);
  color: var(--text-primary);
  font-size: var(--text-sm);
  text-align: left;
  cursor: pointer;
}

.date-preset:hover {
  background: var(--bg-surface-hover);
}

.date-preset.active {
  color: var(--accent-text);
  font-weight: 600;
}

.date-range-row {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 6px;
  padding: 8px 6px 4px;
  margin-top: 4px;
  box-shadow: inset 0 1px 0 var(--border-subtle);
}

.date-range-field {
  display: flex;
  flex-direction: column;
  gap: 2px;
  font-size: var(--text-2xs);
  color: var(--text-muted);
}

.native-date-input {
  width: 100%;
  background: var(--bg-input);
  border: 1px solid var(--border-color);
  color: var(--text-primary);
  padding: 3px 4px;
  border-radius: var(--radius-sm);
  font-size: var(--text-xs);
  color-scheme: light dark;
}
</style>
