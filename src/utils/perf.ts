/**
 * Opt-in UX metrics for the index tab. Off unless the page was opened with
 * `?perf=1` or `localStorage.tabist_perf = "1"` was set (which survives the
 * pinned tab's reloads and discards), so production pays one boolean check.
 */
function readFlag(): boolean {
	try {
		return (
			new URLSearchParams(location.search).has("perf") ||
			localStorage.getItem("tabist_perf") === "1"
		);
	} catch {
		return false;
	}
}

export const PERF_ENABLED = typeof location !== "undefined" && readFlag();

/** `performance.mark("tabist:<name>")` when metrics are on. */
export function perfMark(name: string): void {
	if (PERF_ENABLED) performance.mark(`tabist:${name}`);
}

/** Marks `name` just after the next frame has painted. */
export function perfMarkAfterPaint(name: string): void {
	if (!PERF_ENABLED) return;
	requestAnimationFrame(() => {
		// A message posted from rAF is delivered once that frame has painted
		const ch = new MessageChannel();
		ch.port1.onmessage = () => perfMark(name);
		ch.port2.postMessage(0);
	});
}
