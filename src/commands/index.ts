import { navCommandFactory } from "./nav";
import { pageCommandFactory } from "./page";
import { sessionCommandFactory } from "./sessions";
import type { CommandFactory } from "./types";

/**
 * Every factory of timeline commands, in registry (and menu) order. Later
 * roadmap branches append theirs here.
 */
export const COMMAND_FACTORIES: readonly CommandFactory[] = Object.freeze([
	sessionCommandFactory,
	pageCommandFactory,
	// The vim keys' commands (F7); bound by KeyHints while they are on
	navCommandFactory,
]);
