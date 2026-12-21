<script setup lang="ts">
/**
 * The right-hand timeline scrubber (Google Photos style), the same in every
 * saved-session view. Hidden at rest: hovering the 24 px zone at the right
 * edge, focus, a drag or a fast scroll shows the 56 px panel, which fades out
 * 1.5 s after the last scroll. The rail comes from `railModel` (month
 * sections sized by estimates, so marks stay put while the feed mounts); a
 * press or drag maps the pointer to the page exactly, section by section; a
 * position line rides the scroll on the compositor; a bubble names the day.
 * Coordinates the document scroll, the day anchors, the gesture and the
 * reveal.
 */
import {
	computed,
	inject,
	onMounted,
	onScopeDispose,
	shallowRef,
	useTemplateRef,
	watch,
	watchEffect,
} from "vue";
import { t } from "../../i18n";
import {
	buildRail,
	markerKeyframes,
	railToScroll,
	railValueText,
	scrollToRail,
	sectionAt,
	sectionScrollTops,
	TRACK_INSET_PX,
} from "../../utils/railModel";
import { floorIndex } from "../../utils/scrubIndex";
import type { TimelineGroup } from "../../utils/sessions";
import { anchorSummary, monthStep } from "../../utils/timelineIndex";
import { useAnchorOffsets } from "../composables/useAnchorOffsets";
import { useDocumentScroll } from "../composables/useDocumentScroll";
import { useScrollReveal } from "../composables/useScrollReveal";
import { useScrubGesture } from "../composables/useScrubGesture";
import { FEED_MOUNT } from "../context/feedMount";
import ScrobblerBubble from "./scrobbler/ScrobblerBubble.vue";
import ScrobblerMarks from "./scrobbler/ScrobblerMarks.vue";

const props = defineProps<{
	/** The groups the feed shows (filters applied), in feed order */
	groups: TimelineGroup[];
}>();

const TIMELINE = t("shared_railTimeline");

// Optional: without it, days not mounted yet are scrolled to as estimated
const feed = inject(FEED_MOUNT, null);
const rootRef = useTemplateRef<HTMLElement>("rootRef");
const trackRef = useTemplateRef<HTMLElement>("trackRef");
const markerRef = useTemplateRef<HTMLElement>("markerRef");

// The capabilities refer to each other only through these callbacks, which
// run after setup (on scroll, on scrollend and during a drag)
const scroll = useDocumentScroll({
	isPaused: () => gesture.isDragging.value,
});
const anchors = useAnchorOffsets({
	groups: () => props.groups,
	range: scroll,
	mountLimit: feed ? () => feed.limit.value : undefined,
	isMounting: feed ? () => !feed.allMounted.value : undefined,
});
const { isScrolling, reveal } = useScrollReveal({
	isShown: () =>
		gesture.isHovering.value ||
		gesture.isDragging.value ||
		rootRef.value?.matches(":focus-visible") === true,
	onShownScroll: (y) => {
		liveScrollY.value = y;
	},
});

