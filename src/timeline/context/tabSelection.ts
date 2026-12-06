import type { InjectionKey, Ref } from "vue";

/**
 * The timeline's tab selection as seen by rows rendered outside a saved
 * session card: during the refactor, the live window rows (sourceId
 * `ACTIVE_SESSION_ID` from `useTabSelection`, tabId the Chrome tab id).
 *
 * Signature frozen during the refactor (I8). Branch A implements it over
 * `useTabSelection` with today's semantics, where a tab id selected in one
 * source reads as selected in every source (bug D2); roadmap F1 fixes D2
 * inside the implementation without changing this interface.
 */
export interface TabSelectionContext {
	isSelected(sourceId: string, tabId: number): boolean;
	/** `range: true` extends the selection from the last selected row (shift-click). */
	toggle(sourceId: string, tabId: number, opts?: { range?: boolean }): void;
	clear(): void;
	/** Number of selected tabs across all sources */
	count: Readonly<Ref<number>>;
}

/** Provided by the timeline root (branch A). */
export const TAB_SELECTION: InjectionKey<TabSelectionContext> =
	Symbol("tab-selection");
