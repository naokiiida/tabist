import type { Ref } from "vue";

// Lists rendered per idle slice; each costs a layout of its rows
const BATCH = 12;

const queue = new Set<Ref<boolean>>();
let running = false;

function runBatch() {
	const batch = [...queue].slice(0, BATCH);
	for (const flag of batch) {
		queue.delete(flag);
		flag.value = true;
	}
	// Two frames: the first renders the lists, then they may be skipped again
	requestAnimationFrame(() =>
		requestAnimationFrame(() => {
			for (const flag of batch) flag.value = false;
			if (queue.size) requestIdleCallback(runBatch, { timeout: 200 });
			else running = false;
		}),
	);
}

/**
 * An off-screen `content-visibility: auto` list that was rendered before
 * keeps its last rendered height, even after its rows change. Setting `flag`
 * for a couple of frames renders it once so that height catches up; lists are
 * taken a few at a time in idle time, so a search that changes hundreds of
 * them never blocks the next paint.
 */
export function requestListRelayout(flag: Ref<boolean>): void {
	queue.add(flag);
	if (running) return;
	running = true;
	requestIdleCallback(runBatch, { timeout: 200 });
}

export function cancelListRelayout(flag: Ref<boolean>): void {
	queue.delete(flag);
}
