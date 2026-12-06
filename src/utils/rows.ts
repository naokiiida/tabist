import type { Session, TabItem } from "../types/session";
import { getFaviconUrl } from "./favicon";
import { sessionOwnMatches, tabMatches } from "./sessions";
import { type HighlightPart, highlightParts, shortenUrl } from "./url";

/** Everything a saved tab row renders that derives from its tab. */
export interface TabRow {
	tab: TabItem;
	/** Position in `session.tabs` (drag/drop and range selection use it) */
	index: number;
	faviconUrl: string;
	titleParts: HighlightPart[];
	/** The URL label's head (host, leading path): gives up width first */
	urlHead: HighlightPart[];
	/** The URL label's tail (what identifies the page); empty when none */
	urlTail: HighlightPart[];
}

export interface TabRowOptions {
	/** Search query, already trimmed and lower-cased; "" for none */
	query: string;
	/** URL label budget in graphemes (the shortener's default when omitted) */
	urlMaxLength?: number;
}

/** Whether two highlight results mark the same text the same way. */
function sameParts(a: HighlightPart[], b: HighlightPart[]): boolean {
	return (
		a.length === b.length &&
		a.every((p, i) => p.text === b[i].text && p.match === b[i].match)
	);
}

/**
 * `parts` (whose texts concatenate to one string) cut at offset `at` of that
 * string. A part straddling the cut is split in two that keep its `match`,
 * so a highlight running from the head into the tail is marked in both.
 */
export function splitParts(
	parts: readonly HighlightPart[],
	at: number,
): [head: HighlightPart[], tail: HighlightPart[]] {
	const head: HighlightPart[] = [];
	const tail: HighlightPart[] = [];
	let pos = 0;
	for (const part of parts) {
		const end = pos + part.text.length;
		if (end <= at) {
			head.push(part);
		} else if (pos >= at) {
			tail.push(part);
		} else {
			head.push({ text: part.text.slice(0, at - pos), match: part.match });
			tail.push({ text: part.text.slice(at - pos), match: part.match });
		}
		pos = end;
	}
	return [head, tail];
}

/**
 * The rows of `tabs` with `query` highlighted and URL labels fitted to
 * `urlMaxLength`. The URL label is highlighted as one string (so a match
 * may cross the cut) and then split into head and tail. A row whose tab is
 * unchanged since `prev` keeps its favicon URL and any parts array whose
 * text and highlighting did not change, so a `v-memo` keyed on them skips
 * the row while typing a search.
 */
export function buildTabRows(
	tabs: readonly TabItem[],
	{ query, urlMaxLength }: TabRowOptions,
	prev?: readonly TabRow[],
): TabRow[] {
	return tabs.map((tab, index) => {
		const old = prev?.[index]?.tab === tab ? prev[index] : undefined;
		const titleParts = highlightParts(tab.title || tab.url, query);
		const { head, tail } = shortenUrl.parts(tab.url, {
			title: tab.title,
			maxLength: urlMaxLength,
		});
		const [urlHead, urlTail] = splitParts(
			highlightParts(head + tail, query),
			head.length,
		);
		return {
			tab,
			index,
			faviconUrl: old?.faviconUrl ?? getFaviconUrl(tab.url),
			titleParts:
				old && sameParts(old.titleParts, titleParts)
					? old.titleParts
					: titleParts,
			urlHead: old && sameParts(old.urlHead, urlHead) ? old.urlHead : urlHead,
			urlTail: old && sameParts(old.urlTail, urlTail) ? old.urlTail : urlTail,
		};
	});
}

/**
 * Ids of the tabs a search for `query` (trimmed, lower-cased) hides: those
 * that don't match it, unless the session itself (title, tags) matches.
 * Null when nothing is hidden for that reason (no query, or a session match).
 */
export function hiddenTabIdsFor(
	session: Session,
	query: string,
): Set<string> | null {
	if (!query || sessionOwnMatches(session, query)) return null;
	const hidden = new Set<string>();
	for (const tab of session.tabs) {
		if (!tabMatches(tab, query)) hidden.add(tab.id);
	}
	return hidden;
}

/** How many of `rows` are shown when the tabs in `hidden` are not. */
export function countShownRows(
	rows: readonly TabRow[],
	hidden: ReadonlySet<string> | null,
): number {
	if (!hidden) return rows.length;
	let n = 0;
	for (const r of rows) if (!hidden.has(r.tab.id)) n++;
	return n;
}
