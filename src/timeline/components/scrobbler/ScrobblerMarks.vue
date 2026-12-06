<script setup lang="ts">
/**
 * The rail's day marks: one tick per day, drawn as a single SVG path, and
 * the labels that fit (placed by the parent, in pixels). Only a label's dot
 * takes presses (a jump to its day); presses on the text and the ticks fall
 * through to the rail, which scrubs.
 */
import { computed } from "vue";
import { tickPath } from "../../../utils/scrubIndex";
import type { LabelPriority } from "../../../utils/timelineIndex";

export interface RailLabel {
	/** Index of the anchor */
	index: number;
	/** The anchor's day (`YYYY-MM-DD`) or `pinned` */
	key: string;
	/** Unique per anchor ("Last Night" can repeat Today's day) */
	id: string;
	text: string;
	priority: LabelPriority;
	/** Rail y (px) */
	y: number;
}

const { ys, labels, height } = defineProps<{
	/** Rail y of every anchor (px) */
	ys: Float64Array;
	labels: readonly RailLabel[];
	/** Rail height (px) */
	height: number;
}>();

const emit = defineEmits<{
	/** A label was pressed: scroll to its anchor */
	jump: [index: number];
}>();

// The track line's centre is 9 px from the rail's right edge; the path's
// box is 12 px wide, 3 px in from that edge
const path = computed(() => tickPath(ys, 3, 6));

function onPress(e: MouseEvent | PointerEvent, index: number) {
	if (e.button !== 0) return;
	e.preventDefault();
	emit("jump", index);
}
</script>

<template>
  <svg
    class="day-ticks"
    :viewBox="`0 0 12 ${Math.max(1, height)}`"
    preserveAspectRatio="none"
    aria-hidden="true"
  >
    <path :d="path" />
  </svg>

  <div
    v-for="l in labels"
    :key="l.id"
    class="rail-marker"
    :class="{ 'is-year': l.priority === 1, 'is-month': l.priority === 2 }"
    :data-anchor="l.key"
    :style="{ transform: `translateY(${l.y}px) translateY(-50%)` }"
    @pointerdown.stop="(e) => onPress(e, l.index)"
    @mousedown.stop="(e) => onPress(e, l.index)"
    @click.stop
  >
    <span class="marker-label">{{ l.text }}</span>
    <div class="tick-dot" />
  </div>
</template>

<style scoped>
.day-ticks {
  position: absolute;
  top: 0;
  right: 3px;
  width: 12px;
  height: 100%;
  overflow: visible;
  pointer-events: none;
}

.day-ticks path {
  stroke: var(--text-muted);
  stroke-width: 1;
  opacity: 0.55;
  fill: none;
}

/* Google Photos Style Markers (Label + Dot) */
.rail-marker {
  position: absolute;
  top: 0;
  right: 6px;
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 6px;
  padding: 4px 0;
  /* Labels cover most of the rail: they must not stop a scrub */
  pointer-events: none;
}

.marker-label {
  font-size: 10px;
  font-weight: 500;
  color: var(--text-muted);
  white-space: nowrap;
  user-select: none;
  font-variant-numeric: tabular-nums;
  letter-spacing: -0.01em;
  transition: color 0.15s ease;
}

.rail-marker.is-month .marker-label {
  color: var(--text-secondary);
  font-weight: 600;
}

.rail-marker.is-year .marker-label {
  font-size: 11px;
  font-weight: 700;
  color: var(--text-primary);
  letter-spacing: -0.02em;
}

.rail-marker:hover .marker-label {
  color: var(--accent);
  font-weight: 600;
}

.tick-dot {
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: var(--text-muted);
  flex-shrink: 0;
  position: relative;
  cursor: pointer;
  pointer-events: auto;
  transition: transform 0.15s ease, background 0.15s ease;
}

/* A larger press target than the 5 px dot */
.tick-dot::before {
  content: "";
  position: absolute;
  inset: -4px;
}

.rail-marker:hover .tick-dot {
  transform: scale(1.6);
  background: var(--accent);
}
</style>
