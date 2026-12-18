<script setup lang="ts">
/**
 * Keyboard navigation in the timeline (`tabist:keymap`): the "Vim keys"
 * switch, the leader key, and the keys themselves, editable
 * (`KeymapEditor`). Single-key shortcuts can be turned off here (WCAG
 * 2.1.4); open timeline tabs follow every change at once.
 */
import { t } from "../../i18n";
import KeymapEditor from "../components/KeymapEditor.vue";
</script>

<template>
  <section class="card-section">
    <p class="section-desc">
      {{ t("options_keyboard_desc") }}
    </p>

    <KeymapEditor />
  </section>
</template>
