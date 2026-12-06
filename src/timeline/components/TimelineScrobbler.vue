<script setup lang="ts">
/**
 * The right-rail timeline scrobbler (Google Photos style): a tick per day of
 * the feed, the labels that fit, a thumb that follows the page scroll in CSS
 * and a bubble naming the day under the pointer. Coordinates the document
 * scroll, the day anchors and the scrub gesture.
 */
import {
	computed,
	inject,
	onMounted,
	onScopeDispose,
	shallowRef,
	useTemplateRef,
} from "vue";
import {
	floorIndex,
	LABEL_GAP_PX,
	placeLabels,
	railPositions,
} from "../../utils/scrubIndex";
import type { TimelineGroup } from "../../utils/sessions";
import { anchorSummary, monthStep } from "../../utils/timelineIndex";
import { useAnchorOffsets } from "../composables/useAnchorOffsets";
import { useDocumentScroll } from "../composables/useDocumentScroll";
import { useScrubGesture } from "../composables/useScrubGesture";
import { FEED_MOUNT } from "../context/feedMount";
import ScrobblerBubble from "./scrobbler/ScrobblerBubble.vue";
import ScrobblerMarks, { type RailLabel } from "./scrobbler/ScrobblerMarks.vue";

const props = defineProps<{
	/** The groups the feed shows (filters applied), in feed order */
	groups: TimelineGroup[];
}>();

// Optional: without it, days not mounted yet are scrolled to as estimated
const feed = inject(FEED_MOUNT, null);
const railRef = useTemplateRef<HTMLElement>("railRef");

/** A press this close to a label (px) goes to the label's day exactly */
const SNAP_PX = LABEL_GAP_PX / 2;

// The three capabilities refer to each other only through these callbacks,
// which run after setup (on scrollend and during a drag)
const scroll = useDocumentScroll({
	isPaused: () => gesture.isDragging.value,
});
const anchors = useAnchorOffsets({
	groups: () => props.groups,
	range: scroll,
	mountLimit: feed ? () => feed.limit.value : undefined,
	isMounting: feed ? () => !feed.allMounted.value : undefined,
});

/**
 * While the feed mounts, growth re-measures only every few frames: a press,
 * a key or a drag frame reads what it needs fresh (the whole measure, or
 * just the range for a drag frame).
 */
function freshen(rangeOnly: boolean) {
	if (!feed || feed.allMounted.value) return;
	if (rangeOnly) scroll.updateRange();
	else anchors.measure();
}

const gesture = useScrubGesture(railRef, {
	onScrub(value, start) {
		freshen(!start);
		const label = start ? labelNear(value * railHeight.value) : undefined;
		if (label) {
			dragIndex.value = label.index;
			void scrollToAnchor(label.index);
			return;
		}
		// A move supersedes a jump still waiting for its day to mount
		jumpToken++;
		cursor.value = null;
		dragIndex.value = floorIndex(tops.value, value * maxScroll.value);
		scroll.setProgress(value);
		scroll.scrollToProgress(value, false);
	},
});

const { maxScroll, progress } = scroll;
const { index, tops } = anchors;
const { isDragging, isHovering, hoverProgress } = gesture;

// The rail's height in px: labels are placed and spaced in pixels
const railHeight = shallowRef(0);
let railObserver: ResizeObserver | null = null;
onMounted(() => {
	const el = railRef.value;
	if (!el || typeof ResizeObserver === "undefined") return;
	railObserver = new ResizeObserver(([entry]) => {
		railHeight.value = entry.contentRect.height;
	});
	railObserver.observe(el);
});
onScopeDispose(() => railObserver?.disconnect());

const isScrollable = computed(
	() => maxScroll.value > 60 && props.groups.length > 0,
);

const railYs = computed(() =>
	railPositions(tops.value, maxScroll.value, railHeight.value),
);

const labels = computed<RailLabel[]>(() => {
	const list = index.value.anchors;
	const ys = railYs.value;
	if (ys.length !== list.length || railHeight.value <= 0) return [];
	const priorities = list.map((a) => a.priority);
	return placeLabels(ys, priorities).map((i) => {
		const a = list[i];
		return {
			index: i,
			key: a.key,
			id: `${a.groupId}|${a.key}`,
			text: a.label,
			priority: a.priority,
			y: ys[i],
		};
	});
});

/** The label within `SNAP_PX` of rail y `y`, if any (labels are 14 px apart) */
function labelNear(y: number): RailLabel | undefined {
	return labels.value.find((l) => Math.abs(l.y - y) <= SNAP_PX);
}

// The anchor the keyboard or a jump last moved to: the page cannot scroll
// the last screen's days to the top, so their position alone would not tell
// them apart
const cursor = shallowRef<{ index: number; scrollY: number } | null>(null);

/** The anchor at the settled scroll position */
const settledIndex = computed(() => {
	const y = progress.value * maxScroll.value;
	const c = cursor.value;
	if (c && Math.abs(c.scrollY - y) < 1) return c.index;
	return floorIndex(tops.value, y);
});

/** The anchor a drag is on */
const dragIndex = shallowRef(-1);

// What the bubble names: the drag, else the hovering pointer (a label it is
// on, else the day at its position)
const pointed = computed(() => {
	const h = railHeight.value;
	if (isDragging.value) {
		return { index: dragIndex.value, y: progress.value * h };
	}
	if (hoverProgress.value !== null) {
		const y = hoverProgress.value * h;
		const label = labelNear(y);
		if (label) return { index: label.index, y: label.y };
		return {
			index: floorIndex(tops.value, hoverProgress.value * maxScroll.value),
			y,
		};
	}
	return { index: settledIndex.value, y: progress.value * h };
});

