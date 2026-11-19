import { onUnmounted, ref } from "vue";

export type UndoFn = () => Promise<void>;

/**
 * Status toast with an optional Undo. Consecutive undoable removals of the
 * same kind stack into one toast ("3 tabs removed") whose Undo reverts all.
 */
export function useToast() {
	const message = ref("");
	const visible = ref(false);
	const undo = ref<UndoFn | null>(null);
	const isError = ref(false);
	let timer: ReturnType<typeof setTimeout> | null = null;

	const undoCount = ref(0);
	const undoNoun = ref("");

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
		if (!undoFn) undoCount.value = 0;
		visible.value = true;
		startTimer();
	}

	function triggerUndo(noun: string, label: string, undoFn: UndoFn) {
		const previous = visible.value ? undo.value : null;
		if (previous && undoNoun.value === noun) {
			undoCount.value += 1;
			// Newest change first, so older snapshots win where they overlap
			trigger(`${undoCount.value} ${noun}s removed`, async () => {
				await undoFn();
				await previous();
			});
		} else {
			undoCount.value = 1;
			trigger(label, undoFn);
		}
		undoNoun.value = noun;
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
			trigger("Restored");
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
