import type { TabGroupColor } from "../../../types/session";

/** What an item of a session card's "More actions" menu asks the card to do. */
export type SessionMenuAction =
	/** The matches only, or the full session (while the search filters it) */
	| { type: "toggle-rows" }
	| { type: "toggle-star" }
	| { type: "toggle-pin" }
	| { type: "rename" }
	| { type: "add-tag" }
	/** `null` clears the colour */
	| { type: "set-color"; color: TabGroupColor | null }
	| { type: "toggle-select-session" }
	| { type: "sync-karakeep" }
	| { type: "delete" };
