import { type InjectionKey, inject, provide, type ShallowRef } from "vue";
import { useFlashMessage } from "../composables/useFlashMessage";
import {
	createSettingsStore,
	type SettingsStore,
} from "../composables/useSettings";
import { t } from "../i18n";
import type { Settings } from "../types/session";

const SAVED_MESSAGE = t("options_saved");
const SAVED_MS = 2500;

/** The Options page's settings: the store plus its save confirmation. */
export interface SettingsContext extends SettingsStore {
	/** Commits `keys` (a patch), then shows the save confirmation. */
	save(...keys: (keyof Settings)[]): Promise<void>;
	/** Sets the draft of `key` to `value`, then saves it (a toggle). */
	update<K extends keyof Settings>(key: K, value: Settings[K]): Promise<void>;
	/** The save confirmation on show; "" when none */
	saveStatus: Readonly<ShallowRef<string>>;
	/** Shows the save confirmation for a write made elsewhere (the theme). */
	confirmSaved(): void;
}

const SETTINGS_CONTEXT: InjectionKey<SettingsContext> =
	Symbol("options-settings");

/**
 * Creates the page's single settings store and provides it to the
 * sections. Call once, in the Options root's setup.
 */
export function provideSettings(): SettingsContext {
	const store = createSettingsStore();
	const status = useFlashMessage(SAVED_MS);

	const context: SettingsContext = {
		...store,
		saveStatus: status.message,
		confirmSaved() {
			status.show(SAVED_MESSAGE);
		},
		async save(...keys) {
			await store.commit(...keys);
			status.show(SAVED_MESSAGE);
		},
		update(key, value) {
			store.draft[key] = value;
			return context.save(key);
		},
	};
	provide(SETTINGS_CONTEXT, context);
	return context;
}

/** The store `provideSettings()` created in the Options root. */
export function useSettingsContext(): SettingsContext {
	const context = inject(SETTINGS_CONTEXT);
	if (!context) {
		throw new Error(
			"useSettingsContext() needs provideSettings() in the Options root",
		);
	}
	return context;
}
