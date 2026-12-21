<script setup lang="ts">
import { Check, Moon, Sun, SunMoon } from "@lucide/vue";
import { type Component, computed } from "vue";
import {
	type Appearance,
	type ThemePreference,
	useThemeState,
} from "../../composables/useTheme";
import { t } from "../../i18n";
import {
	DENSITIES,
	type Density,
	FONT_SIZES,
	type FontSize,
	type Palette,
	palettesFor,
	type Scheme,
} from "../../theme/themes";
import type { Settings } from "../../types/session";
import { useSettingsContext } from "../settingsContext";

const { draft, confirmSaved } = useSettingsContext();
const { appearance, resolved, setAppearance } = useThemeState();
const IN_USE = t("options_appearance_inUse");

const MODES: readonly {
	id: ThemePreference;
	icon: Component;
	label: string;
	desc: string;
}[] = [
	{
		id: "system",
		icon: SunMoon,
		label: t("options_theme_system"),
		desc: t("options_theme_systemDesc"),
	},
	{
		id: "light",
		icon: Sun,
		label: t("options_theme_light"),
		desc: t("options_theme_lightDesc"),
	},
	{
		id: "dark",
		icon: Moon,
		label: t("options_theme_dark"),
		desc: t("options_theme_darkDesc"),
	},
];

/** Palettes named in Tabist's own words; the rest keep their brand name */
const PALETTE_LABELS: Partial<Record<string, string>> = {
	"asagao-light": t("options_palette_asagaoLight"),
	"asagao-dark": t("options_palette_asagaoDark"),
	"legacy-light": t("options_palette_classicLight"),
	"legacy-dark": t("options_palette_classicDark"),
};
const paletteLabel = (p: Palette) => PALETTE_LABELS[p.id] ?? p.name;

const PICKERS: readonly {
	scheme: Scheme;
	field: "light" | "dark";
	title: string;
	hint: string;
	palettes: readonly Palette[];
}[] = [
	{
		scheme: "light",
		field: "light",
		title: t("options_appearance_lightTheme"),
		hint: t("options_appearance_lightThemeHint"),
		palettes: palettesFor("light"),
	},
	{
		scheme: "dark",
		field: "dark",
		title: t("options_appearance_darkTheme"),
		hint: t("options_appearance_darkThemeHint"),
		palettes: palettesFor("dark"),
	},
];

const SIZE_LABELS: Record<FontSize, string> = {
	small: t("options_appearance_textSmall"),
	medium: t("options_appearance_textMedium"),
	large: t("options_appearance_textLarge"),
};
const DENSITY_LABELS: Record<Density, string> = {
	compact: t("options_appearance_densityCompact"),
	comfortable: t("options_appearance_densityComfortable"),
};

const current = computed(() => appearance.value);

/** Where each field sits in the Options draft (kept in step for backups) */
const DRAFT_FIELD = {
	theme: "theme",
	light: "themeLight",
	dark: "themeDark",
	fontSize: "fontSize",
	density: "density",
} as const satisfies Record<keyof Appearance, keyof Settings>;

async function choose(patch: Partial<Appearance>) {
	for (const [field, value] of Object.entries(patch)) {
		(draft as unknown as Record<string, unknown>)[
			DRAFT_FIELD[field as keyof Appearance]
		] = value;
	}
	// setAppearance stores only the fields in `patch`: the only write
	await setAppearance(patch);
	confirmSaved();
}
</script>