// The scroll position while the panel is shown and the page moves; null
// at rest, where the settled `progress` names the day. The resting bubble
// rides the scroll on the compositor, and this keeps its day in step
const liveScrollY = shallowRef<number | null>(null);
watch(isScrolling, (shown) => {
	if (!shown) liveScrollY.value = null;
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

const gesture = useScrubGesture(trackRef, {
	onScrub(value, start) {
		// A press re-reads the range (one layout read): the page may have
		// grown since the last measure, which can wait for the next frame
		if (start && scroll.updateRange() && feed?.allMounted.value !== false) {
			anchors.measure();
		}
		freshen(!start);
		const y = value * trackHeight.value;
		dragY.value = y;
		if (start && feed && !feed.allMounted.value) {
			void jumpToRail(y);
			return;
		}
		// A move supersedes a jump still waiting for its day to mount
		jumpToken++;
		cursor.value = null;
		scrollToRailY(y);
	},
});

const { maxScroll, progress } = scroll;
const { index, tops } = anchors;
const { isDragging, hoverProgress } = gesture;

// The track's height in px: the rail is laid out in pixels
const trackHeight = shallowRef(0);
let trackObserver: ResizeObserver | null = null;
onMounted(() => {
	const el = trackRef.value;
	if (!el || typeof ResizeObserver === "undefined") return;
	trackObserver = new ResizeObserver(([entry]) => {
		trackHeight.value = entry.contentRect.height;
	});
	trackObserver.observe(el);
});
onScopeDispose(() => trackObserver?.disconnect());

/** Worth a scrubber: content taller than one and a half viewports */
const isScrollable = computed(
	() => props.groups.length > 0 && maxScroll.value * 2 > window.innerHeight,
);

/** The anchors' scroll positions are measured for the current groups */
const measured = computed(
	() =>
		tops.value.length > 0 && tops.value.length === index.value.anchors.length,
);

// What sits above the first day (the live window on Activity), in page px
const leadIn = computed(() => Math.round(tops.value[0] ?? 0));

const rail = computed(() =>
	buildRail({
		anchors: index.value.anchors,
		estHeight: index.value.estHeight,
		leadIn: leadIn.value,
		trackHeight: trackHeight.value,
	}),
);

/** Where each section starts in the scroll range, then the range's end */
const bounds = computed(() =>
	sectionScrollTops(rail.value.sections, tops.value, maxScroll.value),
);

const marks = computed(() =>
	measured.value && trackHeight.value > 0
		? { labels: rail.value.labels, dots: rail.value.dots }
		: { labels: [], dots: [] },
);

// The anchor the keyboard or a jump last moved to: the page cannot scroll
// the last screen's days to the top, so their position alone would not tell
// them apart
const cursor = shallowRef<{ index: number; scrollY: number } | null>(null);

/** The anchor at the settled (or, while shown, the live) scroll position */
const settledIndex = computed(() => {
	const y = liveScrollY.value ?? progress.value * maxScroll.value;
	const c = cursor.value;
	if (c && Math.abs(c.scrollY - y) < 1) return c.index;
	return floorIndex(tops.value, y);
});

/** Track y of the settled scroll position (the marker without a timeline) */
const settledY = computed(() =>
	scrollToRail(progress.value * maxScroll.value, rail.value, bounds.value),
);

/** Track y of a drag */
const dragY = shallowRef(0);

/** Track y the pointer names (a drag, else a hover); null when away */
const pointerY = computed<number | null>(() => {
	if (isDragging.value) return dragY.value;
	const p = hoverProgress.value;
	return p === null ? null : p * trackHeight.value;
});

/**
 * The anchor a press at track y `y` lands on: the day at the top of the page
 * it scrolls to. On the last screen, where every press goes to the bottom of
 * the page, the day the rail point stands for (which is then on screen).
 */
function anchorAtRail(y: number): number {
	const estimated = floorIndex(rail.value.anchorYs, y);
	if (!measured.value) return estimated;
	const top = railToScroll(y, rail.value, bounds.value);
	const landed = floorIndex(tops.value, top + 0.5);
	return top >= maxScroll.value - 0.5 ? Math.max(landed, estimated) : landed;
}

// What the bubble names: the day the pointed rail point lands on, else
// the settled day (the bubble then rides the position line)
const bubble = computed(() => {
	const y = pointerY.value;
	const i = y === null ? settledIndex.value : anchorAtRail(y);
	const a = index.value.anchors[i];
	return {
		title: a?.title ?? TIMELINE,
		subtitle: isDragging.value && a ? anchorSummary(a) : "",
	};
});

// The pointer bubble's bottom edge sits on the pointer, but it stays inside
// the panel: near the top it stops where its top meets the panel's
const pointerBubbleY = computed(() => {
	const y = pointerY.value;
	if (y === null) return null;
	const rise = isDragging.value ? BUBBLE_TWO_LINE_RISE_PX : BUBBLE_RISE_PX;
	return Math.max(rise - TRACK_INSET_PX, y);
});

// For assistive tech: the rail fraction and the day at the settled position
const valueNow = computed(() => {
	const h = trackHeight.value;
	return h > 0 ? Math.round((1000 * settledY.value) / h) / 1000 : 0;
});
// The month and its sessions first, then the day ("March 2026, 14
// sessions. Tue, Mar 10: 2 sessions, 41 tabs")
const valueText = computed(() =>
	railValueText(index.value.anchors, settledIndex.value),
);

/** Scrolls at once to the page position track y `y` stands for. */
function scrollToRailY(y: number) {
	const top = railToScroll(y, rail.value, bounds.value);
	scroll.scrollToTop(top);
	const ms = maxScroll.value;
	scroll.setProgress(ms > 0 ? top / ms : 0);
}

// How far the bubble rises above its carrier (ScrobblerBubble: 26 px or,
// with the counts, 42 px tall, its bottom edge 2 px under the carrier)
const BUBBLE_RISE_PX = 24;
const BUBBLE_TWO_LINE_RISE_PX = 40;

// A jump in flight; a newer jump, key or drag move supersedes it
let jumpToken = 0;

/**
 * A press while the feed is still mounting: mounts through the start of the
 * next section, so both ends of the pressed one are measured, then scrolls.
 */
async function jumpToRail(y: number) {
	const token = ++jumpToken;
	cursor.value = null;
	const { sections } = rail.value;
	const list = index.value.anchors;
	const next = sections[sectionAt(sections, y) + 1];
	const end = list[next ? next.firstAnchor : list.length - 1];
	if (feed && end) {
		await feed.ensureMounted(end.sessionId);
		if (token !== jumpToken) return;
		anchors.measure();
	}
	scrollToRailY(y);
}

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

// The scrubber is the page's scrollbar while it is there: the native one
// is hidden (App.vue) only then, so a short feed keeps its scroll indicator
watchEffect(() => {
	document.documentElement.classList.toggle("has-scrubber", isScrollable.value);
});
onScopeDispose(() => {
	document.documentElement.classList.remove("has-scrubber");
});

// A released drag lingers like a scroll; a release away from the rail
// also ends the hover the drag kept
watch(isDragging, (dragging) => {
	if (dragging) return;
	reveal();
	if (!rootRef.value?.matches(":hover")) gesture.onMouseLeave();
});

// The position line follows the page scroll on the compositor: one
// animation on a scroll timeline, keyframed at each section's start, so the
// piecewise mapping needs no script per frame. Without scroll timelines it
// sits at the settled position (its inline transform)
type ScrollTimelineCtor = new (options: {
	source: Element;
	axis?: "block" | "inline";
}) => AnimationTimeline;
const ScrollTimelineImpl = (
	globalThis as { ScrollTimeline?: ScrollTimelineCtor }
).ScrollTimeline;
let markerAnimation: Animation | null = null;

function syncMarker() {
	const el = markerRef.value;
	if (!el || !ScrollTimelineImpl) return;
	const frames = measured.value
		? markerKeyframes(rail.value, bounds.value)
		: [];
	if (frames.length === 0) {
		markerAnimation?.cancel();
		markerAnimation = null;
		return;
	}
	const keyframes = frames.map((f) => ({
		offset: f.offset,
		transform: `translate3d(0, ${f.y}px, 0)`,
	}));
	const effect = markerAnimation?.effect;
	if (effect instanceof KeyframeEffect) {
		effect.setKeyframes(keyframes);
		return;
	}
	markerAnimation = el.animate(keyframes, {
		timeline: new ScrollTimelineImpl({
			source: document.documentElement,
			axis: "block",
		}),
		fill: "both",
	});
}
onMounted(syncMarker);
watch([rail, bounds, measured], syncMarker, { flush: "post" });
onScopeDispose(() => markerAnimation?.cancel());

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
  <!-- The 24 px zone at the right edge is the slider and the hover target;
       the 56 px panel inside it shows on hover, focus, a drag or a fast
       scroll, and its own hover then keeps it shown -->
  <aside
    v-show="isScrollable"
    ref="rootRef"
    class="timeline-scrobbler"
    :class="{
      'is-scrolling': isScrolling,
      'is-dragging': isDragging,
      'is-pointing': pointerY !== null
    }"
    role="slider"
    tabindex="0"
    :aria-label="TIMELINE"
    aria-orientation="vertical"
    :aria-valuenow="valueNow"
    aria-valuemin="0"
    aria-valuemax="1"
    :aria-valuetext="valueText"
    @keydown="handleKeyDown"
    @pointerdown="gesture.onPointerDown"
    @mousedown="gesture.onPointerDown"
    @pointermove="gesture.onPointerMove"
    @pointerenter="gesture.onMouseEnter"
    @pointerleave="gesture.onMouseLeave"
  >
    <div class="scrobbler-panel">
      <div ref="trackRef" class="scrobbler-track">
        <div class="track-line" />

        <ScrobblerMarks
          :labels="marks.labels"
          :dots="marks.dots"
          :height="trackHeight"
        />

        <!-- Rides the scroll position: the 1 px line, and the bubble at rest -->
        <div
          ref="markerRef"
          class="marker-carrier"
          :style="{ transform: `translate3d(0, ${settledY}px, 0)` }"
        >
          <div class="position-line" />
          <ScrobblerBubble v-if="pointerY === null" :title="bubble.title" />
        </div>

        <!-- Follows the pointer while hovering or dragging -->
        <div
          v-if="pointerBubbleY !== null"
          class="pointer-carrier"
          :style="{ transform: `translate3d(0, ${pointerBubbleY}px, 0)` }"
        >
          <ScrobblerBubble :title="bubble.title" :subtitle="bubble.subtitle" />
        </div>
      </div>
    </div>
  </aside>
</template>

<style scoped>
/* The hover zone: transparent, always there, flush with the right edge */
.timeline-scrobbler {
  position: fixed;
  top: var(--header-height);
  right: 0;
  bottom: 0;
  width: 24px;
  z-index: 50;
  user-select: none;
  touch-action: none;
  outline: none;
}

/* Hidden means not hoverable or pressable either; the same 150 ms linear
   fade both ways */
.scrobbler-panel {
  position: absolute;
  top: 0;
  right: 0;
  bottom: 0;
  width: 56px;
  visibility: hidden;
  opacity: 0;
  transition:
    opacity 0.15s linear,
    visibility 0.15s linear;
  contain: layout style;
  cursor: row-resize;
}

/* Keyboard focus shows it; a press does not leave it shown */
.timeline-scrobbler:is(:hover, :focus-visible, .is-scrolling, .is-dragging)
  .scrobbler-panel {
  visibility: visible;
  opacity: 1;
  will-change: opacity;
}

/* Softer than the accent lines: the pills stay readable inside it */
.timeline-scrobbler:focus-visible .scrobbler-panel {
  outline: 2px solid color-mix(in srgb, var(--accent) 60%, transparent);
  outline-offset: -2px;
  border-radius: var(--radius-md);
}

/* Inset top and bottom: room for the bubble at either end */
.scrobbler-track {
  position: absolute;
  top: 24px;
  right: 0;
  bottom: 24px;
  left: 0;
}

.track-line {
  position: absolute;
  top: 0;
  right: 9px;
  bottom: 0;
  width: 2px;
  border-radius: var(--radius-xs);
  background: var(--border-subtle);
}

.marker-carrier,
.pointer-carrier {
  position: absolute;
  top: 0;
  right: 0;
  left: 0;
  height: 0;
  pointer-events: none;
}

.position-line {
  position: absolute;
  top: 0;
  right: 0;
  width: 40px;
  height: 1px;
  background: var(--accent);
}

@media (prefers-reduced-motion: reduce) {
  .timeline-scrobbler,
  .timeline-scrobbler * {
    transition-duration: 0s !important;
  }
}
</style>
