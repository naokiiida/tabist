import type { Sanitizer } from "@url-sanitize/core";
import { shallowRef } from "vue";

// Lives in date.ts so pages that need only dates skip the rule catalogs;
// re-exported for the timeline code that imports it from here
export { toLocalDateKey } from "./date";

import { isHashRoute } from "./hashRoute";

/**
 * URL label rules, applied in order by `createUrlShortener`. Each rule is a
 * plain value so a host can override just the part it needs, e.g.
 *
 *   createUrlShortener([
 *     ...BUILTIN_URL_RULES,
 *     { hosts: /(^|\.)youtube\.com$/, identifyingParams: ["v", "list"] },
 *   ])
 *
 * Later rules win over earlier ones; `DEFAULT_URL_RULE` always applies first.
 * Tracking params and redirect wrappers are removed before any rule runs, by
 * the ClearURLs, Brave and Firefox catalogs (`@url-sanitize/merged`).
 */
export interface UrlRule {
	/** Hostnames (without `www.`) this rule applies to; omit for every host */
	hosts?: RegExp;
	/**
	 * Params that neither track nor identify the page (locale, UI state,
	 * referrer names); dropped from the label
	 */
	noiseParam?: RegExp;
	/** Params that identify the page, shown first (in this order) when present */
	identifyingParams?: readonly string[];
	/** Params holding a search query, dropped when the title repeats them */
	searchParam?: RegExp;
	/** Max query params shown before `&…` */
	maxParams?: number;
	/** Max characters of a shown param value */
	maxParamValue?: number;
	/** Drop a trailing path slug the title already spells out */
	dropTitleSlug?: boolean;
	/** Per-site drops: a param whose value matches its pattern is not shown */
	dropParamValues?: Readonly<Record<string, RegExp>>;
}

type ResolvedRule = Required<Omit<UrlRule, "hosts">> & {
	identifyingRank: Map<string, number>;
	dropValues: Map<string, RegExp>;
};

export const DEFAULT_URL_RULE: Required<Omit<UrlRule, "hosts">> = {
	noiseParam:
		/^(ref|ref_src|ref_url|source|sourceid|src|feature|si|igshid|spm|ab_channel|pp|t|hl|gl|lang|locale|ie|oe|client)$/i,
	identifyingParams: ["v", "id", "q", "query", "search", "p", "list"],
	searchParam: /^(q|query|search)$/i,
	maxParams: 2,
	maxParamValue: 20,
	dropTitleSlug: true,
	dropParamValues: {},
};

/** Site rules `shortenUrl` ships with; extend them for a custom shortener */
export const BUILTIN_URL_RULES: readonly UrlRule[] = [
	// Radio mixes (`list=RD…`) are generated per visit; real playlists stay
	{ hosts: /(^|\.)youtube\.com$/, dropParamValues: { list: /^RD/ } },
];

export interface ShortenUrlOptions {
	/** Tab title; path slugs it already spells out are dropped as redundant */
	title?: string;
	/** Budget in graphemes; the label never exceeds it */
	maxLength?: number;
}

/**
 * A label split for middle ellipsis: `head` (host and leading path) gives up
 * width first, `tail` (last segment, identifying params) is the identity.
 * `head + tail` is exactly the `shortenUrl` label.
 */
export interface UrlLabelParts {
	head: string;
	tail: string;
}

export interface UrlShortener {
	(rawUrl: string, options?: ShortenUrlOptions): string;
	parts(rawUrl: string, options?: ShortenUrlOptions): UrlLabelParts;
}

/**
 * The ClearURLs/Brave/Firefox catalogs load in their own chunk, after the
 * first labels paint: their parse, dedupe and regexp compile cost the
 * timeline's first rows ~45 ms (bench J1) when loaded up front. Labels built
 * before they land show the raw URL; when they land the epoch bumps, cached
 * labels are rebuilt, and every render that read a label runs again.
 */
let sanitize: Sanitizer | null = null;
const sanitizerEpoch = shallowRef(0);
let sanitizerLoad: Promise<void> | null = null;

/**
 * Loads the catalogs now (once). Resolves when labels are cleaned by them,
 * or when loading failed and labels keep their raw URLs.
 */
