<script setup lang="ts">
/**
 * Keyboard navigation in the timeline (`tabist:keymap`): the "Vim keys"
 * switch, the leader key, and the keys themselves, editable
 * (`KeymapEditor`). Single-key shortcuts can be turned off here (WCAG
 * 2.1.4); open timeline tabs follow every change at once.
 */
import KeymapEditor from "../components/KeymapEditor.vue";
</script>

<template>
  <section class="card-section">
    <p class="section-desc">
      Move through the timeline and act on sessions without the mouse. Rows take keyboard focus, so
      Tab, Enter and the browser's own shortcuts keep working whether vim keys are on or off. Add a
      key by recording it, remove one from its chip, and reset a row to get its defaults back.
    </p>

    <KeymapEditor />
  </section>
</template>
