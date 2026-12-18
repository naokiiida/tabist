import { t } from "../i18n";
import type { Session, TabItem } from "../types/session";
import { toLocalDateKey } from "./date";
import { monthYearLong, weekdayLong } from "./dateNames";

/**
 * Which bucket a timeline group is. Match on this, not on `label`: the
 * days of this week are all `week`, each labelled with its weekday.
 */
export type TimelineGroupKind =
	| "pinned"
	| "last-night"
	| "today"
	| "yesterday"
	| "week"
	| "month";

export interface TimelineGroup {
	id: string;
	kind: TimelineGroupKind;
	label: string;
	sessions: Session[];
	timestamp?: number;
	/** Total tabs across `sessions`, counted once when grouping */
	tabCount: number;
}

export type SessionFilter = "all" | "active" | "pinned" | "nightly" | "starred";

export interface SessionQuery {
	filter: SessionFilter;
	tag: string | null;
	/** Inclusive local YYYY-MM-DD bounds; empty means unbounded */
	dateFrom: string;
	dateTo: string;
	/** Trimmed, lower-cased search text */
	search: string;
}

// Sessions are replaced, never mutated, so per-object caches stay valid and
// are collected with the session. "\0" can't be typed into the search box,
// so joining fields with it never creates a match across two fields.
const sessionText = new WeakMap<Session, string>();
const tabText = new WeakMap<TabItem, string>();

/** Lower-cased title, tags and every tab's title and URL. */
function sessionSearchText(session: Session): string {
	let text = sessionText.get(session);
	if (text === undefined) {
		const parts = [session.title, ...session.tags];
		for (const t of session.tabs) parts.push(t.title, t.url);
		text = parts.join("\0").toLowerCase();
		sessionText.set(session, text);
	}
	return text;
}

/** True when the session's own title or one of its tags contains `query`. */
export function sessionOwnMatches(session: Session, query: string): boolean {
	return (
		session.title.toLowerCase().includes(query) ||
		session.tags.some((t) => t.toLowerCase().includes(query))
	);
}

/** True when the tab's title, URL or note contains the lower-cased `query`. */
export function tabMatches(tab: TabItem, query: string): boolean {
	let text = tabText.get(tab);
	if (text === undefined) {
		text = `${tab.title}\0${tab.url}\0${tab.note ?? ""}`.toLowerCase();
		tabText.set(tab, text);
	}
	return text.includes(query);
}

/**
 * The title a card shows. Auto-named nightly snapshots drop to their window
 * part ("Window 2"): the group heading and moon already say "nightly".
 */
export function sessionDisplayTitle(
	session: Pick<Session, "title" | "isNightly" | "isExplicitlyNamed">,
): string {
	const { title, isNightly, isExplicitlyNamed } = session;
	if (!isNightly || isExplicitlyNamed) return title;
	return title.match(/\((Window \d+)\)\s*$/)?.[1] ?? title;
}

export function isStarredSession(session: Session): boolean {
	return !!session.starred || session.tabs.some((t) => t.starred);
}

export function filterSessions(
	sessions: Session[],
	{ filter, tag, dateFrom, dateTo, search }: SessionQuery,
): Session[] {
	const hasDate = !!(dateFrom || dateTo);
	return sessions.filter((session) => {
		if (filter === "pinned" && !session.pinned) return false;
		if (filter === "nightly" && !session.isNightly) return false;
		if (filter === "starred" && !isStarredSession(session)) return false;
		if (tag && !session.tags.includes(tag)) return false;
		if (hasDate) {
			const day = toLocalDateKey(session.createdAt);
			if (dateFrom && day < dateFrom) return false;
			if (dateTo && day > dateTo) return false;
		}
		return !search || sessionSearchText(session).includes(search);
	});
}

export function countTabs(sessions: readonly Session[]): number {
	let n = 0;
	for (const s of sessions) n += s.tabs.length;
	return n;
}

const DAY = 24 * 60 * 60 * 1000;
const HOUR = 60 * 60 * 1000;

/**
 * Chronological buckets: Pinned, Last Night / Today, Yesterday, one group
 * per weekday for 2–6 days ago ("Thursday"), This Week (7 days ago), then
 * one group per month. Empty buckets are omitted.
 */
