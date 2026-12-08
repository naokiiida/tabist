import { onScopeDispose, type ShallowRef, shallowRef } from "vue";

export interface ScrubGestureOptions {
	/**
	 * Called with the pointer's position on the track (0–1) as it is
	 * dragged: at the press (`start`), then at most once per frame
	 */
	onScrub(progress: number, start: boolean): void;
}

export interface ScrubGesture {
	/** True from a primary-button press on the track until it is released */
	isDragging: Readonly<ShallowRef<boolean>>;
	/** True while the pointer is over the track (kept through a drag) */
	isHovering: Readonly<ShallowRef<boolean>>;
	/** Where the hovering pointer is on the track (0–1); null when away */
	hoverProgress: Readonly<ShallowRef<number | null>>;
	/** `pointerdown`/`mousedown` on the scrubber: starts a drag. */
	onPointerDown(e: MouseEvent | PointerEvent): void;
	/** `pointermove` on the scrubber: follows the hover position, once per frame. */
	onPointerMove(e: PointerEvent): void;
	onMouseEnter(): void;
	onMouseLeave(): void;
	/** Ends a drag in progress, if any, dropping a scrub not yet applied. */
	stop(): void;
}

/**
 * Press-and-drag along a vertical track. The press calls `preventDefault()`
 * (no text selection, no compatibility mouse events) and captures the
 * pointer to the track; the drag follows window pointer/mouse listeners, so
 * it keeps going outside the track, and is applied once per animation
 * frame. Listeners, the frame and the body's `user-select` are reset with
 * the caller's scope.
 */
export function useScrubGesture(
	track: Readonly<ShallowRef<HTMLElement | null>>,
	options: ScrubGestureOptions,
): ScrubGesture {
	const isDragging = shallowRef(false);
	const isHovering = shallowRef(false);
	const hoverProgress = shallowRef<number | null>(null);
	let endDrag: (() => void) | null = null;

	function progressIn(rect: DOMRect | undefined, clientY: number): number {
		if (!rect || rect.height <= 0) return 0;
		return Math.min(1, Math.max(0, (clientY - rect.top) / rect.height));
	}

	function startDrag(e: MouseEvent | PointerEvent) {
		// A press that reaches both pointerdown and mousedown restarts the drag
		endDrag?.();
		const el = track.value;
		// The track is fixed: one read for the whole drag
		const rect = el?.getBoundingClientRect();
		isDragging.value = true;
		document.body.style.userSelect = "none";
		if (el && "pointerId" in e) {
			try {
				el.setPointerCapture(e.pointerId);
			} catch {
				// Not an active pointer (a synthetic event): window listeners suffice
			}
		}
		options.onScrub(progressIn(rect, e.clientY), true);

		let pending: number | null = null;
		let frame: number | undefined;
		const apply = () => {
			frame = undefined;
			if (pending === null) return;
			const value = pending;
			pending = null;
			options.onScrub(value, false);
		};
		const onMove = (ev: MouseEvent | PointerEvent) => {
			pending = progressIn(rect, ev.clientY);
			frame ??= requestAnimationFrame(apply);
		};

		/** Ends the drag, dropping a scrub not yet applied (stop(), dispose) */
		const end = () => {
			if (endDrag === end) endDrag = null;
			if (frame !== undefined) cancelAnimationFrame(frame);
			frame = undefined;
			pending = null;
			isDragging.value = false;
			document.body.style.userSelect = "";
			window.removeEventListener("pointermove", onMove);
			window.removeEventListener("pointerup", onUp);
			window.removeEventListener("pointercancel", onUp);
			window.removeEventListener("mousemove", onMove);
			window.removeEventListener("mouseup", onUp);
		};
		// A release often lands in the same task as the last move, before
		// its frame: apply that move now, or the page stops short of the
		// pointer (still dragging, so a label snap or scrollend stays out)
		const onUp = () => {
			if (endDrag !== end) return;
			if (frame !== undefined) cancelAnimationFrame(frame);
			apply();
			end();
		};

		endDrag = end;
		window.addEventListener("pointermove", onMove, { passive: true });
		window.addEventListener("pointerup", onUp, { once: true });
		window.addEventListener("pointercancel", onUp, { once: true });
		window.addEventListener("mousemove", onMove, { passive: true });
		window.addEventListener("mouseup", onUp, { once: true });
	}

	function onPointerDown(e: MouseEvent | PointerEvent) {
		if (e.button !== 0 || !track.value) return;
		e.preventDefault();
		startDrag(e);
	}

	// The hover position is written once per frame, however often it moves
	let hoverY: number | null = null;
	let hoverFrame: number | undefined;
	function applyHover() {
		hoverFrame = undefined;
		if (hoverY === null || isDragging.value || !isHovering.value) return;
		hoverProgress.value = progressIn(
			track.value?.getBoundingClientRect(),
			hoverY,
		);
	}

	function onPointerMove(e: PointerEvent) {
		if (isDragging.value || !isHovering.value) return;
		hoverY = e.clientY;
		hoverFrame ??= requestAnimationFrame(applyHover);
	}

	function onMouseEnter() {
		isHovering.value = true;
	}

	function onMouseLeave() {
		if (!isDragging.value) {
			isHovering.value = false;
			hoverProgress.value = null;
			hoverY = null;
		}
	}

	function stop() {
		if (endDrag) endDrag();
		else isDragging.value = false;
	}

	onScopeDispose(() => {
		if (hoverFrame !== undefined) cancelAnimationFrame(hoverFrame);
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
