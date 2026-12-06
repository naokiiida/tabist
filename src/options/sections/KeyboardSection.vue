<script setup lang="ts">
/**
 * Keyboard navigation in the timeline: the "Vim keys" switch
 * (`tabist:keymap`) and the keys it turns on. Single-key shortcuts can be
 * turned off here (WCAG 2.1.4); open timeline tabs follow at once.
 */
import { keyHelpTable } from "../../commands/navHelp";
import { useKeymapPrefs } from "../../composables/useKeymapPrefs";
import SwitchRow from "../../ui/SwitchRow.vue";

const prefs = useKeymapPrefs();
const { vim, loaded } = prefs;

// Static, formatted once for this platform
const sections = keyHelpTable();
</script>

<template>
  <section class="card-section">
    <p class="section-desc">
      Move through the timeline and act on sessions without the mouse. Rows take keyboard focus, so
      Tab, Enter and the browser's own shortcuts keep working whether vim keys are on or off.
    </p>

    <div class="form-group">
      <SwitchRow
        :model-value="vim"
        class="vim-keys-toggle"
        title="Vim keys"
        hint="Single-letter shortcuts on the timeline (j/k to move, o to open, dd to delete…). Turn off if they get in the way of speech input or other tools."
        :disabled="!loaded"
        @update:model-value="prefs.setVim($event)"
      />
    </div>

    <div class="keyboard-table" :class="{ 'is-off': !vim }">
      <section
        v-for="section in sections"
        :key="section.title"
        class="keyboard-group"
      >
        <h3 class="keyboard-group-title">{{ section.title }}</h3>
        <div v-for="row in section.rows" :key="row.label" class="keyboard-row">
          <div class="keyboard-keys">
            <template v-for="(chords, i) in row.keys" :key="i">
              <span v-if="i > 0" class="keyboard-or">or</span>
              <span class="keyboard-binding"><kbd
                v-for="(chord, j) in chords"
                :key="j"
              >{{ chord }}</kbd></span>
            </template>
          </div>
          <span class="keyboard-label">{{ row.label }}</span>
        </div>
      </section>
    </div>
  </section>
</template>

<style scoped>
.keyboard-table {
  display: flex;
  flex-direction: column;
  border: 1px solid var(--border-color);
  border-radius: 6px;
  overflow: hidden;
  transition: opacity 0.15s ease;
}

.keyboard-table.is-off {
  opacity: 0.55;
}

.keyboard-group + .keyboard-group {
  border-top: 1px solid var(--border-color);
}

.keyboard-group-title {
  margin: 0;
  padding: 8px 16px 4px;
  font-size: 10px;
  font-weight: 600;
  letter-spacing: 0.05em;
  text-transform: uppercase;
  color: var(--text-muted);
  background: var(--bg-surface);
}

.keyboard-row {
  display: flex;
  align-items: center;
  padding: 6px 16px;
  background: var(--bg-surface);
}

.keyboard-keys {
  width: 220px;
  flex-shrink: 0;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px;
}

.keyboard-binding {
  display: inline-flex;
  gap: 2px;
}

.keyboard-or {
  font-size: 10px;
  color: var(--text-muted);
}

.keyboard-keys kbd {
  min-width: 18px;
  padding: 2px 6px;
  font-family: inherit;
  font-size: 11px;
  font-weight: 600;
  text-align: center;
  color: var(--text-primary);
  background: var(--bg-surface-elevated);
  border: 1px solid var(--border-color);
  border-radius: 4px;
}

.keyboard-label {
  font-size: 13px;
  color: var(--text-primary);
}
</style>
