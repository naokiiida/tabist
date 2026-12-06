import type { Session, TabItem } from "../types/session";
import { cleanUrl, urlCleanerEpoch } from "./cleanPref";

/**
 * Duplicate-URL detection across the live window and saved sessions
 * (the timeline's dedup badge and the Deduplication Tool). Pure functions.
 */

export interface DuplicateOccurrence {
	type: "active" | "session";
	sourceTitle: string;
	sessionId?: string;
	tabId?: number; // Chrome Tab ID for active tabs
	sessionTabId?: string; // Session TabItem ID for session tabs
	title: string;
	url: string;
	favIconUrl?: string;
	active?: boolean;
}

export interface DuplicateGroup {
	normalizedUrl: string;
	displayUrl: string;
	title: string;
	/**
	 * An open tab's live icon, if any. Saved tabs keep no data: icons, so
	 * the header otherwise draws getFaviconUrl(displayUrl).
	 */
	favIconUrl?: string;
	occurrences: DuplicateOccurrence[];
	activeCount: number;
	sessionCount: number;
}

/** Entries kept in the `normalizeUrl` cache before it starts over */
export const NORMALIZE_CACHE_LIMIT = 5000;

// URLs repeat across sessions and every edit recounts duplicates: parse each
// distinct URL once. Cleared past the limit so a long-lived page that sees
// many distinct URLs does not grow it forever, and when the cleaner's
// catalogs land (keys built before them used the built-in strip).
const normalized = new Map<string, string>();
let normalizedEpoch = 0;

/**
 * Normalizes a URL for comparison (the duplicate key):
 * - Trims whitespace
 * - Strips tracking params and unwraps redirect wrappers (`cleanUrl`), so
 *   URLs that differ only in `utm_*`, `fbclid`, … are duplicates
 * - Parses URL to lowercase hostname
 * - Strips URL hash fragment
 * - Strips trailing slashes
 *
 * Only the key is cleaned: groups keep each tab's original URL, and closing
 * or removing duplicates acts on those.
 *
 * Reads `urlCleanerEpoch()`, so a computed built from keys re-runs when the
 * catalogs land. The first key asks for them; until then keys use the
 * built-in strip of the common click IDs.
 */
export function normalizeUrl(rawUrl: string): string {
	const epoch = urlCleanerEpoch();
	if (epoch !== normalizedEpoch) {
		normalized.clear();
		normalizedEpoch = epoch;
	}
	let norm = normalized.get(rawUrl);
	if (norm === undefined) {
		norm = parseNormalizedUrl(rawUrl);
		if (normalized.size >= NORMALIZE_CACHE_LIMIT) normalized.clear();
		normalized.set(rawUrl, norm);
	}
	return norm;
}

function parseNormalizedUrl(rawUrl: string): string {
	if (!rawUrl) return "";
	const trimmed = cleanUrl(rawUrl.trim());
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

/**
 * Scans active tabs and saved sessions to find duplicate URLs
 * that appear 2 or more times across open tabs or saved sessions.
 */
export function computeDuplicateGroups(
	activeTabs: chrome.tabs.Tab[] = [],
	sessions: Session[] = [],
): DuplicateGroup[] {
	const map = new Map<string, DuplicateGroup>();

	// 1. Scan active window tabs
	for (const tab of activeTabs) {
		if (!tab.url) continue;
		const norm = normalizeUrl(tab.url);
		if (!norm) continue;

		let group = map.get(norm);
		if (!group) {
			group = {
				normalizedUrl: norm,
				displayUrl: tab.url,
				title: tab.title || tab.url,
				favIconUrl: tab.favIconUrl,
				occurrences: [],
				activeCount: 0,
				sessionCount: 0,
			};
			map.set(norm, group);
		}

		if (tab.title && (!group.title || group.title === group.displayUrl)) {
			group.title = tab.title;
		}
		if (tab.favIconUrl && !group.favIconUrl) {
			group.favIconUrl = tab.favIconUrl;
		}

		group.occurrences.push({
			type: "active",
			sourceTitle: "Active Window",
			tabId: tab.id,
			title: tab.title || tab.url,
			url: tab.url,
			favIconUrl: tab.favIconUrl,
			active: tab.active,
		});
		group.activeCount++;
	}

	// 2. Scan saved sessions
	for (const session of sessions) {
		for (const tab of session.tabs) {
			if (!tab.url) continue;
			const norm = normalizeUrl(tab.url);
			if (!norm) continue;

			let group = map.get(norm);
			if (!group) {
				group = {
					normalizedUrl: norm,
					displayUrl: tab.url,
					title: tab.title || tab.url,
					occurrences: [],
					activeCount: 0,
					sessionCount: 0,
				};
				map.set(norm, group);
			}

			if (tab.title && (!group.title || group.title === group.displayUrl)) {
				group.title = tab.title;
			}
			group.occurrences.push({
				type: "session",
				sourceTitle: session.title || "Untitled Session",
				sessionId: session.id,
				sessionTabId: tab.id,
				title: tab.title || tab.url,
				url: tab.url,
			});
			group.sessionCount++;
		}
	}

	return Array.from(map.values())
		.filter((g) => g.occurrences.length >= 2)
		.sort((a, b) => b.occurrences.length - a.occurrences.length);
}

/**
 * Chrome tab ids to close so each duplicated URL keeps one open tab: the
 * active tab when one of them is active, otherwise the first.
 */
export function planCloseDuplicateTabs(
	groups: readonly DuplicateGroup[],
): number[] {
	const tabIdsToRemove: number[] = [];
	for (const group of groups) {
		const activeOccs = group.occurrences.filter(
			(o) => o.type === "active" && typeof o.tabId === "number",
		);
		if (activeOccs.length > 1) {
			// Keep current active tab if one is active, otherwise keep the first one
			const activeIdx = activeOccs.findIndex((o) => o.active);
			const keep = activeIdx >= 0 ? activeOccs[activeIdx] : activeOccs[0];
			for (const occ of activeOccs) {
				if (occ !== keep && typeof occ.tabId === "number") {
					tabIdsToRemove.push(occ.tabId);
				}
			}
		}
	}
	return tabIdsToRemove;
}

/** The writes that remove repeated URLs inside each session. */
export interface SessionDedupPlan {
	/** New tab lists by session id, only for sessions that change */
	patches: Map<string, { tabs: TabItem[] }>;
	/** Tabs removed across all sessions */
	removedCount: number;
}

/**
 * Keeps the first tab of every normalized URL within each session (so none
 * ends up empty); duplicates across different sessions are left alone.
 */
export function planSessionDedup(
	sessions: readonly Session[],
): SessionDedupPlan {
	let removedCount = 0;
	const patches = new Map<string, { tabs: TabItem[] }>();

	for (const session of sessions) {
		const seenUrls = new Set<string>();
		const uniqueTabs: TabItem[] = [];
		let changed = false;

		for (const tab of session.tabs) {
			const norm = normalizeUrl(tab.url);
			if (seenUrls.has(norm)) {
				changed = true;
				removedCount++;
			} else {
				seenUrls.add(norm);
				uniqueTabs.push(tab);
			}
		}

		if (changed) patches.set(session.id, { tabs: uniqueTabs });
	}

	return { patches, removedCount };
}
