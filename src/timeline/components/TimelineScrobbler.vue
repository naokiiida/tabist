<script setup lang="ts">
import { Calendar, Pin } from "@lucide/vue";
import {
	computed,
	nextTick,
	onMounted,
	onUnmounted,
	ref,
	useTemplateRef,
	watch,
} from "vue";
import type { TimelineGroup } from "../../utils/sessions";

export type { TimelineGroup };

export interface GroupMarker {
	id: string;
	label: string;
	shortLabel: string;
	percent: number;
	sessionCount: number;
	showLabel: boolean;
	yearTransition?: string;
}

const props = defineProps<{
	groups: TimelineGroup[];
}>();

const railContainerRef = useTemplateRef<HTMLElement>("railContainerRef");
const railRef = useTemplateRef<HTMLElement>("railRef");
const maxScroll = ref(0);
const scrollProgress = ref(0); // 0 to 1
const isDragging = ref(false);
const isHovering = ref(false);
const isRecentScroll = ref(false);
const hoverProgress = ref<number | null>(null);
const markers = ref<GroupMarker[]>([]);

let scrollTimer: ReturnType<typeof setTimeout> | null = null;
let resizeObserver: ResizeObserver | null = null;

const isScrollable = computed(() => {
	return maxScroll.value > 60 && props.groups.length > 0;
});

function updateGroupMarkers() {
	if (props.groups.length === 0) {
		markers.value = [];
		return;
	}

	const headerOffset = 70; // sticky header offset
	const ms = maxScroll.value;

	let trackingYear: number | null = null;

	const rawMarkers = props.groups.map((group, i) => {
		const el =
			typeof document !== "undefined"
				? document.getElementById(group.id)
				: null;
		let percent: number;

		if (el && ms > 0) {
			const targetY = Math.max(0, el.offsetTop - headerOffset);
			const rawPercent = (targetY / ms) * 100;
			percent = Math.min(98, Math.max(2, rawPercent));
		} else {
			const ratio = props.groups.length > 1 ? i / (props.groups.length - 1) : 0;
			percent = Math.min(98, Math.max(2, ratio * 100));
		}

		let short = group.label;
		let yearTransition: string | undefined;

		if (group.label === "📌 Pinned") {
			short = "Pin";
		} else if (group.label === "Last Night") {
			short = "Night";
		} else if (group.label === "Today") {
			short = "Today";
		} else if (group.label === "Yesterday") {
			short = "Yest";
		} else if (group.label === "This Week") {
			short = "Week";
		} else if (group.timestamp) {
			const d = new Date(group.timestamp);
			if (!Number.isNaN(d.getTime())) {
				// Only month name: e.g. "Oct", "Nov", "Dec" (no repeated '26)
				short = d.toLocaleDateString("en-US", { month: "short" });
				const gYear = d.getFullYear();
				if (trackingYear !== null && gYear !== trackingYear) {
					// Year boundary transition (e.g. crossing from 2026 into 2025 between Jan/Dec)
					yearTransition = String(gYear);
				}
				trackingYear = gYear;
			}
		} else if (group.label.length > 5 && group.label.includes(" ")) {
			const parts = group.label.split(" ");
			short = parts[0].slice(0, 3);
			const parsedYear = Number.parseInt(parts[1], 10);
			if (
				!Number.isNaN(parsedYear) &&
				trackingYear !== null &&
				parsedYear !== trackingYear
			) {
				yearTransition = String(parsedYear);
				trackingYear = parsedYear;
			}
		}

		return {
			id: group.id,
			label: group.label,
			shortLabel: short,
			percent,
			sessionCount: group.sessions.length,
			showLabel: true,
			yearTransition,
		};
	});

	// Anti-collision pass: ensure at least 4.2% vertical separation between visible labels
	const MIN_LABEL_DISTANCE_PERCENT = 4.2;
	let lastVisiblePercent = -100;

	for (const m of rawMarkers) {
		if (m.yearTransition) {
			// Year boundary gets its own spacing
			lastVisiblePercent = m.percent;
			m.showLabel = true;
		} else if (m.percent - lastVisiblePercent >= MIN_LABEL_DISTANCE_PERCENT) {
			m.showLabel = true;
			lastVisiblePercent = m.percent;
		} else {
			m.showLabel = false;
		}
	}

	markers.value = rawMarkers;
}

/** Re-reads the scroll range; true when it changed. */
function updateMaxScroll(): boolean {
	if (typeof window === "undefined" || typeof document === "undefined") {
		return false;
	}
	const scrollHeight = document.documentElement.scrollHeight;
	const clientHeight = window.innerHeight;
	const newMax = Math.max(0, scrollHeight - clientHeight);
	if (maxScroll.value === newMax) return false;
	maxScroll.value = newMax;
	return true;
}

