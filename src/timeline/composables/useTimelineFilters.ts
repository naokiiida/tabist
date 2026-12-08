import { computed, provide, type ShallowRef, shallowRef, watch } from "vue";
import { useDateFilter } from "../../composables/useDateFilter";
import type { Session } from "../../types/session";
import {
	type CommittedOperator,
	getMatcher,
	type RankedMatch,
	rankMatches,
	takeOperators,
} from "../../utils/search";
import {
	countTabs,
	filterSessions,
	groupSessions,
	type SessionFilter,
	type TimelineGroup,
} from "../../utils/sessions";
import { TIMELINE_SEARCH } from "../context/search";

/** How many pages the search field's "Top matches" list shows */
const TOP_MATCHES = 8;

/** `?q=` of the page URL (the omnibox opens the timeline with one) */
function queryFromUrl(): string {
	if (typeof location === "undefined") return "";
	return new URLSearchParams(location.search).get("q") ?? "";
}

/**
 * What the timeline shows: the view (rail), tag, date range and search,
 * and the groups they leave.
 *
 * Every session is grouped and rendered once; filters and search only hide
 * cards. Going back to All then reveals the existing DOM instead of
 * rebuilding thousands of rows.
 *
 * The search text follows `utils/search`: words, phrases and exclusions
 * filter cards and rows; once a space follows them (or on Enter or blur),
 * `tag:`, `on:`/`after:`/`before:`, `is:` and `in:open` leave the text and
 * become the tag, the date chip and the view. Provides `TIMELINE_SEARCH`
 * (the "Top matches" list), so it must be called in the root's setup.
 */
export function useTimelineFilters(sessions: Readonly<ShallowRef<Session[]>>) {
	const searchQuery = shallowRef(queryFromUrl());
	const selectedFilter = shallowRef<SessionFilter>("all");
	const selectedTag = shallowRef<string | null>(null);
	const date = useDateFilter();

	// Any filter change ends every card's "show full session" (SessionCard)
	const filterEpoch = shallowRef(0);
	watch(
		[searchQuery, selectedFilter, selectedTag, date.dateFrom, date.dateTo],
		() => {
			filterEpoch.value++;
		},
	);

	/** Search, tag or date narrow the sessions (not the view) */
	const isNarrowed = computed(
		() =>
			!!(searchQuery.value || selectedTag.value || date.hasDateFilter.value),
	);

	/** The live window shows on the unfiltered Activity view and its own view */
	const showsLiveWindow = computed(
		() =>
			(selectedFilter.value === "all" && !isNarrowed.value) ||
			selectedFilter.value === "active",
	);

	/** What the view, tag and dates leave (before the search text) */
	const viewSessions = computed(() =>
		filterSessions(sessions.value, {
			filter: selectedFilter.value,
			tag: selectedTag.value,
			dateFrom: date.dateFrom.value,
			dateTo: date.dateTo.value,
			search: "",
		}),
	);

	const filteredSessions = computed(() => {
		const matcher = getMatcher(searchQuery.value);
		return matcher.isEmpty
			? viewSessions.value
			: viewSessions.value.filter((s) => matcher.sessionMatches(s));
	});

	/** Ids of the sessions left visible; null means nothing is hidden */
	const visibleIds = computed<Set<string> | null>(() =>
		filteredSessions.value.length === sessions.value.length
			? null
			: new Set(filteredSessions.value.map((s) => s.id)),
	);

	/** Every session, grouped: what the feed renders */
	const allGroups = computed<TimelineGroup[]>(() =>
		groupSessions(sessions.value),
	);

	// What the filters leave of each group: headings, counts and the
	// scrobbler. A session's bucket never depends on the others, so this
	// matches grouping the filtered sessions afresh, in the same order.
	const groupedSessions = computed<TimelineGroup[]>(() => {
		const visible = visibleIds.value;
		if (!visible) return allGroups.value;
		return allGroups.value
			.map((g) => {
				const shown = g.sessions.filter((s) => visible.has(s.id));
				return { ...g, sessions: shown, tabCount: countTabs(shown) };
			})
			.filter((g) => g.sessions.length > 0);
	});

	/** The groups left visible, by id */
	const shownGroups = computed(
		() => new Map(groupedSessions.value.map((g) => [g.id, g])),
	);

	/** Switches the view (rail item); a tag filter is dropped. */
	function selectView(filter: SessionFilter) {
		selectedFilter.value = filter;
		selectedTag.value = null;
	}

	// Only read while the list is open, so typing elsewhere never ranks
	const topMatches = computed<readonly RankedMatch[]>(() =>
		rankMatches(viewSessions.value, searchQuery.value, {
			limit: TOP_MATCHES,
			fuzzy: true,
			corpus: sessions.value,
		}),
	);

	/** The saved tag a `tag:` value names (any case), or null */
	function resolveTag(value: string): string | null {
		const wanted = value.toLowerCase();
		for (const s of sessions.value) {
			const tag = s.tags.find((t) => t.toLowerCase() === wanted);
			if (tag) return tag;
		}
		return null;
	}

	function apply(op: CommittedOperator) {
		switch (op.kind) {
			case "tag":
				selectedTag.value = op.tag;
				break;
			case "view":
				// Keeps the tag, unlike a rail click: both were typed together
				selectedFilter.value = op.view;
				break;
			case "date": {
				// A typed bound replaces the chip's other bound when the two
				// leave no day between them (never swapped into a range that
				// neither names); one that still fits narrows the chip
				const { dateFrom, dateTo } = date;
				if (op.from) {
					dateFrom.value = op.from;
					if (dateTo.value && dateTo.value < op.from) dateTo.value = "";
				}
				if (op.to) {
					dateTo.value = op.to;
					if (dateFrom.value && dateFrom.value > op.to) dateFrom.value = "";
				}
				date.presetLabel.value = "";
				break;
			}
		}
	}

	function commitOperators(final: boolean, caret?: number | null): boolean {
		const { rest, ops } = takeOperators(searchQuery.value, {
			final,
			caret,
			resolveTag,
		});
		if (ops.length === 0) return false;
		for (const op of ops) apply(op);
		searchQuery.value = rest;
		return true;
	}

	// `?q=` (the omnibox): its operators become chips at once. A `tag:` can
	// only resolve against the saved tags, so it waits for the first load,
	// unless the text changed by then. (While typing, the search field
	// commits: it knows where the caret is.)
	if (searchQuery.value) {
		commitOperators(true);
		const pending = searchQuery.value;
		if (pending) {
			watch(
				sessions,
				() => {
					if (searchQuery.value === pending) commitOperators(true);
				},
				{ once: true },
			);
		}
	}

	provide(TIMELINE_SEARCH, {
		filterEpoch,
		topMatches,
		commitOperators,
		showInFeed(match: RankedMatch) {
			if (selectedFilter.value === "active") selectedFilter.value = "all";
			// Only a typo matched it: the text hides its row
			if (match.fuzzy) searchQuery.value = "";
		},
	});

	return {
		searchQuery,
		selectedFilter,
		selectedTag,
		date,
		isNarrowed,
		showsLiveWindow,
		visibleIds,
		allGroups,
		groupedSessions,
		shownGroups,
		selectView,
	};
}
