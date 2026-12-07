import type { InjectionKey, Ref } from "vue";
import type { RankedMatch } from "../../utils/search";

/**
 * The timeline's search, for the search field's "Top matches" list.
 * Provided by `useTimelineFilters` (the filters' owner, in the timeline
 * root); consumed by `SearchBar`, and by `SessionCard` for `filterEpoch`.
 */
export interface TimelineSearchContext {
	/**
	 * Goes up by one whenever a filter changes (the search text, the view,
	 * the tag, the dates): a card showing its full session despite the
	 * search goes back to its matches then.
	 */
	filterEpoch: Readonly<Ref<number>>;
	/**
	 * The best pages for the query among the sessions the view, tag and
	 * dates leave, one per URL; typo-tolerant ones last. Computed on read.
	 */
	topMatches: Readonly<Ref<readonly RankedMatch[]>>;
	/**
	 * Turns the query's finished operators (`tag:`, `on:`/`after:`/`before:`,
	 * `is:`, `in:open`) into the tag, the date chip and the view; with
	 * `final`, the one being typed too. Without it, the last token and the
	 * one at `caret` are still being typed. True when it took any.
	 */
	commitOperators(final: boolean, caret?: number | null): boolean;
	/**
	 * Prepares the feed to show `match`'s row: leaves Open Windows, and drops
	 * the query's text when only a typo matched it (the row is hidden then).
	 */
	showInFeed(match: RankedMatch): void;
}

export const TIMELINE_SEARCH: InjectionKey<TimelineSearchContext> =
	Symbol("timeline-search");
