<script setup lang="ts">
/**
 * The rail's way into the Duplicates view, after the views (it shares their
 * `.nav-item` rules), with the number of duplicated links once counted.
 */
import { CopyMinus } from "@lucide/vue";
import { t } from "../../../i18n";

const { count, active } = defineProps<{
	/** Duplicated links (the idle count); 0 hides the badge */
	count: number;
	/** The Duplicates view is on show */
	active: boolean;
}>();

const emit = defineEmits<{
	select: [];
}>();
</script>

<template>
  <button
    type="button"
    class="nav-item nav-duplicates"
    :class="{ active }"
    :aria-current="active ? 'page' : undefined"
    @click="emit('select')"
  >
    <CopyMinus :size="15" :stroke-width="1.75" class="nav-icon" />
    <span class="nav-text">{{ t("timeline_duplicates") }}</span>
    <span v-if="count > 0" class="nav-badge">{{ count }}</span>
  </button>
</template>
