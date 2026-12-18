/**
 * The in-page keymap, pure: no Vue, no DOM listeners (`useKeymap` installs
 * it on the page).
 *
 * Grammar. A binding is a sequence of chords separated by spaces
 * (`g g`, `<leader> c r`); a chord is modifiers and a key joined by `+`
 * (`$mod+k`, `Shift+Enter`, `Ctrl+Alt+Delete`).
 * - `$mod` is ⌘ on macOS and Ctrl elsewhere; `<leader>` stands for the
 *   leader sequence (default `Space`).
 * - A printable key without Ctrl/Alt/⌘ is matched as typed, case-sensitive:
 *   `J` is Shift+j, `?` is whatever the layout types it with. `Shift+j` is
 *   accepted as `J`; other shifted characters must be written as themselves
 *   (`Shift+/` is rejected: the layout decides what it types).
 * - With Ctrl/Alt/⌘ the key is the physical letter or digit (`$mod+k`
 *   matches whatever Alt turns k into) and Shift is explicit.
 * - Named keys: Enter, Escape (Esc), Space, Tab, Backspace, Delete, Home,
 *   End, PageUp, PageDown, ArrowUp/Down/Left/Right (Up, Down, …), F1–F12.
 */

import { t } from "../i18n";
import { TAB_GROUP_COLORS } from "../types/session";

/** How the user binds a command */
export interface KeyBinding {
	/** e.g. "$mod+k", "g g" */
	readonly keys: string;
	readonly command: string;
}

export interface KeymapOptions {
	/** The leader sequence `<leader>` expands to (default "Space") */
	leader?: string;
	/** Platform for `$mod` (default: detected) */
	mac?: boolean;
}

/** A binding with its sequence in canonical chords */
export interface ResolvedBinding extends KeyBinding {
	readonly sequence: readonly string[];
}

/** Two bindings that cannot both work as written */
export interface KeyConflict {
	/** `same`: identical sequences; `prefix`: `a` is a prefix of `b`, so `b` wins and `a` never fires */
	readonly kind: "same" | "prefix";
	readonly a: ResolvedBinding;
	readonly b: ResolvedBinding;
}

export interface Keymap {
	readonly bindings: readonly ResolvedBinding[];
	/** The key strings bound to a command, as written */
	keysFor(command: string): readonly string[];
	/** The command a complete sequence runs, if any */
	lookup(sequence: readonly string[]): string | undefined;
	/** Whether `sequence` is the start of a longer binding */
	isPrefix(sequence: readonly string[]): boolean;
	conflicts(): KeyConflict[];
}

/** Waits this long for the next chord of a sequence */
export const SEQUENCE_TIMEOUT_MS = 1000;

type Mod = "Control" | "Alt" | "Shift" | "Meta";
const MOD_ORDER: readonly Mod[] = ["Control", "Alt", "Shift", "Meta"];

const MOD_NAMES: Record<string, Mod | "$mod"> = {
	$mod: "$mod",
	ctrl: "Control",
	control: "Control",
	alt: "Alt",
	option: "Alt",
	opt: "Alt",
	shift: "Shift",
	meta: "Meta",
	cmd: "Meta",
	command: "Meta",
};

const KEY_ALIASES: Record<string, string> = {
	esc: "Escape",
	escape: "Escape",
	enter: "Enter",
	return: "Enter",
	space: "Space",
	spacebar: "Space",
	tab: "Tab",
	backspace: "Backspace",
	delete: "Delete",
	del: "Delete",
	home: "Home",
	end: "End",
	pageup: "PageUp",
	pagedown: "PageDown",
	up: "ArrowUp",
	down: "ArrowDown",
	left: "ArrowLeft",
	right: "ArrowRight",
	arrowup: "ArrowUp",
	arrowdown: "ArrowDown",
	arrowleft: "ArrowLeft",
	arrowright: "ArrowRight",
	insert: "Insert",
	contextmenu: "ContextMenu",
};

const MODIFIER_KEYS = new Set([
	"Shift",
	"Control",
	"Alt",
	"Meta",
	"AltGraph",
	"CapsLock",
	"Fn",
	"FnLock",
	"Hyper",
	"Super",
	"Symbol",
	"NumLock",
	"ScrollLock",
	"OS",
	"Dead",
	"Process",
	"Unidentified",
]);

