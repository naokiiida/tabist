import {
	type ComputedRef,
	computed,
	type MaybeRefOrGetter,
	type Ref,
	shallowRef,
	toValue,
} from "vue";
import { useNearViewport } from "../../composables/useNearViewport";
import type { Session } from "../../types/session";
import {
	buildTabRows,
	countShownRows,
	hiddenTabIdsFor,
	type TabRow,
} from "../../utils/rows";

// Touch screens show per-row actions at rest, so build them everywhere there
export const ACTIONS_ALWAYS_SHOWN =
	typeof matchMedia !== "undefined" && matchMedia("(hover: none)").matches;

export interface SessionRowsOptions {
	session: MaybeRefOrGetter<Session>;
	searchQuery: MaybeRefOrGetter<string | undefined>;
	/** Render only the first rows (the timeline mounts long lists gradually) */
	rowLimit: MaybeRefOrGetter<number | undefined>;
	/** The card's tab list: rows wait for it to come near the viewport */
	listEl: Readonly<Ref<HTMLElement | null>>;
	/** URL label budget in graphemes (see `useUrlBudget`) */
	urlBudget: MaybeRefOrGetter<number>;
	/**
	 * Goes up whenever a filter changes (`TimelineSearchContext.filterEpoch`):
	 * the full session shows only until then
	 */
	filterEpoch: MaybeRefOrGetter<number>;
}

/**
 * What a card shows of a session the search filters: its matches (the
 * default) or every tab, the matches marked. Null when the search hides
 * none of its rows.
 */
export type RowsView = "matches" | "all" | null;

/** How the search treats a row (`rowFilter`) */
export const ROW_SHOWN = 0;
/** Hidden by the search */
export const ROW_HIDDEN = 1;
/** A match, marked while the full session shows */
export const ROW_MATCH = 2;
export type RowFilter = typeof ROW_SHOWN | typeof ROW_HIDDEN | typeof ROW_MATCH;

export interface SessionRows {
	/** True (and stays true) once the list has come near the viewport */
	nearViewport: Readonly<Ref<boolean>>;
	/**
	 * Whether rows build their hover-only actions, favicons and search
	 * highlights: once the card has come near the viewport, or always on
	 * touch screens.
	 */
	rowActionsReady: ComputedRef<boolean>;
	/** The rows rendered (all of them, or the first `rowLimit`) */
	mountedRows: ComputedRef<TabRow[]>;
	/** How many tabs the search filters out (shown or not, see `rowsView`) */
	filteredTabCount: ComputedRef<number>;
	/** Mounted rows that are not hidden: what the card's height follows */
	shownRowCount: ComputedRef<number>;
	/** The matches only, or the full session (null: nothing to choose) */
	rowsView: ComputedRef<RowsView>;
	/** Switches between the matches and the full session, until the next filter change */
	toggleRowsView(): void;
	/** A row's state under the search (read per row, inside `v-memo`) */
	rowFilter(tabId: string): RowFilter;
}

/**
 * The rows of a session card and what the search does to them.
 *
 * Everything a row derives from its tab is built once per session/query
 * change rather than on every re-render (selection, drag, menus…), and rows
 * whose highlighting didn't change keep their parts arrays so `v-memo` skips
 * them while typing. Per-row actions are invisible until a row is hovered or
 * focused, yet they are ~40% of the list's DOM: they, favicon URLs and
 * highlights wait until the card comes near the viewport (then stay).
 * While searching, rows that don't match are hidden (the session's own
 * title and tags count towards every row's match); hidden, not removed, so
 * clearing the search reveals them instead of building them again. A card
 * can show its full session all the same (`rowsView`, `toggleRowsView`),
 * its matches marked, until the next filter change (`filterEpoch`).
 */
export function useSessionRows(options: SessionRowsOptions): SessionRows {
	const { session, searchQuery, rowLimit, listEl, urlBudget, filterEpoch } =
		options;

	const nearViewport = useNearViewport(listEl);
	const rowActionsReady = computed(
		() => ACTIONS_ALWAYS_SHOWN || nearViewport.value,
	);

	// As typed: one memoised matcher (utils/search) serves every card
	const query = computed(() => (toValue(searchQuery) ?? "").trim());

	const rows = computed<TabRow[]>((prev) =>
		// Marking every match on the page made each keystroke rebuild
		// thousands of rows: highlight only cards near the screen
		buildTabRows(
			toValue(session).tabs,
			{
				query: rowActionsReady.value ? query.value : "",
				urlMaxLength: toValue(urlBudget),
			},
			prev,
		),
	);

	/** Tabs the search filters out (null when none) */
	const filteredTabIds = computed(() =>
		hiddenTabIdsFor(toValue(session), query.value),
	);

	const filteredTabCount = computed(() => filteredTabIds.value?.size ?? 0);

	// The filter epoch the full session was asked at (-1: never). Compared
	// only once set, so the epoch is a dependency of the cards showing their
	// full session alone, not of every card
	const showAllAt = shallowRef(-1);
	const showAll = computed(
		() => showAllAt.value !== -1 && showAllAt.value === toValue(filterEpoch),
	);

	const rowsView = computed<RowsView>(() => {
		if (filteredTabCount.value === 0) return null;
		return showAll.value ? "all" : "matches";
	});

	function toggleRowsView() {
		if (!rowsView.value) return;
		showAllAt.value = showAll.value ? -1 : toValue(filterEpoch);
	}

	/** Tabs hidden now: the filtered ones, unless the full session shows */
	const hiddenTabIds = computed(() =>
		showAll.value ? null : filteredTabIds.value,
	);

	function rowFilter(tabId: string): RowFilter {
		const filtered = filteredTabIds.value;
		if (!filtered) return ROW_SHOWN;
		if (showAll.value) return filtered.has(tabId) ? ROW_SHOWN : ROW_MATCH;
		return filtered.has(tabId) ? ROW_HIDDEN : ROW_SHOWN;
	}

	const mountedRows = computed(() => {
		const limit = toValue(rowLimit);
		return limit === undefined ? rows.value : rows.value.slice(0, limit);
	});

	const shownRowCount = computed(() =>
		countShownRows(mountedRows.value, hiddenTabIds.value),
	);

	return {
		nearViewport,
		rowActionsReady,
		mountedRows,
		filteredTabCount,
		shownRowCount,
		rowsView,
		toggleRowsView,
		rowFilter,
	};
}
