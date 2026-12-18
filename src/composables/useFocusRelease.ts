import { onScopeDispose } from "vue";
import {
	cursorOnScreen,
	inFeed,
	inOverlay,
	isCursorStop,
	isSessionStop,
	leaveSession,
} from "../commands/nav";
import { KEY_LAYER, useKeyLayer } from "./useKeyLayer";

/**
 * Esc as vim's "leave insert mode": from a text field (the search box) or
 * any control outside the feed (rail items, header buttons, the batch
 * bar), Esc hands the focus back to the feed. The row that last had the
 * cursor takes it again (with its focus ring, so every vim key acts on it
 * at once) when it is still on screen; otherwise (scrolled or jumped away,
 * or no row had it yet) the focus is just dropped, and the next move
 * starts from the row at the top of the screen.
 *
 * The lowest key layer, so everything else answers Esc first, in order:
 * 1. a modal dialog, an open menu or popover (their own Esc, the MODAL and
 *    MENU layers, or the browser's light dismiss); while a popover is
 *    open this never releases;
 * 2. the search box's list of matches (the input's own handler);
 * 3. outside text fields, a non-empty selection (the SELECTION layer);
 * 4. then this: the focus goes back to the feed.
 * With nothing left to release (no focus, or a row that already is the
 * cursor), Esc calls `clearSearch`: an active search query is cleared,
 * its filter with it. So from the search box: Esc closes its list, Esc
 * leaves it with the filter kept (j/k walk the matches), Esc clears it.
 * In a text field the selection layer does not run (keys typed in a field
 * stay the field's), so there Esc leaves the field first and the next Esc
 * clears the selection. The feed's own controls and editors keep their Esc
 * (a rename's Esc cancels it; a focused row already is the cursor). A
 * focused session (its header, see `nav.ts`) is let go of: the row `h`
 * left for it takes the focus back when on screen, else it is dropped.
 *
 * The timeline root calls this once.
 */
export interface FocusReleaseOptions {
	/**
	 * Clears the active search query, if any; returns whether there was one
	 * (the Esc is then used up)
	 */
	clearSearch?: () => boolean;
}

export function useFocusRelease(opts: FocusReleaseOptions = {}): void {
	// The last cursor stop that had focus
	let lastStop: HTMLElement | null = null;

	function onFocusIn(event: FocusEvent) {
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
			// Nothing left to release: the search filter goes
			const clearSearch = () =>
				!inOverlay() &&
				!document.querySelector(":popover-open") &&
				(opts.clearSearch?.() ?? false)
					? true
					: undefined;
			if (!(el instanceof HTMLElement) || el === document.body) {
				return clearSearch();
			}
			// Pressed where the focus still is (not in an editor its own Esc
			// just closed)
			if (event.target !== el) return;
			// A session (its header) lets go too: back to the row `h` left
			// for it when on screen, else the focus is dropped
			if (isSessionStop(el)) {
				if (inOverlay() || document.querySelector(":popover-open")) return;
				leaveSession(el);
				const now = document.activeElement;
				lastStop = now instanceof HTMLElement && now !== el ? now : null;
				return true;
			}
			// A row already is the cursor: nothing to release there either
			if (isCursorStop(el)) return clearSearch();
			if (inFeed(el) || inOverlay()) return;
			if (document.querySelector(":popover-open")) return;
			if (lastStop && cursorOnScreen(lastStop)) {
				// A keyboard focus: the row shows its ring (:focus-visible)
				lastStop.focus({ preventScroll: true });
			} else {
				lastStop = null;
				el.blur();
			}
			return true;
		},
		{ allowInInputs: true },
	);
}
