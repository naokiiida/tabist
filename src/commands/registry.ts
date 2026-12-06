import { COMMAND_FACTORIES } from "./index";
import type {
	Command,
	CommandDeps,
	CommandFactory,
	CommandRegistry,
	CommandTarget,
} from "./types";

/**
 * Builds the timeline's command registry from `COMMAND_FACTORIES` (or the
 * given factories). The timeline root creates it once and provides it as
 * `COMMAND_REGISTRY`; a click, a key and a menu item all run the same
 * command, whose session commands delegate to `SessionCommands`.
 *
 * The registry is plain data (never put it in reactive state); `when` and
 * `checked` read reactive state when called.
 */
export function createCommandRegistry(
	deps: CommandDeps,
	factories: readonly CommandFactory[] = COMMAND_FACTORIES,
): CommandRegistry {
	const commands = Object.freeze(factories.flatMap((f) => f(deps)));
	const byId = new Map<string, Command>();
	for (const c of commands) {
		if (byId.has(c.id)) throw new Error(`Command "${c.id}" is defined twice`);
		byId.set(c.id, c);
	}

	const applies = (c: Command, target: CommandTarget) =>
		c.targets.includes(target.kind) && (!c.when || c.when(target));

	return {
		commands,
		get: (id) => byId.get(id),
		canRun(id, target) {
			const c = byId.get(id);
			return !!c && applies(c, target);
		},
		run(id, target) {
			const c = byId.get(id);
			if (!c || !applies(c, target)) return false;
			const fail = (err: unknown) =>
				console.error(`[Tabist] Command ${id} failed:`, err);
			try {
				const result = c.run(target);
				if (result instanceof Promise) result.catch(fail);
			} catch (err) {
				fail(err);
			}
			return true;
		},
		itemsFor: (target) => commands.filter((c) => applies(c, target)),
		keysFor: (id) => byId.get(id)?.defaultKeys ?? [],
	};
}
