<script setup lang="ts">
/**
 * A keyboard shortcut hint: `<kbd>⌥⇧P</kbd>`. Unstyled; the adopter's class
 * (e.g. `shortcut-badge`) falls through to the element.
 *
 * Without `format` it is written for the user's platform (detected from
 * `navigator.userAgentData.platform`, falling back to `navigator.platform`):
 * "⌥⇧P" on macOS, "Alt+Shift+P" elsewhere.
 */
import { computed } from "vue";
import { formatShortcut, type ShortcutForm } from "../utils/shortcut";

const {
	shortcut,
	as = "kbd",
	format,
	emptyLabel,
} = defineProps<{
	/** "Alt+Shift+P", "⇧⌥P", or "" for an unassigned shortcut */
	shortcut: string;
	/** Rendered element (default `kbd`) */
	as?: "span" | "kbd";
	/**
	 * Force `glyph` "⌥⇧P" or `text` "Alt+Shift+P", reading the tokens as
	 * written; omitted (default), the user's platform decides
	 */
	format?: ShortcutForm;
	/** Shown when `shortcut` is ""; omitted, nothing is rendered */
	emptyLabel?: string;
}>();

const text = computed(() => formatShortcut(shortcut, format) || emptyLabel);
</script>

<template>
  <component :is="as" v-if="text">{{ text }}</component>
</template>
