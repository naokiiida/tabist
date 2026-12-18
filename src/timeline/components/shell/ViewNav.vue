<script setup lang="ts">
/**
 * The rail's views (Activity, Open Windows, Pinned, Nightly, Starred) with
 * their counts. Renders a fragment of `.nav-item` buttons inside the root's
 * `nav.rail-nav`; the `.nav-*` rules stay with the rail because TagNav's
 * items share them. Nightly (read out as "Nightly sleep") sits in a
 * `.nav-row` with the sleep time chip laid over a slot just before its
 * count, so the row reads "Nightly … 03:00 12": the label and the row's
 * middle still pick the view, and the count lines up with the others (a
 * button can't hold another).
 */
import { Activity, AppWindow, Moon, Pin, Star } from "@lucide/vue";
import { type Component, computed } from "vue";
import { t } from "../../../i18n";
import type { Session } from "../../../types/session";
import { isStarredSession, type SessionFilter } from "../../../utils/sessions";
import SleepSchedulePopover from "../SleepSchedulePopover.vue";

const {
	filter,
	tag,
	sessions,
	openTabCount,
	covered = false,
} = defineProps<{
	/** The selected view */
	filter: SessionFilter;
	/** The selected tag; Activity reads as selected only without one */
	tag: string | null;
	sessions: readonly Session[];
	/** Tabs open across every window */
	openTabCount: number;
	/** Another page (Duplicates) covers the views: none reads as selected */
	covered?: boolean;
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

const LABELS = {
	all: t("timeline_view_activity"),
	active: t("timeline_view_openWindows"),
	pinned: t("timeline_pinned"),
	nightly: t("timeline_view_nightly"),
	starred: t("timeline_starred"),
};
const NIGHTLY_SR_SUFFIX = t("timeline_view_nightlySrSuffix");

const items = computed<ViewItem[]>(() => [
	{
		id: "all",
		label: LABELS.all,
		icon: Activity,
		count: sessions.length,
		alwaysCount: true,
	},
	{
		id: "active",
		label: LABELS.active,
		icon: AppWindow,
		count: openTabCount,
		alwaysCount: true,
	},
	{
		id: "pinned",
		label: LABELS.pinned,
		icon: Pin,
		count: sessionCounts.value.pinned,
	},
	{
		id: "nightly",
		label: LABELS.nightly,
		icon: Moon,
		count: sessionCounts.value.nightly,
	},
	{
		id: "starred",
		label: LABELS.starred,
		icon: Star,
		count: sessionCounts.value.starred,
	},
]);

function isActive(id: SessionFilter): boolean {
	if (covered) return false;
	return id === "all" ? filter === "all" && tag === null : filter === id;
}
</script>

<template>
  <template v-for="item in items" :key="item.id">
    <div v-if="item.id === 'nightly'" class="nav-row has-sleep-chip">
      <button
        type="button"
        class="nav-item"
        :class="{ active: isActive(item.id) }"
        @click="emit('select', item.id)"
      >
        <component :is="item.icon" :size="15" :stroke-width="1.75" class="nav-icon" />
        <span class="nav-text">{{ item.label }}<span class="sr-only">{{ NIGHTLY_SR_SUFFIX }}</span></span>
        <span class="nav-sleep-slot" />
        <span v-if="item.alwaysCount || item.count > 0" class="nav-badge">{{ item.count }}</span>
      </button>
      <SleepSchedulePopover class="nav-sleep-chip" />
    </div>
    <button
      v-else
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
</template>

<style scoped>
.nav-row {
  position: relative;
  anchor-scope: --nav-sleep-slot;
}

/* The time is a trailing accessory: it sits at the row's end, just before
   the count, which stays lined up with the other rows' */
.has-sleep-chip .nav-text {
  flex: 0 1 auto;
}

.has-sleep-chip .nav-badge {
  margin-left: -4px;
}

/* Room in the row for the time; the chip is laid over it */
.nav-sleep-slot {
  flex: none;
  align-self: stretch;
  width: 36px;
  margin-left: auto;
  anchor-name: --nav-sleep-slot;
}

.nav-sleep-chip {
  position: absolute;
  position-anchor: --nav-sleep-slot;
  top: anchor(top);
  bottom: anchor(bottom);
  left: anchor(left);
  width: anchor-size(width);
}

/* At rest the time is quiet text; its frame shows with the row's hover or
   keyboard focus, so it reads as editable without crowding the rail */
.nav-sleep-chip :deep(.sleep-chip) {
  min-width: 0;
  width: 100%;
  padding: 1px 3px;
  border-color: transparent;
  color: var(--text-muted);
}

.nav-row:hover .nav-sleep-chip :deep(.sleep-chip),
.nav-row:has(.nav-item:focus-visible) .nav-sleep-chip :deep(.sleep-chip),
.nav-sleep-chip :deep(.sleep-chip:focus-visible) {
  border-color: var(--border-color);
  color: var(--text-secondary);
}

.nav-sleep-chip :deep(.sleep-chip:hover) {
  color: var(--text-primary);
}

/* Keeps its frame while open: its fill alone would vanish into the active
   Nightly row, which shares it */
.nav-sleep-chip :deep(.sleep-chip.is-open) {
  border-color: var(--border-hover);
  color: var(--accent-text);
}

/* The chip is the item's neighbour, not its child: keep the row lit while
   the pointer is on it */
.nav-row:hover > .nav-item:not(.active) {
  background: var(--bg-surface-hover);
  color: var(--text-primary);
}
</style>
