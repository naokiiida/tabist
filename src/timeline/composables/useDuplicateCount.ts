import {
	onScopeDispose,
	type Ref,
	type ShallowRef,
	shallowRef,
	watch,
} from "vue";
import type { Session } from "../../types/session";
import {
	computeDuplicateGroups,
	duplicateKeyEpoch,
} from "../../utils/duplicates";

interface DuplicateCountOptions {
	activeWindowTabs: Readonly<ShallowRef<chrome.tabs.Tab[]>>;
	sessions: Readonly<ShallowRef<Session[]>>;
	/** The feed's `FEED_MOUNT.allMounted` */
	allMounted: Readonly<Ref<boolean>>;
}

/**
 * Number of duplicate URL groups across the live window and saved sessions
 * (the header's dedup badge and the rail's Duplicates count). Counting
 * parses and groups every saved URL, so it runs in idle time once all rows
 * are mounted, and again after changes, rather than inside the first screen
 * or the click that changed something.
 */
export function useDuplicateCount({
	activeWindowTabs,
	sessions,
	allMounted,
}: DuplicateCountOptions): Readonly<ShallowRef<number>> {
	const count = shallowRef(0);
	let handle: number | undefined;

	function schedule() {
		if (handle !== undefined) cancelIdleCallback(handle);
		handle = requestIdleCallback(
			() => {
				handle = undefined;
				count.value = computeDuplicateGroups(
					activeWindowTabs.value,
					sessions.value,
				).length;
			},
			{ timeout: 1000 },
		);
	}

	// Keys first come from the built-in strip; the catalog keys land later
	watch([activeWindowTabs, sessions, allMounted, duplicateKeyEpoch], () => {
		if (allMounted.value) schedule();
	});

	onScopeDispose(() => {
		if (handle !== undefined) cancelIdleCallback(handle);
	});

	return count;
}
