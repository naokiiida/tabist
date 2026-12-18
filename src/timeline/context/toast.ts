import { type InjectionKey, inject, provide, type Ref } from "vue";
import {
	type UndoFn,
	type UndoOptions,
	useToast,
} from "../../composables/useToast";
import { tn } from "../../i18n";

/**
 * The timeline's one global toast (`.global-toast`): the root creates it
 * with `provideToast()`, `ToastHost` renders it, and anything that reports
 * an outcome shows messages through it.
 */
export interface Toast {
	/** What is on show */
	message: Readonly<Ref<string>>;
	visible: Readonly<Ref<boolean>>;
	/** Undo of the toast on show, if it offers one */
	undo: Readonly<Ref<UndoFn | null>>;
	isError: Readonly<Ref<boolean>>;
	/** Shows a status message, optionally with an Undo. */
	trigger(msg: string, undo?: UndoFn): void;
	/** Shows a failure (styled as an error, kept longer). */
	error(msg: string): void;
	/**
	 * Shows an undoable removal; removals of the same `kind` in a row stack
	 * into one toast (`stackedLabel(3)`, "3 tabs removed") whose Undo
	 * reverts them all; with `keepEarlier`, other kinds chain too.
	 */
	triggerUndo(
		kind: string,
		label: string,
		undo: UndoFn,
		options: UndoOptions,
	): void;
	/** Runs the Undo on show and confirms it. */
	runUndo(): Promise<void>;
	/** (Re)starts the hide timer, e.g. when the pointer leaves the toast. */
	startTimer(): void;
	/** Keeps the toast up, e.g. while it is hovered or focused. */
	pauseTimer(): void;
}

const TOAST: InjectionKey<Toast> = Symbol("toast");

/**
 * The undo kind of a single tab's removal: a saved row (the feed) or an open
 * copy (Duplicates), so removals from either stack as "3 tabs removed".
 */
export const TAB_UNDO_KIND = "tab";

/** `UndoOptions.stackedLabel` of `TAB_UNDO_KIND` */
export const stackedTabsLabel = (count: number): string =>
	tn("timeline_tabsRemoved", count);

/**
 * Creates the toast for this component's subtree and provides it. Call once,
 * in the timeline root's setup; its timer is cleared when the root unmounts.
 */
export function provideToast(): Toast {
	const toast: Toast = useToast();
	provide(TOAST, toast);
	return toast;
}

/** The toast provided by an ancestor (`provideToast`). */
export function useToastContext(): Toast {
	const toast = inject(TOAST, null);
	if (!toast) {
		throw new Error("useToastContext() needs provideToast() in an ancestor");
	}
	return toast;
}
