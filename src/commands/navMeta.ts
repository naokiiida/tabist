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
import type { CommandMeta } from "./meta";
import { colorCommandId } from "./navHelp";

/**
 * The metadata of the vim-style commands of the timeline (roadmap F7;
 * `nav.*`, implemented in `nav.ts`). Their keys and the cheat sheet are in
 * `navHelp.ts`. Kept out of `COMMAND_META` (`meta.ts`, which the popup
 * imports): `defineCommand` looks ids up in both tables. Only the timeline
 * imports this module (its icons stay out of the popup and Options pages).
 *
 * The commands take the `global` target and find the focused row
 * themselves, so they never show in a row's context menu. They carry no
 * `defaultKeys`: their keys are `VIM_BINDINGS`, installed only while the
 * "Vim keys" switch (`tabist:keymap`) is on (WCAG 2.1.4: single-key
 * shortcuts can be turned off).
 */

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

/** Metadata of every `nav.*` command (`defineCommand` reads it). */
export const NAV_META: readonly CommandMeta[] = Object.freeze([
	nav({ id: "nav.next_row", title: "Next row", icon: ArrowDown }),
	nav({ id: "nav.prev_row", title: "Previous row", icon: ArrowUp }),
	nav({ id: "nav.next_section", title: "Next session", icon: ChevronsDown }),
	nav({ id: "nav.prev_section", title: "Previous session", icon: ChevronsUp }),
	nav({ id: "nav.first", title: "First row", icon: ArrowUpToLine }),
	nav({ id: "nav.last", title: "Last row", icon: ArrowDownToLine }),
	nav({
		id: "nav.collapse",
		title: "Up to the session, then collapse",
		icon: ChevronLeft,
	}),
	nav({
		id: "nav.expand",
		title: "Expand, back into its rows",
		icon: ChevronRight,
	}),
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
