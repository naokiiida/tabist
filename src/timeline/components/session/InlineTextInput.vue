<script setup lang="ts">
/**
 * A one-line editor mounted with `v-if` in place of the text it edits
 * (session title, new tag, tab note). Its single root is the `<input>`, so
 * the owner's class, aria-label, placeholder and extra listeners land on it
 * and the owner's scoped rules (`.title-input` …) still apply.
 *
 * Focused when mounted. Enter or blur emits `commit` with the raw value
 * (the owner trims it); Esc emits `cancel`. Only the first of these counts:
 * the blur that follows Enter or Esc (when the owner unmounts the input)
 * commits nothing.
 */
import { onMounted, shallowRef, useTemplateRef } from "vue";

const { initial, placeholder } = defineProps<{
	/** The value the editor opens with */
	initial: string;
	placeholder?: string;
}>();

const emit = defineEmits<{
	commit: [value: string];
	cancel: [];
}>();

const value = shallowRef(initial);
const input = useTemplateRef<HTMLInputElement>("input");
let done = false;

/** Commits `next` (a picked suggestion) or else the typed value. */
function commit(next?: string) {
	if (done) return;
	done = true;
	if (next !== undefined) value.value = next;
	emit("commit", value.value);
}

function cancel() {
	if (done) return;
	done = true;
	emit("cancel");
}

onMounted(() => input.value?.focus());

defineExpose({
	/** Commits the current value, as Enter would, or the value given. */
	commit,
});
</script>

<template>
  <input
    ref="input"
    v-model="value"
    :placeholder="placeholder"
    @blur="commit()"
    @keydown.enter="commit()"
    @keydown.esc="cancel"
  >
</template>
