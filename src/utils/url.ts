/**
 * Compact, recognizable URL label for one-line tab rows.
 * Drops scheme, `www.`, query and hash. Keeps the host, the first two path
 * segments and the last one, collapsing the middle with `…`, so e.g.
 * `https://github.com/org/repo/pull/12/files?x=1` → `github.com/org/repo/…/files`.
 */
export function shortenUrl(rawUrl: string, maxLength = 48): string {
	if (!rawUrl) return "";
	let parsed: URL;
	try {
		parsed = new URL(rawUrl);
	} catch {
		return rawUrl.length > maxLength
			? `${rawUrl.slice(0, maxLength - 1)}…`
			: rawUrl;
	}

	if (!/^https?:$/.test(parsed.protocol)) {
		// chrome://, file://, about: … keep scheme so they stay identifiable
		const plain = parsed.host
			? `${parsed.protocol}//${parsed.host}${parsed.pathname}`
			: `${parsed.protocol}${parsed.pathname.split(",")[0]}`;
		return plain.length > maxLength
			? `${plain.slice(0, maxLength - 1)}…`
			: plain;
	}

	const host = parsed.hostname.replace(/^www\./, "");
	const segments = parsed.pathname.split("/").filter(Boolean);
	if (segments.length === 0) return host;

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
		const label = decodeURIComponentSafe([host, ...parts].join("/"));
		if (label.length <= maxLength) return label;
	}
	const room = Math.max(8, maxLength - host.length - 3);
	const tail = decodeURIComponentSafe(last);
	return `${host}/…/${tail.length > room ? `${tail.slice(0, room - 1)}…` : tail}`;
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
