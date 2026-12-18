import {
	ArrowDownUp,
	Database,
	FolderSync,
	Keyboard,
	Moon,
	Sun,
	Zap,
} from "@lucide/vue";
import type { Component } from "vue";
import { t } from "../i18n";
import AppearanceSection from "./sections/AppearanceSection.vue";
import BackupSection from "./sections/BackupSection.vue";
import KarakeepSection from "./sections/KarakeepSection.vue";
import KeyboardSection from "./sections/KeyboardSection.vue";
import PerformanceSection from "./sections/PerformanceSection.vue";
import ShortcutsSection from "./sections/ShortcutsSection.vue";
import SleepSection from "./sections/SleepSection.vue";

export type SectionId =
	| "sleep"
	| "karakeep"
	| "shortcuts"
	| "keyboard"
	| "backup"
	| "performance"
	| "appearance";

export interface OptionsSection {
	readonly id: SectionId;
	/** Sidebar label */
	readonly label: string;
	/** Page heading while the section is shown */
	readonly title: string;
	/** Sidebar icon, a constant component */
	readonly icon: Component;
	readonly component: Component;
}

/** The Options sections, in sidebar order. Frozen, so never proxied. */
export const SECTIONS: readonly OptionsSection[] = Object.freeze(
	[
		{
			id: "sleep",
			label: t("options_section_sleep_label"),
			title: t("options_section_sleep_title"),
			icon: Moon,
			component: SleepSection,
		},
		{
			id: "karakeep",
			label: t("options_section_karakeep_label"),
			title: t("options_section_karakeep_title"),
			icon: FolderSync,
			component: KarakeepSection,
		},
		{
			id: "shortcuts",
			label: t("options_section_shortcuts_label"),
			title: t("options_section_shortcuts_title"),
			icon: Keyboard,
			component: ShortcutsSection,
		},
		{
			id: "keyboard",
			label: t("options_section_keyboard_label"),
			title: t("options_section_keyboard_title"),
			icon: ArrowDownUp,
			component: KeyboardSection,
		},
		{
			id: "backup",
			label: t("options_section_backup_label"),
			title: t("options_section_backup_title"),
			icon: Database,
			component: BackupSection,
		},
		{
			id: "performance",
			label: t("options_section_performance_label"),
			title: t("options_section_performance_title"),
			icon: Zap,
			component: PerformanceSection,
		},
		{
			id: "appearance",
			label: t("options_section_appearance_label"),
			title: t("options_section_appearance_title"),
			icon: Sun,
			component: AppearanceSection,
		},
	].map((section) => Object.freeze(section as OptionsSection)),
);

export function sectionById(id: SectionId): OptionsSection {
	const section = SECTIONS.find((s) => s.id === id);
	if (!section) throw new Error(`Unknown Options section: ${id}`);
	return section;
}
