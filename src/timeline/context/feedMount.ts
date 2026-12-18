import type { InjectionKey, Ref } from "vue";

/**
 * Progressive mounting of the session feed. The timeline root owns this
 * state (V15: it schedules the duplicate count from it); the feed only
 * renders what `limit` allows and hands over its spacer element.
 *
 * Frozen during the refactor (I9). Branch A implements it by wrapping
 * `useProgressiveMount`; consumers are SessionFeed and `useDuplicateCount`,
 * later roadmap F1/F10.
 */
export interface FeedMountContext {
	/** Mount units (rows) rendered so far; `Infinity` once everything is mounted */
	limit: Readonly<Ref<number>>;
	/** True once every card and row is mounted */
	allMounted: Readonly<Ref<boolean>>;
	/**
	 * False until the first screen of cards has painted. Cards leave their
	 * hover-only header affordances out of that first frame and add them in
	 * the task after it.
	 */
	firstScreenPainted: Readonly<Ref<boolean>>;
	/**
	 * Raises `limit` to cover the session's card and rows, then resolves
	 * after the DOM update (a no-op for an unknown or already mounted
	 * session).
	 */
	ensureMounted(sessionId: string): Promise<void>;
	/** Mounts everything now (e.g. before printing or a full-page search). */
	mountAll(): void;
	/**
	 * The feed registers its `.mount-spacer` element (null on unmount); the
	 * owner sizes it to stand in for the unmounted rest.
	 */
	registerSpacer(el: HTMLElement | null): void;
}

/** Provided by the timeline root (branch A). */
export const FEED_MOUNT: InjectionKey<FeedMountContext> = Symbol("feed-mount");
