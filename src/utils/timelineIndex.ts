import { CARD_CHROME_HEIGHT, ROW_HEIGHT } from "../timeline/layout";
import type { Session } from "../types/session";
import { toLocalDateKey } from "./date";
import { anchorScrollTop } from "./scrubIndex";
import type { TimelineGroup, TimelineGroupKind } from "./sessions";

/**
 * The scrobbler's anchors: one per local day of the feed (per run of a day
 * inside a group, since "Last Night" can repeat Today's date), plus one for
 * Pinned. Pure: the caller measures the DOM and hands the numbers in.
 */

/** Anchor key of the pinned group (the others are local `YYYY-MM-DD` days) */
export const PINNED_ANCHOR = "pinned";

/**
 * Estimated feed layout for content that is not mounted yet, in px. A card
 * matches `useFeedMount`'s spacer (`layout.ts`: header and padding plus one
 * row per tab); a group adds its heading (`.group-milestone-header`) and the
 * gap above it.
 */
export const EST_GROUP_HEADING_HEIGHT = 29;
export const EST_GROUP_GAP = 20;

/**
 * Which labels win when they collide on the rail: lower first. Relative
 * days (Pinned, Last Night, Today, Yesterday), then the start of a year, of
 * a month, Mondays, and any other day.
 */
export const LabelPriority = {
	relative: 0,
	year: 1,
	month: 2,
	monday: 3,
	day: 4,
} as const;
export type LabelPriority = (typeof LabelPriority)[keyof typeof LabelPriority];

export interface DayAnchor {
	/** `pinned`, or the local day as `YYYY-MM-DD` (the cards' `data-day`) */
	key: string;
	groupId: string;
	kind: TimelineGroupKind;
	/** The day's local midnight; null for Pinned */
	day: number | null;
	/** The first session of the day, in feed order */
	sessionId: string;
	/** Its index among the feed's sessions (in feed order) */
	sessionIndex: number;
	/** True when the day opens its group: the group heading is the anchor */
	firstInGroup: boolean;
	sessionCount: number;
	tabCount: number;
	/** Short rail label ("Today", "Thu", "Nov", "2025", "Nov 23") */
	label: string;
	priority: LabelPriority;
	/** Bubble title: "Today", "Pinned", "Tue, Nov 10" (", 2025" in other years) */
	title: string;
	/** `YYYY-MM` for PageUp/PageDown; `pinned` for Pinned */
	month: string;
	/** Estimated y of the anchor, from the feed's top (px) */
	estTop: number;
}

export interface TimelineAnchors {
	anchors: DayAnchor[];
	/** Estimated top of every session's card from the feed's top, feed order */
	estCardTops: Float64Array;
}

const dayKeys = new WeakMap<Session, string>();

/**
 * The anchor a session's card belongs to: `pinned` in the pinned group,
 * else its local day. Cached per session (sessions are replaced, never
 * mutated).
 */
export function anchorKey(
	group: Pick<TimelineGroup, "kind">,
	session: Session,
): string {
	if (group.kind === "pinned") return PINNED_ANCHOR;
	let key = dayKeys.get(session);
	if (key === undefined) {
		key = toLocalDateKey(session.createdAt);
		dayKeys.set(session, key);
	}
	return key;
}

/** Estimated height of a card (header, padding, one row per tab). */
export function estimatedCardHeight(session: Session): number {
	return CARD_CHROME_HEIGHT + Math.max(1, session.tabs.length) * ROW_HEIGHT;
}

const RELATIVE: Partial<
	Record<TimelineGroupKind, { label: string; title: string }>
> = {
	pinned: { label: "Pin", title: "Pinned" },
	"last-night": { label: "Night", title: "Last Night" },
	today: { label: "Today", title: "Today" },
	yesterday: { label: "Yest", title: "Yesterday" },
};

// en-US short names (as the feed's headings), without an Intl call per day
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = [
	"Jan",
	"Feb",
	"Mar",
	"Apr",
	"May",
	"Jun",
	"Jul",
	"Aug",
	"Sep",
	"Oct",
	"Nov",
	"Dec",
];

/** "Tue, Nov 10", with ", 2025" outside `thisYear` */
function dayTitle(d: Date, thisYear: number): string {
	const title = `${WEEKDAYS[d.getDay()]}, ${MONTHS[d.getMonth()]} ${d.getDate()}`;
	const year = d.getFullYear();
	return year === thisYear ? title : `${title}, ${year}`;
}

/**
 * The anchors of `groups` (feed order) with their labels and estimated
 * offsets. Year and month labels mark where a new one starts reading down
 * the feed, starting from `now`'s month; relative days keep their own name.
 */
