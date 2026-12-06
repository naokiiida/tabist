import { COMMAND_META } from "./meta";
import type { Command } from "./types";

/**
 * A runtime command from its static meta (looked up by id) and its
 * behaviour. Throws for an id missing from `COMMAND_META`, so the two
 * tables cannot drift apart.
 */
export function defineCommand(
	id: string,
	impl: Pick<Command, "run" | "when" | "checked">,
): Command {
	const meta = COMMAND_META.find((m) => m.id === id);
	if (!meta) throw new Error(`Command "${id}" has no COMMAND_META entry`);
	return Object.freeze({ ...meta, ...impl });
}
