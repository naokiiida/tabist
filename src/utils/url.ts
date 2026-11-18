// Query params that only track the click or tweak locale/session; never shown
const NOISE_PARAM =
	/^(utm_.*|fbclid|gclid|dclid|gbraid|wbraid|msclkid|yclid|mc_cid|mc_eid|igshid|si|feature|ref|ref_src|ref_url|source|sourceid|src|spm|_ga|_gl|ab_channel|pp|t|hl|gl|lang|locale|ie|oe|client|sca_esv|sca_upv|ei|ved|oq|gs_lcp|gs_lp|sclient|uact|aqs|rlz|bih|biw|dpr)$/i;

// Params that identify the page, shown first when present
const IDENTIFYING_PARAMS = ["v", "id", "q", "query", "search", "p", "list"];

const MAX_PARAMS = 2;
const MAX_PARAM_VALUE = 20;

export interface ShortenUrlOptions {
	/** Tab title; path slugs it already spells out are dropped as redundant */
	title?: string;
	maxLength?: number;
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
export function shortenUrl(
	rawUrl: string,
	{ title = "", maxLength = 48 }: ShortenUrlOptions = {},
): string {
	if (!rawUrl) return "";
	let parsed: URL;
	try {
		parsed = new URL(rawUrl);
	} catch {
		return truncate(rawUrl, maxLength);
	}

	if (!/^https?:$/.test(parsed.protocol)) {
		// chrome://, file://, data: … keep scheme so they stay identifiable
		const plain = parsed.host
			? `${parsed.protocol}//${parsed.host}${parsed.pathname}`
			: `${parsed.protocol}${parsed.pathname.split(",")[0]}`;
		return truncate(plain, maxLength);
	}

	const host = parsed.hostname.replace(/^www\./, "");
	const titleLower = title.toLowerCase();
	const segments = parsed.pathname
		.split("/")
		.filter(Boolean)
		.map(decodeURIComponentSafe);
	// A trailing slug that just repeats the title adds nothing; earlier
	// segments (owner/repo, subreddit, section) still identify the page
	if (
		titleLower &&
		segments.length > 0 &&
		isWordsInTitle(segments[segments.length - 1], titleLower)
	) {
		segments.pop();
	}
	const query = formatQuery(parsed.searchParams, titleLower);
	const hash = /^#!?\//.test(parsed.hash) ? truncate(parsed.hash, 20) : "";
	const suffix = `${query}${hash}`;

	const build = (parts: string[]) =>
		[host, ...parts].join("/").replace(/(\/…)+/g, "/…") + suffix;

	if (segments.length === 0) return truncate(host + suffix, maxLength);

	const last = segments[segments.length - 1];
	// Progressively shorter candidates; never drop the host or the last segment
	const candidates =
		segments.length > 3
			? [
					segments,
					// keep the "type" segment, e.g. github.com/org/repo/…/issues/482
					[segments[0], segments[1], "…", segments[segments.length - 2], last],
					[segments[0], segments[1], "…", last],
					[segments[0], "…", last],
					["…", last],
				]
			: [segments, [segments[0], "…", last], ["…", last]];

	for (const parts of candidates) {
		const label = build(parts);
		if (label.length <= maxLength) return label;
	}
	const room = Math.max(8, maxLength - host.length - suffix.length - 3);
	return `${host}/…/${truncate(last, room)}${suffix}`;
}

function formatQuery(params: URLSearchParams, titleLower: string): string {
	let kept = Array.from(params.entries()).filter(
		([key, value]) => value && !NOISE_PARAM.test(key),
	);
	// When the page is identified by a known param, show only those
	const identifying = kept.filter(([key]) =>
		IDENTIFYING_PARAMS.includes(key.toLowerCase()),
	);
	if (identifying.length > 0) {
		kept = identifying.sort(
			(a, b) =>
				IDENTIFYING_PARAMS.indexOf(a[0].toLowerCase()) -
				IDENTIFYING_PARAMS.indexOf(b[0].toLowerCase()),
		);
	}
	// A search query the title already repeats ("foo - Google Search")
	kept = kept.filter(
		([key, value]) =>
			!(
				titleLower &&
				/^(q|query|search)$/i.test(key) &&
				isWordsInTitle(value, titleLower)
			),
	);
	if (kept.length === 0) return "";
	const shown = kept
		.slice(0, MAX_PARAMS)
		.map(([key, value]) => `${key}=${truncate(value, MAX_PARAM_VALUE)}`);
	return `?${shown.join("&")}${kept.length > MAX_PARAMS ? "&…" : ""}`;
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
	const hits = words.filter((w) => titleLower.includes(w)).length;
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

/** Returns segments of `text` split around case-insensitive matches of `query`. */
export function highlightParts(
	text: string,
	query: string,
): { text: string; match: boolean }[] {
	const q = query.trim().toLowerCase();
	if (!q || !text) return [{ text, match: false }];
	const lower = text.toLowerCase();
	const out: { text: string; match: boolean }[] = [];
	let i = 0;
	while (i < text.length) {
		const hit = lower.indexOf(q, i);
		if (hit === -1) {
			out.push({ text: text.slice(i), match: false });
			break;
		}
		if (hit > i) out.push({ text: text.slice(i, hit), match: false });
		out.push({ text: text.slice(hit, hit + q.length), match: true });
		i = hit + q.length;
	}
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
