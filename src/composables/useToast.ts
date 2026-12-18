import { onUnmounted, ref } from "vue";
import { t } from "../i18n";

export type UndoFn = () => Promise<void>;

export interface UndoOptions {
	/** The toast's text once `count` changes of this kind have stacked */
	stackedLabel?: (count: number) => string;
	/**
	 * Keep an undo of another kind on show (and let a later one keep this
	 * one) by folding it into this Undo, rather than dropping it
	 */
	keepEarlier?: boolean;
}

const earlierNote = () => t("shared_undoEarlierNote");

/**
 * Status toast with an optional Undo. Consecutive undoable removals of the
 * same kind stack into one toast ("3 tabs removed") whose Undo reverts all;
 * with `keepEarlier`, removals of different kinds chain the same way.
 */
export function useToast() {
	const message = ref("");
	const visible = ref(false);
	const undo = ref<UndoFn | null>(null);
	const isError = ref(false);
	let timer: ReturnType<typeof setTimeout> | null = null;

	const undoCount = ref(0);
	const undoNoun = ref("");
	/** The undo on show opted into `keepEarlier` */
	let keepsEarlier = false;
	/** The undo on show also reverts changes of another kind */
	let includesEarlier = false;

	function startTimer() {
		if (timer) clearTimeout(timer);
		timer = setTimeout(
			() => {
				visible.value = false;
				undo.value = null;
				undoCount.value = 0;
			},
			undo.value ? 6000 : 2500,
		);
	}

	function pauseTimer() {
		if (timer) clearTimeout(timer);
	}

	function trigger(msg: string, undoFn?: UndoFn) {
		message.value = msg;
		undo.value = undoFn ?? null;
		isError.value = false;
		// A plain message or another undo: nothing for triggerUndo to stack on
		undoNoun.value = "";
		keepsEarlier = false;
		includesEarlier = false;
		if (!undoFn) undoCount.value = 0;
		visible.value = true;
		startTimer();
	}

	function triggerUndo(
		noun: string,
		label: string,
		undoFn: UndoFn,
		options: UndoOptions = {},
	) {
		const previous = visible.value ? undo.value : null;
		const stackedLabel =
			options.stackedLabel ??
			((n: number) => t("shared_undoStackedRemoved", n, noun));
		const keep = !!options.keepEarlier;
		// Newest change first, so older snapshots win where they overlap
		const chained: UndoFn | null = previous
			? async () => {
					await undoFn();
					await previous();
				}
			: null;
		let earlier = false;
		if (chained && undoNoun.value === noun) {
			undoCount.value += 1;
			earlier = includesEarlier;
			const note = earlier ? earlierNote() : "";
			trigger(`${stackedLabel(undoCount.value)}${note}`, chained);
		} else if (chained && (keep || keepsEarlier)) {
			undoCount.value = 1;
			earlier = true;
			trigger(`${label}${earlierNote()}`, chained);
		} else {
			undoCount.value = 1;
			trigger(label, undoFn);
		}
		undoNoun.value = noun;
		keepsEarlier = keep || earlier;
		includesEarlier = earlier;
	}

	/** Like trigger(), but styled as a failure and shown longer. */
	function error(msg: string) {
		trigger(msg);
		isError.value = true;
		if (timer) clearTimeout(timer);
		timer = setTimeout(() => {
			visible.value = false;
		}, 6000);
	}

	async function runUndo() {
		const fn = undo.value;
		undo.value = null;
		undoCount.value = 0;
		visible.value = false;
		if (fn) {
			await fn();
			trigger(t("shared_restored"));
		}
	}

	onUnmounted(pauseTimer);

	return {
		message,
		visible,
		undo,
		isError,
		trigger,
		error,
		triggerUndo,
		runUndo,
		startTimer,
		pauseTimer,
	};
}
