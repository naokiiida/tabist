import {
	nextTick,
	type ShallowRef,
	shallowRef,
	type WatchSource,
	watch,
} from "vue";

export interface DuplicatesView {
	/** The Duplicates view covers the feed */
	isOpen: Readonly<ShallowRef<boolean>>;
	/** Shows the Duplicates view from the top of the page. */
	open(): Promise<void>;
	/**
	 * Back to the view underneath, scrolled where it was, the focus back on
	 * what opened the view.
	 */
	close(): Promise<void>;
	/**
	 * Shows the feed again for another view or filter just picked, leaving
	 * the focus and scroll where that choice was made.
	 */
	dismiss(): void;
}

/**
 * Whether the Duplicates view is on show in place of the feed. It covers the
 * selected view rather than replacing it (the rail's view, tag, dates and
 * search stay as they were), so going back is just closing it: the page
 * scrolls back to where the feed was and the focus returns to whatever
 * opened the view. Any of `closeOn` changing (a search, a tag) also closes
 * it, since those only act on the feed.
 */
export function useDuplicatesView(
	closeOn: readonly WatchSource[] = [],
): DuplicatesView {
	const isOpen = shallowRef(false);
	let scrollY = 0;
	let opener: HTMLElement | null = null;

	async function open() {
		if (isOpen.value) return;
		scrollY = window.scrollY;
		const active = document.activeElement;
		opener = active instanceof HTMLElement ? active : null;
		isOpen.value = true;
		await nextTick();
		window.scrollTo({ top: 0 });
	}

	function dismiss() {
		isOpen.value = false;
		opener = null;
	}

	async function close() {
		if (!isOpen.value) return;
		isOpen.value = false;
		const top = scrollY;
		const returnTo = opener;
		opener = null;
		await nextTick();
		window.scrollTo({ top });
		if (returnTo?.isConnected) returnTo.focus({ preventScroll: true });
	}

	// The feed changed under the view (typing a search, picking a tag): show
	// it, leaving the focus where the change was made
	if (closeOn.length > 0) watch([...closeOn], dismiss);

	return { isOpen, open, close, dismiss };
}
