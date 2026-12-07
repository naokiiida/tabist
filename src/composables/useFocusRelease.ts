import { onScopeDispose } from "vue";
import { inFeed, inOverlay, isCursorStop, parkCursor } from "../commands/nav";
import { KEY_LAYER, useKeyLayer } from "./useKeyLayer";

/**
 * Esc as vim's "leave insert mode": from a text field (the search box) or
 * any control outside the feed (rail items, header buttons, the batch
 * bar), Esc gives the focus up so the vim keys work again, and the next
 * move (j/k, J/K) resumes from the feed row that last had the cursor (else
 * from the row at the top of the screen, as with nothing focused).
 *
 * The lowest key layer, so everything else answers Esc first, in order:
 * 1. a modal dialog, an open menu or popover (their own Esc, the MODAL and
 *    MENU layers, or the browser's light dismiss); while a popover is
 *    open this never releases;
 * 2. the search box's list of matches (the input's own handler);
 * 3. outside text fields, a non-empty selection (the SELECTION layer);
 * 4. then this: the focus is released.
 * In a text field the selection layer does not run (keys typed in a field
 * stay the field's), so there Esc leaves the field first and the next Esc
 * clears the selection. The feed's own controls and editors keep their Esc
 * (a rename's Esc cancels it; a focused row already is the cursor).
 *
 * The timeline root calls this once.
 */
export function useFocusRelease(): void {
	// The last cursor stop that had focus
	let lastStop: HTMLElement | null = null;

	function onFocusIn(event: FocusEvent) {
		// Focus went somewhere on purpose: nothing parked any more
		parkCursor(null);
		const el = event.target;
		if (el instanceof HTMLElement && isCursorStop(el)) lastStop = el;
	}
	document.addEventListener("focusin", onFocusIn, true);
	onScopeDispose(() =>
		document.removeEventListener("focusin", onFocusIn, true),
	);

	useKeyLayer(
		KEY_LAYER.GLOBAL,
		(event) => {
			if (event.key !== "Escape" || event.defaultPrevented) return;
			if (event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) {
				return;
			}
			const el = document.activeElement;
			if (!(el instanceof HTMLElement) || el === document.body) return;
			// Pressed where the focus still is (not in an editor its own Esc
			// just closed)
			if (event.target !== el) return;
			if (inFeed(el) || inOverlay()) return;
			if (document.querySelector(":popover-open")) return;
			el.blur();
			parkCursor(lastStop?.isConnected ? lastStop : null);
			return true;
		},
		{ allowInInputs: true },
	);
}
