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
