/**
 * Names for sessions and windows that the user has not named. Pure and free
 * of DOM globals: the service worker imports it.
 */

import { t } from "../i18n";

/** The fields naming reads from a stored tab or a live `chrome.tabs.Tab`. */
export interface NamingTab {
	url?: string;
	title?: string;
	/** Chrome's group id; -1 (`TAB_GROUP_ID_NONE`) or absent means ungrouped */
	groupId?: number;
	/** The group's title as stored on the tab, used when `groups` lacks it */
	groupTitle?: string;
}

/** The fields naming reads from a stored or live tab group. */
export interface NamingGroup {
	id: number;
	title?: string;
}

export interface NamingOptions {
	groups?: readonly NamingGroup[];
}

/** How many hosts a title lists before summarising the rest as "+N". */
const LISTED_HOSTS = 2;

/** The bucket a local hour falls in: 05–11, 12–16, 17–21, 22–04. */
export function timeOfDayLabel(at: number): string {
	const hour = new Date(at).getHours();
	if (hour >= 5 && hour < 12) return t("shared_timeOfDayMorning");
	if (hour >= 12 && hour < 17) return t("shared_timeOfDayAfternoon");
	if (hour >= 17 && hour < 22) return t("shared_timeOfDayEvening");
	return t("shared_timeOfDayNight");
}

/** A titled tab group that holds at least half of `tabs`, or undefined. */
function dominantGroupTitle(
	tabs: readonly NamingTab[],
	groups: readonly NamingGroup[] | undefined,
): string | undefined {
	const counts = new Map<number, number>();
	const titles = new Map<number, string>();
	for (const g of groups ?? []) {
		const title = g.title?.trim();
		if (title) titles.set(g.id, title);
	}
	for (const t of tabs) {
		const id = t.groupId;
		if (typeof id !== "number" || id < 0) continue;
		counts.set(id, (counts.get(id) ?? 0) + 1);
		const fallback = t.groupTitle?.trim();
		if (fallback && !titles.has(id)) titles.set(id, fallback);
	}
	let best: string | undefined;
	let bestCount = 0;
	for (const [id, count] of counts) {
		const title = titles.get(id);
		if (title && count > bestCount) {
			best = title;
			bestCount = count;
		}
	}
	return best !== undefined && bestCount * 2 >= tabs.length ? best : undefined;
}

/**
 * A web URL's host without a leading "www.", or "" for any other URL.
 * Browser and extension pages (chrome://newtab, chrome-extension://<id>)
 * parse with a "host" too, but it names no site, so they never count.
 */
function hostOf(url: string | undefined): string {
	if (!url) return "";
	try {
		const u = new URL(url);
		if (u.protocol !== "http:" && u.protocol !== "https:") return "";
		return u.hostname.replace(/^www\./, "");
	} catch {
		return "";
	}
}

/** "a.com, b.com +3": the most common hosts first, ties in tab order. */
function hostSummary(tabs: readonly NamingTab[]): string | undefined {
	const counts = new Map<string, number>();
	for (const t of tabs) {
		const host = hostOf(t.url);
		if (host) counts.set(host, (counts.get(host) ?? 0) + 1);
	}
	if (counts.size === 0) return undefined;
	// Map keeps insertion order and the sort is stable: ties stay in tab order
	const hosts = [...counts].sort((a, b) => b[1] - a[1]).map(([host]) => host);
	const listed = hosts.slice(0, LISTED_HOSTS).join(", ");
	const rest = hosts.length - LISTED_HOSTS;
	return rest > 0 ? `${listed} +${rest}` : listed;
}

/**
 * The title Tabist gives a session the user did not name, by priority:
 * 1. the title of a tab group holding at least half of the tabs;
 * 2. a single tab's own title;
 * 3. the two most common hosts, plus "+N" more hosts;
 * 4. the time of day `createdAt` falls in ("Morning", "Evening", ...).
 */
export function deriveSessionTitle(
	tabs: readonly NamingTab[],
	createdAt: number,
	{ groups }: NamingOptions = {},
): string {
	if (tabs.length > 0) {
		const groupTitle = dominantGroupTitle(tabs, groups);
		if (groupTitle) return groupTitle;
	}
	if (tabs.length === 1) {
		const title = tabs[0].title?.trim();
		if (title) return title;
	}
	return hostSummary(tabs) ?? timeOfDayLabel(createdAt);
}

/** The name of a live window, derived the same way as a session title. */
export function deriveWindowName(
	tabs: readonly NamingTab[],
	options: NamingOptions = {},
	now = Date.now(),
): string {
	return deriveSessionTitle(tabs, now, options);
}
