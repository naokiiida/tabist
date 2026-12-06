import {
	type ComputedRef,
	computed,
	type MaybeRefOrGetter,
	type Ref,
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
const ACTIONS_ALWAYS_SHOWN =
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
}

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
	/** Tabs the search hides (null when none are hidden that way) */
	hiddenTabIds: ComputedRef<Set<string> | null>;
	hiddenTabCount: ComputedRef<number>;
	/** Mounted rows that are not hidden: what the card's height follows */
	shownRowCount: ComputedRef<number>;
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
 * clearing the search reveals them instead of building them again.
 */
export function useSessionRows(options: SessionRowsOptions): SessionRows {
	const { session, searchQuery, rowLimit, listEl, urlBudget } = options;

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

	const hiddenTabIds = computed(() =>
		hiddenTabIdsFor(toValue(session), query.value),
	);

	const hiddenTabCount = computed(() => hiddenTabIds.value?.size ?? 0);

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
		hiddenTabIds,
		hiddenTabCount,
		shownRowCount,
	};
}
