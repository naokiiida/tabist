import { computed, type Ref, shallowRef } from "vue";
import {
	applyOverrides,
	DEFAULT_LEADER,
	isLeaderKey,
	isValidBinding,
	type KeyBinding,
	type KeyOverrides,
	LEADER_BINDINGS,
	type LeaderKey,
} from "../commands/keymap";
import { VIM_BINDINGS } from "../commands/navHelp";
import { KEYMAP_KEY } from "../storage/preferences";

/**
 * What `tabist:keymap` holds, read back: version 1, grown additively (the
 * leader and the rebinding came after the vim switch). The stored object
 * keeps differences only: `leader` and `overrides` are left out while they
 * are the defaults, and readers keep fields they do not know when they
 * write it back.
 */
export interface StoredKeymap {
	v: 1;
	/** The single-key shortcuts on the timeline (vim keys and the leader) */
	vim: boolean;
	/** What `<leader>` stands for */
	leader: LeaderKey;
	/** Rebound commands only, by id (see `KeyOverrides`) */
	overrides: KeyOverrides;
}

/** Vim keys on, leader Space, nothing rebound (roadmap §8.3). */
export const DEFAULT_KEYMAP: Readonly<StoredKeymap> = Object.freeze({
	v: 1,
	vim: true,
	leader: DEFAULT_LEADER,
	overrides: Object.freeze({}),
});

/**
 * Every in-page binding the user can change, as shipped: the vim keys, then
 * the leader sequences. Always-on keys (`$mod+k`, Enter on a row) are not
 * among them.
 */
export const DEFAULT_BINDINGS: readonly KeyBinding[] = Object.freeze([
	...VIM_BINDINGS,
	...LEADER_BINDINGS,
]);

/** The shipped keys of a command, as written */
export function defaultKeysFor(command: string): string[] {
	return DEFAULT_BINDINGS.filter((b) => b.command === command).map(
		(b) => b.keys,
	);
}

/** The in-page bindings with the user's overrides applied */
export function userBindings(overrides: KeyOverrides): KeyBinding[] {
	return applyOverrides(DEFAULT_BINDINGS, overrides);
}

// Generous bounds: a restored backup can hold anything
const MAX_OVERRIDES = 200;
const MAX_KEYS_PER_COMMAND = 8;
const COMMAND_ID = /^[a-z][\w.-]{0,63}$/i;

