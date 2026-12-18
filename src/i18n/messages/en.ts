/**
 * English source strings: the source of truth for every locale. Keys must be
 * valid chrome.i18n message names ([A-Za-z0-9_]) and unique across the
 * per-surface files (the build fails on a duplicate). `$1`..`$9` are
 * substitutions; write a literal dollar sign as `$$`.
 */

import { background } from "./en/background";
import { backup } from "./en/backup";
import { commands } from "./en/commands";
import { common } from "./en/common";
import { duplicates } from "./en/duplicates";
import { options } from "./en/options";
import { popup } from "./en/popup";
import { shared } from "./en/shared";
import { sidepanel } from "./en/sidepanel";
import { timeline } from "./en/timeline";
import { ui } from "./en/ui";

export const parts = {
	common,
	popup,
	sidepanel,
	options,
	ui,
	background,
	backup,
	commands,
	shared,
	timeline,
	duplicates,
};

export const en = {
	...common,
	...popup,
	...sidepanel,
	...options,
	...ui,
	...background,
	...backup,
	...commands,
	...shared,
	...timeline,
	...duplicates,
};

export type MessageKey = keyof typeof en;
