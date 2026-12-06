/**
 * Fixed pixel sizes of the timeline feed, shared by the code that predicts
 * heights (progressive mounting, `contain-intrinsic-size`) instead of
 * measuring the DOM. They must match the CSS of SessionCard and App.
 */

/** One tab row, saved or live (`.tab-item`, `.active-tab-row` min-height) */
export const ROW_HEIGHT = 30;

/** A session card's sticky header (`.session-sticky-header`) */
export const CARD_HEADER_HEIGHT = 40;

/** A card's non-row height: sticky header plus bottom padding */
export const CARD_CHROME_HEIGHT = 52;
