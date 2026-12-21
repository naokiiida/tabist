/**
 * Toolbar badge colours (chrome.action), set by the service worker. The badge
 * sits on the browser's own toolbar, not on a Tabist page, so it does not
 * follow the palette.
 */
export const BADGE_COLORS = {
	/** The focused window's tab count */
	count: "#0284c7",
	/** Saved / discarded */
	success: "#10b981",
	/** Window put to sleep */
	sleep: "#8b5cf6",
} as const;
