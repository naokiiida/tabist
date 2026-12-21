<script setup lang="ts">
/**
 * The rail's marks (Google Photos style): label pills for the sections that
 * fit (years, or months, and Pinned) and 4 px dots for the rest, all placed
 * by the rail model. The dots are one SVG path; nothing here takes presses:
 * a press anywhere on the rail scrubs to exactly that point.
 */
import { computed } from "vue";
import type { RailLabel } from "../../../utils/railModel";

const { labels, dots, height } = defineProps<{
	labels: readonly RailLabel[];
	/** Track y of every dot (px) */
	dots: readonly number[];
	/** Track height (px) */
	height: number;
}>();

/** A zero-length round-capped segment per dot: the stroke draws the circle */
const dotPath = computed(() => {
	let d = "";
	for (const y of dots) d += `M10 ${Math.round(y * 2) / 2}h0`;
	return d;
});
</script>

<template>
  <svg
    class="rail-dots"
    :viewBox="`0 0 20 ${Math.max(1, height)}`"
    aria-hidden="true"
  >
    <path class="dot-backing" :d="dotPath" />
    <path class="dot" :d="dotPath" />
  </svg>

  <div
    v-for="l in labels"
    :key="l.key"
    class="rail-label"
    :class="`is-${l.kind}`"
    :data-anchor="l.key"
    :style="{ transform: `translate3d(0, ${l.y}px, 0)` }"
  >
    {{ l.text }}
  </div>
</template>

<style scoped>
/* 20 px wide, flush right: the dots' centres line up with the track line */
.rail-dots {
  position: absolute;
  top: 0;
  right: 0;
  width: 20px;
  height: 100%;
  overflow: visible;
  pointer-events: none;
}

.rail-dots path {
  fill: none;
  stroke-linecap: round;
}

.dot-backing {
  stroke: color-mix(in srgb, var(--bg-app) 60%, transparent);
  stroke-width: 6;
}

.dot {
  stroke: var(--border-hover);
  stroke-width: 4;
}

/* A pill hanging from its section's start (as in Photos), right-aligned
   over the track: the position line and the resting bubble's edge at that
   y run along its top, not through its text */
.rail-label {
  position: absolute;
  top: 0;
  right: 2px;
  height: 16px;
  padding: 0 8px;
  border-radius: var(--radius-lg);
  background: color-mix(in srgb, var(--bg-app) 60%, transparent);
  color: var(--text-secondary);
  font-size: var(--text-sm);
  font-weight: 500;
  line-height: 16px;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
  pointer-events: none;
}
</style>
