<script setup lang="ts">
import { CalendarDays } from "@lucide/vue";
import { t } from "../i18n";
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
    <div class="sidebar-brand">
      <img src="/icons/tabist-mark.svg" class="brand-logo" alt="Tabist">
      <div class="brand-info">
        <h1 class="brand-name">Tabist</h1>
        <span class="brand-subtitle">{{ t("options_brandSubtitle") }}</span>
      </div>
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
        <component :is="section.icon" :size="15" class="nav-icon" />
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
.options-sidebar {
  width: 250px;
  background-color: var(--bg-sidebar);
  border-right: 1px solid var(--border-color);
  display: flex;
  flex-direction: column;
  padding: 24px 16px;
  flex-shrink: 0;
}

.sidebar-brand {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-bottom: 24px;
  padding-bottom: 16px;
  border-bottom: 1px solid var(--border-subtle);
}

.brand-logo {
  width: 32px;
  height: 32px;
}

.brand-name {
  font-size: var(--text-2xl);
  font-weight: 700;
  margin: 0;
  color: var(--text-primary);
  line-height: 1.2;
}

.brand-subtitle {
  font-size: var(--text-xs);
  color: var(--text-muted);
}

.sidebar-nav {
  display: flex;
  flex-direction: column;
  gap: 4px;
  flex: 1;
}

.nav-item {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 9px 12px;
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
  color: var(--accent);
  font-weight: 600;
}

.nav-icon {
  flex-shrink: 0;
}

.sidebar-footer {
  margin-top: auto;
  padding-top: 16px;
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
  color: var(--accent);
}

.save-status {
  font-size: var(--text-xs);
  color: var(--success);
  text-align: center;
}
</style>
