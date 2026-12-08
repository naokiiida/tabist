import type { TabGroupColor } from "../types/session";

/**
 * Asks a session card to start an edit, from outside the card (the vim keys
 * `r`, `t`, `c 1-9`, `f`; the leader keymap; the context menu). The card
 * (`section.session-card`, `SessionCard.vue`) listens on its root element:
 * - `rename` opens the title editor,
 * - `tag` opens the add-tag editor,
 * - `color` sets the colour directly (`null` clears it),
 * - `rows` switches a card the search filters between its matches and the
 *   full session (its `data-rows`, see `rowsViewOf`).
 *
 * Dispatched on the card itself and not bubbling, so only that card hears
 * it. The card owns its editors' state; this event is the whole contract.
 */
export const CARD_EDIT_EVENT = "tabist:card-edit";

export type CardEditDetail =
	| { kind: "rename" }
	| { kind: "tag" }
	| { kind: "color"; color: TabGroupColor | null }
	| { kind: "rows" };

export type CardEditEvent = CustomEvent<CardEditDetail>;

/** The card (`[data-session-id]`) around `el`, if any. */
export function cardOf(el: Element | null): HTMLElement | null {
	return el?.closest<HTMLElement>("[data-session-id]") ?? null;
}

/** The saved session's card in the timeline, if it is rendered. */
export function sessionCard(sessionId: string): HTMLElement | null {
	if (typeof document === "undefined") return null;
	return document.querySelector<HTMLElement>(
		`.session-card[data-session-id="${CSS.escape(sessionId)}"]`,
	);
}

/**
 * What a card shows while the search hides some of its rows, as its
 * `data-rows` says: `matches` (the default) or `all` (the full session).
 * Null when the search hides none of them, or the card is not rendered.
 */
export function rowsViewOf(sessionId: string): "matches" | "all" | null {
	const value = sessionCard(sessionId)?.dataset.rows;
	return value === "matches" || value === "all" ? value : null;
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
