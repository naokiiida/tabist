/**
 * Keyboard shortcut formatting shared by every surface (popup badges,
 * Options shortcut table, side-panel tooltips, timeline hints).
 *
 * Input is either Chrome's text form ("Alt+Shift+P", what the manifest and
 * `chrome.commands.getAll()` report on Windows/Linux) or its glyph form
 * ("⌥⇧P", what `getAll()` reports on macOS). On Windows/Linux Chrome names
 * the modifiers in the browser's language ("Strg+Umschalttaste+S"); a name
 * Tabist doesn't know is kept as written, in Chrome's order, never dropped.
 *
 * - `formatShortcut(raw)` formats for the user's platform: glyphs on macOS
 *   ("⌥⇧P"), text elsewhere ("Alt+Shift+P"). On macOS the text token "Ctrl"
 *   reads as ⌘ and "MacCtrl" as ⌃, as in the manifest's `suggested_key`.
 * - `formatShortcutFor(raw, platform)` does the same for a given platform.
 * - `formatShortcut(raw, form)` writes the tokens as given, in a fixed form:
 *   "Ctrl" is ⌃ and "Command" is ⌘ on every OS.
 */

/** How a shortcut is written out. */
export type ShortcutForm = "glyph" | "text";

/** The platforms whose shortcuts read differently. */
export type ShortcutPlatform = "mac" | "other";

type Modifier = "ctrl" | "alt" | "shift" | "meta";

/** Canonical modifier order, macOS style: ⌃⌥⇧⌘ */
const ORDER: readonly Modifier[] = ["ctrl", "alt", "shift", "meta"];

const GLYPH: Record<Modifier, string> = {
	ctrl: "⌃",
	alt: "⌥",
	shift: "⇧",
	meta: "⌘",
};

const TEXT: Record<Modifier, string> = {
	ctrl: "Ctrl",
	alt: "Alt",
	shift: "Shift",
	meta: "Command",
};

const GLYPH_TO_MODIFIER: Record<string, Modifier> = {
	"⌃": "ctrl",
	"⌥": "alt",
	"⇧": "shift",
	"⌘": "meta",
};

const NAME_TO_MODIFIER: Record<string, Modifier> = {
	ctrl: "ctrl",
	control: "ctrl",
	macctrl: "ctrl",
	alt: "alt",
	option: "alt",
	opt: "alt",
	shift: "shift",
	command: "meta",
	cmd: "meta",
	meta: "meta",
};

/** A modifier Tabist doesn't know by name, kept as written ("Strg") */
interface LiteralModifier {
	readonly literal: string;
}

/**
 * A shortcut split into its parts. `mods` lists the modifiers in input
 * order: a known one as its `Modifier`, any other non-final token as a
 * `LiteralModifier`. On Windows/Linux Chrome writes modifiers in the
 * browser's language ("Strg+Umschalttaste+S", "Ctrl+Mayús+S").
 */
interface ParsedShortcut {
	mods: (Modifier | LiteralModifier)[];
	key: string;
}

/**
 * Splits "Alt+Shift+P", "⌥⇧P", "⌥+⇧+P" or "Ctrl++" into modifiers and key.
 * The key is the last token that is not a known modifier; an earlier
 * unknown token is kept as a literal modifier, never dropped. With
 * `ctrlIsCommand` (Chrome's text form on macOS) the "Ctrl" token is ⌘.
 */
