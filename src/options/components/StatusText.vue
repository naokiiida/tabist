<script setup lang="ts">
/**
 * An inline result line (`.test-status`), green on success, red on
 * failure. `live` announces it: `role="status"`, or `role="alert"` for a
 * failure. Extra classes (e.g. `backup-status`) fall through to the span.
 */
const { ok, live = false } = defineProps<{
	ok: boolean;
	live?: boolean;
}>();

defineSlots<{ default(): unknown }>();
</script>

<template>
  <span
    class="test-status"
    :class="ok ? 'status-success' : 'status-error'"
    :role="live ? (ok ? 'status' : 'alert') : undefined"
  >
    <slot />
  </span>
</template>
