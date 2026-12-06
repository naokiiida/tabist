import { type Ref, shallowRef } from "vue";
import { KEYMAP_KEY } from "../storage/preferences";

/**
 * What `tabist:keymap` holds. Version 1 may grow fields (the leader key,
 * rebinding overrides); readers keep the ones they do not know when they
 * write it back.
 */
export interface StoredKeymap {
	v: 1;
	/** The single-key vim shortcuts on the timeline (j/k, gg, dd, …) */
	vim: boolean;
}

/** Vim keys are on until the user turns them off (roadmap §8.3). */
export const DEFAULT_KEYMAP: Readonly<StoredKeymap> = Object.freeze({
	v: 1,
	vim: true,
});

function isPlainObject(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * A stored (or restored) `tabist:keymap` value made safe to use. A Drive
 * restore writes back whatever the backup holds, so anything that is not a
 * version-1 object, or a `vim` that is not a boolean, gives the default.
 */
export function parseStoredKeymap(raw: unknown): StoredKeymap {
	if (!isPlainObject(raw) || raw.v !== 1) return { ...DEFAULT_KEYMAP };
	return {
		v: 1,
		vim: typeof raw.vim === "boolean" ? raw.vim : DEFAULT_KEYMAP.vim,
	};
}

export interface KeymapPrefs {
	/** Whether the vim keys are on (the default until storage answers) */
	vim: Readonly<Ref<boolean>>;
	/**
	 * True once the stored value has been read (or failed to be). Keys are
	 * installed only then, so a user who turned them off never gets them
	 * for the first moments of a page.
	 */
	loaded: Readonly<Ref<boolean>>;
	/** Turns the vim keys on or off; every open page follows at once. */
	setVim(on: boolean): Promise<void>;
	/** Settles once the stored value has been read (or failed to be). */
	ready: Promise<void>;
}

function hasStorage(): boolean {
	return typeof chrome !== "undefined" && Boolean(chrome.storage?.local);
}

/**
 * Keymap preferences backed by `chrome.storage.local`, kept current by
 * `storage.onChanged` (the Options switch, a backup restore). Pages use the
 * shared `useKeymapPrefs()`; this is exported for tests.
 */
export function createKeymapPrefs(): KeymapPrefs & {
	/** Stops following storage changes (tests only). */
	dispose(): void;
} {
	const storage = hasStorage();
	const vim = shallowRef(DEFAULT_KEYMAP.vim);
	const loaded = shallowRef(!storage);
	// The stored object as last seen, so a write keeps fields this version
	// does not know (added later within v1)
	let stored: Record<string, unknown> = {};
	// A change that lands before the first read is newer than it
	let settled = false;

	function apply(raw: unknown): void {
		const parsed = parseStoredKeymap(raw);
		stored = isPlainObject(raw) && raw.v === 1 ? raw : {};
		vim.value = parsed.vim;
	}

	function onChanged(
		changes: Record<string, chrome.storage.StorageChange>,
		area: string,
	): void {
		const change = area === "local" ? changes[KEYMAP_KEY] : undefined;
		if (!change) return;
		settled = true;
		apply(change.newValue);
	}

	if (storage) chrome.storage.onChanged?.addListener(onChanged);

	const ready: Promise<void> = storage
		? chrome.storage.local
				.get(KEYMAP_KEY)
				.then((items) => {
					if (!settled) apply(items[KEYMAP_KEY]);
				})
				.catch((err: unknown) => {
					console.warn("[Tabist] Failed to read the keymap:", err);
				})
				.finally(() => {
					settled = true;
					loaded.value = true;
				})
		: Promise.resolve();

	async function setVim(on: boolean): Promise<void> {
		vim.value = on;
		if (!storage) return;
		await ready;
		const next = { ...stored, v: 1, vim: on };
		stored = next;
		try {
			// Not writeLocal: a failed preference write should not raise the
			// storage-full toast meant for lost sessions
			await chrome.storage.local.set({ [KEYMAP_KEY]: next });
		} catch (err) {
			console.warn("[Tabist] Failed to save the keymap:", err);
		}
	}

	return {
		vim,
		loaded,
		setVim,
		ready,
		dispose() {
			if (storage) chrome.storage.onChanged?.removeListener(onChanged);
		},
	};
}

let shared: KeymapPrefs | undefined;

/**
 * The page's keymap preferences (`tabist:keymap`): one per document, shared
 * by every caller and registering nothing per caller.
 */
export function useKeymapPrefs(): KeymapPrefs {
	shared ??= createKeymapPrefs();
	return shared;
}
