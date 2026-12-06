import { onMounted, onScopeDispose, type ShallowRef, shallowRef } from "vue";

export interface DocumentScrollOptions {
	/** While true, scroll events are ignored (a scrub gesture drives `progress`) */
	isPaused?: () => boolean;
	/** Called when a scroll event finds the scroll range changed */
	onRangeChange?: () => void;
	/** How long `isRecentScroll` stays true after the last scroll (ms) */
	recentMs?: number;
}

export interface DocumentScroll {
	/** How far the page can scroll (px); 0 when it fits the viewport */
	maxScroll: Readonly<ShallowRef<number>>;
	/** Scroll position as a fraction of `maxScroll`, 0–1 */
	progress: Readonly<ShallowRef<number>>;
	/** True for a moment after each scroll event */
	isRecentScroll: Readonly<ShallowRef<boolean>>;
	/** Re-reads the scroll range; true when it changed. */
	updateRange(): boolean;
	/** Sets `progress` (clamped to 0–1) without scrolling. */
	setProgress(progress: number): void;
	/** Scrolls the page to `progress` of its range (no-op when it fits). */
	scrollToProgress(progress: number, smooth?: boolean): void;
	/** Scrolls the page to `top` px at once. */
	scrollToTop(top: number): void;
}

/**
 * The document's scroll position and range, kept in step with window
 * scroll events. The listener is passive and removed with the caller's scope.
 */
export function useDocumentScroll(
	options: DocumentScrollOptions = {},
): DocumentScroll {
	const { isPaused, onRangeChange, recentMs = 2000 } = options;
	const maxScroll = shallowRef(0);
	const progress = shallowRef(0);
	const isRecentScroll = shallowRef(false);
	let recentTimer: ReturnType<typeof setTimeout> | null = null;

	function updateRange(): boolean {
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

	function setProgress(value: number) {
		progress.value = Math.min(1, Math.max(0, value));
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

	function onScroll() {
		if (isPaused?.()) return;
		// Content moves are caught by layout observers; re-measuring the
		// anchors on every scroll event would force layout per frame
		if (updateRange()) onRangeChange?.();
		const ms = maxScroll.value;
		if (ms > 0) {
			const current = window.scrollY || document.documentElement.scrollTop;
			setProgress(current / ms);
		} else {
			progress.value = 0;
		}

		isRecentScroll.value = true;
		if (recentTimer) clearTimeout(recentTimer);
		recentTimer = setTimeout(() => {
			isRecentScroll.value = false;
		}, recentMs);
	}

	onMounted(() => {
		window.addEventListener("scroll", onScroll, { passive: true });
	});

	onScopeDispose(() => {
		window.removeEventListener("scroll", onScroll);
		if (recentTimer) clearTimeout(recentTimer);
	});

	return {
		maxScroll,
		progress,
		isRecentScroll,
		updateRange,
		setProgress,
		scrollToProgress,
		scrollToTop,
	};
}
