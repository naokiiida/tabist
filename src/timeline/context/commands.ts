import type { InjectionKey } from "vue";
import type { CommandRegistry } from "../../commands/types";

/**
 * The timeline's command registry (`createCommandRegistry`), created once
 * by the timeline root. Menus and key bindings run commands through it.
 */
export const COMMAND_REGISTRY: InjectionKey<CommandRegistry> =
	Symbol("command-registry");