/** macOS (⌘ is `$mod`); false outside a browser */
export function isMacPlatform(): boolean {
	if (typeof navigator === "undefined") return false;
	const nav = navigator as Navigator & {
		userAgentData?: { platform?: string };
	};
	return /mac|iphone|ipad/i.test(
		nav.userAgentData?.platform || nav.platform || "",
	);
}

function canonical(mods: ReadonlySet<Mod>, key: string): string {
	return [...MOD_ORDER.filter((m) => mods.has(m)), key].join("+");
}

const isLetter = (k: string) => /^[a-z]$/i.test(k);

/**
 * One chord in canonical form ("Control+Shift+k", "J", "Escape"), or throws
 * on an unknown modifier or a missing key.
 */
export function parseChord(raw: string, mac = isMacPlatform()): string {
	const parts = raw.trim().split("+");
	// "+" itself, as a key: "$mod++" splits into [..., "", ""]
	let key = parts.pop() ?? "";
	if (key === "" && parts.at(-1) === "") {
		parts.pop();
		key = "+";
	}
	if (!key) throw new Error(`Key binding "${raw}" has no key`);

	const mods = new Set<Mod>();
	for (const part of parts) {
		const mod = MOD_NAMES[part.toLowerCase()];
		if (!mod) throw new Error(`Unknown modifier "${part}" in "${raw}"`);
		mods.add(mod === "$mod" ? (mac ? "Meta" : "Control") : mod);
	}

	const strong = mods.has("Control") || mods.has("Alt") || mods.has("Meta");
	if (key.length === 1) {
		if (strong) return canonical(mods, key.toLowerCase());
		// Printable and typed as is: Shift+j is J
		if (!mods.has("Shift")) return key;
		if (isLetter(key)) return key.toUpperCase();
		// The shifted character depends on the layout: never matchable
		throw new Error(`Write the shifted character itself instead of "${raw}"`);
	}
	const named = KEY_ALIASES[key.toLowerCase()] ?? key;
	if (
		!/^F\d{1,2}$/.test(named) &&
		!Object.values(KEY_ALIASES).includes(named)
	) {
		throw new Error(`Unknown key "${key}" in "${raw}"`);
	}
	return canonical(mods, named);
}

/** A whole binding ("g g", "<leader> c r") in canonical chords. */
export function parseSequence(raw: string, opts: KeymapOptions = {}): string[] {
	const mac = opts.mac ?? isMacPlatform();
	const out: string[] = [];
	for (const token of raw.trim().split(/\s+/)) {
		if (!token) continue;
		if (token.toLowerCase() === "<leader>") {
			out.push(...parseSequence(opts.leader ?? "Space", { mac }));
		} else {
			out.push(parseChord(token, mac));
		}
	}
	if (out.length === 0) throw new Error(`Empty key binding "${raw}"`);
	return out;
}

/** The interface of `KeyboardEvent` this module reads */
export type KeyEventLike = Pick<
	KeyboardEvent,
	"key" | "code" | "ctrlKey" | "altKey" | "shiftKey" | "metaKey"
>;

/** The canonical chord a keydown event types; null for a lone modifier. */
export function eventChord(event: KeyEventLike): string | null {
	let key = event.key;
	if (!key || MODIFIER_KEYS.has(key)) return null;
	if (key === " ") key = "Space";
	const strong = event.ctrlKey || event.altKey || event.metaKey;
	const mods = new Set<Mod>();
	if (event.ctrlKey) mods.add("Control");
	if (event.altKey) mods.add("Alt");
	if (event.metaKey) mods.add("Meta");

	if (key.length === 1) {
		if (!strong) return key;
		// The physical key: Alt+k types "˚" on a Mac, Shift+1 types "!"
		const code =
			/^Key([A-Z])$/.exec(event.code)?.[1] ??
			/^Digit(\d)$/.exec(event.code)?.[1];
		if (event.shiftKey) mods.add("Shift");
		return canonical(mods, (code ?? key).toLowerCase());
	}
	if (event.shiftKey) mods.add("Shift");
	return canonical(mods, key);
}

/** Whether an event types `chord` (a binding chord such as "$mod+k"). */
export function matchesChord(
	event: KeyEventLike,
	chord: string,
	mac = isMacPlatform(),
): boolean {
	return eventChord(event) === parseChord(chord, mac);
}

/**
 * Builds a keymap. Bindings that do not parse are skipped with a console
 * warning, so one bad user binding never disables the rest.
 */
