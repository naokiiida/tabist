import { writeLocal } from "./io";

/**
 * UI preferences that live in their own chrome.storage.local keys, outside
 * `tabist_settings` (a write there wakes the service worker's settings
 * listener and reconfigures its alarms; these change on every copy or key
 * remap). The Drive backup carries them next to the settings when
 * `backupIncludeSettings` is on, and a restore writes them back.
 *
 * Each key's reader validates what it finds, so a value from an older or
 * hand-edited backup can never break a surface: the backup path copies the
 * values as they are.
 */

/** `{ last, counts }` of "Copy as" (see `useCopyPreference`). */
export const COPY_FORMAT_KEY = "tabist:copy_format";
/** The user's key remapping (filled in by the vim-keys branch). */
export const KEYMAP_KEY = "tabist:keymap";

/** Every preference key the backup carries, in a stable order. */
export const PREFERENCE_KEYS = [COPY_FORMAT_KEY, KEYMAP_KEY] as const;

export type PreferenceKey = (typeof PREFERENCE_KEYS)[number];

/**
 * Stored preference values by key, as found in storage or a backup. A key
 * is absent when nothing is stored for it; values are not validated here.
 */
export type Preferences = Partial<Record<PreferenceKey, unknown>>;

/**
 * The preference entries of `raw` (a backup's `preferences` object): known
 * keys only, without `undefined` or `null` values. Anything that is not a
 * plain object gives `{}`.
 */
export function pickPreferences(raw: unknown): Preferences {
	if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
		return {};
	}
	const source = raw as Record<string, unknown>;
	const out: Preferences = {};
	for (const key of PREFERENCE_KEYS) {
		const value = source[key];
		if (value !== undefined && value !== null) out[key] = value;
	}
	return out;
}

/** Every stored preference; keys with nothing stored are left out. */
export async function readPreferences(): Promise<Preferences> {
	const stored = await chrome.storage.local.get([...PREFERENCE_KEYS]);
	return pickPreferences(stored);
}

/**
 * Writes the given preferences in one storage write. Keys absent from
 * `prefs` keep their stored value; unknown keys are ignored.
 */
export async function writePreferences(prefs: Preferences): Promise<void> {
	const items = pickPreferences(prefs);
	if (Object.keys(items).length === 0) return;
	await writeLocal(items);
}
