import { getCurrentScope, onScopeDispose } from "vue";

/** How a menu trigger opened its menu. */
export interface MenuOpening {
	/**
	 * Opened by a mouse press still held: the same press can drag onto an
	 * item and release there (MenuSurface `pressDrag`)
	 */
	pressDrag: boolean;
	/**
	 * Where that press began (MenuSurface `pressOrigin`), so the gesture
	 * measures its drag from the press and not from the first move; null
	 * when not opened by a press
	 */
	pressAt: { x: number; y: number } | null;
	/** Opened from the keyboard (Enter/Space): focus goes into the menu */
	keyboard: boolean;
}

export interface MenuTriggerOptions {
	isOpen: () => boolean;
	open: (how: MenuOpening) => void;
	close: () => void;
}

export interface MenuTrigger {
	/** The trigger's `@pointerdown` */
	onPointerdown: (event: PointerEvent) => void;
	/** The trigger's `@click` */
	onClick: (event: MouseEvent) => void;
}

/**
 * A button that opens a menu the macOS way: a mouse press opens it at once,
 * so the same press can drag onto an item and release to pick it (press,
 * drag, release: one gesture), while a quick click leaves it open. The
 * click that ends the opening press is used up; a later click, or a press
 * on the trigger of an open menu, closes it. Enter/Space (a click with
 * `detail` 0) and touch taps open it on the click.
 *
 * Mouse presses with Ctrl are left alone (macOS Ctrl+click is a context
 * menu). Bind both handlers on the trigger, and pass it to the menu as
 * `returnFocusTo` (MenuSurface takes the focus back from the press's
 * mousedown).
 */
export function useMenuTrigger(options: MenuTriggerOptions): MenuTrigger {
	// The press under way opened the menu, so the click ending it keeps it open
	let pressed = false;

	function stopWatchingRelease() {
		window.removeEventListener("pointerup", onRelease, { capture: true });
		window.removeEventListener("pointercancel", onRelease, { capture: true });
	}

	function onRelease() {
		stopWatchingRelease();
		// The click (if any) comes before this task; a release elsewhere
		// (dragged onto an item, or off the menu) or a cancelled press brings
		// none
		setTimeout(() => {
			pressed = false;
		});
	}

	function onPointerdown(event: PointerEvent) {
		if (event.pointerType !== "mouse" || event.button !== 0) return;
		if (event.ctrlKey) return;
		if (options.isOpen()) {
			// Pressing the trigger of an open menu closes it, on the click
			pressed = false;
			return;
		}
		pressed = true;
		stopWatchingRelease();
		window.addEventListener("pointerup", onRelease, { capture: true });
		window.addEventListener("pointercancel", onRelease, { capture: true });
		options.open({
			pressDrag: true,
			pressAt: { x: event.clientX, y: event.clientY },
			keyboard: false,
		});
	}

	function onClick(event: MouseEvent) {
		// Enter/Space (detail 0) never ends a press, even if a press's end
		// went unseen (released while the window was in the background)
		const keyboard = event.detail === 0;
		if (pressed) {
			pressed = false;
			if (!keyboard) return;
		}
		if (options.isOpen()) options.close();
		// Enter/Space or a touch tap
		else options.open({ pressDrag: false, pressAt: null, keyboard });
	}

	if (getCurrentScope()) onScopeDispose(stopWatchingRelease);

	return { onPointerdown, onClick };
}