function isPlainObject(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** The distinct keys of a list, in order */
function distinct(keys: readonly string[]): string[] {
	return [...new Set(keys)];
}

/**
 * Stored overrides made safe: entries whose id does not look like a command
 * id, or whose keys are not a short list of valid bindings, are dropped
 * whole (the command keeps its defaults). An empty list means no keys.
 */
function parseOverrides(raw: unknown): KeyOverrides {
	const out: Record<string, readonly string[] | null> = {};
	if (!isPlainObject(raw)) return Object.freeze(out);
	let count = 0;
	for (const [id, value] of Object.entries(raw)) {
		if (count >= MAX_OVERRIDES) break;
		if (!COMMAND_ID.test(id)) continue;
		if (value === null) {
			out[id] = null;
		} else if (
			Array.isArray(value) &&
			value.length <= MAX_KEYS_PER_COMMAND &&
			value.every(isValidBinding)
		) {
			const keys = distinct(value);
			out[id] = keys.length > 0 ? Object.freeze(keys) : null;
		} else {
			continue;
		}
		count++;
	}
	return Object.freeze(out);
}

/**
 * A stored (or restored) `tabist:keymap` value made safe to use. A Drive
 * restore writes back whatever the backup holds, so anything that is not a
 * version-1 object gives the defaults, and each field that does not
 * validate falls back to its default on its own.
 */
export function parseStoredKeymap(raw: unknown): StoredKeymap {
	if (!isPlainObject(raw) || raw.v !== 1) return { ...DEFAULT_KEYMAP };
	return {
		v: 1,
		vim: typeof raw.vim === "boolean" ? raw.vim : DEFAULT_KEYMAP.vim,
		leader: isLeaderKey(raw.leader) ? raw.leader : DEFAULT_LEADER,
		overrides: parseOverrides(raw.overrides),
	};
}

/** Same keys, in any order */
function sameKeys(a: readonly string[], b: readonly string[]): boolean {
	const set = new Set(a);
	return set.size === new Set(b).size && b.every((k) => set.has(k));
}

export interface KeymapPrefs {
	/** Whether the vim keys (and the leader) are on; the default until storage answers */
	vim: Readonly<Ref<boolean>>;
	leader: Readonly<Ref<LeaderKey>>;
	/** The rebound commands (frozen; replaced on every change) */
	overrides: Readonly<Ref<KeyOverrides>>;
	/** Every rebindable in-page binding, overrides applied */
	bindings: Readonly<Ref<readonly KeyBinding[]>>;
	/**
	 * True once the stored value has been read (or failed to be). Keys are
	 * installed only then, so a user who turned them off never gets them
	 * for the first moments of a page.
	 */
	loaded: Readonly<Ref<boolean>>;
	/** Turns the vim keys on or off; every open page follows at once. */
	setVim(on: boolean): Promise<void>;
	setLeader(leader: LeaderKey): Promise<void>;
	/**
	 * Gives a command these keys (invalid ones are dropped; none unbinds
	 * it). Keys equal to its defaults clear the override.
	 */
	setKeys(command: string, keys: readonly string[]): Promise<void>;
	/** Gives a command back its default keys. */
	resetKeys(command: string): Promise<void>;
	/** Gives every command back its default keys. */
	resetAllKeys(): Promise<void>;
	/** Settles once the stored value has been read (or failed to be). */
	ready: Promise<void>;
}

function hasStorage(): boolean {
	return typeof chrome !== "undefined" && Boolean(chrome.storage?.local);
}

/**
 * Keymap preferences backed by `chrome.storage.local`, kept current by
 * `storage.onChanged` (the Options section, a backup restore). Pages use the
 * shared `useKeymapPrefs()`; this is exported for tests.
 */
export function createKeymapPrefs(): KeymapPrefs & {
	/** Stops following storage changes (tests only). */
	dispose(): void;
} {
	const storage = hasStorage();
	const vim = shallowRef(DEFAULT_KEYMAP.vim);
	const leader = shallowRef<LeaderKey>(DEFAULT_KEYMAP.leader);
	const overrides = shallowRef<KeyOverrides>(DEFAULT_KEYMAP.overrides);
	const bindings = computed(() => userBindings(overrides.value));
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
		leader.value = parsed.leader;
		overrides.value = parsed.overrides;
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

	/**
	 * Applies `change` at once, and again once the stored value has been
	 * read (which may have replaced it), then writes the result: the stored
	 * object with differences only.
	 */
	async function update(change: () => void): Promise<void> {
		change();
		if (!storage) return;
		await ready;
		change();
		const next: Record<string, unknown> = { ...stored, v: 1, vim: vim.value };
		if (leader.value === DEFAULT_LEADER) delete next.leader;
		else next.leader = leader.value;
		if (Object.keys(overrides.value).length === 0) delete next.overrides;
		else next.overrides = overrides.value;
		stored = next;
		try {
			// Not writeLocal: a failed preference write should not raise the
			// storage-full toast meant for lost sessions
			await chrome.storage.local.set({ [KEYMAP_KEY]: next });
		} catch (err) {
			console.warn("[Tabist] Failed to save the keymap:", err);
		}
	}

	function withOverride(
		command: string,
		keys: readonly string[] | null | undefined,
	): KeyOverrides {
		const next: Record<string, readonly string[] | null> = {
			...overrides.value,
		};
		if (keys === undefined) delete next[command];
		else next[command] = keys;
		return Object.freeze(next);
	}

	return {
		vim,
		leader,
		overrides,
		bindings,
		loaded,
		ready,
		setVim: (on) =>
			update(() => {
				vim.value = on;
			}),
		setLeader: (key) =>
			update(() => {
				if (isLeaderKey(key)) leader.value = key;
			}),
		setKeys(command, keys) {
			const clean = distinct(keys.filter(isValidBinding)).slice(
				0,
				MAX_KEYS_PER_COMMAND,
			);
			const same = sameKeys(clean, defaultKeysFor(command));
			return update(() => {
				overrides.value = withOverride(
					command,
					same ? undefined : clean.length > 0 ? Object.freeze(clean) : null,
				);
			});
		},
		resetKeys: (command) =>
			update(() => {
				overrides.value = withOverride(command, undefined);
			}),
		resetAllKeys: () =>
			update(() => {
				overrides.value = DEFAULT_KEYMAP.overrides;
			}),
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
