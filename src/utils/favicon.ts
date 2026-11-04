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