export function loadUrlSanitizer(): Promise<void> {
	// Three tasks, none long: evaluate the chunk, compile its regexps,
	// relabel the rows
	const nextTask = () => new Promise((resolve) => setTimeout(resolve));
	sanitizerLoad ??= import("./url-sanitize")
		.then(async (m) => {
			await nextTask();
			m.sanitize("https://example.com/?utm_source=warmup");
			await nextTask();
			sanitize = m.sanitize;
			sanitizerEpoch.value++;
		})
		.catch(() => {
			// Labels keep their raw URLs; nothing else depends on the catalogs
		});
	return sanitizerLoad;
}

let sanitizerScheduled = false;

/** The first label asks for the catalogs once its frame has painted */
function loadUrlSanitizerAfterPaint(): void {
	if (sanitizerScheduled || sanitizerLoad) return;
	sanitizerScheduled = true;
	// rAF runs before the paint; a task queued from it runs after
	const later = () => setTimeout(() => void loadUrlSanitizer());
	if (typeof requestAnimationFrame === "function") {
		requestAnimationFrame(later);
	} else {
		later();
	}
}

const DEFAULT_MAX_LENGTH = 48;
const ELLIPSIS = "…";
// Enough for every row of a large index; entries reference the tab's own
// url/title strings, so the cache costs little beyond the labels
const CACHE_LIMIT = 10_000;
// A shortened param value keeps at least this many graphemes (incl. `…`)
const MIN_PARAM_VALUE = 6;
// A cut last path segment keeps at least this many graphemes (incl. `…`)
const MIN_LAST_SEGMENT = 4;

interface CacheEntry {
	title: string;
	maxLength: number;
	label: string;
	/** `label.slice(0, split)` is the head */
	split: number;
	/** The sanitised URL the label was built from (reused across budgets) */
	clean: string;
	/** `sanitizerEpoch` when `clean` was made */
	epoch: number;
}

/**
 * Builds a memoised `shortenUrl` from host rules. Labels are cached per URL
 * (with the title and max length they were built for), and the sanitised URL
 * survives a budget change, so re-rendering the same rows is a Map lookup
 * instead of a catalog pass, a `new URL()` and several regexes.
 */
export function createUrlShortener(
	rules: readonly UrlRule[] = BUILTIN_URL_RULES,
): UrlShortener {
	const resolved = new Map<string, ResolvedRule>();
	const resolveRule = (host: string): ResolvedRule => {
		let rule = resolved.get(host);
		if (!rule) {
			const merged = { ...DEFAULT_URL_RULE };
			for (const { hosts, ...overrides } of rules) {
				if (!hosts || hosts.test(host)) Object.assign(merged, overrides);
			}
			rule = {
				...merged,
				identifyingRank: new Map(
					merged.identifyingParams.map((p, i) => [p.toLowerCase(), i]),
				),
				dropValues: new Map(Object.entries(merged.dropParamValues)),
			};
			resolved.set(host, rule);
		}
		return rule;
	};

	const cache = new Map<string, CacheEntry>();
	const lookup = (
		rawUrl: string,
		{ title = "", maxLength = DEFAULT_MAX_LENGTH }: ShortenUrlOptions,
	): CacheEntry => {
		// Read on every call, so a render that shows a label tracks the epoch
		const epoch = sanitizerEpoch.value;
		const found = cache.get(rawUrl);
		const hit = found?.epoch === epoch ? found : undefined;
		if (hit && hit.title === title && hit.maxLength === maxLength) return hit;
		const clean = hit?.clean ?? cleanForDisplay(rawUrl);
		const { head, tail } = buildLabel(
			clean,
			title,
			Math.max(1, Math.floor(maxLength)),
			resolveRule,
		);
		const entry = {
			title,
			maxLength,
			label: head + tail,
			split: head.length,
			clean,
			epoch,
		};
		if (!found && cache.size >= CACHE_LIMIT) {
			// Oldest first (Map keeps insertion order)
			cache.delete(cache.keys().next().value as string);
		}
		cache.set(rawUrl, entry);
		return entry;
	};

	const shorten = (rawUrl: string, options: ShortenUrlOptions = {}) =>
		rawUrl ? lookup(rawUrl, options).label : "";
	shorten.parts = (
		rawUrl: string,
		options: ShortenUrlOptions = {},
	): UrlLabelParts => {
		if (!rawUrl) return { head: "", tail: "" };
		const { label, split } = lookup(rawUrl, options);
		return { head: label.slice(0, split), tail: label.slice(split) };
	};
	return shorten;
}

