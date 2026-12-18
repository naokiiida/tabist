import { nextTick, onUnmounted, type Ref, ref } from "vue";
import { perfMark, perfMarkAfterPaint } from "../utils/perf";

// Script time per idle slice. Style, layout and paint of what a slice mounts
// come on top, so this keeps every slice far below a 50 ms long task, even on
// a CPU four times slower (the cost per row is re-measured on the spot).
const SLICE_MS = 8;

interface Options {
	/** Total units (rows) to mount */
	total: () => number;
	/** Units shown on the first screen, mounted synchronously */
	firstScreen: () => number;
	/** True when unmounted content is on or near the screen */
	needsMoreNow: () => boolean;
}

/**
 * How many units of a long list to render: the first screen at once, the rest
 * in idle-time slices, so thousands of rows paint their first screen fast and
 * the page stays responsive while the remainder mounts. Content scrolled to
 * before its turn (a restored scroll position, a scrobbler jump) is mounted on
 * the next frame instead. `limit` becomes Infinity once everything is in.
 */
export function useProgressiveMount({
	total,
	firstScreen,
	needsMoreNow,
}: Options): {
	limit: Readonly<Ref<number>>;
	start: () => void;
	raiseTo: (units: number) => Promise<void>;
	mountAll: () => void;
} {
	const limit = ref(0);
	let msPerUnit = 0.1;
	let idleHandle: number | undefined;
	let frameHandle: number | undefined;
	let started = false;
	let stopped = false;

	function finish() {
		limit.value = Number.POSITIVE_INFINITY;
		perfMark("all-mounted");
		removeEventListener("scroll", onScroll);
	}

	/** Mounts `units` more and learns how long a unit takes. */
	async function grow(units: number) {
		const t0 = performance.now();
		const from = limit.value;
		limit.value = Math.min(total(), from + Math.max(1, units));
		await nextTick();
		const added = limit.value - from;
		if (added > 0) {
			const per = (performance.now() - t0) / added;
			msPerUnit = 0.7 * msPerUnit + 0.3 * per;
		}
	}

	function schedule() {
		if (stopped || idleHandle !== undefined) return;
		idleHandle = requestIdleCallback(slice, { timeout: 100 });
	}

	async function slice() {
		idleHandle = undefined;
		if (stopped || !Number.isFinite(limit.value)) return;
		if (limit.value >= total()) return finish();
		await grow(Math.floor(SLICE_MS / msPerUnit));
		// The slice that mounts the last card also finishes, in the same task:
		// nothing then sees the feed complete but `limit` still finite
		if (limit.value >= total()) return finish();
		schedule();
	}

	// Scrolled into the unmounted part: mount up to the screen on the next
	// frame, a screen at a time, rather than waiting for idle time
	function onScroll() {
		if (frameHandle !== undefined || !Number.isFinite(limit.value)) return;
		frameHandle = requestAnimationFrame(async () => {
			frameHandle = undefined;
			for (let i = 0; i < 50 && needsMoreNow() && limit.value < total(); i++) {
				await grow(firstScreen());
			}
			if (limit.value >= total()) finish();
		});
	}

	// Idempotent; a raiseTo() or mountAll() that came first is kept: the first
	// screen only adds to it, and the idle slices still mount the rest
	function start() {
		if (started) return;
		started = true;
		perfMarkAfterPaint("rows-painted");
		if (!Number.isFinite(limit.value)) return;
		limit.value = Math.max(limit.value, Math.min(total(), firstScreen()));
		if (limit.value >= total()) {
			nextTick().then(finish);
			return;
		}
		addEventListener("scroll", onScroll, { passive: true });
		nextTick().then(() => {
			// A restored scroll position lands right after the first render
			onScroll();
			schedule();
		});
	}

	/**
	 * Mounts at least `units` now (when more are needed than are mounted),
	 * resolving after the DOM update; the idle slices carry on from there
	 * (from start(), when this comes before it).
	 */
	async function raiseTo(units: number) {
		if (!Number.isFinite(limit.value) || limit.value >= units) return;
		limit.value = Math.min(total(), units);
		await nextTick();
		if (started && Number.isFinite(limit.value) && limit.value >= total()) {
			finish();
		}
	}

	/** Mounts everything now. */
	function mountAll() {
		if (Number.isFinite(limit.value)) finish();
	}

	onUnmounted(() => {
		stopped = true;
		if (idleHandle !== undefined) cancelIdleCallback(idleHandle);
		if (frameHandle !== undefined) cancelAnimationFrame(frameHandle);
		removeEventListener("scroll", onScroll);
	});

	return { limit, start, raiseTo, mountAll };
}
