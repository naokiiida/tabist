import {
	onScopeDispose,
	type Ref,
	readonly,
	shallowRef,
	type WatchStopHandle,
	watch,
} from "vue";
import { maxLengthForWidth } from "../utils/url";

/**
 * Pixel sizes the budget predicts the URL column from instead of measuring
 * every row. They must match the CSS of App (`.left-rail`, `.center-pane`,
 * `.feed-content`), SessionFeed (`.sessions-stream`) and SessionCard
 * (`.tab-item` and its children).
 *
 * LiveWindowSection reuses this saved-row budget so a URL shown in both
 * shares one label-cache entry. Its rows sit outside `.sessions-stream`
 * with two actions and a shrinkable `.tab-url`, so their URL column is
 * some 20–30px wider than modelled here: the budget slightly
 * underestimates it, and the CSS ellipsis covers any overflow.
 */
const FEED_COLUMN = ".feed-content";
const FEED_MAX_WIDTH = 1120;
/** `.left-rail` plus `.center-pane`'s right padding (the scrobbler) */
const FEED_OUTSIDE_WIDTH = 208 + 44;
/**
 * A row's width outside `.tab-body`: `.sessions-stream`'s left padding 13,
 * then the row's margin 8, padding 4 + 12, checkbox 20, favicon 16, four
 * 24px actions with 2px gaps (102) and three 8px gaps.
 */
const ROW_CHROME_WIDTH = 199;
/**
 * `.tab-url` takes at most this share of `.tab-body`, and never less while
 * its label fits: SessionCard keeps it from shrinking, so a long title
 * gives way instead…
 */
const URL_SHARE = 0.45;
/** …and at least this many pixels */
const URL_MIN_WIDTH = 80;
/** The budget moves in steps this big, so resizing rarely re-renders rows */
export const URL_BUDGET_STEP = 8;
/** Smaller budgets would cut the tail itself; the head's CSS ellipsis fits */
const MIN_BUDGET = 16;

/**
 * URL label budget (graphemes) for a feed column `width` px wide: what the
 * widest URL column fits, rounded up to a step of `URL_BUDGET_STEP`. Rounding
 * up is safe: `.url-head` shrinks with an ellipsis and the tail stays whole,
 * while rounding down would hide text there is room for.
 */
export function urlBudgetForFeedWidth(width: number): number {
	const urlWidth = Math.max(
		URL_MIN_WIDTH,
		(width - ROW_CHROME_WIDTH) * URL_SHARE,
	);
	const chars = maxLengthForWidth(urlWidth);
	return Math.max(
		MIN_BUDGET,
		Math.ceil(chars / URL_BUDGET_STEP) * URL_BUDGET_STEP,
	);
}

/** The feed column's width predicted from the window, before layout */
function estimatedFeedWidth(): number {
	if (typeof window === "undefined") return FEED_MAX_WIDTH;
	return Math.min(FEED_MAX_WIDTH, window.innerWidth - FEED_OUTSIDE_WIDTH);
}

// One budget and one observer for the whole page, shared by every card.
// The first value is predicted so the first rows render at the right
// budget; the observer's first report then usually lands in the same step
const budget = shallowRef(urlBudgetForFeedWidth(estimatedFeedWidth()));
const publicBudget = readonly(budget);
let observer: ResizeObserver | null = null;
let column: Element | null = null;
let users = 0;

function observeColumnOf(el: Element): boolean {
	if (column?.isConnected) return true;
	const target = el.closest(FEED_COLUMN);
	if (!target || typeof ResizeObserver === "undefined") return false;
	observer ??= new ResizeObserver((entries) => {
		const width = entries[entries.length - 1].contentRect.width;
		// A hidden column reports 0: keep the last budget
		if (width > 0) budget.value = urlBudgetForFeedWidth(width);
	});
	if (column) observer.unobserve(column);
	observer.observe(target);
	column = target;
	return true;
}

/**
 * Character budget for URL labels in the feed, derived from the feed
 * column's width and quantised to steps of `URL_BUDGET_STEP` so that
 * resizing the window re-renders rows only now and then. `el` is any
 * element inside the feed column; the first one to mount starts the one
 * shared `ResizeObserver`, which stops when the last caller's scope ends.
 */
export function useUrlBudget(
	el: Readonly<Ref<Element | null>>,
): Readonly<Ref<number>> {
	users++;
	// Once the column is observed, later cards need no watcher at all
	let stopWatch: WatchStopHandle | undefined;
	if (!column?.isConnected) {
		stopWatch = watch(
			el,
			(target) => {
				if (target && observeColumnOf(target)) stopWatch?.();
			},
			{ flush: "post" },
		);
	}

	onScopeDispose(() => {
		stopWatch?.();
		if (--users > 0) return;
		observer?.disconnect();
		observer = null;
		column = null;
	});

	return publicBudget;
}
