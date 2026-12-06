<script setup lang="ts">
import { Moon, Sun } from "@lucide/vue";
import { computed } from "vue";
import {
	type ThemePreference,
	useThemeState,
} from "../../composables/useTheme";
import { useSettingsContext } from "../settingsContext";

const { draft, confirmSaved } = useSettingsContext();
const { setTheme } = useThemeState();

const selected = computed<ThemePreference>(() => draft.theme || "system");

async function chooseTheme(theme: ThemePreference) {
	draft.theme = theme;
	// setTheme stores the `{ theme }` patch: the only write
	await setTheme(theme);
	confirmSaved();
}
</script>

<template>
  <section class="card-section">
    <p class="section-desc">
      Customize the look and feel of Tabist across Timeline, Side Panel, and Popup surfaces.
    </p>

    <div class="theme-selection-grid">
      <button
        type="button"
        class="theme-card"
        :class="{ active: selected === 'system' }"
        @click="chooseTheme('system')"
      >
        <div class="theme-icon-box">
          <Sun :size="16" />
          <Moon :size="16" />
        </div>
        <div class="theme-title">System Default</div>
        <div class="theme-desc">Automatically matches your OS dark/light mode preference</div>
      </button>

      <button
        type="button"
        class="theme-card"
        :class="{ active: selected === 'light' }"
        @click="chooseTheme('light')"
      >
        <div class="theme-icon-box">
          <Sun :size="20" />
        </div>
        <div class="theme-title">Light Mode</div>
        <div class="theme-desc">Clean white and high-contrast gray palette</div>
      </button>

      <button
        type="button"
        class="theme-card"
        :class="{ active: selected === 'dark' }"
        @click="chooseTheme('dark')"
      >
        <div class="theme-icon-box">
          <Moon :size="20" />
        </div>
        <div class="theme-title">Dark Mode</div>
        <div class="theme-desc">Deep charcoal slate palette for reduced eye strain</div>
      </button>
    </div>
  </section>
</template>

<style scoped>
.theme-selection-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 14px;
}

.theme-card {
  background: var(--bg-surface);
  border: 1px solid var(--border-color);
  border-radius: 8px;
  padding: 16px;
  cursor: pointer;
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  gap: 8px;
  transition: all 0.15s ease;
  color: var(--text-primary);
}

.theme-card:hover {
  border-color: var(--border-hover);
  background: var(--bg-surface-hover);
}

.theme-card.active {
  border-color: var(--accent);
  background: var(--bg-active-pill);
}

.theme-icon-box {
  display: flex;
  align-items: center;
  gap: 6px;
  color: var(--accent);
  margin-bottom: 4px;
}

.theme-title {
  font-size: 13px;
  font-weight: 600;
}

.theme-desc {
  font-size: 11px;
  color: var(--text-muted);
  line-height: 1.3;
}
</style>
