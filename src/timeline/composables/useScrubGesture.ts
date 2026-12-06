import { onScopeDispose, type ShallowRef, shallowRef } from "vue";

export interface ScrubGestureOptions {
	/** Called with the pointer's position on the track (0–1) as it is dragged */
	onScrub(progress: number): void;
}

export interface ScrubGesture {
	/** True from a primary-button press on the track until it is released */
	isDragging: Readonly<ShallowRef<boolean>>;
	/** True while the pointer is over the track (kept through a drag) */
	isHovering: Readonly<ShallowRef<boolean>>;
	/** Where the hovering pointer is on the track (0–1); null when away */
	hoverProgress: Readonly<ShallowRef<number | null>>;
	/** `pointerdown`/`mousedown` on the track or its thumb: starts a drag. */
	onPointerDown(e: MouseEvent | PointerEvent): void;
	/** `pointermove` on the track: follows the hover position. */
	onPointerMove(e: PointerEvent): void;
	onMouseEnter(): void;
	onMouseLeave(): void;
	/** Ends a drag in progress, if any. */
	stop(): void;
}

/**
 * Press-and-drag along a vertical track. The press calls `preventDefault()`
 * (no text selection, no compatibility mouse events) and the drag follows
 * window pointer/mouse listeners, so it keeps going outside the track.
 * Listeners and the body's `user-select` are reset with the caller's scope.
 */
export function useScrubGesture(
	track: Readonly<ShallowRef<HTMLElement | null>>,
	options: ScrubGestureOptions,
): ScrubGesture {
	const isDragging = shallowRef(false);
	const isHovering = shallowRef(false);
	const hoverProgress = shallowRef<number | null>(null);
	let endDrag: (() => void) | null = null;

	function progressAt(clientY: number): number {
		const el = track.value;
		if (!el) return 0;
		const rect = el.getBoundingClientRect();
		const relativeY = clientY - rect.top;
		return Math.min(1, Math.max(0, relativeY / rect.height));
	}

	function startDrag(clientY: number) {
		// A press that reaches both pointerdown and mousedown restarts the drag
		endDrag?.();
		isDragging.value = true;
		document.body.style.userSelect = "none";
		options.onScrub(progressAt(clientY));

		const onMove = (e: MouseEvent | PointerEvent) => {
			options.onScrub(progressAt(e.clientY));
		};

		const onUp = () => {
			if (endDrag === onUp) endDrag = null;
			isDragging.value = false;
			document.body.style.userSelect = "";
			window.removeEventListener("pointermove", onMove);
			window.removeEventListener("pointerup", onUp);
			window.removeEventListener("mousemove", onMove);
			window.removeEventListener("mouseup", onUp);
		};

		endDrag = onUp;
		window.addEventListener("pointermove", onMove, { passive: true });
		window.addEventListener("pointerup", onUp, { once: true });
		window.addEventListener("mousemove", onMove, { passive: true });
		window.addEventListener("mouseup", onUp, { once: true });
	}

	function onPointerDown(e: MouseEvent | PointerEvent) {
		if (e.button !== 0 || !track.value) return;
		e.preventDefault();
		startDrag(e.clientY);
	}

	function onPointerMove(e: PointerEvent) {
		if (!isDragging.value && isHovering.value) {
			hoverProgress.value = progressAt(e.clientY);
		}
	}

	function onMouseEnter() {
		isHovering.value = true;
	}

	function onMouseLeave() {
		if (!isDragging.value) {
			isHovering.value = false;
			hoverProgress.value = null;
		}
	}

	function stop() {
		if (endDrag) endDrag();
		else isDragging.value = false;
	}

	onScopeDispose(() => {
		endDrag?.();
		document.body.style.userSelect = "";
	});

	return {
		isDragging,
		isHovering,
		hoverProgress,
		onPointerDown,
		onPointerMove,
		onMouseEnter,
		onMouseLeave,
		stop,
	};
}