function measure() {
	if (typeof window === "undefined" || typeof document === "undefined") return;
	updateMaxScroll();
	updateGroupMarkers();
}

function onScroll() {
	if (isDragging.value) return;
	// Marker positions only move when the content does, which the
	// ResizeObserver and the groups watcher already catch; re-measuring
	// every group on each scroll event would force layout per frame
	if (updateMaxScroll()) updateGroupMarkers();
	const ms = maxScroll.value;

	if (ms > 0) {
		const current = window.scrollY || document.documentElement.scrollTop;
		scrollProgress.value = Math.min(1, Math.max(0, current / ms));
	} else {
		scrollProgress.value = 0;
	}

	isRecentScroll.value = true;
	if (scrollTimer) clearTimeout(scrollTimer);
	scrollTimer = setTimeout(() => {
		isRecentScroll.value = false;
	}, 2000);
}

const activeInfo = computed(() => {
	const progress = isDragging.value
		? scrollProgress.value
		: hoverProgress.value !== null
			? hoverProgress.value
			: scrollProgress.value;

	if (props.groups.length === 0) {
		return { title: "Timeline", subtitle: "0 sessions", progress: 0 };
	}

	const targetPercent = progress * 100;
	let matchedGroup = props.groups[0];

	if (markers.value.length > 0) {
		let bestDist = Infinity;
		let bestMarker = markers.value[0];
		for (const m of markers.value) {
			const dist = Math.abs(m.percent - targetPercent);
			if (dist < bestDist) {
				bestDist = dist;
				bestMarker = m;
			}
		}
		const found = props.groups.find((g) => g.id === bestMarker.id);
		if (found) matchedGroup = found;
	}

	const sessionText = `${matchedGroup.sessions.length} ${
		matchedGroup.sessions.length === 1 ? "session" : "sessions"
	} • ${matchedGroup.tabCount} tabs`;

	return {
		title: matchedGroup.label,
		subtitle: sessionText,
		progress,
	};
});

const bubbleTopPercent = computed(() => {
	return Math.min(96, Math.max(4, activeInfo.value.progress * 100));
});

function calculateProgressFromClientY(clientY: number): number {
	if (!railRef.value) return 0;
	const rect = railRef.value.getBoundingClientRect();
	const relativeY = clientY - rect.top;
	return Math.min(1, Math.max(0, relativeY / rect.height));
}

function scrollToProgress(progress: number, smooth = false) {
	const ms = maxScroll.value;
	if (ms <= 0) return;

	const targetY = progress * ms;
	window.scrollTo({
		top: targetY,
		behavior: smooth ? "smooth" : "auto",
	});
}

function startDrag(clientY: number) {
	isDragging.value = true;
	document.body.style.userSelect = "none";
	const progress = calculateProgressFromClientY(clientY);
	scrollProgress.value = progress;
	scrollToProgress(progress, false);

	const onPointerMove = (e: MouseEvent | PointerEvent) => {
		const prog = calculateProgressFromClientY(e.clientY);
		scrollProgress.value = prog;
		scrollToProgress(prog, false);
	};

	const onPointerUp = () => {
		isDragging.value = false;
		document.body.style.userSelect = "";
		window.removeEventListener("pointermove", onPointerMove);
		window.removeEventListener("pointerup", onPointerUp);
		window.removeEventListener("mousemove", onPointerMove);
		window.removeEventListener("mouseup", onPointerUp);
	};

	window.addEventListener("pointermove", onPointerMove, { passive: true });
	window.addEventListener("pointerup", onPointerUp, { once: true });
	window.addEventListener("mousemove", onPointerMove, { passive: true });
	window.addEventListener("mouseup", onPointerUp, { once: true });
}

function handlePointerDown(e: MouseEvent | PointerEvent) {
	if (e.button !== 0 || !railRef.value) return;
	e.preventDefault();
	startDrag(e.clientY);
}

function handleRailPointerMove(e: PointerEvent) {
	if (!isDragging.value && isHovering.value) {
		hoverProgress.value = calculateProgressFromClientY(e.clientY);
	}
}

function handleRailMouseEnter() {
	isHovering.value = true;
}

function handleRailMouseLeave() {
	if (!isDragging.value) {
		isHovering.value = false;
		hoverProgress.value = null;
	}
}

function jumpToGroup(groupId: string) {
	isDragging.value = false;
	const el = document.getElementById(groupId);
	if (el) {
		const headerOffset = 70;
		const targetY = Math.max(0, el.offsetTop - headerOffset);
		window.scrollTo({ top: targetY, behavior: "auto" });
		measure();
		if (maxScroll.value > 0) {
			scrollProgress.value = Math.min(
				1,
				Math.max(0, targetY / maxScroll.value),
			);
		}
	}
}

