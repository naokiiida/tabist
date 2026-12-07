import { onMounted, onScopeDispose, type ShallowRef, shallowRef } from "vue";

export interface DocumentScrollOptions {
	/** While true, `scrollend` is ignored (a scrub gesture drives `progress`) */
	isPaused?: () => boolean;
}

export interface DocumentScroll {
	/** How far the page can scroll (px); 0 when it fits the viewport */
	maxScroll: Readonly<ShallowRef<number>>;
	/**
	 * Scroll position as a fraction of `maxScroll`, 0–1. Settled positions
	 * only: read after `scrollend` (and set by a scrub), never per scroll frame.
	 */
	progress: Readonly<ShallowRef<number>>;
	/**
	 * Re-reads the scroll range; true when it changed. A new range also
	 * re-reads `progress` (unless paused): the page grew or shrank under a
	 * settled position, which stays where it is in px.
	 */
	updateRange(): boolean;
	/** Sets `progress` (clamped to 0–1) without scrolling. */
	setProgress(progress: number): void;
	/** Sets `progress` from the current scroll position. */
	syncProgress(): void;
	/** Scrolls the page to `progress` of its range (no-op when it fits). */
	scrollToProgress(progress: number, smooth?: boolean): void;
	/** Scrolls the page to `top` px at once. */
	scrollToTop(top: number): void;
}

/**
 * The document's scroll range and settled scroll position. Nothing runs
 * while the page scrolls: whatever follows the scroll frame by frame does
 * so on a scroll timeline (the scrubber's position line); `progress`
 * catches up in the frame after `scrollend`. The listener and that frame go
 * with the caller's scope.
 */
export function useDocumentScroll(
	options: DocumentScrollOptions = {},
): DocumentScroll {
	const { isPaused } = options;
	const maxScroll = shallowRef(0);
	const progress = shallowRef(0);

	function updateRange(): boolean {
		if (typeof window === "undefined" || typeof document === "undefined") {
			return false;
		}
		const scrollHeight = document.documentElement.scrollHeight;
		const newMax = Math.max(0, scrollHeight - window.innerHeight);
		if (maxScroll.value === newMax) return false;
		maxScroll.value = newMax;
		if (!isPaused?.()) setProgress(newMax > 0 ? window.scrollY / newMax : 0);
		return true;
	}

	function setProgress(value: number) {
		progress.value = Math.min(1, Math.max(0, value));
	}

	function syncProgress() {
		updateRange();
		const ms = maxScroll.value;
		setProgress(ms > 0 ? window.scrollY / ms : 0);
	}

	function scrollToProgress(value: number, smooth = false) {
		const ms = maxScroll.value;
		if (ms <= 0) return;
		window.scrollTo({
			top: value * ms,
			behavior: smooth ? "smooth" : "auto",
		});
	}

	function scrollToTop(top: number) {
		window.scrollTo({ top, behavior: "auto" });
	}

	// Reading the scroll position or range lays the page out: do it in the
	// next frame, before its own layout, not in the scrollend task (where
	// it forced a layout of the newly shown cards on every scroll gesture)
	let frame: number | undefined;
	function onScrollEnd() {
		frame ??= requestAnimationFrame(() => {
			frame = undefined;
			if (!isPaused?.()) syncProgress();
		});
	}

	onMounted(() => {
		window.addEventListener("scrollend", onScrollEnd, { passive: true });
		onScrollEnd();
	});

	onScopeDispose(() => {
		window.removeEventListener("scrollend", onScrollEnd);
		if (frame !== undefined) cancelAnimationFrame(frame);
	});

	return {
		maxScroll,
		progress,
		updateRange,
		setProgress,
		syncProgress,
		scrollToProgress,
		scrollToTop,
	};
}
