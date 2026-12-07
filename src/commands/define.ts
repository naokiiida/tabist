import { COMMAND_META } from "./meta";
import { NAV_META } from "./navMeta";
import type { Command } from "./types";

/**
 * A runtime command from its static meta (looked up by id in `COMMAND_META`,
 * then in the vim commands' `NAV_META`) and its behaviour. Throws for an id
 * missing from both, so the tables cannot drift apart.
 *
 * `NAV_META` stays out of `COMMAND_META` because the popup imports `meta.ts`:
 * the vim commands' icons and keys would land in its bundle.
 */
export function defineCommand(
	id: string,
	impl: Pick<Command, "run" | "when" | "checked" | "label">,
): Command {
	const meta =
		COMMAND_META.find((m) => m.id === id) ?? NAV_META.find((m) => m.id === id);
	if (!meta) throw new Error(`Command "${id}" has no COMMAND_META entry`);
	return Object.freeze({ ...meta, ...impl });
}
