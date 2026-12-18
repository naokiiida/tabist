/**
 * Thin wrapper over chrome.i18n: the browser's UI language picks the locale
 * (en or ja, from _locales/ generated at build time), there is no in-app
 * switch. Strings live in src/i18n/messages/.
 */
import { fallback } from "./fallback";
import type { MessageKey } from "./messages/en";

export type { MessageKey } from "./messages/en";

type Sub = string | number;

/** Base names `b` for which both `b_one` and `b_other` exist. */
export type PluralKey = {
	[K in MessageKey]: K extends `${infer B}_other`
		? `${B}_one` extends MessageKey
			? B
			: never
		: never;
}[MessageKey];

const getMessage: ((key: string, subs?: string[]) => string) | undefined =
	globalThis.chrome?.i18n?.getMessage?.bind(globalThis.chrome.i18n);

/** `$1`..`$9` -> subs, `$$` -> `$`, as chrome.i18n does. */
export function substitute(text: string, subs: string[]): string {
	return text.replace(/\$(\$|[1-9])/g, (_, c: string) =>
		c === "$" ? "$" : (subs[Number(c) - 1] ?? ""),
	);
}

/** The localised text of `key`, with `$1`..`$9` replaced by `subs`. */
export function t(key: MessageKey, ...subs: Sub[]): string {
	const strs = subs.map(String);
	const msg = getMessage?.(key, strs);
	if (msg) return msg;
	const text = fallback?.[key];
	return text === undefined ? key : substitute(text, strs);
}

let locale: string | undefined;

/**
 * The browser UI language (BCP 47), for Intl formatters. Without chrome.i18n
 * (Node specs) it is en-US, to match the English fallback texts.
 */
export function uiLocale(): string {
	const i18n = globalThis.chrome?.i18n;
	locale ??= i18n
		? i18n.getUILanguage?.() || globalThis.navigator?.language || "en-US"
		: "en-US";
	return locale;
}

let pluralRules: Intl.PluralRules | undefined;
let numberFormat: Intl.NumberFormat | undefined;

/** A count in the UI locale's digits ("1,234"). */
export function formatCount(n: number): string {
	numberFormat ??= new Intl.NumberFormat(uiLocale());
	return numberFormat.format(n);
}

/**
 * Plural message `<base>_one` / `<base>_other`, chosen by Intl.PluralRules.
 * `$1` is the formatted count, `subs` fill `$2`..`$9`.
 */
export function tn(base: PluralKey, count: number, ...subs: Sub[]): string {
	pluralRules ??= new Intl.PluralRules(uiLocale());
	const form = pluralRules.select(count) === "one" ? "one" : "other";
	return t(`${base}_${form}` as MessageKey, formatCount(count), ...subs);
}
