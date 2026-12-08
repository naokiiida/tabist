import type { Component } from "vue";
import { TAB_GROUP_COLORS, type TabGroupColor } from "../types/session";
import type { Command, CommandRegistry, CommandTarget } from "./types";

/**
 * The timeline's context menu, as data: which registry commands it shows
 * for a target, grouped and ordered, with their checked state. Pure; the
 * menu component (`ActionMenuHost`) renders it and calls `run`.
 */

export type ActionMenuRole = "menuitem" | "menuitemcheckbox" | "menuitemradio";

export interface ActionMenuItem {
	/** Unique within the menu */
	readonly key: string;
	readonly label: string;
	/** A constant component (from `COMMAND_META`); absent for colours */
	readonly icon?: Component;
	/** A colour radio's colour; `null` is "No colour" */
	readonly color?: TabGroupColor | null;
	readonly role: ActionMenuRole;
	/** For checkbox and radio items */
	readonly checked: boolean;
	/** Destructive (delete, remove): shown last and in the danger colour */
	readonly danger: boolean;
	run(): void;
}

export interface ActionMenuGroup {
	readonly key: string;
	/** Shown above the group when the menu has more than one */
	readonly label?: string;
	/** `swatches`: a row of colour radios */
	readonly layout: "list" | "swatches";
	readonly items: readonly ActionMenuItem[];
}

/** The session colour, which is not a registry command (yet) */
export interface MenuColorChoice {
	readonly current: TabGroupColor | undefined;
	set(color: TabGroupColor | undefined): void;
}

export interface BuildActionMenuOptions {
	/** Adds the colour radios after the session's commands */
	color?: MenuColorChoice;
}

/** The kinds of target a context menu is for, most specific first */
const MENU_TARGETS: ReadonlySet<CommandTarget["kind"]> = new Set([
	"tab",
	"live-tab",
	"session",
]);

const GROUP_LABELS: Readonly<Partial<Record<CommandTarget["kind"], string>>> = {
	tab: "Tab",
	"live-tab": "Tab",
	session: "Session",
};

/** Menu order; commands not listed follow in registry order */
export const MENU_ORDER: readonly string[] = [
	"tab.open",
	"tab.open_foreground",
	"tab.toggle_star",
	"tab.toggle_select",
	"tab.remove",
	"session.toggle_full",
	"session.restore",
	"session.toggle_star",
	"session.toggle_pin",
	"session.select_all",
	"session.sync_karakeep",
	"session.delete",
];

/** Labels that need their noun once tab and session items share a menu */
const MENU_LABELS: Readonly<Record<string, string>> = {
	"session.restore": "Restore session",
	"session.toggle_star": "Star session",
	"session.toggle_pin": "Pin to top",
	"tab.toggle_select": "Select tab",
};

const DANGER: ReadonlySet<string> = new Set(["tab.remove", "session.delete"]);

const COLOR_LABELS: Readonly<Record<TabGroupColor, string>> = {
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

function rank(c: Command): [number, number] {
	const at = MENU_ORDER.indexOf(c.id);
	return [DANGER.has(c.id) ? 1 : 0, at === -1 ? MENU_ORDER.length : at];
}

function commandItems(
	registry: CommandRegistry,
	target: CommandTarget,
): ActionMenuItem[] {
	const commands = [...registry.itemsFor(target)];
	// Stable: equal ranks keep registry order
	commands.sort((a, b) => {
		const [da, oa] = rank(a);
		const [db, ob] = rank(b);
		return da - db || oa - ob;
	});
	return commands.map((c) => ({
		key: `${target.kind}:${c.id}`,
		label: c.label?.(target) ?? MENU_LABELS[c.id] ?? c.title,
		icon: c.icon,
		role: c.checked ? "menuitemcheckbox" : "menuitem",
		checked: c.checked?.(target) ?? false,
		danger: DANGER.has(c.id),
		run: () => {
			registry.run(c.id, target);
		},
	}));
}

function colorItems(choice: MenuColorChoice): ActionMenuItem[] {
	const radio = (color: TabGroupColor | null): ActionMenuItem => ({
		key: `color:${color ?? "none"}`,
		label: color ? COLOR_LABELS[color] : "No color",
		color,
		role: "menuitemradio",
		checked: (choice.current ?? null) === color,
		danger: false,
		run: () => choice.set(color ?? undefined),
	});
	return [...TAB_GROUP_COLORS.map(radio), radio(null)];
}

/**
 * The context menu for `targets` (as `targetsAt` lists them, most specific
 * first): one group per tab, live-tab or session target with the commands
 * that apply to it, then the session's colours. Other targets (the page,
 * the selection) add nothing. Empty when nothing applies: leave the
 * browser's own menu alone then.
 */
export function buildActionMenu(
	registry: CommandRegistry,
	targets: readonly CommandTarget[],
	opts: BuildActionMenuOptions = {},
): ActionMenuGroup[] {
	const groups: ActionMenuGroup[] = [];
	for (const target of targets) {
		if (!MENU_TARGETS.has(target.kind)) continue;
		const items = commandItems(registry, target);
		if (items.length > 0) {
			groups.push({
				key: target.kind,
				label: GROUP_LABELS[target.kind],
				layout: "list",
				items,
			});
		}
		if (target.kind === "session" && opts.color && items.length > 0) {
			groups.push({
				key: "color",
				label: "Color",
				layout: "swatches",
				items: colorItems(opts.color),
			});
		}
	}
	// One list needs no heading
	const lists = groups.filter((g) => g.layout === "list");
	if (lists.length === 1) {
		const i = groups.indexOf(lists[0]);
		groups[i] = { ...lists[0], label: undefined };
	}
	return groups;
}
