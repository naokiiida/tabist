import {
	type ComputedRef,
	computed,
	onMounted,
	onScopeDispose,
	type ShallowRef,
	shallowRef,
	watch,
} from "vue";
import { useThemeState } from "../../composables/useTheme";
import type { TimelineGroup } from "../../utils/sessions";
import {
	type AnchorProbe,
	buildAnchors,
	resolveTops,
	type TimelineAnchors,
} from "../../utils/timelineIndex";
import { feedLayout } from "../layout";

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
	/**
	 * True while the feed is still mounting (`!FEED_MOUNT.allMounted`): the
	 * page then grows every frame, and the re-measures that growth asks for
	 * run at most every `MOUNTING_MEASURE_MS`
	 */
	isMounting?: () => boolean;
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

/**
 * While the feed mounts, the gap between growth-triggered re-measures (ms).
 * Unmounted days are estimated meanwhile, and a jump measures on the spot.
 */
const MOUNTING_MEASURE_MS = 200;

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
 * resizes (throttled while the feed is still mounting): never on scroll.
 * Observers, the pending frame and timer go with the caller's scope.
 */
export function useAnchorOffsets(options: AnchorOffsetsOptions): AnchorOffsets {
	const { groups, range, mountLimit, isMounting } = options;
	// Groups are rebuilt (new array) whenever sessions or filters change;
	// the estimates also follow the density chosen in Options
	const { appearance } = useThemeState();
	const index = computed(() =>
		buildAnchors(groups(), new Date(), feedLayout(appearance.value.density)),
	);
	const tops = shallowRef<Float64Array>(EMPTY);
	let frame: number | undefined;
	let timer: ReturnType<typeof setTimeout> | undefined;
	let lastMeasure = Number.NEGATIVE_INFINITY;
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
		if (timer !== undefined) {
			clearTimeout(timer);
			timer = undefined;
		}
		lastMeasure = performance.now();
		range.updateRange();
		const current = index.value;
		const next =
			current.anchors.length === 0
				? EMPTY
				: resolveTops(current, probe(current));
		if (!sameTops(tops.value, next)) tops.value = next;
	}

	/**
	 * Measures on the next frame, once however often it is asked. While the
	 * feed mounts, a request the page's growth made (`urgent` false) waits
	 * until `MOUNTING_MEASURE_MS` after the last measure.
	 */
	function schedule(urgent = false) {
		if (disposed || frame !== undefined) return;
		if (!urgent && isMounting?.()) {
			if (timer !== undefined) return;
			const wait = lastMeasure + MOUNTING_MEASURE_MS - performance.now();
			if (wait > 0) {
				timer = setTimeout(() => {
					timer = undefined;
					schedule();
				}, wait);
				return;
			}
		}
		frame = requestAnimationFrame(() => {
			frame = undefined;
			measure();
		});
	}

	/** The window, the page or the mounted part of the feed grew. */
	function onGrow() {
		schedule();
	}

	onMounted(() => {
		window.addEventListener("resize", onGrow);
		if (typeof ResizeObserver !== "undefined") {
			resizeObserver = new ResizeObserver(onGrow);
			resizeObserver.observe(document.body);
		}
		schedule(true);
	});

	// After the feed has rendered the change. New groups (a filter) are
	// measured on the next frame even mid-mount
	watch(index, () => schedule(true), { flush: "post" });
	if (mountLimit) watch(mountLimit, onGrow, { flush: "post" });
	// The whole feed is in: measure it now (one layout read), rather than
	// leaving the rail on the last throttled measure for a few more frames
	if (isMounting) {
		watch(isMounting, (mounting) => mounting || measure(), {
			flush: "post",
		});
	}

	onScopeDispose(() => {
		disposed = true;
		if (frame !== undefined) cancelAnimationFrame(frame);
		if (timer !== undefined) clearTimeout(timer);
		if (typeof window !== "undefined") {
			window.removeEventListener("resize", onGrow);
		}
		resizeObserver?.disconnect();
		resizeObserver = null;
	});

	return { index, tops, measure };
}
