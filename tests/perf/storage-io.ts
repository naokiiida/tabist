import type { Page } from "@playwright/test";

/**
 * chrome.storage I/O probes for extension pages, installed before any app
 * script runs. They wrap `chrome.storage.local.{get,set,remove}` to count
 * calls and the UTF-8 byte length of their JSON, and record every
 * `chrome.storage.onChanged` event the page receives. Times are absolute
 * (`performance.timeOrigin + performance.now()`), so events recorded on two
 * pages of the same browser can be subtracted.
 *
 * Tests can also hold `set` calls until released (to interleave two writers
 * deterministically) or make the next `set` reject (to fake a quota error).
 * Only writes made by the probed page are seen; the service worker's are not.
 */

export interface StorageCall {
	keys: string[];
	/** UTF-8 bytes of JSON.stringify(argument) (for get: of the result) */
	bytes: number;
	/** absolute ms when called */
	start: number;
	/** absolute ms when its promise settled */
	end?: number;
	error?: string;
}

export interface StorageChangeRecord {
	area: string;
	keys: string[];
	/** UTF-8 bytes of JSON.stringify(changes), oldValue and newValue both */
	bytes: number;
	/** absolute ms when the first onChanged listener ran */
	at: number;
}

export interface StorageIO {
	gets: StorageCall[];
	sets: StorageCall[];
	removes: StorageCall[];
	changes: StorageChangeRecord[];
	/** absolute ms of trusted click events, newest last */
	clicks: number[];
	/** set calls currently held back by holdSets() */
	held: number;
}

interface ProbeState {
	gets: StorageCall[];
	sets: StorageCall[];
	removes: StorageCall[];
	changes: { area: string; keys: string[]; at: number; payload: unknown }[];
	clicks: number[];
	hold: boolean;
	held: (() => void)[];
	failNext: string | null;
}

function installStorageProbe() {
	const now = () => performance.timeOrigin + performance.now();
	const enc = new TextEncoder();
	const size = (v: unknown) =>
		v === undefined ? 0 : enc.encode(JSON.stringify(v)).length;
	const state: ProbeState = {
		gets: [],
		sets: [],
		removes: [],
		changes: [],
		clicks: [],
		hold: false,
		held: [],
		failNext: null,
	};
	(window as unknown as { __storageIO: ProbeState }).__storageIO = state;

	addEventListener(
		"click",
		(e) => {
			if (e.isTrusted) state.clicks.push(performance.timeOrigin + e.timeStamp);
		},
		{ capture: true },
	);

	const storage = globalThis.chrome?.storage;
	if (!storage?.local) return;
	const local = storage.local;
	const origGet = local.get.bind(local);
	const origSet = local.set.bind(local);
	const origRemove = local.remove.bind(local);

	const settle = <T>(
		call: StorageCall,
		p: Promise<T>,
		after?: (v: T) => void,
	) =>
		p.then(
			(v) => {
				call.end = now();
				after?.(v);
				return v;
			},
			(err: unknown) => {
				call.end = now();
				call.error = String(err);
				throw err;
			},
		);
	// The app only uses the promise forms; still honor a trailing callback
	const withCallback = <T>(p: Promise<T>, cb: unknown) => {
		if (typeof cb === "function")
			p.then(
				(v) => cb(v),
				() => cb(),
			);
		return p;
	};

	const keysOf = (arg: unknown): string[] =>
		arg == null
			? []
			: typeof arg === "string"
				? [arg]
				: Array.isArray(arg)
					? arg.map(String)
					: Object.keys(arg as object);

	const wrapped = {
		get(keys?: unknown, cb?: unknown) {
			const call: StorageCall = { keys: keysOf(keys), bytes: 0, start: now() };
			state.gets.push(call);
			const p = settle(
				call,
				(origGet as (k?: unknown) => Promise<Record<string, unknown>>)(keys),
				(v) => {
					call.bytes = size(v);
				},
			);
			return withCallback(p, cb);
		},
		set(items: Record<string, unknown>, cb?: unknown) {
			const call: StorageCall = {
				keys: keysOf(items),
				bytes: size(items),
				start: now(),
			};
			state.sets.push(call);
			let p: Promise<void>;
			if (state.failNext !== null) {
				const message = state.failNext;
				state.failNext = null;
				p = Promise.reject(new Error(message));
			} else if (state.hold) {
				p = new Promise<void>((resolve, reject) => {
					state.held.push(() => origSet(items).then(resolve, reject));
				});
			} else {
				p = origSet(items);
			}
			return withCallback(settle(call, p), cb);
		},
		remove(keys: string | string[], cb?: unknown) {
			const call: StorageCall = {
				keys: keysOf(keys),
				bytes: size(keys),
				start: now(),
			};
			state.removes.push(call);
			return withCallback(settle(call, origRemove(keys)), cb);
		},
	};
	// Extension API methods are plain writable properties of the namespace
	for (const [name, fn] of Object.entries(wrapped)) {
		Object.defineProperty(local, name, {
			value: fn,
			writable: true,
			configurable: true,
		});
	}

	storage.onChanged.addListener((changes, area) => {
		// Sized lazily in readStorageIO so probing doesn't slow the page
		state.changes.push({
			area,
			keys: Object.keys(changes),
			at: now(),
			payload: changes,
		});
	});
}

/** Installs the probes on every document `page` loads from now on. */
export async function installStorageProbes(page: Page) {
	await page.addInitScript(installStorageProbe);
}

/** Forgets everything recorded so far (held calls stay held). */
export async function resetStorageIO(page: Page) {
	await page.evaluate(() => {
		const s = (window as unknown as { __storageIO: ProbeState }).__storageIO;
		s.gets.length = 0;
		s.sets.length = 0;
		s.removes.length = 0;
		s.changes.length = 0;
		s.clicks.length = 0;
	});
}

export async function readStorageIO(page: Page): Promise<StorageIO> {
	return page.evaluate(() => {
		const s = (window as unknown as { __storageIO: ProbeState }).__storageIO;
		const enc = new TextEncoder();
		return {
			gets: s.gets.slice(),
			sets: s.sets.slice(),
			removes: s.removes.slice(),
			changes: s.changes.map(({ area, keys, at, payload }) => ({
				area,
				keys,
				at,
				bytes: enc.encode(JSON.stringify(payload)).length,
			})),
			clicks: s.clicks.slice(),
			held: s.held.length,
		};
	});
}

/** From now on, `set` calls wait until releaseSets() instead of writing. */
export async function holdSets(page: Page) {
	await page.evaluate(() => {
		(window as unknown as { __storageIO: ProbeState }).__storageIO.hold = true;
	});
}

/** Performs the held `set` calls in order and stops holding new ones. */
export async function releaseSets(page: Page) {
	await page.evaluate(() => {
		const s = (window as unknown as { __storageIO: ProbeState }).__storageIO;
		s.hold = false;
		for (const run of s.held.splice(0)) run();
	});
}

/** Makes the page's next `set` call reject with `message`, writing nothing. */
export async function failNextSet(
	page: Page,
	message = "QUOTA_BYTES quota exceeded",
) {
	await page.evaluate((m) => {
		(window as unknown as { __storageIO: ProbeState }).__storageIO.failNext = m;
	}, message);
}

/** UTF-8 bytes of JSON.stringify(value), as the probes count them. */
export function jsonBytes(value: unknown): number {
	return Buffer.byteLength(JSON.stringify(value), "utf8");
}