export function createKeymap(
	bindings: readonly KeyBinding[],
	opts: KeymapOptions = {},
): Keymap {
	const resolved: ResolvedBinding[] = [];
	for (const b of bindings) {
		try {
			resolved.push({ ...b, sequence: parseSequence(b.keys, opts) });
		} catch (err) {
			console.warn("[Tabist] Ignoring key binding:", err);
		}
	}
	// Full sequence → command (first binding wins); every proper prefix
	const complete = new Map<string, string>();
	const prefixes = new Set<string>();
	const join = (seq: readonly string[]) => seq.join(" ");
	for (const b of resolved) {
		const id = join(b.sequence);
		if (!complete.has(id)) complete.set(id, b.command);
		for (let i = 1; i < b.sequence.length; i++) {
			prefixes.add(join(b.sequence.slice(0, i)));
		}
	}

	return {
		bindings: resolved,
		keysFor: (command) =>
			resolved.filter((b) => b.command === command).map((b) => b.keys),
		lookup: (sequence) => complete.get(join(sequence)),
		isPrefix: (sequence) => prefixes.has(join(sequence)),
		conflicts() {
			const out: KeyConflict[] = [];
			for (let i = 0; i < resolved.length; i++) {
				for (let j = 0; j < resolved.length; j++) {
					if (i === j) continue;
					const a = resolved[i];
					const b = resolved[j];
					const same =
						a.sequence.length === b.sequence.length &&
						a.sequence.every((c, k) => c === b.sequence[k]);
					if (same) {
						if (i < j && a.command !== b.command) {
							out.push({ kind: "same", a, b });
						}
					} else if (
						a.sequence.length < b.sequence.length &&
						a.sequence.every((c, k) => c === b.sequence[k])
					) {
						out.push({ kind: "prefix", a, b });
					}
				}
			}
			return out;
		},
	};
}

/** What one key press did to a pending sequence */
export type KeyResult =
	| { kind: "match"; command: string }
	| { kind: "pending" }
	| { kind: "none" };

/**
 * Feeds chords into a keymap one at a time, tracking the pending prefix of
 * a sequence. A pending prefix expires `timeout` ms after its last chord;
 * times are passed in, so the matcher stays pure.
 */
export interface SequenceMatcher {
	/** Canonical chords typed so far of an unfinished sequence */
	readonly pending: readonly string[];
	feed(chord: string, now: number): KeyResult;
	reset(): void;
	/**
	 * Takes over a sequence pending in another matcher (the keymap was
	 * rebuilt mid-sequence), last fed at `at`. Kept only while it is still a
	 * prefix of this keymap; returns whether it was.
	 */
	resume(sequence: readonly string[], at: number): boolean;
}

export function createSequenceMatcher(
	keymap: Keymap,
	timeout = SEQUENCE_TIMEOUT_MS,
): SequenceMatcher {
	let pending: string[] = [];
	let last = 0;

	function step(sequence: string[]): KeyResult {
		// The longer binding wins while it is still possible (see conflicts)
		if (keymap.isPrefix(sequence)) {
			pending = sequence;
			return { kind: "pending" };
		}
		pending = [];
		const command = keymap.lookup(sequence);
		return command ? { kind: "match", command } : { kind: "none" };
	}

	return {
		get pending() {
			return pending;
		},
		feed(chord, now) {
			if (pending.length > 0 && now - last > timeout) pending = [];
			last = now;
			if (pending.length === 0) return step([chord]);
			const result = step([...pending, chord]);
			// "g x" with no such binding: start over from "x"
			return result.kind === "none" ? step([chord]) : result;
		},
		reset() {
			pending = [];
		},
		resume(sequence, at) {
			if (sequence.length === 0 || !keymap.isPrefix(sequence)) return false;
			pending = [...sequence];
			last = at;
			return true;
		},
	};
}

const MAC_GLYPHS: Record<Mod, string> = {
	Control: "⌃",
	Alt: "⌥",
	Shift: "⇧",
	Meta: "⌘",
};
const TEXT_MODS: Record<Mod, string> = {
	Control: "Ctrl",
	Alt: "Alt",
	Shift: "Shift",
	Meta: "Meta",
};
const KEY_LABELS: Record<string, string> = {
	Escape: "Esc",
	ArrowUp: "↑",
	ArrowDown: "↓",
	ArrowLeft: "←",
	ArrowRight: "→",
};

/**
 * A binding for display: "⌘K" / "Ctrl+K", "g g", "Space c r". Letters with
 * a modifier are shown upper-case, as on keycaps.
 */
