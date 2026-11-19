import type { Session } from "../types/session";

export function getFaviconUrl(pageUrl: string, size = 32): string {
	if (!pageUrl) return "";

	try {
		// When running inside Chrome extension with "favicon" permission
		if (typeof chrome !== "undefined" && chrome?.runtime?.id) {
			const extensionId = chrome.runtime.id;
			return `chrome-extension://${extensionId}/_favicon/?pageUrl=${encodeURIComponent(pageUrl)}&size=${size}`;
		}
	} catch {
		// Fallback outside extension environment
	}

	// Safe generic fallback
	try {
		const parsed = new URL(pageUrl);
		return `https://www.google.com/s2/favicons?domain=${parsed.hostname}&sz=${size}`;
	} catch {
		return "";
	}
}

const DATA_URI = /^data:/i;

/**
 * The favIconUrl worth storing for a saved tab: `data:` URIs (inline
 * images of several KB, ~81% of a real history's bytes) are dropped, since
 * saved rows draw their icon with getFaviconUrl(). Short http(s) and
 * chrome:// URLs are kept: they cost ~50 B and keep backups faithful.
 */
export function storableFavIconUrl(url: unknown): string | undefined {
	if (typeof url !== "string" || DATA_URI.test(url)) return undefined;
	return url;
}

/**
 * `session` without `data:` favIconUrls: the property is removed from those
 * tabs and everything else, updatedAt included, is left as it was. Returns
 * `session` itself when there is nothing to drop.
 */
export function withoutDataFavicons(session: Session): Session {
	const tabs = session.tabs;
	if (!Array.isArray(tabs)) return session;
	if (!tabs.some((t) => DATA_URI.test(t?.favIconUrl ?? ""))) return session;
	return {
		...session,
		tabs: tabs.map((t) => {
			if (!DATA_URI.test(t?.favIconUrl ?? "")) return t;
			const { favIconUrl: _dropped, ...rest } = t;
			return rest;
		}),
	};
}
