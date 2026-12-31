import { shallowRef } from "vue";
import { type MessageKey, t, tn } from "../i18n";
import type { Session, TabItem } from "../types/session";
import { cleanUrl, loadUrlCleaner, stripCommonTracking } from "./cleanPref";
import { hashRouteKey } from "./hashRoute";

/**
 * Duplicate-URL detection across the live window and saved sessions
 * (the rail's Duplicates count and the Duplicates view). Pure functions
 * over a shared key cache (`normalizeUrl`).
 */

export interface DuplicateOccurrence {
	type: "active" | "session";
	sourceTitle: string;
	sessionId?: string;
	windowId?: number; // Window of an open tab
	tabId?: number; // Chrome Tab ID for open tabs
	sessionTabId?: string; // Session TabItem ID for session tabs
	/** When the session holding a saved copy was saved */
	sessionCreatedAt?: number;
	title: string;
	url: string;
	favIconUrl?: string;
	active?: boolean;
	/** A saved copy the user starred */
	starred?: boolean;
	/** A saved copy with a note */
	hasNote?: boolean;
	/** A saved copy whose session is pinned */
	sessionPinned?: boolean;
	/** A saved copy whose session is starred */
	sessionStarred?: boolean;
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

/**
 * Keys `normalizeUrl` is sure to keep: the cache holds this many recent URLs
 * and up to as many older ones, so a page whose sessions hold up to this many
 * distinct URLs recounts entirely from cache.
 */
export const NORMALIZE_CACHE_LIMIT = 10_000;

/**
 * Most catalog passes the key warm-up spends in one page's life (~5-8 s of
 * CPU in idle slices). Past it, new URLs keep their built-in-strip key, so a
 * page with more distinct URLs than the cache holds cannot recount, re-queue
 * and recount again forever.
 */
const KEYING_BUDGET = 5 * NORMALIZE_CACHE_LIMIT;

// Longest run of catalog passes before the key warm-up yields to the page
const WARM_SLICE_MS = 8;

/*
 * Keys and their cost. One catalog pass (`cleanUrl` once the ClearURLs,
 * Brave and Firefox rules load) costs ~0.1-0.2 ms per URL, so keying a large
 * index synchronously would put a 0.3 s+ long task in the badge recount or
 * opening the Duplicates view. `normalizeUrl` therefore never runs the catalogs
 * itself. It returns the URL's cached catalog key, or else its built-in-strip
 * key (the common click IDs only, ~1 µs) and queues the URL. The queue is
 * keyed in slices of at most `WARM_SLICE_MS`, a task each; then, if any key
 * changed, `duplicateKeyEpoch` bumps so that computeds and the badge that
 * read it count again, from the cache.
 *
 * A built-in-strip key only ever splits URLs the catalog key would merge, so
 * a count taken before the warm-up ends can miss duplicates but never makes
 * one up.
 */
let recentKeys = new Map<string, string>();
let olderKeys = new Map<string, string>();
const queued = new Set<string>();
let keyed = 0;
let warming: Promise<void> | null = null;
const keyEpoch = shallowRef(0);

/**
 * Changes when queued URLs get catalog keys that differ from the ones
 * `normalizeUrl` returned before. `normalizeUrl` reads it, so a computed built
 * from keys re-runs then; an idle recount (the header badge) watches it.
 */
export function duplicateKeyEpoch(): number {
	return keyEpoch.value;
}

/** Resolves once every URL queued so far has its catalog key */
export function duplicateKeysReady(): Promise<void> {
	return warming ?? Promise.resolve();
}

// Two generations: a full `recentKeys` becomes `olderKeys` (dropping the
// previous one), and a hit in `olderKeys` moves back to `recentKeys`. Unlike
// clearing or FIFO, which miss every URL of a scan larger than the cache, a
// recount of up to NORMALIZE_CACHE_LIMIT URLs misses only right after a
// rotation, and then fits in `recentKeys`.
function remember(url: string, key: string): void {
	if (recentKeys.size >= NORMALIZE_CACHE_LIMIT) {
		olderKeys = recentKeys;
		recentKeys = new Map();
	}
	// Most keys equal the URL: keep one string for both
	recentKeys.set(url, key === url ? url : key);
}

function cachedKey(url: string): string | undefined {
	const recent = recentKeys.get(url);
	if (recent !== undefined) return recent;
	const older = olderKeys.get(url);
	if (older !== undefined) remember(url, older);
	return older;
}

const nextTask = () => new Promise((resolve) => setTimeout(resolve));

function builtinClean(url: string): string {
	return /^https?:/i.test(url) ? stripCommonTracking(url) : url;
}

function warmQueued(): Promise<void> {
	warming ??= (async () => {
		await nextTask();
		// Resolves once `cleanUrl` uses the catalogs, or once loading them
		// failed (then the built-in strip's key is the one kept)
		await loadUrlCleaner();
		let changed = false;
		while (queued.size > 0) {
			const sliceEnd = performance.now() + WARM_SLICE_MS;
			for (const url of queued) {
				queued.delete(url);
				keyed++;
				const key = parseNormalizedUrl(url, cleanUrl);
				if (key !== parseNormalizedUrl(url, builtinClean)) changed = true;
				remember(url, key);
				if (performance.now() >= sliceEnd) break;
			}
			if (queued.size > 0) await nextTask();
		}
		warming = null;
		if (changed) keyEpoch.value++;
	})();
	return warming;
}

/**
 * Normalizes a URL for comparison (the duplicate key):
 * - Trims whitespace
 * - Strips tracking params and unwraps redirect wrappers (`cleanUrl`), so
 *   URLs that differ only in `utm_*`, `fbclid`, … are duplicates
 * - Parses URL to lowercase hostname
 * - Strips the hash, unless it is a client-side route (`#/inbox/1`)
 * - Strips trailing slashes
 *
 * Only the key is cleaned: groups keep each tab's original URL, and closing
 * or removing duplicates acts on those.
 *
 * Synchronous and cheap: a URL without a catalog key yet gets its
 * built-in-strip key and is queued for one (see above).
 */
export function normalizeUrl(rawUrl: string): string {
	keyEpoch.value; // Tracked: keys change when the warm-up lands
	const cached = cachedKey(rawUrl);
	if (cached !== undefined) return cached;
	const key = parseNormalizedUrl(rawUrl, builtinClean);
	if (!/^https?:/i.test(rawUrl.trim())) {
		// The catalogs leave other schemes alone: this key is final
		remember(rawUrl, key);
	} else if (keyed + queued.size < KEYING_BUDGET) {
		queued.add(rawUrl);
		void warmQueued();
	}
	return key;
}

function parseNormalizedUrl(
	rawUrl: string,
	clean: (url: string) => string,
): string {
	if (!rawUrl) return "";
	const trimmed = clean(rawUrl.trim());
	const route = hashRouteKey(trimmed);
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
		return res + route;
	} catch {
		let url = trimmed;
		const hashIdx = url.indexOf("#");
		if (hashIdx !== -1) {
			url = url.slice(0, hashIdx);
		}
		while (url.endsWith("/")) {
			url = url.slice(0, -1);
		}
		return url.toLowerCase() + route;
	}
}

