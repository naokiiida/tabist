import type { FeedMountContext } from "../timeline/context/feedMount";
import type { SessionCommands } from "../timeline/context/sessionCommands";
import type { TabSelectionContext } from "../timeline/context/tabSelection";
import type { Toast } from "../timeline/context/toast";
import type { Session } from "../types/session";
import type { CommandMeta } from "./meta";

/** What a command acts on, resolved when it runs */
export type CommandTarget =
	| { kind: "session"; sessionId: string }
	/** A saved tab: `tabId` is its `TabItem.id` */
	| { kind: "tab"; sessionId: string; tabId: string }
	/** A tab of an open window: `tabId` is the Chrome tab id */
	| { kind: "live-tab"; windowId: number; tabId: number }
	| { kind: "selection" }
	| { kind: "global" };

export type CommandTargetKind = CommandTarget["kind"];

/**
 * A command at runtime: its static `CommandMeta` plus behaviour. `run` is
 * only called for a target whose kind is in `targets` and that `when`
 * accepts.
 */
export interface Command extends CommandMeta {
	/** Whether the command applies to this target (default: always) */
	when?(target: CommandTarget): boolean;
	/** For toggles: whether the target has it on (a star, a pin, …) */
	checked?(target: CommandTarget): boolean;
	/** A menu label that depends on the target (default: `title`) */
	label?(target: CommandTarget): string;
	run(target: CommandTarget): void | Promise<void>;
}

/** What command implementations may use; built once by the timeline root */
export interface CommandDeps {
	session: SessionCommands;
	selection: TabSelectionContext;
	feed: FeedMountContext;
	toast: Toast;
	/** A saved session by id, as currently loaded */
	findSession(sessionId: string): Session | undefined;
}

export type CommandFactory = (deps: CommandDeps) => readonly Command[];

export interface CommandRegistry {
	/** Every command, in `COMMAND_FACTORIES` order */
	readonly commands: readonly Command[];
	get(id: string): Command | undefined;
	/** Whether `id` exists, takes this kind of target and `when` accepts it */
	canRun(id: string, target: CommandTarget): boolean;
	/**
	 * Runs the command if it can (see `canRun`); returns whether it ran. An
	 * async failure is logged, not thrown.
	 */
	run(id: string, target: CommandTarget): boolean;
	/** The commands that apply to a target, in registry order (menus) */
	itemsFor(target: CommandTarget): readonly Command[];
	/** The in-page keys bound to a command (its defaults until rebinding) */
	keysFor(id: string): readonly string[];
}
