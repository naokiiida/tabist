import { computed, type ShallowRef, shallowRef } from "vue";
import { useDateFilter } from "../../composables/useDateFilter";
import type { Session } from "../../types/session";
import {
	countTabs,
	filterSessions,
	groupSessions,
	type SessionFilter,
	type TimelineGroup,
} from "../../utils/sessions";

/**
 * What the timeline shows: the view (rail), tag, date range and search,
 * and the groups they leave.
 *
 * Every session is grouped and rendered once; filters and search only hide
 * cards. Going back to All then reveals the existing DOM instead of
 * rebuilding thousands of rows.
 */
export function useTimelineFilters(sessions: Readonly<ShallowRef<Session[]>>) {
	const searchQuery = shallowRef("");
	const selectedFilter = shallowRef<SessionFilter>("all");
	const selectedTag = shallowRef<string | null>(null);
	const date = useDateFilter();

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

	const filteredSessions = computed(() =>
		filterSessions(sessions.value, {
			filter: selectedFilter.value,
			tag: selectedTag.value,
			dateFrom: date.dateFrom.value,
			dateTo: date.dateTo.value,
			search: searchQuery.value.trim().toLowerCase(),
		}),
	);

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