/** The fields the scan reads from an open tab (live `chrome.tabs.Tab` or slim) */
export interface OpenTabLike {
	id?: number;
	windowId?: number;
	url?: string;
	title?: string;
	favIconUrl?: string;
	active?: boolean;
}

/** Names the window an open tab is in, for its occurrence's badge */
export type WindowTitleOf = (windowId: number | undefined) => string;

const DEFAULT_OPEN_TITLE: WindowTitleOf = () => t("shared_activeWindow");

/**
 * How many URLs appear 2 or more times across open tabs (of every window)
 * and saved sessions: `computeDuplicateGroups(...).length` without
 * building the groups, for the idle badge count.
 */
export function countDuplicateGroups(
	openTabs: readonly OpenTabLike[] = [],
	sessions: readonly Session[] = [],
): number {
	// The badge only needs how many links repeat: no occurrence objects
	const seen = new Map<string, number>();
	let groups = 0;
	const add = (url: string | undefined) => {
		if (!url) return;
		const norm = normalizeUrl(url);
		if (!norm) return;
		const n = (seen.get(norm) ?? 0) + 1;
		seen.set(norm, n);
		if (n === 2) groups++;
	};
	for (const tab of openTabs) add(tab.url);
	for (const session of sessions) {
		for (const tab of session.tabs) add(tab.url);
	}
	return groups;
}

/**
 * Scans open tabs (of every window) and saved sessions to find duplicate
 * URLs that appear 2 or more times across open tabs or saved sessions,
 * most repeated first (the Duplicates view).
 * `windowTitle` names each open tab's window (default "Active Window").
 */
