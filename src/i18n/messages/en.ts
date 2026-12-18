/**
 * English source strings: the source of truth for every locale. Keys must be
 * valid chrome.i18n message names ([A-Za-z0-9_]) and unique across the
 * per-surface files (the build fails on a duplicate). `$1`..`$9` are
 * substitutions; write a literal dollar sign as `$$`.
 */
import { common } from "./en/common";

export const parts = { common };

export const en = { ...common };

export type MessageKey = keyof typeof en;
