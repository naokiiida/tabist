/**
 * URL label rules, applied in order by `createUrlShortener`. Each rule is a
 * plain value so a host can override just the part it needs, e.g.
 *
 *   createUrlShortener([
 *     { hosts: /(^|\.)youtube\.com$/, identifyingParams: ["v", "list"] },
 *   ])
 *
 * Later rules win over earlier ones; `DEFAULT_URL_RULE` always applies first.
 */
export interface UrlRule {
	/** Hostnames (without `www.`) this rule applies to; omit for every host */
	hosts?: RegExp;
	/** Query params that only track the click or tweak locale/session */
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
}

type ResolvedRule = Required<Omit<UrlRule, "hosts">> & {
	identifyingRank: Map<string, number>;
};

export const DEFAULT_URL_RULE: Required<Omit<UrlRule, "hosts">> = {
	noiseParam:
		/^(utm_.*|fbclid|gclid|dclid|gbraid|wbraid|msclkid|yclid|mc_cid|mc_eid|igshid|si|feature|ref|ref_src|ref_url|source|sourceid|src|spm|_ga|_gl|ab_channel|pp|t|hl|gl|lang|locale|ie|oe|client|sca_esv|sca_upv|ei|ved|oq|gs_lcp|gs_lp|sclient|uact|aqs|rlz|bih|biw|dpr)$/i,
	identifyingParams: ["v", "id", "q", "query", "search", "p", "list"],
	searchParam: /^(q|query|search)$/i,
	maxParams: 2,
	maxParamValue: 20,
	dropTitleSlug: true,
};

export interface ShortenUrlOptions {
	/** Tab title; path slugs it already spells out are dropped as redundant */
	title?: string;
	maxLength?: number;
}

export type UrlShortener = (
	rawUrl: string,
	options?: ShortenUrlOptions,
) => string;

const DEFAULT_MAX_LENGTH = 48;
// Enough for every row of a large index; entries reference the tab's own
// url/title strings, so the cache costs little beyond the labels
const CACHE_LIMIT = 10_000;

/**
 * Builds a memoised `shortenUrl` from host rules. Labels are cached per URL
 * (with the title and max length they were built for), so re-rendering the
 * same rows is a Map lookup instead of a `new URL()` and several regexes.
 */
export function createUrlShortener(
	rules: readonly UrlRule[] = [],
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
			};
			resolved.set(host, rule);
		}
		return rule;
	};

	const cache = new Map<
		string,
		{ title: string; maxLength: number; label: string }
	>();

	return (rawUrl, { title = "", maxLength = DEFAULT_MAX_LENGTH } = {}) => {
		if (!rawUrl) return "";
		const hit = cache.get(rawUrl);
		if (hit && hit.title === title && hit.maxLength === maxLength) {
			return hit.label;
		}
		const label = buildLabel(rawUrl, title, maxLength, resolveRule);
		if (!hit && cache.size >= CACHE_LIMIT) {
			// Oldest first (Map keeps insertion order)
			cache.delete(cache.keys().next().value as string);
		}
		cache.set(rawUrl, { title, maxLength, label });
		return label;
	};
}

/**
 * Compact, recognizable URL label for one-line tab rows.
 *
 * Drops scheme, `www.` and tracking params, keeps identifying query params
 * (`youtube.com/watch?v=dQw4w9WgXcQ`, `news.ycombinator.com/item?id=1`),
 * omits path slugs that merely repeat the title, then collapses the middle
 * of long paths with `…` while keeping the host, the type segment
 * (`issues`, `pull`) and the last segment.
 */
export const shortenUrl: UrlShortener = createUrlShortener();

function buildLabel(
	rawUrl: string,
	title: string,
	maxLength: number,
	resolveRule: (host: string) => ResolvedRule,
): string {
	let parsed: URL;
	try {
		parsed = new URL(rawUrl);
	} catch {
		return truncate(rawUrl, maxLength);
	}

	if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
		return truncate(nonHttpLabel(parsed), maxLength);
	}

	const host = parsed.hostname.replace(/^www\./, "");
	const rule = resolveRule(host);
	const titleLower = title.toLowerCase();
	const segments = pathSegments(parsed.pathname);
	if (rule.dropTitleSlug) dropTitleSlug(segments, titleLower);
	const suffix =
		formatQuery(parsed.searchParams, titleLower, rule) + hashRoute(parsed.hash);

	if (segments.length === 0) return truncate(host + suffix, maxLength);
	return fitPath(host, segments, suffix, maxLength);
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

/** Client-side routes (`#/inbox/42`, `#!/x`) identify the page; anchors don't */
function hashRoute(hash: string): string {
	return /^#!?\//.test(hash) ? truncate(hash, 20) : "";
}

/**
 * Progressively shorter path candidates; never drops the host or the last
 * segment.
 */
function fitPath(
	host: string,
	segments: string[],
	suffix: string,
	maxLength: number,
): string {
	const build = (parts: string[]) =>
		[host, ...parts].join("/").replace(/(\/…)+/g, "/…") + suffix;

	const full = build(segments);
	if (full.length <= maxLength) return full;

	const last = segments[segments.length - 1];
	const candidates =
		segments.length > 3
			? [
					// keep the "type" segment, e.g. github.com/org/repo/…/issues/482
					[segments[0], segments[1], "…", segments[segments.length - 2], last],
					[segments[0], segments[1], "…", last],
					[segments[0], "…", last],
					["…", last],
				]
			: [
					[segments[0], "…", last],
					["…", last],
				];
	for (const parts of candidates) {
		const label = build(parts);
		if (label.length <= maxLength) return label;
	}
	const room = Math.max(8, maxLength - host.length - suffix.length - 3);
	return `${host}/…/${truncate(last, room)}${suffix}`;
}

function formatQuery(
	params: URLSearchParams,
	titleLower: string,
	rule: ResolvedRule,
): string {
	let kept: [string, string][] = [];
	for (const entry of params) {
		if (entry[1] && !rule.noiseParam.test(entry[0])) kept.push(entry);
	}
	if (kept.length === 0) return "";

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
	if (kept.length === 0) return "";
	const shown = kept
		.slice(0, rule.maxParams)
		.map(([key, value]) => `${key}=${truncate(value, rule.maxParamValue)}`);
	return `?${shown.join("&")}${kept.length > rule.maxParams ? "&…" : ""}`;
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

function truncate(s: string, max: number): string {
	return s.length > max ? `${s.slice(0, max - 1)}…` : s;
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

/** Local-time YYYY-MM-DD (avoids the UTC off-by-one of toISOString). */
export function toLocalDateKey(ts: number | Date): string {
	const d = ts instanceof Date ? ts : new Date(ts);
	const y = d.getFullYear();
	const m = String(d.getMonth() + 1).padStart(2, "0");
	const day = String(d.getDate()).padStart(2, "0");
	return `${y}-${m}-${day}`;
}
