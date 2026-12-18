/**
 * Japanese strings. Each part is typed against its English counterpart, so a
 * missing or extra key fails `pnpm typecheck`. Terminology: src/i18n/GLOSSARY.md.
 */
import type { MessageKey } from "./en";
import { common } from "./ja/common";

export const ja: Record<MessageKey, string> = { ...common };