export function buildAnchors(
	groups: readonly TimelineGroup[],
	now = new Date(),
): TimelineAnchors {
	const anchors: DayAnchor[] = [];
	let sessionCount = 0;
	for (const g of groups) sessionCount += g.sessions.length;
	const estCardTops = new Float64Array(sessionCount);

	const thisYear = now.getFullYear();
	let trackYear = thisYear;
	let trackMonth = now.getMonth();

	let y = 0;
	let index = 0;
	for (let gi = 0; gi < groups.length; gi++) {
		const group = groups[gi];
		if (group.sessions.length === 0) continue;
		if (anchors.length > 0) y += EST_GROUP_GAP;
		const groupTop = y;
		y += EST_GROUP_HEADING_HEIGHT;
		const relative = RELATIVE[group.kind];
		const isWeekday = group.id.startsWith("group-day-");

		let current: DayAnchor | null = null;
		for (const session of group.sessions) {
			estCardTops[index] = y;
			const key = anchorKey(group, session);
			if (!current || current.key !== key) {
				const firstInGroup: boolean = current === null;
				let day: number | null = null;
				let month = PINNED_ANCHOR;
				let label = relative?.label ?? "";
				let title = relative?.title ?? "";
				let priority: LabelPriority = LabelPriority.relative;
				if (group.kind !== "pinned") {
					const c = new Date(session.createdAt);
					const d = new Date(c.getFullYear(), c.getMonth(), c.getDate());
					day = d.getTime();
					month = key.slice(0, 7);
					if (!relative) {
						title = dayTitle(d, thisYear);
						const monthShort = MONTHS[d.getMonth()];
						if (d.getFullYear() !== trackYear) {
							label = String(d.getFullYear());
							priority = LabelPriority.year;
						} else if (d.getMonth() !== trackMonth) {
							label = monthShort;
							priority = LabelPriority.month;
						} else {
							label = isWeekday
								? WEEKDAYS[d.getDay()]
								: `${monthShort} ${d.getDate()}`;
							priority =
								d.getDay() === 1 ? LabelPriority.monday : LabelPriority.day;
						}
						trackYear = d.getFullYear();
						trackMonth = d.getMonth();
					}
				}
				current = {
					key,
					groupId: group.id,
					kind: group.kind,
					day,
					sessionId: session.id,
					sessionIndex: index,
					firstInGroup,
					sessionCount: 0,
					tabCount: 0,
					label,
					priority,
					title,
					month,
					estTop: firstInGroup ? groupTop : y,
				};
				anchors.push(current);
			}
			current.sessionCount++;
			current.tabCount += session.tabs.length;
			y += estimatedCardHeight(session);
			index++;
		}
	}
	return { anchors, estCardTops };
}

/** "3 sessions · 41 tabs" */
export function anchorSummary(
	anchor: Pick<DayAnchor, "sessionCount" | "tabCount">,
): string {
	const s = anchor.sessionCount;
	const t = anchor.tabCount;
	return `${s} ${s === 1 ? "session" : "sessions"} · ${t} ${t === 1 ? "tab" : "tabs"}`;
}

/** Where the feed is in the page, as far as the caller could measure it. */
export interface AnchorProbe {
	/** Sessions whose card is in the DOM: a prefix of the feed order */
	mounted: number;
	/** Page y of a mounted anchor: its group's top if it opens the group, else its card's */
	anchorTop(anchor: DayAnchor): number;
	/** Page y of mounted card `i` */
	cardTop(i: number): number;
	/** Page y of the feed's top, used while no card is mounted */
	feedTop: number;
}

/**
 * The scroll position that shows each anchor, ascending. Mounted anchors
 * are measured; the rest are estimated from the last mounted card on, so
 * they land close to where progressive mounting will put them.
 */
export function resolveTops(
	{ anchors, estCardTops }: TimelineAnchors,
	probe: AnchorProbe,
): Float64Array {
	const tops = new Float64Array(anchors.length);
	const last = Math.min(probe.mounted, estCardTops.length) - 1;
	const lastTop = last >= 0 ? probe.cardTop(last) : 0;
	let prev = 0;
	for (let i = 0; i < anchors.length; i++) {
		const a = anchors[i];
		let y: number;
		if (a.sessionIndex <= last) y = probe.anchorTop(a);
		else if (last >= 0) y = lastTop + (a.estTop - estCardTops[last]);
		else y = probe.feedTop + a.estTop;
		// Measured layout only grows downwards; keep the order if it lags
		prev = Math.max(prev, anchorScrollTop(y));
		tops[i] = prev;
	}
	return tops;
}

/**
 * PageUp/PageDown from anchor `from`: down to the first day of the next
 * month; up to the first day of this month, or of the previous one when
 * already there. Pinned counts as a month of its own.
 */
export function monthStep(
	anchors: readonly Pick<DayAnchor, "month">[],
	from: number,
	dir: 1 | -1,
): number {
	const n = anchors.length;
	if (n === 0) return -1;
	const i = Math.min(n - 1, Math.max(0, from));
	const month = anchors[i].month;
	if (dir === 1) {
		let j = i + 1;
		while (j < n && anchors[j].month === month) j++;
		return Math.min(j, n - 1);
	}
	let start = i;
	while (start > 0 && anchors[start - 1].month === month) start--;
	if (start < i) return start;
	if (start === 0) return 0;
	let j = start - 1;
	const prevMonth = anchors[j].month;
	while (j > 0 && anchors[j - 1].month === prevMonth) j--;
	return j;
}