export function formatKeys(raw: string, opts: KeymapOptions = {}): string {
	const mac = opts.mac ?? isMacPlatform();
	return parseSequence(raw, { ...opts, mac })
		.map((chord) => {
			const parts = chord === "+" ? ["+"] : chord.split(/\+(?!$)/);
			const key = parts.pop() ?? "";
			const mods = parts as Mod[];
			const label =
				KEY_LABELS[key] ?? (mods.length > 0 ? key.toUpperCase() : key);
			return mac
				? `${mods.map((m) => MAC_GLYPHS[m]).join("")}${label}`
				: [...mods.map((m) => TEXT_MODS[m]), label].join("+");
		})
		.join(" ");
}

/**
 * A binding's chords as shown, one label per chord: "⌘K", "g g" → ["g",
 * "g"], "<leader> s r" → ["Space", "s", "r"]. Text that does not parse (a
 * display range such as "c 1–9") is split on spaces as it is.
 */
export function formatChords(raw: string, opts: KeymapOptions = {}): string[] {
	let text = raw;
	try {
		text = formatKeys(raw, opts);
	} catch {
		// Shown as written
	}
	// formatKeys upper-cases a modified key as on a keycap, named keys too
	// ("⇧ENTER"): show those as named ("⇧Enter")
	return text
		.split(" ")
		.map((chord) =>
			chord.replace(
				/([A-Z])([A-Z]{2,})$/,
				(_, first: string, rest: string) => first + rest.toLowerCase(),
			),
		);
}

// ---------------------------------------------------------------------------
// The leader and the user's rebinding (roadmap F14)
// ---------------------------------------------------------------------------

/** The keys the leader can be (Options › Keyboard); Space by default (roadmap §8.3) */
export const LEADER_CHOICES = ["Space", ",", "\\"] as const;
export type LeaderKey = (typeof LEADER_CHOICES)[number];
export const DEFAULT_LEADER: LeaderKey = "Space";

export function isLeaderKey(value: unknown): value is LeaderKey {
	return (LEADER_CHOICES as readonly unknown[]).includes(value);
}

/**
 * A started leader sequence waits this long for its next key. Longer than
 * `SEQUENCE_TIMEOUT_MS`: the which-key popover is on screen to be read, and
 * Esc or any key the sequence does not bind drops it.
 */
export const LEADER_TIMEOUT_MS = 10_000;

/** A pending leader sequence shows its next keys after this long (which-key) */
export const WHICH_KEY_DELAY_MS = 400;

/** The most chords a binding may have (recording stops there) */
export const MAX_SEQUENCE_CHORDS = 4;

/**
 * The leader sequences of the timeline, next to the vim keys. They reach
 * the row commands that have no letter of their own, and give tag and
 * colour editing a leader path too (`<leader> t`, `<leader> c 1`…`9`,
 * `<leader> c 0`; roadmap F12). They start with a single key, so the
 * "Vim keys" switch turns them off too (WCAG 2.1.4).
 */
export const LEADER_BINDINGS: readonly KeyBinding[] = Object.freeze(
	[
		{ keys: "<leader> s r", command: "session.restore" },
		{ keys: "<leader> s a", command: "session.select_all" },
		{ keys: "<leader> s k", command: "session.sync_karakeep" },
		{ keys: "<leader> s d", command: "session.delete" },
		{ keys: "<leader> s f", command: "session.toggle_full" },
		{ keys: "<leader> t", command: "nav.tag" },
		// The colour commands' ids (`colorCommandId` in navHelp.ts, which
		// imports this module), in menu order like the vim `c 1`…`c 9`
		...TAB_GROUP_COLORS.map((color, i) => ({
			keys: `<leader> c ${i + 1}`,
			command: `nav.color.${color}`,
		})),
		{ keys: "<leader> c 0", command: "nav.color.none" },
		{ keys: "<leader> x s", command: "tab.toggle_star" },
		{ keys: "<leader> x d", command: "tab.remove" },
		{ keys: "<leader> /", command: "focus_search" },
		{ keys: "<leader> ?", command: "nav.help" },
	].map((b) => Object.freeze(b)),
);

/**
 * Which-key labels of the leader's groups, by their canonical chords after
 * the leader ("s" for `<leader> s …`).
 */
export const LEADER_GROUPS: Readonly<Record<string, string>> = Object.freeze({
	s: t("commands_group_session"),
	c: t("commands_group_color"),
	x: t("commands_group_tab"),
});

/**
 * The user's rebinding, by command id: the keys that replace the command's
 * defaults, or `null` for none. Commands left out keep their defaults.
 */
