<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from "vue";
import type { Session } from "../../types/session";

export interface TimelineGroup {
	id: string;
	label: string;
	sessions: Session[];
	timestamp?: number;
}

export interface GroupMarker {
	id: string;
	label: string;
	shortLabel: string;
	percent: number;
	sessionCount: number;
}

const props = defineProps<{
	groups: TimelineGroup[];
}>();

const railContainerRef = ref<HTMLElement | null>(null);
const railRef = ref<HTMLElement | null>(null);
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

	const headerOffset = 70; // approximate sticky header height
	const ms = maxScroll.value;

	markers.value = props.groups.map((group, i) => {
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

		// Short label for rail tick
		let short = group.label;
		if (group.label === "📌 Pinned") short = "📌";
		else if (group.label === "Yesterday") short = "Yest";
		else if (group.label === "This Week") short = "Week";
		else if (group.label.length > 5 && group.label.includes(" ")) {
			// e.g. "October 2026" -> "Oct"
			const parts = group.label.split(" ");
			short = parts[0].slice(0, 3);
		}

		return {
			id: group.id,
			label: group.label,
			shortLabel: short,
			percent,
			sessionCount: group.sessions.length,
		};
	});
}

function measure() {
	if (typeof window === "undefined" || typeof document === "undefined") return;
	const scrollHeight = document.documentElement.scrollHeight;
	const clientHeight = window.innerHeight;
	const newMax = Math.max(0, scrollHeight - clientHeight);
	if (maxScroll.value !== newMax) {
		maxScroll.value = newMax;
	}
	updateGroupMarkers();
}

function onScroll() {
	if (isDragging.value) return;

	measure();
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

// Current active bubble info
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

	const totalTabs = matchedGroup.sessions.reduce(
		(sum, s) => sum + s.tabs.length,
		0,
	);
	const sessionText = `${matchedGroup.sessions.length} ${
		matchedGroup.sessions.length === 1 ? "session" : "sessions"
	} • ${totalTabs} tabs`;

	return {
		title: matchedGroup.label,
		subtitle: sessionText,
		progress,
	};
});

const bubbleTopPercent = computed(() => {
	// Clamp between 4% and 96% so the bubble never clips off header or footer
	return Math.min(96, Math.max(4, activeInfo.value.progress * 100));
});

// Pointer drag & hover handling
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

// Keyboard navigation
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