/**
 * Compact, recognizable URL label for one-line tab rows.
 *
 * Drops scheme, `www.`, tracking params and redirect wrappers, keeps
 * identifying query params (`youtube.com/watch?v=dQw4w9WgXcQ`,
 * `news.ycombinator.com/item?id=1`), omits path slugs that merely repeat the
 * title, then fits host, path and query into one budget, marking with `…`
 * only what it hides. Host, type segment (`issues`, `pull`) and last segment
 * are kept longest.
 */
export const shortenUrl: UrlShortener = createUrlShortener();

/** `shortenUrl` split into a head that may shrink and a tail that identifies */
export function shortenUrlParts(
	url: string,
	title?: string,
	maxLength?: number,
): UrlLabelParts {
	return shortenUrl.parts(url, { title, maxLength });
}

/**
 * Label budget for a URL column `px` wide. `avgCharPx` is the mean advance of
 * URL text at the row's 11.5px system font, rounded up so labels fit.
 */
export function maxLengthForWidth(px: number, avgCharPx = 6.5): number {
	if (!Number.isFinite(px) || px <= 0 || !(avgCharPx > 0)) {
		return DEFAULT_MAX_LENGTH;
	}
	return Math.max(12, Math.floor(px / avgCharPx));
}

/**
 * The URL a label shows: tracking params stripped, redirects unwrapped.
 * Display only; stored URLs are never rewritten. One catalog pass costs
 * ~0.1 ms, so callers go through the label cache. (A second, path-only
 * sanitizer for query-less URLs was ~1.5x faster but kept ~0.8 MB more heap.)
 */
function cleanForDisplay(rawUrl: string): string {
	if (!/^https?:/i.test(rawUrl)) return rawUrl;
	if (!sanitize) {
		loadUrlSanitizerAfterPaint();
		return rawUrl;
	}
	const result = sanitize(rawUrl);
	return result.kind === "cleaned" || result.kind === "redirected"
		? result.url
		: rawUrl;
}

function buildLabel(
	url: string,
	title: string,
	maxLength: number,
	resolveRule: (host: string) => ResolvedRule,
): UrlLabelParts {
	let parsed: URL;
	try {
		parsed = new URL(url);
	} catch {
		return { head: truncate(url, maxLength), tail: "" };
	}

	if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
		return { head: truncate(nonHttpLabel(parsed), maxLength), tail: "" };
	}

	const host = parsed.hostname.replace(/^www\./, "");
	const rule = resolveRule(host);
	const titleLower = title.toLowerCase();
	const segments = pathSegments(parsed.pathname);
	if (rule.dropTitleSlug) dropTitleSlug(segments, titleLower);
	const query = pickParams(parsed.searchParams, titleLower, rule);
	return fitLabel(host, segments, query, hashRoute(parsed.hash), maxLength);
}

/** chrome://, file://, data: … keep scheme so they stay identifiable */
function nonHttpLabel(parsed: URL): string {
	return parsed.host
		? `${parsed.protocol}//${parsed.host}${parsed.pathname}`
		: `${parsed.protocol}${parsed.pathname.split(",")[0]}`;
}

function pathSegments(pathname: string): string[] {
	return pathname.split("/").filter(Boolean).map(decodeURIComponentSafe);
}

/**
 * A trailing slug that just repeats the title adds nothing; earlier segments
 * (owner/repo, subreddit, section) still identify the page.
 */
function dropTitleSlug(segments: string[], titleLower: string): void {
	if (
		titleLower &&
		segments.length > 0 &&
		isWordsInTitle(segments[segments.length - 1], titleLower)
	) {
		segments.pop();
	}
}

/** The label's hash: a client-side route, shortened; "" for an anchor */
function hashRoute(hash: string): string {
	return isHashRoute(hash) ? truncate(hash, 20) : "";
}

interface PickedParams {
	/** Shown params, values already capped at `maxParamValue` */
	params: [string, string][];
	/** More params exist than are shown (`&…`) */
	more: boolean;
	/** `params` are the page's identifying params */
	identifying: boolean;
	maxParamValue: number;
}

