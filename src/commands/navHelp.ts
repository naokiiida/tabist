import { t } from "../i18n";
import { TAB_GROUP_COLORS, type TabGroupColor } from "../types/session";
import { formatKeys, type KeyBinding } from "./keymap";

/**
 * The vim keys of the timeline (roadmap F7) and their cheat sheet, as data.
 * No Vue, no DOM, no icons: only the timeline and the Options Keyboard
 * section import it, so neither the popup nor Options loads the vim
 * commands' metadata (`navMeta.ts`) for it.
 */

/** A session colour's name, as Chrome's tab groups call it */
export function colorName(color: TabGroupColor): string {
	return t(`commands_color_${color}`);
}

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
	/** Each command's own title, for a line that covers two (Options rows) */
	readonly titles?: readonly string[];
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
		title: t("commands_help_move"),
		entries: [
			{
				label: t("commands_help_nextPrevRow"),
				commands: ["nav.next_row", "nav.prev_row"],
				titles: [t("commands_nextRow"), t("commands_prevRow")],
			},
			{
				label: t("commands_help_nextPrevSession"),
				commands: ["nav.next_section", "nav.prev_section"],
				titles: [
					t("commands_help_nextSessionTitle"),
					t("commands_help_prevSessionTitle"),
				],
			},
			{
				label: t("commands_help_firstLastRow"),
				commands: ["nav.first", "nav.last"],
				titles: [t("commands_firstRow"), t("commands_lastRow")],
			},
			// Two levels, as in a tree view (nav.ts): h out, l (or Enter) in
			{
				label: t("commands_help_collapse"),
				commands: ["nav.collapse"],
			},
			{
				label: t("commands_help_expand"),
				commands: ["nav.expand"],
			},
			{
				label: t("commands_help_fullOrMatches"),
				commands: ["session.toggle_full"],
			},
			{
				label: t("commands_search"),
				commands: ["focus_search"],
				also: ["$mod+k"],
			},
			{
				// useFocusRelease: always on, not a binding
				label: t("commands_help_leave"),
				commands: [],
				display: ["Escape"],
			},
			{
				// The Duplicates view's own key layer
				label: t("commands_help_backFromDuplicates"),
				commands: [],
				display: ["Escape"],
			},
		],
	},
	{
		title: t("commands_help_open"),
		entries: [
			{
				label: t("commands_openBackground"),
				commands: ["nav.open"],
				also: ["Enter"],
			},
			{
				label: t("commands_openForeground"),
				commands: ["nav.open_foreground"],
				also: ["Shift+Enter"],
			},
			{
				label: t("commands_actionsMenu"),
				commands: ["nav.actions"],
				also: ["Shift+F10"],
			},
		],
	},
	{
		title: t("commands_help_edit"),
		entries: [
			{ label: t("commands_help_selectRow"), commands: ["nav.toggle_select"] },
			{ label: t("commands_star"), commands: ["nav.star"] },
			{ label: t("commands_help_pinSession"), commands: ["nav.pin"] },
			{ label: t("commands_help_renameSession"), commands: ["nav.rename"] },
			{ label: t("commands_addTag"), commands: ["nav.tag"] },
			{
				label: t("commands_help_sessionColor"),
				commands: COLOR_COMMANDS,
				display: ["c 1–9"],
			},
			{
				label: t("commands_help_clearColor"),
				commands: [colorCommandId(null)],
			},
			{ label: t("commands_help_deleteRow"), commands: ["nav.delete"] },
			{
				// A row's own key in the Duplicates view (open tabs too)
				label: t("commands_help_closeCopy"),
				commands: [],
				display: ["Delete", "Backspace"],
			},
			{ label: t("common_undo"), commands: ["nav.undo"] },
		],
	},
	{
		title: t("commands_help_copy"),
		entries: [
			{ label: t("commands_help_copyLastFormat"), commands: ["nav.copy"] },
			{ label: t("commands_copyAs"), commands: ["nav.copy_as"] },
		],
	},
	{
		title: t("commands_help_help"),
		entries: [{ label: t("commands_help_thisList"), commands: ["nav.help"] }],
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
