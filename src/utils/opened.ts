/**
 * Rows opened from the index tab, so they read as "opened in background".
 *
 * Keyed per saved row (`sessionId:tabId`) rather than per URL so the same URL
 * in another session is not dimmed, and timestamped so the marks expire at the
 * local day boundary instead of carrying over into tomorrow's snapshot.
 * Stored in chrome.storage.session; the nightly sleep clears it as well.
 */
export const OPENED_TABS_KEY = "tabist_opened_tabs";

/** Storage key used before v3.2 (plain URL list, never expired). */
export const LEGACY_OPENED_URLS_KEY = "tabist_opened_urls";

export type OpenedTabs = Record<string, number>;

export function openedTabKey(sessionId: string, tabId: string): string {
	return `${sessionId}:${tabId}`;
}

export function startOfLocalDay(now: number | Date = Date.now()): number {
	const d = new Date(now);
	d.setHours(0, 0, 0, 0);
	return d.getTime();
}

/** Drop marks made before today (local time) and malformed entries. */
export function pruneOpenedTabs(
	value: unknown,
	now: number | Date = Date.now(),
): OpenedTabs {
	const result: OpenedTabs = {};
	if (!value || typeof value !== "object" || Array.isArray(value)) {
		return result;
	}
	const cutoff = startOfLocalDay(now);
	for (const [key, ts] of Object.entries(value as Record<string, unknown>)) {
		if (typeof ts === "number" && ts >= cutoff) result[key] = ts;
	}
	return result;
}
