<script setup lang="ts">
import { CalendarDays } from "@lucide/vue";
import { t } from "../i18n";
import TabistWordmark from "../ui/TabistWordmark.vue";
import { sendAction } from "../utils/runtime";
import { SECTIONS, type SectionId } from "./sections";
import { useSettingsContext } from "./settingsContext";

/** The section on show */
const active = defineModel<SectionId>({ required: true });

const { saveStatus } = useSettingsContext();

function openTimeline() {
	void sendAction({ action: "open_timeline" });
}
</script>

<template>
  <aside class="options-sidebar">
    <!-- Same size as the timeline's rail header (src/timeline/App.vue) -->
    <div class="sidebar-brand">
      <img src="/icons/tabist-mark.svg" class="brand-logo" alt="">
      <h1 class="brand-name"><TabistWordmark /></h1>
    </div>

    <nav class="sidebar-nav">
      <button
        v-for="section in SECTIONS"
        :key="section.id"
        type="button"
        class="nav-item"
        :class="{ active: active === section.id }"
        @click="active = section.id"
      >
        <component :is="section.icon" :size="15" :stroke-width="1.75" class="nav-icon" />
        <span class="nav-label">{{ section.label }}</span>
      </button>
    </nav>

    <div class="sidebar-footer">
      <button type="button" class="btn-sidebar-link" @click="openTimeline">
        <CalendarDays :size="14" />
        <span>{{ t("options_openTimelineTab") }}</span>
      </button>
      <span v-if="saveStatus" class="save-status">{{ saveStatus }}</span>
    </div>
  </aside>
</template>

<style scoped>
/* Sizes follow the timeline's left rail (src/timeline/App.vue): width,
   header, item height and type */
.options-sidebar {
  width: var(--rail-width);
  min-width: var(--rail-width);
  background-color: var(--bg-sidebar);
  border-right: 1px solid var(--border-color);
  display: flex;
  flex-direction: column;
  flex-shrink: 0;
  position: sticky;
  top: 0;
  height: 100vh;
}

.sidebar-brand {
  height: var(--header-height);
  padding: 0 18px;
  display: flex;
  align-items: center;
  gap: 9px;
}

.brand-logo {
  width: 20px;
  height: 20px;
}

.brand-name {
  /* Holds the wordmark; its font sets the wordmark's height (ex) */
  display: flex;
  font-size: var(--text-xl);
  font-weight: 700;
  letter-spacing: -0.01em;
  margin: 0;
  color: var(--text-primary);
}

.sidebar-nav {
  display: flex;
  flex-direction: column;
  gap: 1px;
  flex: 1;
  overflow-y: auto;
  padding: 4px 10px 12px;
}

.nav-item {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: var(--nav-item-h);
  padding: 7px 10px;
  /* Fixed, so Japanese fallback fonts don't make the row taller */
  line-height: 1.2;
  background: transparent;
  border: none;
  border-radius: var(--radius-md);
  color: var(--text-secondary);
  font-size: var(--text-md);
  font-weight: 500;
  cursor: pointer;
  text-align: left;
  transition: all 0.15s ease;
}

.nav-item:hover {
  background: var(--bg-surface-hover);
  color: var(--text-primary);
}

.nav-item.active {
  background: var(--bg-active-pill);
  color: var(--accent-text);
  font-weight: 600;
}

.nav-icon {
  flex-shrink: 0;
}

.sidebar-footer {
  margin: auto 10px 0;
  padding: 12px 0 16px;
  border-top: 1px solid var(--border-subtle);
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.btn-sidebar-link {
  display: flex;
  align-items: center;
  gap: 8px;
  background: var(--bg-surface-elevated);
  border: 1px solid var(--border-subtle);
  color: var(--text-primary);
  padding: 8px 12px;
  border-radius: var(--radius-md);
  font-size: var(--text-sm);
  font-weight: 500;
  cursor: pointer;
  transition: all 0.15s ease;
}

.btn-sidebar-link:hover {
  background: var(--bg-surface-hover);
  border-color: var(--border-hover);
  color: var(--accent-text);
}

.save-status {
  font-size: var(--text-xs);
  color: var(--success);
  text-align: center;
}
</style>
