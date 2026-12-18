import { TAB_GROUP_COLORS, type TabGroupColor } from "../types/session";
import { formatKeys, type KeyBinding } from "./keymap";

/**
 * The vim keys of the timeline (roadmap F7) and their cheat sheet, as data.
 * No Vue, no DOM, no icons: only the timeline and the Options Keyboard
 * section import it, so neither the popup nor Options loads the vim
 * commands' metadata (`navMeta.ts`) for it.
 */

/** A session colour's command id (`c 1` … `c 9`); `null` clears it (`c 0`) */
export function colorCommandId(color: TabGroupColor | null): string {
	return `nav.color.${color ?? "none"}`;
}

/** The vim keys (grammar in `keymap.ts`), installed while they are on. */
export const VIM_BINDINGS: readonly KeyBinding[] = Object.freeze(
	[
		{ keys: "j", command: "nav.next_row" },
		{ keys: "k", command: "nav.prev_row" },
		{ keys: "J", command: "nav.next_section" },
		{ keys: "K", command: "nav.prev_section" },
		{ keys: "g g", command: "nav.first" },
		{ keys: "G", command: "nav.last" },
		{ keys: "h", command: "nav.collapse" },
		{ keys: "l", command: "nav.expand" },
		{ keys: "f", command: "session.toggle_full" },
		{ keys: "/", command: "focus_search" },
		{ keys: "o", command: "nav.open" },
		{ keys: "O", command: "nav.open_foreground" },
		{ keys: "x", command: "nav.toggle_select" },
		{ keys: "s", command: "nav.star" },
		{ keys: "p", command: "nav.pin" },
		{ keys: "r", command: "nav.rename" },
		{ keys: "t", command: "nav.tag" },
		...TAB_GROUP_COLORS.map((color, i) => ({
			keys: `c ${i + 1}`,
			command: colorCommandId(color),
		})),
		{ keys: "c 0", command: colorCommandId(null) },
		{ keys: "y", command: "nav.copy" },
		{ keys: "Y", command: "nav.copy_as" },
		{ keys: "d d", command: "nav.delete" },
		{ keys: "u", command: "nav.undo" },
		{ keys: ".", command: "nav.actions" },
		{ keys: "?", command: "nav.help" },
	].map((b) => Object.freeze(b)),
);

/** One line of the cheat sheet */
export interface KeyHelpEntry {
	readonly label: string;
	/** The commands whose vim keys the line shows (in `VIM_BINDINGS` order) */
	readonly commands: readonly string[];
	/** Keys that do the same without vim keys (always on) */
	readonly also?: readonly string[];
	/** Shown instead of the bindings (a range such as `c 1–9`) */
	readonly display?: readonly string[];
}

export interface KeyHelpGroup {
	readonly title: string;
	readonly entries: readonly KeyHelpEntry[];
}

const COLOR_COMMANDS = TAB_GROUP_COLORS.map((c) => colorCommandId(c));

/** The cheat sheet (`?` on the timeline, and the Options Keyboard section). */
export const VIM_KEY_HELP: readonly KeyHelpGroup[] = Object.freeze([
	{
		title: "Move",
		entries: [
			{
				label: "Next / previous row",
				commands: ["nav.next_row", "nav.prev_row"],
			},
			{
				label: "Next / previous session (or link, in Duplicates)",
				commands: ["nav.next_section", "nav.prev_section"],
			},
			{ label: "First / last row", commands: ["nav.first", "nav.last"] },
			// Two levels, as in a tree view (nav.ts): h out, l (or Enter) in
			{
				label: "Up to the session; on it, collapse",
				commands: ["nav.collapse"],
			},
			{
				label: "Expand; back down to its rows",
				commands: ["nav.expand"],
			},
			{
				label: "Full session / matches only",
				commands: ["session.toggle_full"],
			},
			{ label: "Search", commands: ["focus_search"], also: ["$mod+k"] },
			{
				// useFocusRelease: always on, not a binding
				label:
					"Leave the search box, a control or a session, then clear the search",
				commands: [],
				display: ["Escape"],
			},
			{
				// The Duplicates view's own key layer
				label: "Back from Duplicates",
				commands: [],
				display: ["Escape"],
			},
		],
	},
	{
		title: "Open",
		entries: [
			{ label: "Open in background", commands: ["nav.open"], also: ["Enter"] },
			{
				label: "Open and switch to it",
				commands: ["nav.open_foreground"],
				also: ["Shift+Enter"],
			},
			{
				label: "Actions menu",
				commands: ["nav.actions"],
				also: ["Shift+F10"],
			},
		],
	},
	{
		title: "Edit",
		entries: [
			{ label: "Select row", commands: ["nav.toggle_select"] },
			{ label: "Star", commands: ["nav.star"] },
			{ label: "Pin session", commands: ["nav.pin"] },
			{ label: "Rename session", commands: ["nav.rename"] },
			{ label: "Add tag", commands: ["nav.tag"] },
			{
				label: "Session color (in menu order)",
				commands: COLOR_COMMANDS,
				display: ["c 1–9"],
			},
			{ label: "Clear color", commands: [colorCommandId(null)] },
			{ label: "Delete row (or session)", commands: ["nav.delete"] },
			{
				// A row's own key in the Duplicates view (open tabs too)
				label: "Close or remove a copy (Duplicates)",
				commands: [],
				display: ["Delete", "Backspace"],
			},
			{ label: "Undo", commands: ["nav.undo"] },
		],
	},
	{
		title: "Copy",
		entries: [
			{ label: "Copy session (last format)", commands: ["nav.copy"] },
			{ label: "Copy as…", commands: ["nav.copy_as"] },
		],
	},
	{
		title: "Help",
		entries: [{ label: "This list", commands: ["nav.help"] }],
	},
] satisfies KeyHelpGroup[]);

/** The keys a cheat-sheet line shows, as written (format with `formatKeys`). */
export function helpKeys(entry: KeyHelpEntry): readonly string[] {
	if (entry.display) return [...entry.display, ...(entry.also ?? [])];
	const vim = VIM_BINDINGS.filter((b) =>
		entry.commands.includes(b.command),
	).map((b) => b.keys);
	return [...vim, ...(entry.also ?? [])];
}

/** A cheat-sheet line ready to render: each binding as its chords' labels */
export interface KeyHelpRow {
	readonly label: string;
	/** e.g. [["g", "g"], ["G"]] or [["⌘K"]] */
	readonly keys: readonly (readonly string[])[];
}

export interface KeyHelpSection {
	readonly title: string;
	readonly rows: readonly KeyHelpRow[];
}

/** A binding's chords as shown: "⌘K", "g g" → ["g", "g"], "c 1–9" as is. */
function chordLabels(raw: string): string[] {
	let text = raw;
	try {
		text = formatKeys(raw);
	} catch {
		// A display range such as "c 1–9"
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

/** The cheat sheet with its keys formatted for this platform. */
export function keyHelpTable(): readonly KeyHelpSection[] {
	return VIM_KEY_HELP.map((group) => ({
		title: group.title,
		rows: group.entries.map((entry) => ({
			label: entry.label,
			keys: helpKeys(entry).map(chordLabels),
		})),
	}));
}
