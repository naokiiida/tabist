<script setup lang="ts">
/**
 * The scrubber's date bubble (Google Photos style): a tab whose accent
 * bottom edge sits on its carrier's y, right-aligned to the rail. The
 * carrier moves it; this only names the day.
 */
const { title, subtitle = "" } = defineProps<{
	/** "Today", "Pinned", "Tue, Nov 10" */
	title: string;
	/** "3 sessions · 41 tabs" (while dragging) */
	subtitle?: string;
}>();
</script>

<template>
  <div class="scrobbler-bubble">
    <div class="bubble-title">{{ title }}</div>
    <div v-if="subtitle" class="bubble-subtitle">{{ subtitle }}</div>
  </div>
</template>

<style scoped>
/* 26 px tall: its bottom edge 2 px under the carrier, the 2 px border on it */
.scrobbler-bubble {
  position: absolute;
  right: 0;
  bottom: -2px;
  min-width: 72px;
  padding: 2px 8px;
  border-bottom: 2px solid var(--accent);
  border-radius: 4px 0 0 0;
  background: color-mix(in srgb, var(--bg-app) 90%, transparent);
  box-shadow:
    0 1px 2px rgba(0, 0, 0, 0.3),
    0 2px 6px 2px rgba(0, 0, 0, 0.15);
  color: var(--text-primary);
  text-align: right;
  white-space: nowrap;
  pointer-events: none;
}

.bubble-title {
  font-size: 14px;
  font-weight: 500;
  line-height: 20px;
}

.bubble-subtitle {
  font-size: 11px;
  line-height: 16px;
  color: var(--text-muted);
  font-variant-numeric: tabular-nums;
}
</style>
