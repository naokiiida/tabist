/** A failed chrome.storage write, worded for a toast. */
export function describeWriteError(err: unknown): string {
	const message = err instanceof Error ? err.message : String(err);
	return /quota/i.test(message)
		? "Couldn't save: browser storage is full"
		: `Couldn't save: ${message}`;
}

/** A failed chrome.storage read, worded for a toast and an error state. */
export function describeReadError(err: unknown): string {
	return `Couldn't load sessions: ${err instanceof Error ? err.message : String(err)}`;
}
