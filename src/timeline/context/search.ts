import type { InjectionKey, Ref } from "vue";
import type { RankedMatch } from "../../utils/search";

/**
 * The timeline's search, for the search field's "Top matches" list.
 * Provided by `useTimelineFilters` (the filters' owner, in the timeline
 * root); consumed by `SearchBar`.
 */
export interface TimelineSearchContext {
	/**
	 * The best pages for the query among the sessions the view, tag and
	 * dates leave, one per URL; typo-tolerant ones last. Computed on read.
	 */
	topMatches: Readonly<Ref<readonly RankedMatch[]>>;
	/**
	 * Turns the query's finished operators (`tag:`, `on:`/`after:`/`before:`,
	 * `is:`, `in:open`) into the tag, the date chip and the view; with
	 * `final`, the one being typed too. True when it took any.
	 */
	commitOperators(final: boolean): boolean;
	/**
	 * Prepares the feed to show `match`'s row: leaves Open Windows, and drops
	 * the query's text when only a typo matched it (the row is hidden then).
	 */
	showInFeed(match: RankedMatch): void;
}

export const TIMELINE_SEARCH: InjectionKey<TimelineSearchContext> =
	Symbol("timeline-search");
