<script setup lang="ts">
/**
 * An (i) icon showing `tip` on hover or keyboard focus (the theme's
 * `[data-tip]` tooltip, wrapped). Clicking it inside a `<label>` does not
 * toggle the label's control.
 */
import { Info } from "@lucide/vue";

const { label, tip } = defineProps<{
	/** Accessible name of the icon */
	label: string;
	/** Tooltip text */
	tip: string;
}>();
</script>

<template>
  <span
    class="info-tip-trigger"
    tabindex="0"
    role="img"
    :aria-label="label"
    :data-tip="tip"
    data-tip-align="start"
    @click.prevent
  >
    <Info :size="14" :stroke-width="1.75" />
  </span>
</template>

<style scoped>
.info-tip-trigger {
  display: inline-flex;
  align-items: center;
  color: var(--text-muted);
  cursor: help;
}

.info-tip-trigger:hover,
.info-tip-trigger:focus-visible {
  color: var(--accent-text);
  outline: none;
}

.info-tip-trigger[data-tip]::after {
  white-space: normal;
  width: 260px;
  line-height: 1.4;
}
</style>
