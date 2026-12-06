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
			label: "Scheduled Sleep",
			title: "Daily Scheduled Sleep & Fresh Window",
			icon: Moon,
			component: SleepSection,
		},
		{
			id: "karakeep",
			label: "Karakeep Sync",
			title: "Karakeep (Hoarder) Self-Hosted Sync",
			icon: FolderSync,
			component: KarakeepSection,
		},
		{
			id: "shortcuts",
			label: "Shortcuts & Omnibox",
			title: "Keyboard Shortcuts & Omnibox Search",
			icon: Keyboard,
			component: ShortcutsSection,
		},
		{
			id: "keyboard",
			label: "Keyboard Navigation",
			title: "Keyboard Navigation in the Timeline",
			icon: ArrowDownUp,
			component: KeyboardSection,
		},
		{
			id: "backup",
			label: "Backup & Portability",
			title: "Data Backup & Import / Export",
			icon: Database,
			component: BackupSection,
		},
		{
			id: "performance",
			label: "Performance & Tabs",
			title: "Performance & Memory Discarding",
			icon: Zap,
			component: PerformanceSection,
		},
		{
			id: "appearance",
			label: "Appearance & Theme",
			title: "Appearance & Visual Theme",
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
