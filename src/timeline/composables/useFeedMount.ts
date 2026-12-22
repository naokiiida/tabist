import { computed, type Ref, type ShallowRef, shallowRef } from "vue";
import { useProgressiveMount } from "../../composables/useProgressiveMount";
import type { Session } from "../../types/session";
import type { TimelineGroup } from "../../utils/sessions";
import type { FeedMountContext } from "../context/feedMount";
import { type FeedLayout, feedLayout } from "../layout";

/** Mount units of a card: one per row; a card with no tabs still takes one */
function cardUnits(session: Session): number {
	return Math.max(1, session.tabs.length);
}

/** A card of the feed, as far as it is mounted. */
export interface MountedCard {
	session: Session;
	/** Rows to render while the card is still being mounted */
	rowLimit?: number;
}

/**
 * The groups and cards that `limit` mount units cover, in feed order; the
 * last card may be partly mounted.
 */
export function mountedGroups(
	groups: readonly TimelineGroup[],
	limit: number,
): { group: TimelineGroup; cards: MountedCard[] }[] {
	let left = limit;
	const out: { group: TimelineGroup; cards: MountedCard[] }[] = [];
	for (const group of groups) {
		if (left <= 0) break;
		const cards: MountedCard[] = [];
		for (const session of group.sessions) {
			if (left <= 0) break;
			const n = cardUnits(session);
			cards.push(left >= n ? { session } : { session, rowLimit: left });
			left -= n;
		}
		out.push({ group, cards });
	}
	return out;
}

/**
 * Height of the cards and rows `limit` leaves unmounted, so a spacer keeps
 * the page about as tall as it will be: the scrubber and a restored scroll
 * position land where expected. Only sessions `shown` keeps count (a filtered
 * view will not show the others); every session still takes its mount units.
 */
export function unmountedHeight(
	groups: readonly TimelineGroup[],
	limit: number,
	shown?: (session: Session) => boolean,
	{ rowHeight, cardChromeHeight }: FeedLayout = feedLayout(),
): number {
	let left = limit;
	if (!Number.isFinite(left)) return 0;
	let height = 0;
	for (const group of groups) {
		for (const session of group.sessions) {
			const n = cardUnits(session);
			if (!shown || shown(session)) {
				if (left <= 0) height += cardChromeHeight;
				height += Math.max(0, n - Math.max(0, left)) * rowHeight;
			}
			left -= n;
		}
	}
	return height;
}

interface FeedMountOptions {
	sessions: Readonly<ShallowRef<Session[]>>;
	/** Every session, grouped in feed order */
	groups: Readonly<Ref<readonly TimelineGroup[]>>;
}

/**
 * Progressive mounting of the session feed: the first screen of rows at
 * once, the rest in idle time (`useProgressiveMount`). Owned by the timeline
 * root and provided as `FEED_MOUNT`; `start()` once the first data is in.
 */
export function useFeedMount({ sessions, groups }: FeedMountOptions): {
	context: FeedMountContext;
	start: () => void;
} {
	let spacer: HTMLElement | null = null;

	const totalUnits = computed(() =>
		sessions.value.reduce((n, s) => n + cardUnits(s), 0),
	);

	const progressive = useProgressiveMount({
		total: () => totalUnits.value,
		firstScreen: () =>
			Math.ceil(window.innerHeight / feedLayout().rowHeight) + 10,
		needsMoreNow: () =>
			!!spacer && spacer.getBoundingClientRect().top < window.innerHeight * 2,
	});

	const allMounted = computed(() => !Number.isFinite(progressive.limit.value));

	// A task queued from rAF runs once that frame has painted; the timeout
	// covers a hidden page, which runs no frames
	const firstScreenPainted = shallowRef(false);
	let paintWatched = false;
	function markPaintedLater() {
		if (paintWatched) return;
		paintWatched = true;
		const done = () => {
			firstScreenPainted.value = true;
		};
		requestAnimationFrame(() => setTimeout(done));
		setTimeout(done, 200);
	}

	async function ensureMounted(sessionId: string): Promise<void> {
		let units = 0;
		for (const group of groups.value) {
			for (const session of group.sessions) {
				units += cardUnits(session);
				if (session.id === sessionId) {
					return progressive.raiseTo(units);
				}
			}
		}
	}

	const context: FeedMountContext = {
		limit: progressive.limit,
		allMounted,
		firstScreenPainted,
		ensureMounted,
		mountAll: progressive.mountAll,
		registerSpacer(el) {
			spacer = el;
		},
	};

	function start() {
		markPaintedLater();
		progressive.start();
	}

	return { context, start };
}
