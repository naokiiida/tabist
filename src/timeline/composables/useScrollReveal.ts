import { onMounted, onScopeDispose, type ShallowRef, shallowRef } from "vue";

/** Scroll events in a row that each count as fast before the rail shows */
export const REVEAL_BURST = 3;
/** A scroll event moving this far (px) counts as fast... */
export const REVEAL_STEP_PX = 150;
/** ...as does one moving at this speed (px/ms) since the last */
export const REVEAL_SPEED = 2;
/** A longer pause between scroll events ends a burst (ms) */
export const BURST_GAP_MS = 150;
/** The rail hides this long after the last scroll event (ms) */
export const HIDE_AFTER_MS = 1500;

export interface ScrollRevealOptions {
	/** True while the rail is shown for another reason (hover, a drag) */
	isShown?: () => boolean;
	/**
	 * Called with `scrollY` on every scroll event while the rail is shown
	 * (never at rest), so what it names can follow a moving scroll.
	 */
	onShownScroll?: (scrollY: number) => void;
}

export interface ScrollReveal {
	/** True from a fast scroll until `HIDE_AFTER_MS` after the last scroll */
	isScrolling: Readonly<ShallowRef<boolean>>;
	/** Shows the rail now and hides it `HIDE_AFTER_MS` after the last scroll. */
	reveal(): void;
}

/**
 * When a scroll should show the timeline rail (Google Photos rule): a
 * sustained fast scroll, `REVEAL_BURST` scroll events in a row each moving at
 * least `REVEAL_STEP_PX` or `REVEAL_SPEED`; slow reading scrolls never do.
 * Once shown, any scroll keeps it up, and it hides `HIDE_AFTER_MS` after the
 * last one. One passive scroll listener that reads `scrollY` and the time and,
 * at rest, writes only on a change of state; while shown, one timer that re-arms
 * itself instead of being reset per event. Nothing runs at rest.
 */
export function useScrollReveal(
	options: ScrollRevealOptions = {},
): ScrollReveal {
	const { isShown, onShownScroll } = options;
	const isScrolling = shallowRef(false);
	let lastY = 0;
	let lastAt = Number.NEGATIVE_INFINITY;
	let burst = 0;
	let lastScrollAt = 0;
	let timer: ReturnType<typeof setTimeout> | undefined;

	function check() {
		timer = undefined;
		const idle = performance.now() - lastScrollAt;
		if (idle >= HIDE_AFTER_MS) isScrolling.value = false;
		else timer = setTimeout(check, HIDE_AFTER_MS - idle);
	}

	function reveal() {
		lastScrollAt = performance.now();
		isScrolling.value = true;
		timer ??= setTimeout(check, HIDE_AFTER_MS);
	}

	function onScroll() {
		const now = performance.now();
		const y = window.scrollY;
		const step = Math.abs(y - lastY);
		const gap = now - lastAt;
		lastY = y;
		lastAt = now;
		if (isScrolling.value) {
			lastScrollAt = now;
		} else if (isShown?.()) {
			reveal();
		} else {
			if (gap > BURST_GAP_MS) burst = 0;
			const fast = step >= REVEAL_STEP_PX || step >= REVEAL_SPEED * gap;
			burst = fast ? burst + 1 : 0;
			if (burst < REVEAL_BURST) return;
			burst = 0;
			reveal();
		}
		onShownScroll?.(y);
	}

	onMounted(() => {
		lastY = window.scrollY;
		window.addEventListener("scroll", onScroll, { passive: true });
	});

	onScopeDispose(() => {
		if (typeof window !== "undefined") {
			window.removeEventListener("scroll", onScroll);
		}
		if (timer !== undefined) clearTimeout(timer);
	});

	return { isScrolling, reveal };
}
