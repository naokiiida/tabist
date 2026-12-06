import type { InjectionKey, Ref } from "vue";

/**
 * Every tag across all saved sessions, mapped to the number of sessions
 * that carry it. Provided by the timeline root (branch A, I10); consumed
 * from roadmap F12 on (tag autocomplete).
 */
export const TAG_INDEX: InjectionKey<
	Readonly<Ref<ReadonlyMap<string, number>>>
> = Symbol("tag-index");
