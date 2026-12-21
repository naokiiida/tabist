<script setup lang="ts">
/**
 * A labelled checkbox row: title, optional hint, optional extra content
 * after the title (e.g. an info tip). DOM and CSS copied from Options'
 * `.switch-row`.
 *
 * Attributes (including `class`) go to the `<input>`, not the label, so
 * `class="backup-include-settings"` lands where tests look for it. The
 * owner commits from `@update:model-value`; there is no `change` emit.
 */
defineOptions({ inheritAttrs: false });

const checked = defineModel<boolean>({ required: true });

const { title, hint, inputId, disabled } = defineProps<{
	/** Bold first line */
	title: string;
	/** Small second line */
	hint?: string;
	/** `id` of the input, for an outside `<label for>` */
	inputId?: string;
	disabled?: boolean;
}>();

defineSlots<{
	/** Rendered after the title on its line (e.g. an info tip) */
	"title-extra"?(): unknown;
}>();
</script>

<template>
  <label class="switch-row">
    <input
      :id="inputId"
      v-model="checked"
      v-bind="$attrs"
      type="checkbox"
      :disabled="disabled"
    >
    <span class="switch-text">
      <span v-if="$slots['title-extra']" class="switch-title-row">
        <strong>{{ title }}</strong>
        <slot name="title-extra" />
      </span>
      <strong v-else>{{ title }}</strong>
      <small v-if="hint">{{ hint }}</small>
    </span>
  </label>
</template>

<style scoped>
.switch-row {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  cursor: pointer;
}

.switch-row input[type="checkbox"] {
  width: 16px;
  height: 16px;
  margin-top: 3px;
  accent-color: var(--accent-text);
  cursor: pointer;
}

.switch-text {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.switch-text strong {
  font-size: var(--text-md);
  color: var(--text-primary);
}

.switch-text small {
  font-size: var(--text-xs);
  color: var(--text-muted);
}

.switch-title-row {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}
</style>