function pickParams(
	params: URLSearchParams,
	titleLower: string,
	rule: ResolvedRule,
): PickedParams {
	let kept: [string, string][] = [];
	for (const [key, value] of params) {
		if (!value || rule.noiseParam.test(key)) continue;
		if (rule.dropValues.get(key)?.test(value)) continue;
		kept.push([key, value]);
	}

	// When the page is identified by a known param, show only those
	const rank = (key: string) => rule.identifyingRank.get(key.toLowerCase());
	const identifying = kept.filter(([key]) => rank(key) !== undefined);
	if (identifying.length > 0) {
		kept = identifying.sort(
			(a, b) => (rank(a[0]) as number) - (rank(b[0]) as number),
		);
	}
	// A search query the title already repeats ("foo - Google Search")
	if (titleLower) {
		kept = kept.filter(
			([key, value]) =>
				!(rule.searchParam.test(key) && isWordsInTitle(value, titleLower)),
		);
	}
	return {
		params: kept.slice(0, rule.maxParams),
		more: kept.length > rule.maxParams,
		identifying: identifying.length > 0,
		maxParamValue: rule.maxParamValue,
	};
}

/**
 * Fits host, path, query and hash route into `max` graphemes. Gives up, in
 * order: non-identifying params, middle path segments, the length of
 * identifying param values, leading path segments, the end of the last
 * segment, the hash route; then cuts the full label. Every `…` stands for something hidden.
 */
function fitLabel(
	host: string,
	segments: readonly string[],
	query: PickedParams,
	hash: string,
	max: number,
): UrlLabelParts {
	const values = query.params.map(([, value]) => value);
	const caps = values.map(() => query.maxParamValue);
	let shown = query.params.length;
	let more = query.more;
	let path: readonly string[] = segments;

	const suffix = () => {
		let out = "";
		for (let i = 0; i < shown; i++) {
			out += `${i === 0 ? "?" : "&"}${query.params[i][0]}=${truncate(values[i], caps[i])}`;
		}
		if (more) out += shown === 0 ? `?${ELLIPSIS}` : `&${ELLIPSIS}`;
		return out + hash;
	};
	const render = (): UrlLabelParts => {
		if (path.length === 0) return { head: host, tail: suffix() };
		return {
			head: [host, ...path.slice(0, -1)].join("/"),
			tail: `/${path[path.length - 1]}${suffix()}`,
		};
	};
	const over = ({ head, tail }: UrlLabelParts) =>
		graphemeLength(head) + graphemeLength(tail) - max;

	const natural = render();
	let parts = natural;
	if (over(parts) <= 0) return parts;

	// 1. Params that don't identify the page, last first
	if (!query.identifying) {
		while (shown > 0) {
			shown--;
			more = true;
			parts = render();
			if (over(parts) <= 0) return parts;
		}
	}

	// 2. Middle path segments; each candidate hides at least one segment
	const n = segments.length;
	const last = segments[n - 1];
	const middles: string[][] = [];
	// Keep the "type" segment longest, e.g. github.com/org/…/issues/482
	if (n >= 5) {
		middles.push([segments[0], segments[1], ELLIPSIS, segments[n - 2], last]);
	}
	if (n >= 4) {
		middles.push([segments[0], ELLIPSIS, segments[n - 2], last]);
		middles.push([segments[0], segments[1], ELLIPSIS, last]);
	}
	if (n >= 3) middles.push([segments[0], ELLIPSIS, last]);
	for (const candidate of middles) {
		path = candidate;
		parts = render();
		if (over(parts) <= 0) return parts;
	}

	// 3. Identifying param values, longest first
	for (;;) {
		let longest = -1;
		let longestLen = MIN_PARAM_VALUE;
		for (let i = 0; i < shown; i++) {
			const len = Math.min(caps[i], graphemeLength(values[i]));
			if (len > longestLen) {
				longest = i;
				longestLen = len;
			}
		}
		if (longest === -1) break;
		caps[longest] = Math.max(MIN_PARAM_VALUE, longestLen - over(parts));
		parts = render();
		if (over(parts) <= 0) return parts;
	}

	// 4. Leading path segments
	if (n >= 2) {
		path = [ELLIPSIS, last];
		parts = render();
		if (over(parts) <= 0) return parts;
	}

	// 5. The end of the last segment
	if (n >= 1) {
		const room = graphemeLength(last) - over(parts);
		if (room >= MIN_LAST_SEGMENT) {
			path = [...path.slice(0, -1), truncate(last, room)];
			return render();
		}
	}

	// 6. The hash route: shorten it (`#/inbox…`), else drop it, then fit
	// again. A suffix already ending in `…` covers a dropped route; otherwise
	// `#…` marks it
	if (hash) {
		const route = hash;
		const room = graphemeLength(route) - over(parts);
		hash = room >= 3 ? truncate(route, room) : "";
		if (!hash && !suffix().endsWith(ELLIPSIS)) hash = `#${ELLIPSIS}`;
		// Each pass shortens the route, so this recurses at most a few times
		if (hash !== route) return fitLabel(host, segments, query, hash, max);
	}

	// 7. Nothing left to give up piecewise: cut the uncollapsed label, so the
	// only `…` is the cut itself
	const headLen = graphemeLength(natural.head);
	if (headLen < max) {
		return { head: natural.head, tail: cut(natural.tail, max - headLen) };
	}
	// The host alone fills the budget; the cut still marks the hidden rest
	return { head: cut(natural.head + natural.tail, max), tail: "" };
}

