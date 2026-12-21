<script setup lang="ts">
import { Check } from "@lucide/vue";
import { computed, shallowRef } from "vue";
import { initTheme } from "../composables/useTheme";
import OptionsSidebar from "./OptionsSidebar.vue";
import { type SectionId, sectionById } from "./sections";
import { provideSettings } from "./settingsContext";

initTheme();
const { loaded, saveStatus } = provideSettings();

const activeSection = shallowRef<SectionId>("sleep");
const section = computed(() => sectionById(activeSection.value));
</script>

<template>
  <div class="options-layout">
    <OptionsSidebar v-model="activeSection" />

    <main class="options-main">
      <header class="options-header">
        <h2 class="section-title">
          {{ section.label }}
        </h2>
        <span v-if="saveStatus" class="header-status">
          <Check :size="13" /> {{ saveStatus }}
        </span>
      </header>

      <div class="options-content">
        <!-- Sections appear once the stored settings are read, so an early
             edit is never made on (or saved over) the defaults. KeepAlive
             keeps a section's workflow state (results, loaded lists) across
             switches while only the shown section is in the DOM. -->
        <KeepAlive v-if="loaded">
          <component :is="section.component" />
        </KeepAlive>
      </div>
    </main>
  </div>
</template>

<style>
@import "../styles/theme.css";
@import "./options.css";
</style>

<style scoped>
.options-layout {
  display: flex;
  min-height: 100vh;
  background-color: var(--bg-app);
  color: var(--text-primary);
}

.options-main {
  flex: 1;
  padding: 0 48px 32px;
  max-width: 900px;
}

/* As tall as the sidebar's brand row, so their bottom edges line up */
.options-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  height: var(--header-height);
  margin-bottom: 24px;
  border-bottom: 1px solid var(--border-color);
}

.section-title {
  font-size: var(--text-3xl);
  font-weight: 700;
  margin: 0;
  color: var(--text-primary);
  letter-spacing: -0.01em;
}

.header-status {
  font-size: var(--text-sm);
  color: var(--success);
  display: flex;
  align-items: center;
  gap: 4px;
  font-weight: 500;
}
</style>
