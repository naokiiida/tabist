// English texts for contexts without chrome.i18n (Node unit specs). The build
// replaces this module with `undefined` (src/i18n/vitePlugin.ts), so the
// extension bundles carry no copy of the strings.
import { en } from "./messages/en";

export const fallback: Record<string, string> | undefined = en;
