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
import { t } from "../i18n";
import { TAB_GROUP_COLORS } from "../types/session";
import type { CommandMeta } from "./meta";
import { colorCommandId, colorName } from "./navHelp";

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
	nav({ id: "nav.next_row", title: t("commands_nextRow"), icon: ArrowDown }),
	nav({ id: "nav.prev_row", title: t("commands_prevRow"), icon: ArrowUp }),
	nav({
		id: "nav.next_section",
		title: t("commands_nextSession"),
		icon: ChevronsDown,
	}),
	nav({
		id: "nav.prev_section",
		title: t("commands_prevSession"),
		icon: ChevronsUp,
	}),
	nav({ id: "nav.first", title: t("commands_firstRow"), icon: ArrowUpToLine }),
	nav({ id: "nav.last", title: t("commands_lastRow"), icon: ArrowDownToLine }),
	nav({
		id: "nav.collapse",
		title: t("commands_collapse"),
		icon: ChevronLeft,
	}),
	nav({
		id: "nav.expand",
		title: t("commands_expand"),
		icon: ChevronRight,
	}),
	nav({
		id: "nav.open",
		title: t("commands_openBackground"),
		icon: ExternalLink,
		group: "tab",
	}),
	nav({
		id: "nav.open_foreground",
		title: t("commands_openForeground"),
		icon: AppWindow,
		group: "tab",
	}),
	nav({
		id: "nav.toggle_select",
		title: t("commands_select"),
		icon: SquareCheck,
		group: "tab",
	}),
	nav({
		id: "nav.star",
		title: t("commands_star"),
		icon: Star,
		group: "session",
	}),
	nav({ id: "nav.pin", title: t("commands_pin"), icon: Pin, group: "session" }),
	nav({
		id: "nav.rename",
		title: t("common_rename"),
		icon: Pencil,
		group: "session",
	}),
	nav({
		id: "nav.tag",
		title: t("commands_addTag"),
		icon: Tag,
		group: "session",
	}),
	...[...TAB_GROUP_COLORS, null].map((color) =>
		nav({
			id: colorCommandId(color),
			title: color
				? t("commands_colorNamed", colorName(color))
				: t("commands_noColor"),
			icon: color ? Palette : CircleOff,
			group: "session",
		}),
	),
	nav({
		id: "nav.copy",
		title: t("commands_copySession"),
		description: t("commands_copySession_desc"),
		icon: Copy,
		group: "session",
	}),
	nav({
		id: "nav.copy_as",
		title: t("commands_copyAs"),
		icon: ClipboardList,
		group: "session",
	}),
	nav({
		id: "nav.delete",
		title: t("common_delete"),
		icon: Trash2,
		group: "session",
	}),
	nav({ id: "nav.undo", title: t("common_undo"), icon: Undo2, group: "view" }),
	nav({
		id: "nav.actions",
		title: t("commands_actionsMenu"),
		icon: Ellipsis,
		group: "view",
	}),
	nav({
		id: "nav.help",
		title: t("commands_keyboardShortcuts"),
		icon: Keyboard,
		group: "view",
	}),
]);
