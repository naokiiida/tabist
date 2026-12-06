<script setup lang="ts">
/**
 * A keyboard shortcut hint: `<kbd>⌥⇧P</kbd>`. Unstyled; the adopter's class
 * (e.g. `shortcut-badge`) falls through to the element.
 *
 * Glyph form on every OS during the refactor (tests pin "⌥⇧P");
 * platform-aware formatting arrives with roadmap F2.
 */
import { computed } from "vue";
import { formatShortcut } from "../utils/shortcut";

const {
	shortcut,
	as = "kbd",
	format = "glyph",
	emptyLabel,
} = defineProps<{
	/** "Alt+Shift+P", "⇧⌥P", or "" for an unassigned shortcut */
	shortcut: string;
	/** Rendered element (default `kbd`) */
	as?: "span" | "kbd";
	/** `glyph` "⌥⇧P" (default) or `text` "Alt+Shift+P" */
	format?: "glyph" | "text";
	/** Shown when `shortcut` is ""; omitted, nothing is rendered */
	emptyLabel?: string;
}>();

const text = computed(() => formatShortcut(shortcut, format) || emptyLabel);
</script>

<template>
  <component :is="as" v-if="text">{{ text }}</component>
</template>
