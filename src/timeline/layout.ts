/**
 * Fixed pixel sizes of the timeline feed, shared by the code that predicts
 * heights (progressive mounting, `contain-intrinsic-size`) instead of
 * measuring the DOM. They must match the CSS of SessionCard and App.
 */

import { DENSITY_LAYOUT } from "../theme/themes";

/** One tab row, saved or live (`.tab-item`, `.active-tab-row`: `--row-h`) */
export const ROW_HEIGHT = DENSITY_LAYOUT.compact.rowHeight;

/** A session card's sticky header (`.session-sticky-header`: `--card-header-h`) */
export const CARD_HEADER_HEIGHT = DENSITY_LAYOUT.compact.cardHeaderHeight;

/** A card's non-row height: sticky header plus bottom padding */
export const CARD_CHROME_HEIGHT = CARD_HEADER_HEIGHT + 12;
