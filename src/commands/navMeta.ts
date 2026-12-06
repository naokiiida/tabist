import {
	AppWindow,
	ArrowDown,
	ArrowDownToLine,
	ArrowUp,
	ArrowUpToLine,
	ChevronLeft,
	ChevronRight,
	ChevronsDown,
	ChevronsUp,
	CircleOff,
	ClipboardList,
	Copy,
	Ellipsis,
	ExternalLink,
	Keyboard,
	Palette,
	Pencil,
	Pin,
	SquareCheck,
	Star,
	Tag,
	Trash2,
	Undo2,
} from "@lucide/vue";
import { TAB_GROUP_COLORS, type TabGroupColor } from "../types/session";
import { formatKeys, type KeyBinding } from "./keymap";
import type { CommandMeta } from "./meta";

/**
 * The vim-style keys of the timeline (roadmap F7), as data: the metadata of
 * their commands (`nav.*`, implemented in `nav.ts`), their default
 * bindings and the cheat sheet. No Vue, no DOM: the Options page reads it.
 *
 * The commands take the `global` target and find the focused row
 * themselves, so they never show in a row's context menu. They carry no
 * `defaultKeys`: their keys are `VIM_BINDINGS`, installed only while the
 * "Vim keys" switch (`tabist:keymap`) is on (WCAG 2.1.4: single-key
 * shortcuts can be turned off).
 */

/** A session colour's command id (`c 1` … `c 9`); `null` clears it (`c 0`) */
export function colorCommandId(color: TabGroupColor | null): string {
	return `nav.color.${color ?? "none"}`;
}

const COLOR_NAMES: Readonly<Record<TabGroupColor, string>> = {
	blue: "Blue",
	green: "Green",
	yellow: "Yellow",
	red: "Red",
	purple: "Purple",
	orange: "Orange",
	cyan: "Cyan",
	pink: "Pink",
	grey: "Grey",
};

type NavMetaInput = Omit<CommandMeta, "targets" | "group"> &
	Partial<Pick<CommandMeta, "group">>;

function nav(meta: NavMetaInput): CommandMeta {
	return Object.freeze({
		group: "navigation",
		...meta,
		targets: Object.freeze(["global"] as const),
	});
}

/** Metadata of every `nav.*` command, appended to `COMMAND_META`. */
export const NAV_META: readonly CommandMeta[] = Object.freeze([
	nav({ id: "nav.next_row", title: "Next row", icon: ArrowDown }),
	nav({ id: "nav.prev_row", title: "Previous row", icon: ArrowUp }),
	nav({ id: "nav.next_section", title: "Next session", icon: ChevronsDown }),
	nav({ id: "nav.prev_section", title: "Previous session", icon: ChevronsUp }),
	nav({ id: "nav.first", title: "First row", icon: ArrowUpToLine }),
	nav({ id: "nav.last", title: "Last row", icon: ArrowDownToLine }),
	nav({ id: "nav.collapse", title: "Collapse", icon: ChevronLeft }),
	nav({ id: "nav.expand", title: "Expand", icon: ChevronRight }),
	nav({
		id: "nav.open",
		title: "Open in background",
		icon: ExternalLink,
		group: "tab",
	}),
	nav({
		id: "nav.open_foreground",
		title: "Open and switch to it",
		icon: AppWindow,
		group: "tab",
	}),
	nav({
		id: "nav.toggle_select",
		title: "Select",
		icon: SquareCheck,
		group: "tab",
	}),
	nav({ id: "nav.star", title: "Star", icon: Star, group: "session" }),
	nav({ id: "nav.pin", title: "Pin", icon: Pin, group: "session" }),
	nav({ id: "nav.rename", title: "Rename", icon: Pencil, group: "session" }),
	nav({ id: "nav.tag", title: "Add tag", icon: Tag, group: "session" }),
	...[...TAB_GROUP_COLORS, null].map((color) =>
		nav({
			id: colorCommandId(color),
			title: color ? `Color: ${COLOR_NAMES[color]}` : "No color",
			icon: color ? Palette : CircleOff,
			group: "session",
		}),
	),
	nav({
		id: "nav.copy",
		title: "Copy session",
		description: "In the last-used format",
		icon: Copy,
		group: "session",
	}),
	nav({
		id: "nav.copy_as",
		title: "Copy as…",
		icon: ClipboardList,
		group: "session",
	}),
	nav({ id: "nav.delete", title: "Delete", icon: Trash2, group: "session" }),
	nav({ id: "nav.undo", title: "Undo", icon: Undo2, group: "view" }),
	nav({
		id: "nav.actions",
		title: "Actions menu",
		icon: Ellipsis,
		group: "view",
	}),
	nav({
		id: "nav.help",
		title: "Keyboard shortcuts",
		icon: Keyboard,
		group: "view",
	}),
]);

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
				label: "Next / previous session",
				commands: ["nav.next_section", "nav.prev_section"],
			},
			{ label: "First / last row", commands: ["nav.first", "nav.last"] },
			{ label: "Collapse / expand", commands: ["nav.collapse", "nav.expand"] },
			{ label: "Search", commands: ["focus_search"], also: ["$mod+k"] },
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