<template>
  <section class="card-section">
    <p class="section-desc">
      {{ t("options_appearance_desc") }}
    </p>

    <!-- Native radios: arrow keys move within a group, Tab leaves it -->
    <h3 id="appearance-mode" class="group-title">{{ t("options_appearance_mode") }}</h3>
    <div class="mode-grid" role="radiogroup" aria-labelledby="appearance-mode">
      <label
        v-for="mode in MODES"
        :key="mode.id"
        class="mode-card"
        :class="{ active: current.theme === mode.id }"
      >
        <input
          type="radio"
          class="choice-input"
          name="appearance-mode"
          :value="mode.id"
          :checked="current.theme === mode.id"
          @change="choose({ theme: mode.id })"
        />
        <component :is="mode.icon" :size="16" :stroke-width="1.75" class="mode-icon" />
        <span class="mode-text">
          <span class="mode-title">{{ mode.label }}</span>
          <span class="mode-desc">{{ mode.desc }}</span>
        </span>
      </label>
    </div>

    <template v-for="picker in PICKERS" :key="picker.scheme">
      <h3 :id="`appearance-${picker.field}`" class="group-title">
        {{ picker.title }}
        <span v-if="resolved === picker.scheme" class="in-use">{{ IN_USE }}</span>
      </h3>
      <p class="group-hint">{{ picker.hint }}</p>
      <div class="palette-grid" role="radiogroup" :aria-labelledby="`appearance-${picker.field}`">
        <label
          v-for="p in picker.palettes"
          :key="p.id"
          class="palette-card"
          :class="{ active: current[picker.field] === p.id }"
          :data-palette-option="p.id"
        >
          <input
            type="radio"
            class="choice-input"
            :name="`appearance-${picker.field}`"
            :value="p.id"
            :checked="current[picker.field] === p.id"
            @change="choose({ [picker.field]: p.id })"
          />
          <!-- The palette's own tokens apply inside its preview -->
          <span class="palette-preview" :data-palette="p.id" aria-hidden="true">
            <span class="pv-rail">
              <span class="pv-dot" />
              <span class="pv-line pv-short" />
              <span class="pv-line pv-short pv-active" />
            </span>
            <span class="pv-main">
              <span class="pv-line pv-title" />
              <span class="pv-line" />
              <span class="pv-line pv-muted" />
              <span class="pv-chip" />
            </span>
          </span>
          <span class="palette-name">
            <Check v-if="current[picker.field] === p.id" :size="14" :stroke-width="1.75" class="palette-check" />
            {{ paletteLabel(p) }}
          </span>
        </label>
      </div>
    </template>

    <div class="scale-row">
      <div class="scale-group">
        <h3 id="appearance-size" class="group-title">{{ t("options_appearance_textSize") }}</h3>
        <div class="segmented" role="radiogroup" aria-labelledby="appearance-size">
          <label
            v-for="size in FONT_SIZES"
            :key="size"
            class="segment"
            :class="{ active: current.fontSize === size }"
          >
            <input
              type="radio"
              class="choice-input"
              name="appearance-size"
              :value="size"
              :checked="current.fontSize === size"
              @change="choose({ fontSize: size })"
            />
            {{ SIZE_LABELS[size] }}
          </label>
        </div>
      </div>
      <div class="scale-group">
        <h3 id="appearance-density" class="group-title">{{ t("options_appearance_density") }}</h3>
        <div class="segmented" role="radiogroup" aria-labelledby="appearance-density">
          <label
            v-for="d in DENSITIES"
            :key="d"
            class="segment"
            :class="{ active: current.density === d }"
          >
            <input
              type="radio"
              class="choice-input"
              name="appearance-density"
              :value="d"
              :checked="current.density === d"
              @change="choose({ density: d })"
            />
            {{ DENSITY_LABELS[d] }}
          </label>
        </div>
      </div>
    </div>

    <p class="credits">{{ t("options_appearance_credits") }}</p>
  </section>
</template>

<style scoped>
.group-title {
  margin: 24px 0 8px;
  font-size: var(--text-md);
  font-weight: 600;
  color: var(--text-primary);
}

.group-title:first-of-type {
  margin-top: 16px;
}

.group-hint {
  margin: -4px 0 10px;
  font-size: var(--text-sm);
  color: var(--text-muted);
}

.mode-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 8px;
}

.mode-card {
  position: relative;
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 10px 12px;
  background: var(--bg-surface);
  border: 1px solid var(--border-color);
  border-radius: var(--radius-md);
  color: var(--text-primary);
  text-align: left;
  cursor: pointer;
  transition: border-color 0.15s ease, background-color 0.15s ease;
}