function parseShortcut(raw: string, ctrlIsCommand = false): ParsedShortcut {
	// Every modifier and unknown token, in input order
	const parts: ParsedShortcut["mods"] = [];
	const addMod = (m: Modifier) => {
		if (!parts.includes(m)) parts.push(m);
	};
	let text = raw.trim();
	// A literal "+" key: "Ctrl++" or "⌘+"
	const plusKey = text.length > 1 && text.endsWith("++");
	if (plusKey) text = text.slice(0, -2);
	for (const part of text.split("+")) {
		let token = part.trim();
		while (token && GLYPH_TO_MODIFIER[token[0]]) {
			addMod(GLYPH_TO_MODIFIER[token[0]]);
			token = token.slice(1).trimStart();
		}
		if (!token) continue;
		const name = token.toLowerCase();
		const mod =
			ctrlIsCommand && name === "ctrl" ? "meta" : NAME_TO_MODIFIER[name];
		if (mod) addMod(mod);
		else parts.push({ literal: token });
	}
	if (plusKey) return { mods: parts, key: "+" };
	// The last unknown token is the key; earlier ones stay modifiers
	const last = parts.findLastIndex((p) => typeof p !== "string");
	if (last === -1) return { mods: parts, key: "" };
	const key = (parts[last] as LiteralModifier).literal;
	return { mods: parts.toSpliced(last, 1), key };
}

function write({ mods, key }: ParsedShortcut, form: ShortcutForm): string {
	const shownKey = key.length === 1 ? key.toUpperCase() : key;
	// Known modifiers only: the canonical order ⌃⌥⇧⌘. With a literal one,
	// the order Chrome gave, which is the platform's own
	const ordered: readonly (Modifier | LiteralModifier)[] = mods.every(
		(m) => typeof m === "string",
	)
		? ORDER.filter((m) => mods.includes(m))
		: mods;
	if (form === "glyph") {
		return (
			ordered
				.map((m) => (typeof m === "string" ? GLYPH[m] : `${m.literal}+`))
				.join("") + shownKey
		);
	}
	return [
		...ordered.map((m) => (typeof m === "string" ? TEXT[m] : m.literal)),
		...(shownKey ? [shownKey] : []),
	].join("+");
}

/**
 * The platform a platform name stands for: "macOS", "MacIntel", "iPhone"
 * and "iPad" are `mac`, anything else `other`.
 */
export function platformOf(name: string): ShortcutPlatform {
	return /mac|iphone|ipad/i.test(name) ? "mac" : "other";
}

/**
 * The user's platform, from `navigator.userAgentData.platform` ("macOS")
 * with a `navigator.platform` ("MacIntel") fallback; `other` without a
 * navigator.
 */
export function currentPlatform(): ShortcutPlatform {
	if (typeof navigator === "undefined") return "other";
	const nav = navigator as Navigator & {
		userAgentData?: { platform?: string };
	};
	return platformOf(nav.userAgentData?.platform || nav.platform || "");
}

/**
 * Formats a shortcut as `platform` writes it: glyphs in the canonical order
 * ⌃⌥⇧⌘ then the key on `mac` ("⌥⇧P"), Chrome's text form elsewhere
 * ("Alt+Shift+P"). On `mac` the text token "Ctrl" is ⌘ (Chrome's manifest
 * meaning) and "MacCtrl" is ⌃. An empty `raw` (unassigned) returns "".
 */
export function formatShortcutFor(
	raw: string,
	platform: ShortcutPlatform,
): string {
	if (!raw.trim()) return "";
	const mac = platform === "mac";
	return write(parseShortcut(raw, mac), mac ? "glyph" : "text");
}

/**
 * Formats a shortcut. Without `form`, for the user's platform (see
 * `formatShortcutFor`). With `form`, the tokens as written, in the canonical
 * modifier order ⌃⌥⇧⌘ then the key (a single character is upper-cased; named
 * keys such as "Space" are kept):
 *
 * - `glyph`: "Alt+Shift+P" → "⌥⇧P"
 * - `text`:  "⇧⌥P" → "Alt+Shift+P"
 *
 * An empty or blank `raw` (an unassigned command) returns "".
 */
export function formatShortcut(raw: string, form?: ShortcutForm): string {
	if (form === undefined) return formatShortcutFor(raw, currentPlatform());
	if (!raw.trim()) return "";
	return write(parseShortcut(raw), form);
}