function handleMarkerAction(e: MouseEvent | PointerEvent, groupId: string) {
	if (e.button !== 0) return;
	e.stopPropagation();
	e.preventDefault();
	jumpToGroup(groupId);
}

function handleKeyDown(e: KeyboardEvent) {
	if (e.key === "ArrowUp") {
		e.preventDefault();
		scrollToProgress(Math.max(0, scrollProgress.value - 0.05), true);
	} else if (e.key === "ArrowDown") {
		e.preventDefault();
		scrollToProgress(Math.min(1, scrollProgress.value + 0.05), true);
	} else if (e.key === "PageUp") {
		e.preventDefault();
		scrollToProgress(Math.max(0, scrollProgress.value - 0.2), true);
	} else if (e.key === "PageDown") {
		e.preventDefault();
		scrollToProgress(Math.min(1, scrollProgress.value + 0.2), true);
	} else if (e.key === "Home") {
		e.preventDefault();
		scrollToProgress(0, true);
	} else if (e.key === "End") {
		e.preventDefault();
		scrollToProgress(1, true);
	}
}

onMounted(async () => {
	window.addEventListener("scroll", onScroll, { passive: true });
	window.addEventListener("resize", measure);

	if (typeof ResizeObserver !== "undefined") {
		resizeObserver = new ResizeObserver(() => {
			measure();
		});
		resizeObserver.observe(document.body);
	}

	await nextTick();
	measure();
	setTimeout(measure, 100);
});

onUnmounted(() => {
	window.removeEventListener("scroll", onScroll);
	window.removeEventListener("resize", measure);
	if (resizeObserver) resizeObserver.disconnect();
	if (scrollTimer) clearTimeout(scrollTimer);
	document.body.style.userSelect = "";
});

// Groups are rebuilt (new array) whenever sessions or filters change, so a
// shallow watch suffices; a deep one would walk every tab of every session
watch(
	() => props.groups,
	async () => {
		await nextTick();
		measure();
		setTimeout(measure, 50);
	},
);
</script>

<template>
  <aside
    v-show="isScrollable"
    ref="railContainerRef"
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
    <transition name="bubble-fade">
      <div
        v-if="isHovering || isDragging"
        class="scrobbler-bubble"
        :style="{ top: `${bubbleTopPercent}%` }"
      >
        <div class="bubble-content">
          <div class="bubble-title">
            <Pin v-if="activeInfo.title.includes('Pinned')" :size="12" class="bubble-icon" />
            <Calendar v-else :size="12" class="bubble-icon" />
            <span class="bubble-text">{{ activeInfo.title.replace('📌 ', '') }}</span>
          </div>
          <div class="bubble-subtitle">{{ activeInfo.subtitle }}</div>
        </div>
        <div class="bubble-arrow" />
      </div>
    </transition>

    <!-- Scrobbler Track & Thumb -->
    <div
      ref="railRef"
      class="scrobbler-rail scrobbler-track"
      @pointerdown="handlePointerDown"
      @mousedown="handlePointerDown"
      @pointermove="handleRailPointerMove"
      @mouseenter="handleRailMouseEnter"
      @mouseleave="handleRailMouseLeave"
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
        @pointerdown.stop="handlePointerDown"
        @mousedown.stop="handlePointerDown"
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

/* Floating Date / Section Tooltip (Google Photos Bubble) */
.scrobbler-bubble {
  position: absolute;
  right: 52px;
  transform: translateY(-50%);
  background: var(--bg-surface-elevated);
  border: 1px solid var(--border-color);
  color: var(--text-primary);
  border-radius: 6px;
  padding: 6px 10px;
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.25);
  white-space: nowrap;
  pointer-events: none;
  z-index: 100;
}

.bubble-content {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.bubble-title {
  display: flex;
  align-items: center;
  gap: 5px;
  font-size: 12px;
  font-weight: 600;
  color: var(--text-primary);
}

.bubble-icon {
  color: var(--accent);
}

.bubble-subtitle {
  font-size: 10px;
  color: var(--text-muted);
}

.bubble-arrow {
  position: absolute;
  top: 50%;
  right: -5px;
  transform: translateY(-50%);
  width: 0;
  height: 0;
  border-top: 5px solid transparent;
  border-bottom: 5px solid transparent;
  border-left: 5px solid var(--border-color);
}

.bubble-fade-enter-active,
.bubble-fade-leave-active {
  transition: opacity 0.15s ease, transform 0.15s ease;
}

.bubble-fade-enter-from,
.bubble-fade-leave-to {
  opacity: 0;
  transform: translate(6px, -50%);
}

.timeline-scrobbler:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: -4px;
  border-radius: 6px;
}
</style>