export function computeDuplicateGroups(
	openTabs: readonly OpenTabLike[] = [],
	sessions: readonly Session[] = [],
	windowTitle: WindowTitleOf = DEFAULT_OPEN_TITLE,
): DuplicateGroup[] {
	const map = new Map<string, DuplicateGroup>();
	// One name per window, not per tab (a derived name scans the window)
	const titles = new Map<number | undefined, string>();
	const titleOf = (windowId: number | undefined) => {
		let title = titles.get(windowId);
		if (title === undefined) {
			title = windowTitle(windowId);
			titles.set(windowId, title);
		}
		return title;
	};

	// 1. Scan open tabs
	for (const tab of openTabs) {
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
			sourceTitle: titleOf(tab.windowId),
			windowId: tab.windowId,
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
				sourceTitle: session.title || t("shared_untitledSession"),
				sessionId: session.id,
				sessionTabId: tab.id,
				sessionCreatedAt: session.createdAt,
				title: tab.title || tab.url,
				url: tab.url,
				starred: tab.starred || undefined,
				hasNote: !!tab.note || undefined,
				sessionPinned: session.pinned || undefined,
				sessionStarred: session.starred || undefined,
			});
			group.sessionCount++;
		}
	}

	return Array.from(map.values())
		.filter((g) => g.occurrences.length >= 2)
		.sort((a, b) => b.occurrences.length - a.occurrences.length);
}

const isOpenTab = (o: DuplicateOccurrence) =>
	o.type === "active" && typeof o.tabId === "number";

const isSavedCopy = (o: DuplicateOccurrence) =>
	o.type === "session" && !!o.sessionId && !!o.sessionTabId;

/**
 * A saved copy "Keep one" never removes: starred, noted, or in a pinned or
 * starred session (so such a session is never emptied by it). It can still
 * be removed on its own.
 */
export function isProtectedCopy(o: DuplicateOccurrence): boolean {
	return (
		isSavedCopy(o) &&
		!!(o.starred || o.hasNote || o.sessionPinned || o.sessionStarred)
	);
}

/** What makes a saved copy protected, as the Duplicates view names it */
export type CopyAnnotation = "starred" | "noted" | "pinned";

const ANNOTATION_ORDER: readonly CopyAnnotation[] = [
	"starred",
	"noted",
	"pinned",
];

/** The annotated copies "Keep one" leaves besides the one it keeps */
export interface KeptAnnotatedCopies {
	count: number;
	/** What they carry (a starred session counts as starred), in a fixed order */
	kinds: CopyAnnotation[];
}

/**
 * The protected copies (`isProtectedCopy`) "Keep one" would leave in the
 * group besides the copy it keeps (`keptOccurrence`): the ones that make it
 * keep more than one.
 */
export function keptAnnotatedCopies(
	group: DuplicateGroup,
): KeptAnnotatedCopies {
	const keep = keptOccurrence(group);
	const found = new Set<CopyAnnotation>();
	let count = 0;
	for (const occ of group.occurrences) {
		if (occ === keep || !isProtectedCopy(occ)) continue;
		count++;
		if (occ.starred || occ.sessionStarred) found.add("starred");
		if (occ.hasNote) found.add("noted");
		if (occ.sessionPinned) found.add("pinned");
	}
	return { count, kinds: ANNOTATION_ORDER.filter((k) => found.has(k)) };
}

const ANNOTATION_KEYS = {
	starred: "shared_annotationStarred",
	noted: "shared_annotationNoted",
	pinned: "shared_annotationPinned",
} as const satisfies Record<CopyAnnotation, MessageKey>;

/** "Kept 2 annotated copies (starred, noted)"; "" when there are none */
export function describeKeptAnnotated({
	count,
	kinds,
}: KeptAnnotatedCopies): string {
	if (count === 0) return "";
	const names = kinds.map((k) => t(ANNOTATION_KEYS[k]));
	return tn(
		"shared_keptAnnotated",
		count,
		names.join(t("shared_listSeparator")),
	);
}

/** The open tab a group keeps: the active one if any is, else the first */
function keptOpenTab(group: DuplicateGroup): DuplicateOccurrence | undefined {
	const open = group.occurrences.filter(isOpenTab);
	return open.find((o) => o.active) ?? open[0];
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
		const keep = keptOpenTab(group);
		for (const occ of group.occurrences) {
			if (occ !== keep && isOpenTab(occ)) {
				tabIdsToRemove.push(occ.tabId as number);
			}
		}
	}
	return tabIdsToRemove;
}

/**
 * The copy "Keep one" keeps of a link: its open tab (see
 * `planCloseDuplicateTabs`) when it is open, otherwise the saved copy of the
 * most recently saved session (the first listed on a tie), preferring a
 * protected copy (`isProtectedCopy`), which stays anyway.
 */
export function keptOccurrence(
	group: DuplicateGroup,
): DuplicateOccurrence | undefined {
	const open = keptOpenTab(group);
	if (open) return open;
	let kept: DuplicateOccurrence | undefined;
	for (const occ of group.occurrences) {
		if (!isSavedCopy(occ)) continue;
		const better =
			!kept ||
			(isProtectedCopy(occ) && !isProtectedCopy(kept)) ||
			(isProtectedCopy(occ) === isProtectedCopy(kept) &&
				(occ.sessionCreatedAt ?? 0) > (kept.sessionCreatedAt ?? 0));
		if (better) kept = occ;
	}
	return kept;
}

