<script setup lang="ts">
/**
 * The right-rail timeline scrobbler: one marker per group, a thumb that
 * follows the page scroll, and a bubble naming the group under the pointer.
 * Coordinates the document scroll, the group anchors and the scrub gesture.
 */
import { computed, useTemplateRef } from "vue";
import { type GroupMarker, nearestEntry } from "../../utils/scrubIndex";
import type { TimelineGroup } from "../../utils/sessions";
import { useAnchorOffsets } from "../composables/useAnchorOffsets";
import { useDocumentScroll } from "../composables/useDocumentScroll";
import { useScrubGesture } from "../composables/useScrubGesture";
import ScrobblerBubble from "./scrobbler/ScrobblerBubble.vue";

export type { GroupMarker, TimelineGroup };

const props = defineProps<{
	groups: TimelineGroup[];
}>();

const railRef = useTemplateRef<HTMLElement>("railRef");

// The three capabilities refer to each other only through these callbacks,
// which run after setup (on scroll and during a drag)
const scroll = useDocumentScroll({
	isPaused: () => gesture.isDragging.value,
	onRangeChange: () => anchors.update(),
});
const anchors = useAnchorOffsets(() => props.groups, scroll);
const gesture = useScrubGesture(railRef, {
	onScrub(progress) {
		scroll.setProgress(progress);
		scroll.scrollToProgress(progress, false);
	},
});

const { maxScroll, progress: scrollProgress, isRecentScroll } = scroll;
const { markers } = anchors;
const { isDragging, isHovering, hoverProgress } = gesture;

const isScrollable = computed(() => {
	return maxScroll.value > 60 && props.groups.length > 0;
});

const activeInfo = computed(() => {
	const progress = isDragging.value
		? scrollProgress.value
		: (hoverProgress.value ?? scrollProgress.value);

	if (props.groups.length === 0) {
		return {
			title: "Timeline",
			subtitle: "0 sessions",
			progress: 0,
			pinned: false,
		};
	}

	let matchedGroup = props.groups[0];
	const nearest = nearestEntry(markers.value, progress * 100);
	if (nearest) {
		const found = props.groups.find((g) => g.id === nearest.id);
		if (found) matchedGroup = found;
	}

	const count = matchedGroup.sessions.length;
	return {
		title: matchedGroup.label,
		subtitle: `${count} ${count === 1 ? "session" : "sessions"} • ${matchedGroup.tabCount} tabs`,
		progress,
		pinned: matchedGroup.kind === "pinned",
	};
});

const bubbleTopPercent = computed(() => {
	return Math.min(96, Math.max(4, activeInfo.value.progress * 100));
});

function jumpToGroup(groupId: string) {
	gesture.stop();
	const targetY = anchors.scrollTopFor(groupId);
	if (targetY === null) return;
	scroll.scrollToTop(targetY);
	anchors.measure();
	if (maxScroll.value > 0) scroll.setProgress(targetY / maxScroll.value);
}

function handleMarkerAction(e: MouseEvent | PointerEvent, groupId: string) {
	if (e.button !== 0) return;
	e.stopPropagation();
	e.preventDefault();
	jumpToGroup(groupId);
}

// Slider keys: where each one moves the scroll position (0–1)
const KEY_TARGETS: Partial<Record<string, (p: number) => number>> = {
	ArrowUp: (p) => Math.max(0, p - 0.05),
	ArrowDown: (p) => Math.min(1, p + 0.05),
	PageUp: (p) => Math.max(0, p - 0.2),
	PageDown: (p) => Math.min(1, p + 0.2),
	Home: () => 0,
	End: () => 1,
};

function handleKeyDown(e: KeyboardEvent) {
	const target = KEY_TARGETS[e.key];
	if (!target) return;
	e.preventDefault();
	scroll.scrollToProgress(target(scrollProgress.value), true);
}
</script>

