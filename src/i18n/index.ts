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

/** Private-use characters standing in for `$1`..`$9` in `tParts`. */
const SLOT_BASE = 0xe000;

/**
 * The text of `key` split at its substitutions: literal runs, and the slot
 * number `n` (1-based) wherever `$n` stands, so markup can go between the
 * words (`<strong>`, a `<kbd>`, a button) in the order the locale puts it.
 */
export function tParts(key: MessageKey, slots: number): (string | number)[] {
	const marks = Array.from({ length: slots }, (_, i) =>
		String.fromCharCode(SLOT_BASE + i + 1),
	);
	const out: (string | number)[] = [];
	let run = "";
	for (const ch of t(key, ...marks)) {
		const slot = ch.charCodeAt(0) - SLOT_BASE;
		if (slot >= 1 && slot <= slots) {
			if (run) out.push(run);
			run = "";
			out.push(slot);
		} else {
			run += ch;
		}
	}
	if (run) out.push(run);
	return out;
}

/**
 * `key` looked up once, as a function filling `$1`..`$n`: for labels built
 * per row, where a chrome.i18n call each render would add up.
 */
export function tFormat(
	key: MessageKey,
	slots = 1,
): (...subs: Sub[]) => string {
	const parts = tParts(key, slots);
	return (...subs) => {
		let text = "";
		for (const p of parts) {
			text += typeof p === "number" ? String(subs[p - 1] ?? "") : p;
		}
		return text;
	};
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

/**
 * `tn` with both forms looked up once (`tFormat`), for counts rendered per
 * row or per group.
 */
export function tnFormat(
	base: PluralKey,
	slots = 1,
): (count: number, ...subs: Sub[]) => string {
	const one = tFormat(`${base}_one` as MessageKey, slots);
	const other = tFormat(`${base}_other` as MessageKey, slots);
	return (count, ...subs) => {
		pluralRules ??= new Intl.PluralRules(uiLocale());
		const format = pluralRules.select(count) === "one" ? one : other;
		return format(formatCount(count), ...subs);
	};
}
