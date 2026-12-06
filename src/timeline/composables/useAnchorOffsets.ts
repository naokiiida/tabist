import {
	nextTick,
	onMounted,
	onScopeDispose,
	type ShallowRef,
	shallowRef,
	watch,
} from "vue";
import {
	anchorScrollTop,
	type GroupMarker,
	layoutMarkers,
} from "../../utils/scrubIndex";
import type { TimelineGroup } from "../../utils/sessions";

/** The scroll range the anchors are placed against */
export interface AnchorRange {
	maxScroll: Readonly<ShallowRef<number>>;
	updateRange(): boolean;
}

export interface AnchorOffsets {
	/** One rail marker per group, positioned at its heading */
	markers: Readonly<ShallowRef<readonly GroupMarker[]>>;
	/** Re-places the markers against the current range. */
	update(): void;
	/** Re-reads the scroll range, then re-places the markers. */
	measure(): void;
	/** The scroll position that shows group `id`; null if it is not rendered. */
	scrollTopFor(id: string): number | null;
}

function headingOffset(id: string): number | null {
	if (typeof document === "undefined") return null;
	return document.getElementById(id)?.offsetTop ?? null;
}

/**
 * Tracks where each timeline group's heading (`.timeline-group[id]`) sits in
 * the page, as rail markers. Re-measures when the groups change, the window
 * resizes or the page content resizes; observers and pending re-measures go
 * with the caller's scope.
 */
export function useAnchorOffsets(
	groups: () => readonly TimelineGroup[],
	range: AnchorRange,
): AnchorOffsets {
	const markers = shallowRef<readonly GroupMarker[]>([]);
	let resizeObserver: ResizeObserver | null = null;
	// Deferred re-measures (after layout settles) and whether the scope is gone
	const timers = new Set<ReturnType<typeof setTimeout>>();
	let disposed = false;

	function update() {
		const list = groups();
		if (list.length === 0) {
			markers.value = [];
			return;
		}
		const offsets = list.map((g) => headingOffset(g.id));
		markers.value = layoutMarkers(list, offsets, range.maxScroll.value);
	}

	function measure() {
		if (disposed) return;
		if (typeof window === "undefined" || typeof document === "undefined")
			return;
		range.updateRange();
		update();
	}

	function measureLater(ms: number) {
		if (disposed) return;
		const timer = setTimeout(() => {
			timers.delete(timer);
			measure();
		}, ms);
		timers.add(timer);
	}

	function scrollTopFor(id: string): number | null {
		const offsetTop = headingOffset(id);
		return offsetTop === null ? null : anchorScrollTop(offsetTop);
	}

	onMounted(async () => {
		window.addEventListener("resize", measure);
		if (typeof ResizeObserver !== "undefined") {
			resizeObserver = new ResizeObserver(() => {
				measure();
			});
			resizeObserver.observe(document.body);
		}
		await nextTick();
		measure();
		measureLater(100);
	});

	// Groups are rebuilt (new array) whenever sessions or filters change, so a
	// shallow watch suffices; a deep one would walk every tab of every session
	watch(groups, async () => {
		await nextTick();
		measure();
		measureLater(50);
	});

	onScopeDispose(() => {
		disposed = true;
		for (const timer of timers) clearTimeout(timer);
		timers.clear();
		if (typeof window !== "undefined") {
			window.removeEventListener("resize", measure);
		}
		resizeObserver?.disconnect();
		resizeObserver = null;
	});

	return { markers, update, measure, scrollTopFor };
}
