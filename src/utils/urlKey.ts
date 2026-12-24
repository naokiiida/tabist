/**
 * The comparison key of a URL without the tracking cleaners: no Vue, no
 * settings, so the service worker can use it too. `normalizeUrl`
 * (./duplicates) passes its cleaner in; with none, only the hash and
 * trailing slashes go, which splits URLs that the full key would merge but
 * never merges two different ones.
 */
export function parseNormalizedUrl(
	rawUrl: string,
	clean: (url: string) => string = (url) => url,
): string {
	if (!rawUrl) return "";
	const trimmed = clean(rawUrl.trim());
	try {
		const parsed = new URL(trimmed);
		parsed.hash = "";
		if (parsed.pathname.length > 1 && parsed.pathname.endsWith("/")) {
			parsed.pathname = parsed.pathname.slice(0, -1);
		}
		let res = parsed.toString();
		if (res.endsWith("/")) {
			res = res.slice(0, -1);
		}
		return res;
	} catch {
		let url = trimmed;
		const hashIdx = url.indexOf("#");
		if (hashIdx !== -1) {
			url = url.slice(0, hashIdx);
		}
		while (url.endsWith("/")) {
			url = url.slice(0, -1);
		}
		return url.toLowerCase();
	}
}
