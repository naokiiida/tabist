<script setup lang="ts">
/**
 * The header search field (`#main-search-input`, focused by mod+K from the
 * root's key handler). Chips that narrow the search go in `prefix`, extra
 * controls in `suffix`.
 */
import { Search, X } from "@lucide/vue";

/** The search text (raw, untrimmed) */
const query = defineModel<string>({ required: true });

defineSlots<{
	/** Before the input, e.g. the active date filter chip */
	prefix?(): unknown;
	/** After the clear button, e.g. the date filter popover */
	suffix?(): unknown;
}>();
</script>

<template>
  <div class="search-bar">
    <Search :size="14" :stroke-width="1.75" class="search-icon" />

    <slot name="prefix" />

    <input
      id="main-search-input"
      v-model="query"
      type="text"
      placeholder="Search titles, URLs and notes"
      class="search-input"
      aria-label="Search sessions and tabs"
    >
    <button
      v-if="query"
      type="button"
      class="btn-clear-search"
      aria-label="Clear search"
      @click="query = ''"
    >
      <X :size="12" :stroke-width="1.75" />
    </button>
    <kbd v-else class="search-kbd">⌘K</kbd>

    <slot name="suffix" />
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
  border-radius: 8px;
  padding: 0 4px 0 32px;
  transition: border-color 0.15s ease, box-shadow 0.15s ease;
}

.search-bar:focus-within {
  border-color: var(--accent);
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
  font-size: 13px;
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
  font-size: 10px;
  font-family: inherit;
  padding: 1px 4px;
  border-radius: 3px;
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
  border-radius: 3px;
}

.btn-clear-search:hover {
  color: var(--text-primary);
}
</style>
