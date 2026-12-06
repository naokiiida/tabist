import type { TabGroupColor } from "../types/session";

/**
 * Asks a session card to start an edit, from outside the card (the vim keys
 * `r`, `t`, `c 1-9`; later the leader keymap). The card
 * (`section.session-card`, `SessionCard.vue`) listens on its root element:
 * - `rename` opens the title editor,
 * - `tag` opens the add-tag editor,
 * - `color` sets the colour directly (`null` clears it).
 *
 * Dispatched on the card itself and not bubbling, so only that card hears
 * it. The card owns its editors' state; this event is the whole contract.
 */
export const CARD_EDIT_EVENT = "tabist:card-edit";

export type CardEditDetail =
	| { kind: "rename" }
	| { kind: "tag" }
	| { kind: "color"; color: TabGroupColor | null };

export type CardEditEvent = CustomEvent<CardEditDetail>;

/** The card (`[data-session-id]`) around `el`, if any. */
export function cardOf(el: Element | null): HTMLElement | null {
	return el?.closest<HTMLElement>("[data-session-id]") ?? null;
}

/** Sends `detail` to `card` (see `CARD_EDIT_EVENT`). */
export function dispatchCardEdit(
	card: HTMLElement,
	detail: CardEditDetail,
): void {
	card.dispatchEvent(
		new CustomEvent<CardEditDetail>(CARD_EDIT_EVENT, {
			detail,
			bubbles: false,
		}),
	);
}
