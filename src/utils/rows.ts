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
	urlParts: HighlightPart[];
}

/** Whether two highlight results mark the same text the same way. */
export function sameParts(a: HighlightPart[], b: HighlightPart[]): boolean {
	return (
		a.length === b.length &&
		a.every((p, i) => p.text === b[i].text && p.match === b[i].match)
	);
}

/**
 * The rows of `tabs` with `query` (already trimmed and lower-cased; "" for
 * none) highlighted. A row whose tab is unchanged since `prev` keeps its
 * favicon URL and any parts array whose highlighting did not change, so a
 * `v-memo` keyed on them skips the row while typing a search.
 */
export function buildTabRows(
	tabs: readonly TabItem[],
	query: string,
	prev?: readonly TabRow[],
): TabRow[] {
	return tabs.map((tab, index) => {
		const old = prev?.[index]?.tab === tab ? prev[index] : undefined;
		const titleParts = highlightParts(tab.title || tab.url, query);
		const urlParts = highlightParts(
			shortenUrl(tab.url, { title: tab.title }),
			query,
		);
		return {
			tab,
			index,
			faviconUrl: old?.faviconUrl ?? getFaviconUrl(tab.url),
			titleParts:
				old && sameParts(old.titleParts, titleParts)
					? old.titleParts
					: titleParts,
			urlParts:
				old && sameParts(old.urlParts, urlParts) ? old.urlParts : urlParts,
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
