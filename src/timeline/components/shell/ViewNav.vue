<script setup lang="ts">
/**
 * The rail's views (Activity, Open Windows, Pinned, Nightly Sleep,
 * Starred) with their counts. Renders a fragment of `.nav-item` buttons
 * inside the root's `nav.rail-nav`; the `.nav-*` rules stay with the rail
 * because TagNav's items share them.
 */
import { Activity, AppWindow, Moon, Pin, Star } from "@lucide/vue";
import { type Component, computed } from "vue";
import type { Session } from "../../../types/session";
import { isStarredSession, type SessionFilter } from "../../../utils/sessions";

const { filter, tag, sessions, openTabCount } = defineProps<{
	/** The selected view */
	filter: SessionFilter;
	/** The selected tag; Activity reads as selected only without one */
	tag: string | null;
	sessions: readonly Session[];
	/** Tabs open across every window */
	openTabCount: number;
}>();

const emit = defineEmits<{
	/** A view was picked (the owner drops any tag filter) */
	select: [filter: SessionFilter];
}>();

interface ViewItem {
	id: SessionFilter;
	label: string;
	icon: Component;
	count: number;
	/** Shown even when zero */
	alwaysCount?: boolean;
}

// Apart from the open tab count, so a tab opening anywhere doesn't rescan
const sessionCounts = computed(() => ({
	pinned: sessions.filter((s) => s.pinned).length,
	nightly: sessions.filter((s) => s.isNightly).length,
	starred: sessions.filter(isStarredSession).length,
}));

const items = computed<ViewItem[]>(() => [
	{
		id: "all",
		label: "Activity",
		icon: Activity,
		count: sessions.length,
		alwaysCount: true,
	},
	{
		id: "active",
		label: "Open Windows",
		icon: AppWindow,
		count: openTabCount,
		alwaysCount: true,
	},
	{
		id: "pinned",
		label: "Pinned",
		icon: Pin,
		count: sessionCounts.value.pinned,
	},
	{
		id: "nightly",
		label: "Nightly Sleep",
		icon: Moon,
		count: sessionCounts.value.nightly,
	},
	{
		id: "starred",
		label: "Starred",
		icon: Star,
		count: sessionCounts.value.starred,
	},
]);

function isActive(id: SessionFilter): boolean {
	return id === "all" ? filter === "all" && tag === null : filter === id;
}
</script>

<template>
  <button
    v-for="item in items"
    :key="item.id"
    type="button"
    class="nav-item"
    :class="{ active: isActive(item.id) }"
    @click="emit('select', item.id)"
  >
    <component :is="item.icon" :size="15" :stroke-width="1.75" class="nav-icon" />
    <span class="nav-text">{{ item.label }}</span>
    <span v-if="item.alwaysCount || item.count > 0" class="nav-badge">{{ item.count }}</span>
  </button>
</template>
