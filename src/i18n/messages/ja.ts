/**
 * Japanese strings. Each part is typed against its English counterpart, so a
 * missing or extra key fails `pnpm typecheck`. Terminology: src/i18n/GLOSSARY.md.
 */
import type { MessageKey } from "./en";
import { background } from "./ja/background";
import { backup } from "./ja/backup";
import { commands } from "./ja/commands";
import { common } from "./ja/common";
import { duplicates } from "./ja/duplicates";
import { options } from "./ja/options";
import { popup } from "./ja/popup";
import { shared } from "./ja/shared";
import { sidepanel } from "./ja/sidepanel";
import { timeline } from "./ja/timeline";
import { ui } from "./ja/ui";

export const ja: Record<MessageKey, string> = {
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
