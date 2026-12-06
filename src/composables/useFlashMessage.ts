import {
	getCurrentScope,
	onScopeDispose,
	type ShallowRef,
	shallowRef,
} from "vue";

export interface FlashMessage {
	/** The message on show; "" when none */
	message: Readonly<ShallowRef<string>>;
	/**
	 * Shows `msg` for `ms` milliseconds (default: the composable's), replacing
	 * any message on show and restarting its timer. A non-finite `ms` keeps
	 * it until `clear()` or the next `show()`.
	 */
	show(msg: string, ms?: number): void;
	/** Hides the message now. */
	clear(): void;
}

/**
 * A short-lived status message (copy confirmations, "Saved", banners): one
 * message at a time, cleared after a delay. The pending timer is cancelled
 * when the calling scope (component) is disposed.
 */
export function useFlashMessage(defaultMs = 2000): FlashMessage {
	const message = shallowRef("");
	let timer: ReturnType<typeof setTimeout> | undefined;

	function stopTimer() {
		if (timer !== undefined) {
			clearTimeout(timer);
			timer = undefined;
		}
	}

	function clear() {
		stopTimer();
		message.value = "";
	}

	function show(msg: string, ms = defaultMs) {
		stopTimer();
		message.value = msg;
		if (Number.isFinite(ms)) {
			timer = setTimeout(() => {
				timer = undefined;
				message.value = "";
			}, ms);
		}
	}

	if (getCurrentScope()) onScopeDispose(stopTimer);

	return { message, show, clear };
}
