import {
	type ComputedRef,
	computed,
	onMounted,
	onScopeDispose,
	type ShallowRef,
	shallowRef,
	watch,
} from "vue";
import type { TimelineGroup } from "../../utils/sessions";
import {
	type AnchorProbe,
	buildAnchors,
	resolveTops,
	type TimelineAnchors,
} from "../../utils/timelineIndex";

/** The scroll range the anchors are placed against */
export interface AnchorRange {
	updateRange(): boolean;
}

export interface AnchorOffsetsOptions {
	/** The groups the feed shows, in feed order (its visible cards) */
	groups: () => readonly TimelineGroup[];
	range: AnchorRange;
	/** Mount units the feed has rendered (`FEED_MOUNT.limit`): a change re-measures */
	mountLimit?: () => number;
}

export interface AnchorOffsets {
	/** One anchor per day (plus Pinned), with labels and layout estimates */
	index: ComputedRef<TimelineAnchors>;
	/** The scroll position that shows each anchor, ascending (px) */
	tops: Readonly<ShallowRef<Float64Array>>;
	/** Re-reads the scroll range and the anchors' offsets now. */
	measure(): void;
}

const EMPTY = new Float64Array(0);

function sameTops(a: Float64Array, b: Float64Array): boolean {
	if (a.length !== b.length) return false;
	for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
	return true;
}

/**
 * Where each day of the feed sits in the page. Cards in the DOM are
 * measured in one read per frame (`.card-slot[data-day]`, feed order);
 * days not mounted yet are estimated from the last mounted card. Re-measured
 * when the groups change, more of the feed mounts, the window or the page
 * resizes: never on scroll. Observers and the pending frame go with the
 * caller's scope.
 */
export function useAnchorOffsets(options: AnchorOffsetsOptions): AnchorOffsets {
	const { groups, range, mountLimit } = options;
	// Groups are rebuilt (new array) whenever sessions or filters change
	const index = computed(() => buildAnchors(groups()));
	const tops = shallowRef<Float64Array>(EMPTY);
	let frame: number | undefined;
	let resizeObserver: ResizeObserver | null = null;
	let disposed = false;

	function probe(current: TimelineAnchors): AnchorProbe {
		const slots = document.querySelectorAll<HTMLElement>(
			".card-slot[data-day]:not(.is-filtered-out)",
		);
		let mounted = Math.min(slots.length, current.estCardTops.length);
		// A DOM the groups have moved past (its render is pending): trust only
		// the part that still matches
		for (const a of current.anchors) {
			if (a.sessionIndex >= mounted) break;
			if (slots[a.sessionIndex].dataset.day !== a.key) {
				mounted = a.sessionIndex;
				break;
			}
		}
		const scrollY = window.scrollY;
		const top = (el: Element) => el.getBoundingClientRect().top + scrollY;
		const feed = document.querySelector(".sessions-stream");
		return {
			mounted,
			cardTop: (i) => top(slots[i]),
			anchorTop(a) {
				const slot = slots[a.sessionIndex];
				return top(a.firstInGroup ? (slot.parentElement ?? slot) : slot);
			},
			feedTop: feed ? top(feed) : 0,
		};
	}

	function measure() {
		if (disposed || typeof document === "undefined") return;
		if (frame !== undefined) {
			cancelAnimationFrame(frame);
			frame = undefined;
		}
		range.updateRange();
		const current = index.value;
		const next =
			current.anchors.length === 0
				? EMPTY
				: resolveTops(current, probe(current));
		if (!sameTops(tops.value, next)) tops.value = next;
	}

	/** Measures on the next frame, once however often it is asked. */
	function schedule() {
		if (disposed || frame !== undefined) return;
		frame = requestAnimationFrame(() => {
			frame = undefined;
			measure();
		});
	}

	onMounted(() => {
		window.addEventListener("resize", schedule);
		if (typeof ResizeObserver !== "undefined") {
			resizeObserver = new ResizeObserver(schedule);
			resizeObserver.observe(document.body);
		}
		schedule();
	});

	// After the feed has rendered the change
	watch(index, schedule, { flush: "post" });
	if (mountLimit) watch(mountLimit, schedule, { flush: "post" });

	onScopeDispose(() => {
		disposed = true;
		if (frame !== undefined) cancelAnimationFrame(frame);
		if (typeof window !== "undefined") {
			window.removeEventListener("resize", schedule);
		}
		resizeObserver?.disconnect();
		resizeObserver = null;
	});

	return { index, tops, measure };
}