<template>
  <aside
    v-show="isScrollable"
    class="timeline-scrobbler"
    :class="{
      'is-active': isHovering || isDragging || isRecentScroll,
      'is-dragging': isDragging
    }"
    role="slider"
    tabindex="0"
    aria-label="Timeline Scrobbler"
    aria-orientation="vertical"
    :aria-valuenow="Math.round(scrollProgress * 100)"
    aria-valuemin="0"
    aria-valuemax="100"
    :aria-valuetext="activeInfo.title"
    @keydown="handleKeyDown"
  >
    <!-- Floating Date / Section Tooltip (Google Photos Scrobble Bubble) -->
    <ScrobblerBubble
      :visible="isHovering || isDragging"
      :title="activeInfo.title"
      :subtitle="activeInfo.subtitle"
      :pinned="activeInfo.pinned"
      :top-percent="bubbleTopPercent"
    />

    <!-- Scrobbler Track & Thumb -->
    <div
      ref="railRef"
      class="scrobbler-rail scrobbler-track"
      @pointerdown="gesture.onPointerDown"
      @mousedown="gesture.onPointerDown"
      @pointermove="gesture.onPointerMove"
      @mouseenter="gesture.onMouseEnter"
      @mouseleave="gesture.onMouseLeave"
    >
      <div class="track-line" />

      <!-- Google Photos Style Date Markers: Text label directly next to the tick dot -->
      <div
        v-for="m in markers"
        :key="m.id"
        class="rail-marker track-tick"
        :style="{ top: `${m.percent}%` }"
        :title="`${m.label} (${m.sessionCount} sessions)`"
        @pointerdown.stop="(e) => handleMarkerAction(e, m.id)"
        @mousedown.stop="(e) => handleMarkerAction(e, m.id)"
        @click.stop="jumpToGroup(m.id)"
      >
        <span v-if="m.yearTransition" class="year-transition-label">
          {{ m.yearTransition }}
        </span>
        <span
          class="marker-label"
          :class="{ 'is-hidden': !m.showLabel }"
        >
          {{ m.shortLabel }}
        </span>
        <div class="tick-dot" />
      </div>

      <!-- Scrobbler Thumb Handle -->
      <div
        class="scrobbler-thumb"
        :style="{ top: `${scrollProgress * 100}%` }"
        @pointerdown.stop="gesture.onPointerDown"
        @mousedown.stop="gesture.onPointerDown"
      >
        <div class="thumb-pill" />
      </div>
    </div>
  </aside>
</template>

<style scoped>
.timeline-scrobbler {
  position: fixed;
  top: var(--header-height);
  right: 0;
  bottom: 0;
  width: 48px;
  z-index: 50;
  display: flex;
  align-items: center;
  justify-content: flex-end;
  padding: 16px 6px 16px 0;
  user-select: none;
  touch-action: none;
  background: transparent;
  transition: opacity 0.2s ease;
}

/* Track Rail */
.scrobbler-rail {
  position: relative;
  width: 100%;
  height: 100%;
  cursor: pointer;
}

.track-line {
  position: absolute;
  top: 8px;
  bottom: 8px;
  right: 8px;
  width: 2px;
  background: var(--border-color);
  border-radius: 1px;
}

/* Google Photos Style Markers (Label + Dot) */
.rail-marker {
  position: absolute;
  right: 6px;
  transform: translateY(-50%);
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 6px;
  cursor: pointer;
  padding: 4px 0;
}

.marker-label {
  font-size: 10px;
  font-weight: 500;
  color: var(--text-muted);
  white-space: nowrap;
  user-select: none;
  font-variant-numeric: tabular-nums;
  letter-spacing: -0.01em;
  transition: all 0.15s ease;
}

.marker-label.is-hidden {
  opacity: 0;
  pointer-events: none;
  max-width: 0;
  overflow: hidden;
}

.rail-marker:hover .marker-label,
.timeline-scrobbler.is-active .rail-marker:hover .marker-label {
  opacity: 1;
  color: var(--accent);
  font-weight: 600;
}

.rail-marker:hover .marker-label.is-hidden {
  opacity: 1;
  pointer-events: auto;
  max-width: 60px;
  background: var(--bg-surface-elevated);
  padding: 1px 5px;
  border-radius: 3px;
  border: 1px solid var(--border-subtle);
  box-shadow: 0 1px 6px rgba(0, 0, 0, 0.2);
}

.year-transition-label {
  font-size: 11px;
  font-weight: 700;
  color: var(--text-primary);
  margin-right: 2px;
  letter-spacing: -0.02em;
}

.tick-dot {
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: var(--text-muted);
  flex-shrink: 0;
  transition: transform 0.15s ease, background 0.15s ease;
}

.rail-marker:hover .tick-dot {
  transform: scale(1.6);
  background: var(--accent);
}

/* Thumb Handle */
.scrobbler-thumb {
  position: absolute;
  right: 6px;
  transform: translateY(-50%);
  cursor: grab;
  pointer-events: auto;
  z-index: 4;
}

.timeline-scrobbler.is-dragging .scrobbler-thumb {
  cursor: grabbing;
}

.thumb-pill {
  width: 6px;
  height: 28px;
  border-radius: 3px;
  background: var(--accent);
  color: #ffffff;
  display: flex;
  align-items: center;
  justify-content: center;
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.25);
  transition: transform 0.12s ease;
}

.timeline-scrobbler.is-dragging .thumb-pill,
.timeline-scrobbler:hover .thumb-pill {
  transform: scaleX(1.5);
}

.timeline-scrobbler:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: -4px;
  border-radius: 6px;
}
</style>