.mode-icon {
  flex-shrink: 0;
  margin-top: 1px;
  color: var(--text-secondary);
}

.mode-text {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.mode-title {
  font-size: var(--text-md);
  font-weight: 600;
}

.mode-desc {
  font-size: var(--text-xs);
  color: var(--text-muted);
  line-height: 1.35;
}

/* Visually hidden; the card around it shows the state and takes the click */
.choice-input {
  position: absolute;
  width: 1px;
  height: 1px;
  margin: -1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}

.mode-card:has(.choice-input:focus-visible),
.palette-card:has(.choice-input:focus-visible),
.segment:has(.choice-input:focus-visible) {
  outline: 2px solid var(--accent-text);
  outline-offset: 2px;
}

/* Inside the segmented track: a ring outside would cover the neighbours */
.segment:has(.choice-input:focus-visible) {
  outline-offset: -2px;
}

.in-use {
  margin-left: 8px;
  padding: 1px 8px;
  border-radius: var(--radius-full);
  background: var(--bg-active-pill);
  color: var(--accent-text);
  font-size: var(--text-xs);
  font-weight: 600;
  vertical-align: 1px;
}

.mode-card:hover,
.palette-card:hover,
.segment:hover {
  border-color: var(--border-hover);
}

.mode-card.active,
.palette-card.active {
  border-color: var(--accent-text);
  background: var(--bg-active-pill);
}

.mode-card.active .mode-icon {
  color: var(--accent-text);
}

.palette-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
  gap: 8px;
}

.palette-card {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 6px 6px 8px;
  background: var(--bg-surface);
  border: 1px solid var(--border-color);
  border-radius: var(--radius-lg);
  color: var(--text-primary);
  cursor: pointer;
  text-align: left;
  transition: border-color 0.15s ease, background-color 0.15s ease;
}

/* A miniature page in the palette's own colours */
.palette-preview {
  display: flex;
  height: 64px;
  overflow: hidden;
  border: 1px solid var(--border-color);
  border-radius: var(--radius-md);
  background: var(--bg-app);
}

.pv-rail {
  display: flex;
  flex-direction: column;
  gap: 5px;
  width: 30%;
  padding: 7px 6px;
  background: var(--bg-sidebar);
  border-right: 1px solid var(--border-color);
}

.pv-main {
  display: flex;
  flex-direction: column;
  gap: 6px;
  flex: 1;
  padding: 8px;
}

.pv-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--accent);
}

.pv-line {
  display: block;
  height: 4px;
  border-radius: var(--radius-xs);
  background: var(--text-secondary);
  opacity: 0.55;
}

.pv-short {
  width: 80%;
}

.pv-active {
  background: var(--accent);
  opacity: 1;
}

.pv-title {
  width: 60%;
  background: var(--text-primary);
  opacity: 1;
}

.pv-muted {
  width: 75%;
  background: var(--text-muted);
}

.pv-chip {
  width: 36%;
  height: 8px;
  border-radius: var(--radius-full);
  background: var(--accent);
}

.palette-name {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 0 2px;
  font-size: var(--text-sm);
  font-weight: 500;
}

.palette-check {
  flex-shrink: 0;
  color: var(--accent-text);
}

.scale-row {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 32px;
}

.segmented {
  display: inline-flex;
  padding: 2px;
  gap: 2px;
  background: var(--bg-input);
  border: 1px solid var(--border-color);
  border-radius: var(--radius-md);
}

.segment {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  user-select: none;
  min-width: 64px;
  padding: 5px 12px;
  background: transparent;
  border: 1px solid transparent;
  border-radius: var(--radius-sm);
  color: var(--text-secondary);
  font-size: var(--text-sm);
  font-weight: 500;
  cursor: pointer;
}

.segment.active {
  background: var(--bg-surface);
  border-color: var(--border-color);
  color: var(--text-primary);
  font-weight: 600;
}

.credits {
  margin: 32px 0 0;
  font-size: var(--text-xs);
  color: var(--text-muted);
}
</style>
