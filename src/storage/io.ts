/**
 * Low-level chrome.storage.local writes and Web Locks shared by the storage
 * modules. Every write goes through here so a failure (for example a full
 * disk) reaches the onStorageWriteError listeners of the page that made it.
 */

type WriteErrorListener = (err: unknown) => void;
const writeErrorListeners = new Set<WriteErrorListener>();

/**
 * Calls `listener` whenever a write from this page fails (for example
 * when storage is full). The error still reaches the caller.
 */
export function onStorageWriteError(listener: WriteErrorListener): () => void {
	writeErrorListeners.add(listener);
	return () => writeErrorListeners.delete(listener);
}

function reportWriteError(err: unknown): never {
	console.error("Failed to save to storage:", err);
	for (const listener of writeErrorListeners) listener(err);
	throw err;
}

export async function writeLocal(
	items: Record<string, unknown>,
): Promise<void> {
	try {
		await chrome.storage.local.set(items);
	} catch (err) {
		reportWriteError(err);
	}
}

export async function removeLocal(keys: string[]): Promise<void> {
	if (keys.length === 0) return;
	try {
		await chrome.storage.local.remove(keys);
	} catch (err) {
		reportWriteError(err);
	}
}

/**
 * Runs `fn` holding the exclusive Web Lock `name`. All extension contexts
 * (service worker and pages) share one origin, so the lock is held across
 * them, and it is released if the holder's context goes away.
 */
export function withLock<T>(name: string, fn: () => Promise<T>): Promise<T> {
	return navigator.locks.request(name, fn) as Promise<T>;
}

/**
 * Holds every lock in `names` (taken one after another in the given order)
 * while `fn` runs. Callers pass session locks sorted, then the index lock.
 */
export function withLocks<T>(
	names: string[],
	fn: () => Promise<T>,
): Promise<T> {
	const [first, ...rest] = names;
	if (first === undefined) return fn();
	return withLock(first, () => withLocks(rest, fn));
}
