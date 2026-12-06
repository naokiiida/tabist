import type { InjectionKey } from "vue";

/**
 * Provided by the timeline: true while any tab is selected (a row click then
 * toggles selection instead of opening the tab). A getter rather than a ref
 * or prop so a flip does not re-render every card; cards read it on demand.
 */
export const SELECTION_MODE: InjectionKey<() => boolean> =
	Symbol("selection-mode");
