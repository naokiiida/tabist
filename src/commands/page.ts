import { defineCommand } from "./define";
import type { CommandFactory } from "./types";

/** The timeline's search field (`SearchBar`) */
const SEARCH_INPUT_ID = "main-search-input";

/** Commands on the selection and the page as a whole. */
export const pageCommandFactory: CommandFactory = ({ selection }) => [
	defineCommand("selection.clear", {
		when: () => selection.count.value > 0,
		run: () => selection.clear(),
	}),
	defineCommand("focus_search", {
		when: () => !!document.getElementById(SEARCH_INPUT_ID),
		run: () => document.getElementById(SEARCH_INPUT_ID)?.focus(),
	}),
];
