/**
 * Fixed pixel sizes of the timeline feed, shared by the code that predicts
 * heights (progressive mounting, `contain-intrinsic-size`) instead of
 * measuring the DOM. They must match the CSS of SessionCard and App.
 */

import { DENSITIES, type Density } from "../theme/defaults";
import { DENSITY_LAYOUT } from "../theme/themes";

/** One tab row, saved or live (`.tab-item`, `.active-tab-row`: `--row-h`) */
export const ROW_HEIGHT = DENSITY_LAYOUT.compact.rowHeight;

/** A session card's sticky header (`.session-sticky-header`: `--card-header-h`) */
export const CARD_HEADER_HEIGHT = DENSITY_LAYOUT.compact.cardHeaderHeight;

/** A card's non-row height: sticky header plus bottom padding */
export const CARD_CHROME_HEIGHT = CARD_HEADER_HEIGHT + 12;

export interface FeedLayout {
	rowHeight: number;
	cardHeaderHeight: number;
	cardChromeHeight: number;
}

/**
 * The sizes above at `attr` density, by default the page's current one
 * (`html[data-density]`; compact when unset, unknown or outside a page). Read at the time of each
 * estimate, so a density changed from Options applies to the next one;
 * estimates already made (e.g. a card's contain-intrinsic-size) catch up
 * when they are next computed.
 */
export function feedLayout(
	attr: string | null | undefined = typeof document === "undefined"
		? undefined
		: document.documentElement.getAttribute("data-density"),
): FeedLayout {
	const density: Density = DENSITIES.includes(attr as Density)
		? (attr as Density)
		: "compact";
	const d = DENSITY_LAYOUT[density];
	return {
		rowHeight: d.rowHeight,
		cardHeaderHeight: d.cardHeaderHeight,
		cardChromeHeight: d.cardHeaderHeight + 12,
	};
}