export function groupSessions(
	sessions: readonly Session[],
	now = new Date(),
): TimelineGroup[] {
	const startOfToday = new Date(
		now.getFullYear(),
		now.getMonth(),
		now.getDate(),
	).getTime();
	// Calendar midnights, not 24h steps: across a 25-hour daylight-saving day
	// a fixed step would drop yesterday's first hour into "This Week"
	const startOfYesterday = new Date(
		now.getFullYear(),
		now.getMonth(),
		now.getDate() - 1,
	).getTime();
	const startOfThisWeek = new Date(
		now.getFullYear(),
		now.getMonth(),
		now.getDate() - 7,
	).getTime();
	// The 03:00 nightly snapshot belongs to "last night", not "today"
	const lastNightStart = startOfToday - 6 * HOUR;
	const lastNightCutoff = startOfToday + 6 * HOUR;

	const group = (
		id: string,
		kind: TimelineGroupKind,
		label: string,
		timestamp: number,
	): TimelineGroup => ({
		id,
		kind,
		label,
		sessions: [],
		timestamp,
		tabCount: 0,
	});
	const add = (g: TimelineGroup, s: Session) => {
		g.sessions.push(s);
		g.tabCount += s.tabs.length;
	};

	const pinned = group(
		"group-pinned",
		"pinned",
		t("shared_groupPinned"),
		now.getTime() + DAY,
	);
	const dateGroups = [
		group(
			"group-last-night",
			"last-night",
			t("shared_groupLastNight"),
			startOfToday + 1,
		),
		group("group-today", "today", t("shared_today"), startOfToday),
		group(
			"group-yesterday",
			"yesterday",
			t("shared_yesterday"),
			startOfYesterday,
		),
	];
	// Days 2–6 ago, newest first, each named by its weekday; created lazily
	const weekdays: (TimelineGroup | undefined)[] = [];
	const thisWeek = group(
		"group-this-week",
		"week",
		t("shared_groupThisWeek"),
		startOfThisWeek,
	);
	const older = new Map<string, TimelineGroup>();

	for (const s of sessions) {
		if (s.pinned) {
			add(pinned, s);
		} else if (
			s.isNightly &&
			s.createdAt >= lastNightStart &&
			s.createdAt < lastNightCutoff
		) {
			add(dateGroups[0], s);
		} else if (s.createdAt >= startOfToday) {
			add(dateGroups[1], s);
		} else if (s.createdAt >= startOfYesterday) {
			add(dateGroups[2], s);
		} else if (s.createdAt >= startOfThisWeek) {
			// Calendar days, so a daylight-saving shift cannot move a session
			// to the neighbouring weekday
			const d = new Date(s.createdAt);
			const dayStart = new Date(
				d.getFullYear(),
				d.getMonth(),
				d.getDate(),
			).getTime();
			const daysAgo = Math.round((startOfToday - dayStart) / DAY);
			if (daysAgo >= 2 && daysAgo <= 6) {
				let g = weekdays[daysAgo];
				if (!g) {
					g = group(
						`group-day-${toLocalDateKey(dayStart)}`,
						"week",
						weekdayLong(d),
						dayStart,
					);
					weekdays[daysAgo] = g;
				}
				add(g, s);
			} else {
				add(thisWeek, s);
			}
		} else {
			const d = new Date(s.createdAt);
			const key = `${d.getFullYear()}-${d.getMonth() + 1}`;
			let g = older.get(key);
			if (!g) {
				g = group(
					`group-${key}`,
					"month",
					monthYearLong(d.getFullYear(), d.getMonth()),
					new Date(d.getFullYear(), d.getMonth(), 1).getTime(),
				);
				older.set(key, g);
			}
			add(g, s);
		}
	}

	// Last night's snapshot leads the morning; once you have started a new
	// session today (or after noon) it drops below Today
	if (dateGroups[1].sessions.length > 0 || now.getHours() >= 12) {
		const [lastNight, today] = dateGroups;
		dateGroups[0] = today;
		dateGroups[1] = { ...lastNight, timestamp: startOfToday - 1 };
	}

	return [
		pinned,
		...dateGroups,
		...weekdays.filter((g) => g !== undefined),
		thisWeek,
		...older.values(),
	].filter((g) => g.sessions.length > 0);
}

/** Structural equality for JSON-like data (storage values, chrome.tabs.Tab). */
export function deepEqual(a: unknown, b: unknown): boolean {
	if (a === b) return true;
	if (
		typeof a !== "object" ||
		typeof b !== "object" ||
		a === null ||
		b === null
	) {
		return false;
	}
	if (Array.isArray(a)) {
		if (!Array.isArray(b) || a.length !== b.length) return false;
		for (let i = 0; i < a.length; i++) {
			if (!deepEqual(a[i], b[i])) return false;
		}
		return true;
	}
	if (Array.isArray(b)) return false;
	const ka = Object.keys(a);
	if (ka.length !== Object.keys(b).length) return false;
	for (const k of ka) {
		if (
			!Object.hasOwn(b, k) ||
			!deepEqual(
				(a as Record<string, unknown>)[k],
				(b as Record<string, unknown>)[k],
			)
		) {
			return false;
		}
	}
	return true;
}

/**
 * Reuses unchanged session objects from `prev` so a storage update that
 * touches one session only re-renders that session's card. Returns `prev`
 * itself when nothing changed.
 */
export function reconcileSessions(prev: Session[], next: Session[]): Session[] {
	const byId = new Map(prev.map((s) => [s.id, s]));
	let same = prev.length === next.length;
	const out = next.map((s, i) => {
		const old = byId.get(s.id);
		const kept = old && deepEqual(old, s) ? old : s;
		if (kept !== prev[i]) same = false;
		return kept;
	});
	return same ? prev : out;
}
