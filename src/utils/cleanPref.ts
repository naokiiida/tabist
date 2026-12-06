import type { Sanitizer } from "@url-sanitize/core";
import { shallowRef } from "vue";

/**
 * Clean URLs outside the display labels: the "Clean URLs when copying"
 * preference (`Settings.cleanUrlsOnCopy`) and the cleaner that "Copy as" and
 * the Find Duplicates key use. Stored URLs are never rewritten; only copied
 * text and comparison keys are cleaned.
 *
 * The ClearURLs/Brave/Firefox catalogs (`./url-sanitize`) load lazily and
 * never on a page's first-paint path. Until they land, `cleanUrl` strips a
 * small built-in list of click IDs (`utm_*`, `fbclid`, `gclid`, …)
 * synchronously, so a copy inside a user gesture never waits for them.
 */

let sanitize: Sanitizer | null = null;
let cleanerLoad: Promise<void> | null = null;
let loadScheduled = false;
/** Bumped when the catalogs land, so keys built from `cleanUrl` rebuild */
const cleanerEpoch = shallowRef(0);

/**
 * Loads the catalogs now (once). Resolves when `cleanUrl` uses them, or when
 * loading failed and it keeps the built-in strip. In the timeline the chunk
 * is usually in already (labels load it after their first paint).
 */
export function loadUrlCleaner(): Promise<void> {
	// Short tasks, none long: evaluate the chunk, compile its regexps, use it
	const nextTask = () => new Promise((resolve) => setTimeout(resolve));
	cleanerLoad ??= import("./url-sanitize")
		.then(async (m) => {
			await nextTask();
			m.sanitize("https://example.com/?utm_source=warmup");
			await nextTask();
			sanitize = m.sanitize;
			cleanerEpoch.value++;
		})
		.catch(() => {
			// The built-in strip stays in use; nothing else depends on the catalogs
		});
	return cleanerLoad;
}

/** True once `cleanUrl` uses the catalogs */
export function isUrlCleanerLoaded(): boolean {
	return sanitize !== null;
}

/**
 * Changes when the catalogs land. Reading it inside a computed or render
 * makes that re-run then, as `normalizeUrl` does for the duplicate key.
 */
export function urlCleanerEpoch(): number {
	return cleanerEpoch.value;
}

/** First use without the catalogs asks for them, in a later task */
function requestUrlCleaner(): void {
	if (loadScheduled || cleanerLoad) return;
	loadScheduled = true;
	setTimeout(() => void loadUrlCleaner());
}

// Click IDs every catalog strips everywhere; the fallback until they load
const COMMON_TRACKING_PARAM =
	/^(?:utm_[^=]*|fbclid|gclid|dclid|gbraid|wbraid|msclkid)$/i;

/**
 * Removes the common click IDs (`utm_*`, `fbclid`, `gclid`, `dclid`,
 * `gbraid`, `wbraid`, `msclkid`) from the query, leaving every other byte of
 * the URL as it was (param order and encoding, the hash). A URL without them
 * comes back unchanged.
 */
export function stripCommonTracking(url: string): string {
	const hashAt = url.indexOf("#");
	const end = hashAt === -1 ? url.length : hashAt;
	const queryAt = url.indexOf("?");
	if (queryAt === -1 || queryAt > end) return url;
	const params = url.slice(queryAt + 1, end).split("&");
	const kept = params.filter((param) => {
		const eq = param.indexOf("=");
		return !COMMON_TRACKING_PARAM.test(eq === -1 ? param : param.slice(0, eq));
	});
	if (kept.length === params.length) return url;
	const query = kept.join("&");
	return url.slice(0, queryAt) + (query ? `?${query}` : "") + url.slice(end);
}

/**
 * The URL with tracking params stripped and redirect wrappers
 * (`google.com/url?q=…`) unwrapped, by the catalogs once loaded and by
 * `stripCommonTracking` before. Non-http(s) URLs come back unchanged.
 * Synchronous; ~0.1 ms per URL with the catalogs, so cache per URL when
 * cleaning many repeatedly.
 */
export function cleanUrl(url: string): string {
	if (!/^https?:/i.test(url)) return url;
	if (!sanitize) {
		requestUrlCleaner();
		return stripCommonTracking(url);
	}
	const result = sanitize(url);
	return result.kind === "cleaned" || result.kind === "redirected"
		? result.url
		: url;
}