const bubble = computed(() => {
	const a = index.value.anchors[pointed.value.index];
	const h = railHeight.value;
	return {
		title: a?.title ?? "Timeline",
		subtitle: a ? anchorSummary(a) : "0 sessions",
		pinned: a?.kind === "pinned",
		y: Math.min(Math.max(0, h - 20), Math.max(20, pointed.value.y)),
	};
});

// For assistive tech: the day at the settled scroll position
const valueText = computed(() => {
	const a = index.value.anchors[settledIndex.value];
	return a ? `${a.title} · ${anchorSummary(a)}` : "Timeline";
});

// A jump in flight; a newer jump, key or drag move supersedes it
let jumpToken = 0;

/** Scrolls to anchor `i`, mounting its day first when it is not yet. */
async function scrollToAnchor(i: number) {
	const token = ++jumpToken;
	const a = index.value.anchors[i];
	if (!a) return;
	if (feed && !feed.allMounted.value) {
		await feed.ensureMounted(a.sessionId);
		if (token !== jumpToken) return;
	}
	anchors.measure();
	const top = tops.value[i];
	if (top === undefined) return;
	scroll.scrollToTop(top);
	cursor.value = { index: i, scrollY: window.scrollY };
	scroll.syncProgress();
}

/** A label's dot was pressed: end any drag and go to its day. */
function jumpTo(i: number) {
	gesture.stop();
	void scrollToAnchor(i);
}

const SLIDER_KEYS = new Set([
	"ArrowUp",
	"ArrowDown",
	"PageUp",
	"PageDown",
	"Home",
	"End",
]);

function handleKeyDown(e: KeyboardEvent) {
	if (!SLIDER_KEYS.has(e.key)) return;
	freshen(false);
	const list = index.value.anchors;
	const last = list.length - 1;
	if (last < 0) return;
	const y = window.scrollY;
	const c = cursor.value;
	const at = c && Math.abs(c.scrollY - y) < 1 ? c.index : null;
	const i = at ?? Math.max(0, floorIndex(tops.value, y));
	// Scrolled into a day by other means: Up first returns to its top
	const within = at === null && y > (tops.value[i] ?? 0) + 1;
	const opensMonth = i === 0 || list[i].month !== list[i - 1].month;
	let target: number;
	switch (e.key) {
		case "ArrowUp":
			target = within ? i : Math.max(0, i - 1);
			break;
		case "ArrowDown":
			target = Math.min(last, i + 1);
			break;
		case "PageUp":
			target = within && opensMonth ? i : monthStep(list, i, -1);
			break;
		case "PageDown":
			target = monthStep(list, i, 1);
			break;
		case "Home":
			target = 0;
			break;
		case "End":
			target = last;
			break;
		default:
			return;
	}
	e.preventDefault();
	gesture.stop();
	if (e.key === "Home" || e.key === "End") {
		// The ends of the page, past the first and last day's top
		jumpToken++;
		scroll.scrollToTop(e.key === "Home" ? 0 : maxScroll.value);
		cursor.value = { index: target, scrollY: window.scrollY };
		scroll.syncProgress();
		return;
	}
	void scrollToAnchor(target);
}
</script>

<template>
  <aside
    v-show="isScrollable"
    class="timeline-scrobbler"
    :class="{
      'is-active': isHovering || isDragging,
      'is-dragging': isDragging
    }"
    role="slider"
    tabindex="0"
    aria-label="Timeline Scrobbler"
    aria-orientation="vertical"
    :aria-valuenow="Math.round(progress * 100)"
    aria-valuemin="0"
    aria-valuemax="100"
    :aria-valuetext="valueText"
    @keydown="handleKeyDown"
  >
    <!-- Floating Date Tooltip (Google Photos Scrobble Bubble) -->
    <ScrobblerBubble
      :visible="isHovering || isDragging"
      :title="bubble.title"
      :subtitle="bubble.subtitle"
      :pinned="bubble.pinned"
      :y="bubble.y"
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

      <ScrobblerMarks
        :ys="railYs"
        :labels="labels"
        :height="railHeight"
        @jump="jumpTo"
      />

      <!-- The thumb rides the page scroll in CSS (scroll-driven animation);
           --progress places it when that animation is not running -->
      <div class="thumb-travel" :style="{ '--progress': progress }">
        <div
          class="scrobbler-thumb"
          @pointerdown.stop="gesture.onPointerDown"
          @mousedown.stop="gesture.onPointerDown"
        >
          <div class="thumb-pill" />
        </div>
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

/* A box as tall as the rail, moved down by its own height over the scroll
   range: the thumb at its top edge travels the rail without any script */
.thumb-travel {
  position: absolute;
  inset: 0;
  pointer-events: none;
  transform: translateY(calc(var(--progress, 0) * 100%));
  animation: scrobbler-thumb-travel linear both;
  animation-timeline: scroll(root block);
  z-index: 4;
}

@keyframes scrobbler-thumb-travel {
  from {
    transform: translateY(0);
  }
  to {
    transform: translateY(100%);
  }
}

/* Thumb Handle */
.scrobbler-thumb {
  position: absolute;
  top: 0;
  right: 6px;
  transform: translateY(-50%);
  cursor: grab;
  pointer-events: auto;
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
