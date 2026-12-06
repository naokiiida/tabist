import type { InjectionKey, Ref } from "vue";

/**
 * A row's id within its source: a saved tab's `TabItem.id` (a string) or a
 * live window's Chrome tab id (a number). Both key the same way: by their
 * string form, within one source.
 */
export type SelectionTabId = string | number;

/**
 * The timeline's tab selection, as every row sees it: the saved session
 * cards (sourceId = the session id) and the open windows' rows (sourceId
 * `window:<id>` from `liveSourceId` in useOpenWindows, tabId the Chrome tab
 * id).
 *
 * Selection is keyed by the (source, tab) pair: the same tab id in two
 * sessions is two rows (roadmap F1 fixed D2, where it read as one). Reading
 * `isSelected` tracks only that source, so selecting a row re-renders only
 * the card (or section) it belongs to.
 */
export interface TabSelectionContext {
	isSelected(sourceId: string, tabId: SelectionTabId): boolean;
	/**
	 * Toggles one row. `range: true` (shift-click) instead extends the
	 * selection from the last selected row of a saved session to this one;
	 * for a live window row it toggles.
	 */
	toggle(
		sourceId: string,
		tabId: SelectionTabId,
		opts?: { range?: boolean },
	): void;
	/** Selects every row of the source, or clears them all when all are selected. */
	toggleAll(sourceId: string): void;
	clear(): void;
	/** Number of selected tabs across all sources */
	count: Readonly<Ref<number>>;
}

/** Provided by the timeline root. */
export const TAB_SELECTION: InjectionKey<TabSelectionContext> =
	Symbol("tab-selection");