watch(
	() => props.groups,
	async () => {
		await nextTick();
		measure();
		setTimeout(measure, 50);
	},
	{ deep: true },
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
        v-if="isHovering || isDragging || isRecentScroll"
        class="scrobbler-bubble"
        :style="{ top: `${bubbleTopPercent}%` }"
      >
        <div class="bubble-content">
          <div class="bubble-title">
            <span class="bubble-badge">{{ activeInfo.title.startsWith('📌') ? '📌' : '📅' }}</span>
            <span class="bubble-text">{{ activeInfo.title.replace('📌 ', '') }}</span>
          </div>
          <div class="bubble-subtitle">{{ activeInfo.subtitle }}</div>
        </div>
        <div class="bubble-arrow" />
      </div>
    </transition>

    <!-- Track & Rail -->
    <div
      ref="railRef"
      class="scrobbler-rail"
      @pointerdown="handlePointerDown"
      @mousedown="handlePointerDown"
      @pointermove="handleRailPointerMove"
      @mouseenter="handleRailMouseEnter"
      @mouseleave="handleRailMouseLeave"
    >
      <!-- Central track line -->
      <div class="rail-track" />

      <!-- Milestone markers (Ticks & Labels) -->
      <div
        v-for="marker in markers"
        :key="marker.id"
        class="rail-marker"
        :style="{ top: `${marker.percent}%` }"
        :title="`${marker.label} (${marker.sessionCount} sessions)`"
        @pointerdown.stop="handleMarkerAction($event, marker.id)"
        @mousedown.stop="handleMarkerAction($event, marker.id)"
        @click.stop="handleMarkerAction($event, marker.id)"
      >
        <span class="marker-label">{{ marker.shortLabel }}</span>
        <span class="marker-tick" />
      </div>

      <!-- Hover preview dot -->
      <div
        v-if="isHovering && !isDragging && hoverProgress !== null"
        class="hover-indicator"
        :style="{ top: `${hoverProgress * 100}%` }"
      />

      <!-- Draggable Scrubber Thumb -->
      <div
        class="scrobbler-thumb"
        :style="{ top: `${scrollProgress * 100}%` }"
        @pointerdown.stop="handlePointerDown"
        @mousedown.stop="handlePointerDown"
      >
        <div class="thumb-grip">
          <span class="grip-line" />
          <span class="grip-line" />
        </div>
      </div>
    </div>
  </aside>
</template>

<style scoped>
.timeline-scrobbler {
  position: fixed;
  top: 76px;
  bottom: 24px;
  right: 14px;
  width: 54px;
  z-index: 80;
  display: flex;
  justify-content: flex-end;
  pointer-events: none;
  opacity: 0.35;
  transition: opacity 0.25s cubic-bezier(0.4, 0, 0.2, 1);
  outline: none;
}

.timeline-scrobbler.is-active {
  opacity: 1;
}

.timeline-scrobbler:focus-visible {
  opacity: 1;
}

.timeline-scrobbler:focus-visible .scrobbler-thumb {
  box-shadow: 0 0 0 2px #fff, 0 0 0 4px #0284c7;
}

/* Floating Date Bubble */
.scrobbler-bubble {
  position: absolute;
  right: 38px;
  transform: translateY(-50%);
  pointer-events: none;
  background: rgba(22, 25, 33, 0.95);
  border: 1px solid rgba(56, 189, 248, 0.4);
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
  border-radius: 10px;
  padding: 8px 14px;
  min-width: 130px;
  box-shadow:
    0 12px 28px -4px rgba(0, 0, 0, 0.6),
    0 0 0 1px rgba(255, 255, 255, 0.08) inset;
  transition: top 0.12s cubic-bezier(0.2, 0, 0, 1);
}

.bubble-fade-enter-active,
.bubble-fade-leave-active {
  transition: opacity 0.18s ease, transform 0.18s ease;
}

.bubble-fade-enter-from,
.bubble-fade-leave-to {
  opacity: 0;
  transform: translateY(-50%) translateX(6px);
}

.bubble-content {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.bubble-title {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 13px;
  font-weight: 700;
  color: #f1f5f9;
  letter-spacing: -0.2px;
}

.bubble-badge {
  font-size: 12px;
}

.bubble-text {
  white-space: nowrap;
}

.bubble-subtitle {
  font-size: 11px;
  color: #94a3b8;
  white-space: nowrap;
  font-weight: 500;
}

.bubble-arrow {
  position: absolute;
  right: -6px;
  top: 50%;
  transform: translateY(-50%);
  width: 0;
  height: 0;
  border-top: 6px solid transparent;
  border-bottom: 6px solid transparent;
  border-left: 6px solid rgba(56, 189, 248, 0.7);
}

/* Rail and Track */
.scrobbler-rail {
  position: relative;
  width: 32px;
  height: 100%;
  cursor: pointer;
  pointer-events: auto;
  touch-action: none;
  display: flex;
  justify-content: center;
}

.rail-track {
  position: absolute;
  top: 0;
  bottom: 0;
  width: 3px;
  background: rgba(255, 255, 255, 0.12);
  border-radius: 2px;
  transition: background 0.2s ease, width 0.2s ease;
}

.timeline-scrobbler.is-active .rail-track {
  background: rgba(255, 255, 255, 0.22);
}

.scrobbler-rail:hover .rail-track,
.timeline-scrobbler.is-dragging .rail-track {
  background: rgba(56, 189, 248, 0.5);
  width: 4px;
}

/* Markers */
.rail-marker {
  position: absolute;
  right: 14px;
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
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.5px;
  color: #64748b;
  opacity: 0;
  transform: translateX(4px);
  transition: opacity 0.2s ease, transform 0.2s ease, color 0.2s ease;
  white-space: nowrap;
  user-select: none;
}

.timeline-scrobbler.is-active .marker-label {
  opacity: 0.8;
  transform: translateX(0);
}

.rail-marker:hover .marker-label {
  opacity: 1;
  color: #38bdf8;
}

.marker-tick {
  width: 6px;
  height: 2px;
  background: rgba(255, 255, 255, 0.25);
  border-radius: 1px;
  transition: all 0.15s ease;
}

.timeline-scrobbler.is-active .marker-tick {
  background: rgba(255, 255, 255, 0.4);
}

.rail-marker:hover .marker-tick {
  width: 12px;
  background: #38bdf8;
}

/* Hover preview indicator */
.hover-indicator {
  position: absolute;
  left: 50%;
  transform: translate(-50%, -50%);
  width: 8px;
  height: 8px;
  background: #38bdf8;
  border-radius: 50%;
  box-shadow: 0 0 8px #38bdf8;
  pointer-events: none;
  transition: top 0.05s linear;
}

/* Scrubber Thumb */
.scrobbler-thumb {
  position: absolute;
  left: 50%;
  transform: translate(-50%, -50%);
  width: 18px;
  height: 30px;
  background: linear-gradient(180deg, #38bdf8 0%, #0284c7 100%);
  border-radius: 6px;
  cursor: grab;
  box-shadow:
    0 2px 8px rgba(2, 132, 199, 0.5),
    0 0 0 1px rgba(255, 255, 255, 0.2) inset;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: transform 0.15s ease, box-shadow 0.15s ease;
  z-index: 2;
}

.scrobbler-thumb:hover,
.timeline-scrobbler.is-dragging .scrobbler-thumb {
  transform: translate(-50%, -50%) scale(1.15);
  cursor: grabbing;
  box-shadow:
    0 4px 14px rgba(56, 189, 248, 0.6),
    0 0 0 1px rgba(255, 255, 255, 0.3) inset;
}

.thumb-grip {
  display: flex;
  flex-direction: column;
  gap: 3px;
  pointer-events: none;
}

.grip-line {
  width: 8px;
  height: 1.5px;
  background: rgba(15, 23, 42, 0.65);
  border-radius: 1px;
}
</style>
