import {
	getCurrentScope,
	onScopeDispose,
	type Ref,
	reactive,
	type ShallowRef,
	shallowRef,
} from "vue";
import { getSettings, saveSettings } from "../storage/db";
import { SETTINGS_KEY } from "../storage/keys";
import { DEFAULT_SETTINGS, type Settings } from "../types/session";

export interface SettingsStore {
	/** The committed (stored) settings; replaced, never mutated */
	settings: Readonly<ShallowRef<Settings>>;
	/**
	 * The working copy forms bind with `v-model`. A key whose draft differs
	 * from `settings` is dirty until it is committed.
	 */
	draft: Settings;
	/** False until the stored settings have been read once */
	loaded: Readonly<Ref<boolean>>;
	/** The draft of `key` differs from the committed value. */
	isDirty(key: keyof Settings): boolean;
	/**
	 * Stores the draft values of `keys` as a patch (`saveSettings` merges it
	 * into the stored object), so keys other pages changed meanwhile are
	 * kept. Waits for the first read, so it never writes defaults over
	 * settings it has not seen. Commits of one store are written one after
	 * another, in call order.
	 */
	commit(...keys: (keyof Settings)[]): Promise<void>;
}

type SettingsRecord = Record<keyof Settings, unknown>;

/**
 * The settings of this page: one storage read, one `storage.onChanged`
 * listener, a reactive draft for forms.
 *
 * Changes stored elsewhere (another page, a restored backup, the theme
 * toggle) flow into `settings` and into the draft of every key that is
 * neither dirty nor being committed, so an edit in progress is never
 * overwritten.
 *
 * Call it inside a component setup or effect scope: the listener is removed
 * when that scope is disposed.
 */
export function createSettingsStore(): SettingsStore {
	const settings = shallowRef<Settings>({ ...DEFAULT_SETTINGS });
	const draft = reactive<Settings>({ ...DEFAULT_SETTINGS });
	const loaded = shallowRef(false);
	/** In-flight commits per key; such a key keeps its draft on a merge */
	const committing = new Map<keyof Settings, number>();
	/** Bumped by each external change, so a slower first read can't undo it */
	let changeVersion = 0;
	/**
	 * The tail of this store's write queue. `saveSettings` reads, merges and
	 * writes with an await in between, so two overlapping commits of
	 * different keys would both merge into the same stored object and the
	 * later write would put back the value the earlier one replaced. Chaining
	 * the writes makes each one read what the previous one stored.
	 *
	 * This orders writes within one page only; two pages can still race
	 * (fixing that needs a lock around the read-modify-write in
	 * `saveSettings`, in src/storage).
	 */
	let writes: Promise<unknown> = Promise.resolve();

	function isDirty(key: keyof Settings): boolean {
		return !Object.is(draft[key], settings.value[key]);
	}

	function accept(stored: Partial<Settings> | undefined) {
		const next: Settings = { ...DEFAULT_SETTINGS, ...(stored ?? {}) };
		const keys = new Set([
			...Object.keys(settings.value),
			...Object.keys(next),
		]) as Set<keyof Settings>;
		const target = draft as SettingsRecord;
		for (const key of keys) {
			if (!isDirty(key) && !committing.has(key)) {
				target[key] = next[key];
			}
		}
		settings.value = next;
	}

	function onChanged(
		changes: Record<string, chrome.storage.StorageChange>,
		area: string,
	) {
		if (area !== "local" || !(SETTINGS_KEY in changes)) return;
		changeVersion++;
		accept(changes[SETTINGS_KEY].newValue as Partial<Settings> | undefined);
	}

	const hasStorage =
		typeof chrome !== "undefined" && Boolean(chrome.storage?.onChanged);
	if (hasStorage) chrome.storage.onChanged.addListener(onChanged);
	if (getCurrentScope()) {
		onScopeDispose(() => {
			if (hasStorage) chrome.storage.onChanged.removeListener(onChanged);
		});
	}

	const firstRead = changeVersion;
	const ready = getSettings().then((stored) => {
		if (firstRead === changeVersion) accept(stored);
		loaded.value = true;
	});

	async function commit(...keys: (keyof Settings)[]): Promise<void> {
		await ready;
		if (keys.length === 0) return;
		const patch = Object.fromEntries(
			keys.map((key) => [key, draft[key]]),
		) as Partial<Settings>;
		for (const key of keys) committing.set(key, (committing.get(key) ?? 0) + 1);
		try {
			const write = writes.then(() => saveSettings(patch));
			writes = write.catch(() => {});
			await write;
			settings.value = { ...settings.value, ...patch };
		} finally {
			for (const key of keys) {
				const left = (committing.get(key) ?? 1) - 1;
				if (left > 0) committing.set(key, left);
				else committing.delete(key);
			}
		}
	}

	return { settings, draft, loaded, isDirty, commit };
}
