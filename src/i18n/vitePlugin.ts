import type { Plugin } from "vite";
import { parts } from "./messages/en";
import { ja } from "./messages/ja";

export interface ChromeMessage {
	message: string;
}

/** `{ key: text }` -> the chrome.i18n messages.json shape. */
export function toMessagesJson(
	messages: Record<string, string>,
): Record<string, ChromeMessage> {
	const out: Record<string, ChromeMessage> = {};
	for (const [key, message] of Object.entries(messages)) {
		out[key] = { message };
	}
	return out;
}

/** Keys defined in more than one per-surface English file. */
export function duplicateKeys(
	groups: Record<string, Record<string, string>>,
): string[] {
	const seen = new Set<string>();
	const dupes: string[] = [];
	for (const group of Object.values(groups)) {
		for (const key of Object.keys(group)) {
			if (seen.has(key)) dupes.push(key);
			seen.add(key);
		}
	}
	return dupes;
}

/**
 * Emits `_locales/<lang>/messages.json` from the TypeScript sources and, in the
 * bundle, empties the English fallback table that only Node specs need (the
 * extension always has chrome.i18n and every key).
 */
export function chromeI18n(): Plugin {
	return {
		name: "tabist-chrome-i18n",
		apply: "build",
		load(id) {
			if (id.replaceAll("\\", "/").endsWith("/src/i18n/fallback.ts")) {
				return "export const fallback = undefined;";
			}
			return null;
		},
		generateBundle() {
			const dupes = duplicateKeys(parts);
			if (dupes.length > 0) {
				this.error(`duplicate i18n keys: ${dupes.join(", ")}`);
			}
			const en = Object.assign({}, ...Object.values(parts)) as Record<
				string,
				string
			>;
			for (const [lang, messages] of Object.entries({ en, ja })) {
				this.emitFile({
					type: "asset",
					fileName: `_locales/${lang}/messages.json`,
					source: `${JSON.stringify(toMessagesJson(messages), null, "\t")}\n`,
				});
			}
		},
	};
}
