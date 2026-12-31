// Kept apart from url.ts, as date.ts is: search.ts (in the service worker)
// and duplicates.ts need only this, not the URL engine and its catalogs.

/** Client-side routes (`#/inbox/42`, `#!/x`) identify the page; anchors don't */
export function isHashRoute(hash: string): boolean {
	return /^#!?\//.test(hash);
}

/**
 * The part of `url`'s hash that tells pages apart, for keys that count a page
 * once: a client-side route without its trailing slashes, "" for an anchor,
 * the root route (`#/`) or no hash.
 */
export function hashRouteKey(url: string): string {
	const at = url.indexOf("#");
	if (at === -1) return "";
	const hash = url.slice(at);
	if (!isHashRoute(hash)) return "";
	const route = hash.replace(/\/+$/, "");
	return route === "#" || route === "#!" ? "" : route;
}