export type KeyOverrides = Readonly<Record<string, readonly string[] | null>>;

/**
 * `defaults` with `overrides` applied. Overridden commands come first, so
 * where a user binding and a default share keys the user's runs (`lookup`
 * takes the first). Overrides of commands absent from `defaults` are
 * ignored.
 */
export function applyOverrides(
	defaults: readonly KeyBinding[],
	overrides: KeyOverrides,
): KeyBinding[] {
	const known = new Set(defaults.map((b) => b.command));
	const out: KeyBinding[] = [];
	for (const [command, keys] of Object.entries(overrides)) {
		if (!known.has(command)) continue;
		for (const k of keys ?? []) out.push({ keys: k, command });
	}
	for (const b of defaults) {
		if (!Object.hasOwn(overrides, b.command)) out.push(b);
	}
	return out;
}

/**
 * Chords no user binding may use: Tab and Shift+Tab move focus, and a key
 * layer that took them would trap keyboard users (WCAG 2.1.2).
 */
const RESERVED_CHORDS: ReadonlySet<string> = new Set(["Tab", "Shift+Tab"]);

/** Whether a canonical chord (`eventChord`) is one no binding may use */
export function isReservedChord(chord: string): boolean {
	return RESERVED_CHORDS.has(chord);
}

/**
 * Whether `raw` is a binding this grammar accepts, of at most
 * `MAX_SEQUENCE_CHORDS` chords (`<leader>` counting as one), with no
 * reserved chord (Tab, Shift+Tab) anywhere in it.
 */
export function isValidBinding(raw: unknown): raw is string {
	if (typeof raw !== "string" || raw.length === 0 || raw.length > 64) {
		return false;
	}
	try {
		const chords = parseSequence(raw, { leader: DEFAULT_LEADER, mac: false });
		return (
			chords.length <= MAX_SEQUENCE_CHORDS && !chords.some(isReservedChord)
		);
	} catch {
		return false;
	}
}

/** Whether `seq` starts with every chord of `prefix` */
function startsWith(seq: readonly string[], prefix: readonly string[]) {
	return seq.length >= prefix.length && prefix.every((c, i) => seq[i] === c);
}

/**
 * How a recorded sequence of canonical chords (`eventChord`) is stored:
 * portable (`$mod` for ⌘ on macOS, Ctrl elsewhere) and with `<leader>` for
 * a leading leader, so the binding follows a later leader change.
 */
export function bindingFromChords(
	chords: readonly string[],
	opts: KeymapOptions = {},
): string {
	const mac = opts.mac ?? isMacPlatform();
	const leader = parseSequence(opts.leader ?? DEFAULT_LEADER, { mac });
	const out: string[] = [];
	let rest = chords;
	if (chords.length > 0 && startsWith(chords, leader)) {
		out.push("<leader>");
		rest = chords.slice(leader.length);
	}
	const platformMod: Mod = mac ? "Meta" : "Control";
	for (const chord of rest) {
		const parts = chord === "+" ? ["+"] : chord.split(/\+(?!$)/);
		const key = parts.pop() ?? "";
		const mods = parts.map((m) => (m === platformMod ? "$mod" : m));
		out.push([...mods, key].join("+"));
	}
	return out.join(" ");
}

/** One next key of a pending sequence, for the which-key popover */
export type WhichKeyItem =
	| { kind: "command"; chord: string; command: string }
	/** More keys follow: `sequence` is the longer prefix the key leads to */
	| {
			kind: "group";
			chord: string;
			sequence: readonly string[];
			count: number;
	  };

/**
 * What can follow `pending` in `keymap`, by next key in binding order: the
 * command a key completes, or the group of longer sequences it starts (a
 * group wins over a command on the same key: the matcher waits for the
 * longer one).
 */
export function whichKeyItems(
	keymap: Keymap,
	pending: readonly string[],
): WhichKeyItem[] {
	const items = new Map<string, WhichKeyItem>();
	for (const b of keymap.bindings) {
		if (b.sequence.length <= pending.length) continue;
		if (!startsWith(b.sequence, pending)) continue;
		const chord = b.sequence[pending.length];
		const seen = items.get(chord);
		if (b.sequence.length > pending.length + 1) {
			items.set(chord, {
				kind: "group",
				chord,
				sequence: [...pending, chord],
				count: seen?.kind === "group" ? seen.count + 1 : 1,
			});
		} else if (!seen) {
			items.set(chord, { kind: "command", chord, command: b.command });
		}
	}
	return [...items.values()];
}