/**
 * `truncate` for the final cut. The uncollapsed label can hold a capped
 * value (`abc…`) or `&…`; a cut right after one keeps that `…` rather than
 * adding a second.
 */
function cut(s: string, max: number): string {
	const out = truncate(s, max);
	return out.endsWith(`${ELLIPSIS}${ELLIPSIS}`) ? out.slice(0, -1) : out;
}

/**
 * True when a readable slug or query (`kyoto-in-november-crowds`) is mostly
 * words the title already shows. IDs and single words are always kept.
 */
function isWordsInTitle(segment: string, titleLower: string): boolean {
	const words = segment
		.toLowerCase()
		.split(/[^\p{L}\p{N}]+/u)
		.filter((w) => w.length >= 3 && !/^\d+$/.test(w));
	if (words.length < 2) return false;
	let hits = 0;
	for (const w of words) if (titleLower.includes(w)) hits++;
	return hits / words.length >= 0.75;
}

const graphemes = new Intl.Segmenter(undefined, { granularity: "grapheme" });
// Printable ASCII and `…` are one UTF-16 unit and one grapheme per character
const SIMPLE_TEXT = /^[\x20-\x7e…]*$/;

/** Length in user-perceived characters (an emoji or `が` counts once). */
export function graphemeLength(s: string): number {
	if (SIMPLE_TEXT.test(s)) return s.length;
	let n = 0;
	for (const _ of graphemes.segment(s)) n++;
	return n;
}

/** At most `max` graphemes of `s`, ending in `…` when anything was cut. */
function truncate(s: string, max: number): string {
	if (max <= 0) return "";
	if (SIMPLE_TEXT.test(s)) {
		return s.length > max ? `${s.slice(0, max - 1)}${ELLIPSIS}` : s;
	}
	let i = 0;
	let cutAt = 0;
	for (const { index } of graphemes.segment(s)) {
		if (i === max - 1) cutAt = index;
		if (i === max) return `${s.slice(0, cutAt)}${ELLIPSIS}`;
		i++;
	}
	return s;
}

function decodeURIComponentSafe(s: string): string {
	try {
		return decodeURIComponent(s);
	} catch {
		return s;
	}
}

export interface HighlightPart {
	text: string;
	match: boolean;
}

/** Returns segments of `text` split around case-insensitive matches of `query`. */
export function highlightParts(text: string, query: string): HighlightPart[] {
	const q = query.trim().toLowerCase();
	if (!q || !text) return [{ text, match: false }];
	const lower = text.toLowerCase();
	let hit = lower.indexOf(q);
	if (hit === -1) return [{ text, match: false }];
	const out: HighlightPart[] = [];
	let i = 0;
	while (hit !== -1) {
		if (hit > i) out.push({ text: text.slice(i, hit), match: false });
		out.push({ text: text.slice(hit, hit + q.length), match: true });
		i = hit + q.length;
		hit = lower.indexOf(q, i);
	}
	if (i < text.length) out.push({ text: text.slice(i), match: false });
	return out;
}