/** How many copies "Keep one" would close or remove from the group */
export function keepOneRemovals(group: DuplicateGroup): number {
	const keep = keptOccurrence(group);
	let n = 0;
	for (const occ of group.occurrences) {
		if (occ === keep || isProtectedCopy(occ)) continue;
		if (isOpenTab(occ) || isSavedCopy(occ)) n++;
	}
	return n;
}

/** What keeping one copy of some links removes */
export interface KeepOnePlan {
	/** Open tabs to close */
	closeTabIds: number[];
	/** Saved tabs to remove (`TabItem` ids), by session id */
	savedTabIds: Map<string, Set<string>>;
	/** Saved copies removed, across all sessions */
	savedCount: number;
	/** Saved copies left in place as protected (`isProtectedCopy`) */
	protectedCount: number;
}

/**
 * Keeps one copy of each group's link (`keptOccurrence`): every other open
 * tab closes and every other saved copy goes, in whatever session it is,
 * except protected ones (`isProtectedCopy`), which stay.
 */
export function planKeepOne(groups: readonly DuplicateGroup[]): KeepOnePlan {
	const closeTabIds: number[] = [];
	const savedTabIds = new Map<string, Set<string>>();
	let savedCount = 0;
	let protectedCount = 0;
	for (const group of groups) {
		const keep = keptOccurrence(group);
		for (const occ of group.occurrences) {
			if (occ === keep) continue;
			if (isProtectedCopy(occ)) {
				protectedCount++;
			} else if (isOpenTab(occ)) {
				closeTabIds.push(occ.tabId as number);
			} else if (isSavedCopy(occ)) {
				const sessionId = occ.sessionId as string;
				let ids = savedTabIds.get(sessionId);
				if (!ids) {
					ids = new Set();
					savedTabIds.set(sessionId, ids);
				}
				if (!ids.has(occ.sessionTabId as string)) {
					ids.add(occ.sessionTabId as string);
					savedCount++;
				}
			}
		}
	}
	return { closeTabIds, savedTabIds, savedCount, protectedCount };
}

/** The writes that drop saved tabs from their sessions */
export interface SessionRemovalPlan {
	/** New tab lists of the sessions that keep some tabs */
	patches: Map<string, { tabs: TabItem[] }>;
	/**
	 * Sessions left with no tab, to delete: no session is ever kept empty,
	 * as removing a row (or a batch) deletes the session it empties
	 */
	emptied: string[];
}

/** Drops `tabIds` (by session id) from `sessions`. */
export function planSessionRemoval(
	sessions: readonly Session[],
	tabIds: ReadonlyMap<string, ReadonlySet<string>>,
): SessionRemovalPlan {
	const patches = new Map<string, { tabs: TabItem[] }>();
	const emptied: string[] = [];
	for (const session of sessions) {
		const ids = tabIds.get(session.id);
		if (!ids || ids.size === 0) continue;
		const tabs = session.tabs.filter((t) => !ids.has(t.id));
		if (tabs.length === session.tabs.length) continue;
		if (tabs.length === 0) emptied.push(session.id);
		else patches.set(session.id, { tabs });
	}
	return { patches, emptied };
}

/** The writes that remove repeated URLs inside each session. */
export interface SessionDedupPlan {
	/** New tab lists by session id, only for sessions that change */
	patches: Map<string, { tabs: TabItem[] }>;
	/** Tabs removed across all sessions */
	removedCount: number;
}

/** A saved tab the user starred or wrote a note on */
const isAnnotatedTab = (tab: TabItem) => !!(tab.starred || tab.note);

/**
 * Keeps one tab of every normalized URL within each session (so none ends up
 * empty): the first, or, when some are starred or noted, all of those, as
 * "Keep one" does. Duplicates across different sessions are left alone.
 */
export function planSessionDedup(
	sessions: readonly Session[],
): SessionDedupPlan {
	let removedCount = 0;
	const patches = new Map<string, { tabs: TabItem[] }>();

	for (const session of sessions) {
		const annotatedUrls = new Set<string>();
		for (const tab of session.tabs) {
			if (isAnnotatedTab(tab)) annotatedUrls.add(normalizeUrl(tab.url));
		}
		const seenUrls = new Set<string>();
		const uniqueTabs: TabItem[] = [];
		let changed = false;

		for (const tab of session.tabs) {
			const norm = normalizeUrl(tab.url);
			const drop = annotatedUrls.has(norm)
				? !isAnnotatedTab(tab)
				: seenUrls.has(norm);
			if (drop) {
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
