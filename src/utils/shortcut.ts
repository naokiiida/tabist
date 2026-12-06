/**
 * Keyboard shortcut formatting shared by every surface (popup badges,
 * Options shortcut table, timeline hints).
 *
 * Input is either Chrome's text form ("Alt+Shift+P", what the manifest and
 * `chrome.commands.getAll()` report on Windows/Linux) or its glyph form
 * ("⌥⇧P", what `getAll()` reports on macOS). Tokens are read literally:
 * "Ctrl" is ⌃ and "Command" is ⌘ on every OS. Platform-aware formatting
 * (Chrome's "Ctrl" meaning ⌘ on macOS) is roadmap F2.
 */

/** How a shortcut is written out. */
export type ShortcutForm = "glyph" | "text";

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

/**
 * Splits "Alt+Shift+P", "⌥⇧P", "⌥+⇧+P" or "Ctrl++" into modifiers and key.
 * The key is whatever is not a modifier (the last one wins).
 */
function parseShortcut(raw: string): { mods: Set<Modifier>; key: string } {
	const mods = new Set<Modifier>();
	let key = "";
	let text = raw.trim();
	// A literal "+" key: "Ctrl++" or "⌘+"
	if (text.length > 1 && text.endsWith("++")) {
		key = "+";
		text = text.slice(0, -2);
	}
	for (const part of text.split("+")) {
		let token = part.trim();
		while (token && GLYPH_TO_MODIFIER[token[0]]) {
			mods.add(GLYPH_TO_MODIFIER[token[0]]);
			token = token.slice(1).trimStart();
		}
		if (!token) continue;
		const mod = NAME_TO_MODIFIER[token.toLowerCase()];
		if (mod) mods.add(mod);
		else key = token;
	}
	return { mods, key };
}

/**
 * Formats a shortcut in the canonical modifier order ⌃⌥⇧⌘, then the key
 * (a single character is upper-cased; named keys such as "Space" are kept).
 *
 * - `glyph`: "Alt+Shift+P" → "⌥⇧P"
 * - `text`:  "⇧⌥P" → "Alt+Shift+P"
 *
 * An empty or blank `raw` (an unassigned command) returns "".
 */
export function formatShortcut(raw: string, form: ShortcutForm): string {
	if (!raw.trim()) return "";
	const { mods, key } = parseShortcut(raw);
	const shownKey = key.length === 1 ? key.toUpperCase() : key;
	const ordered = ORDER.filter((m) => mods.has(m));
	if (form === "glyph") {
		return ordered.map((m) => GLYPH[m]).join("") + shownKey;
	}
	return [...ordered.map((m) => TEXT[m]), ...(shownKey ? [shownKey] : [])].join(
		"+",
	);
}
