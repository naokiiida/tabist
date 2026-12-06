// Kept apart from url.ts: sessions.ts (bundled into every page and the
// service worker) needs only this, not the URL engine and its rule catalogs.

/** Local-time YYYY-MM-DD (avoids the UTC off-by-one of toISOString). */
export function toLocalDateKey(ts: number | Date): string {
	const d = ts instanceof Date ? ts : new Date(ts);
	const y = d.getFullYear();
	const m = String(d.getMonth() + 1).padStart(2, "0");
	const day = String(d.getDate()).padStart(2, "0");
	return `${y}-${m}-${day}`;
}
