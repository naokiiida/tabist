<script setup lang="ts">
/**
 * The saved sessions, grouped by time: one `.timeline-group` per group
 * holding a `.card-slot` per session, whose `data-day` (local day, or
 * `pinned`) is what the scrobbler measures its day anchors on. Every
 * session is rendered once and filters only hide slots and groups, so
 * going back to All reveals the existing DOM instead of rebuilding
 * thousands of rows.
 *
 * Cards mount progressively (`FEED_MOUNT`): only what `limit` covers is
 * rendered, and `.mount-spacer` stands in for the rest. The cards reach
 * `SESSION_COMMANDS` and `TAB_SELECTION` themselves: nothing is relayed.
 * The Last Night header carries the nightly sleep time chip. A tag dragged
 * from the rail onto a card tags its session (`useTagDrop`, delegated here).
 */
import { computed, inject } from "vue";
import { useThemeState } from "../../../composables/useTheme";
import { tnFormat } from "../../../i18n";
import type { Session } from "../../../types/session";
import type { TimelineGroup } from "../../../utils/sessions";
import { anchorKey } from "../../../utils/timelineIndex";
import SessionCard from "../../components/SessionCard.vue";
import SleepSchedulePopover from "../../components/SleepSchedulePopover.vue";
import { mountedGroups, unmountedHeight } from "../../composables/useFeedMount";
import { useTagDrop } from "../../composables/useTagDrop";
import { FEED_MOUNT } from "../../context/feedMount";
import { SESSION_COMMANDS } from "../../context/sessionCommands";
import { TAB_SELECTION } from "../../context/tabSelection";
import { feedLayout } from "../../layout";

const { groups, shownGroups, visibleIds, searchQuery, openedTabs } =
	defineProps<{
		/** Every session, grouped in feed order */
		groups: readonly TimelineGroup[];
		/** The groups the filters leave, by id (with their filtered counts) */
		shownGroups: ReadonlyMap<string, TimelineGroup>;
		/** Ids of the sessions left visible; null when nothing is hidden */
		visibleIds: ReadonlySet<string> | null;
		searchQuery: string;
		/** Opened rows, a reactive Map the cards read per row */
		openedTabs: ReadonlyMap<string, number>;
	}>();

defineSlots<{
	/** Shown above the groups, e.g. the empty state */
	default?(): unknown;
}>();

function required<T>(value: T | null, name: string): T {
	if (!value)
		throw new Error(`SessionFeed needs ${name} from the timeline root`);
	return value;
}

/** A group's "12 tabs", looked up once for every header */
const tabCount = tnFormat("common_tabs");

const feed = required(inject(FEED_MOUNT, null), "FEED_MOUNT");
const selection = required(inject(TAB_SELECTION, null), "TAB_SELECTION");
const commands = required(inject(SESSION_COMMANDS, null), "SESSION_COMMANDS");

const tagDrop = useTagDrop({
	findSession(id) {
		for (const group of groups) {
			const found = group.sessions.find((s) => s.id === id);
			if (found) return found;
		}
		return undefined;
	},
	addTag: (sessionId, tag) => void commands.addTag(sessionId, tag),
});

// Any tab selected: rows then show their checkboxes. A computed, so the feed
// re-renders when selection starts or ends, not on every select
const selectionActive = computed(() => selection.count.value > 0);

const renderGroups = computed(() => mountedGroups(groups, feed.limit.value));
// Only what the view shows: a filtered view must not scroll into the
// unmounted rest of the whole feed. Follows the density chosen in Options
const { appearance } = useThemeState();
const spacerHeight = computed(() =>
	unmountedHeight(
		groups,
		feed.limit.value,
		visibleIds ? (s) => visibleIds.has(s.id) : undefined,
		feedLayout(appearance.value.density),
	),
);

// A hidden card keeps the query it was last shown with: handing it the new
// one would rebuild its rows while nobody can see them
const lastShownQuery = new Map<string, string>();

function queryFor(sessionId: string): string {
	if (visibleIds && !visibleIds.has(sessionId)) {
		return lastShownQuery.get(sessionId) ?? "";
	}
	lastShownQuery.set(sessionId, searchQuery);
	return searchQuery;
}

const isHidden = (session: Session) =>
	visibleIds !== null && !visibleIds.has(session.id);

function registerSpacer(el: unknown) {
	feed.registerSpacer(el as HTMLElement | null);
}
</script>

<template>
  <section
    class="sessions-stream"
    :class="{ 'selection-active': selectionActive }"
    @dragover="tagDrop.onDragOver"
    @dragleave="tagDrop.onDragLeave"
    @drop="tagDrop.onDrop"
  >
    <slot />

    <div
      v-for="{ group, cards } in renderGroups"
      :id="group.id"
      :key="group.id"
      class="timeline-group"
      :class="{ 'is-filtered-out': !shownGroups.has(group.id) }"
    >
      <div class="group-milestone-header">
        <span class="group-title">{{ group.label.replace('📌 ', '') }}</span>
        <span class="group-count">{{ tabCount((shownGroups.get(group.id) ?? group).tabCount) }}</span>
        <!-- Last Night's snapshot came from the nightly sleep: its time, editable -->
        <SleepSchedulePopover
          v-if="group.kind === 'last-night'"
          class="group-sleep-chip"
        />
      </div>

      <!-- The slot, not the card, is hidden: a class on the component
           would re-render every card each time a filter changes -->
      <div
        v-for="{ session, rowLimit } in cards"
        :key="session.id"
        class="card-slot"
        :class="{ 'is-filtered-out': isHidden(session) }"
        :data-day="anchorKey(group, session)"
      >
        <SessionCard
          :session="session"
          :row-limit="rowLimit"
          :search-query="queryFor(session.id)"
          :opened-tabs="openedTabs"
        />
      </div>
    </div>

    <div
      v-if="spacerHeight > 0"
      :ref="registerSpacer"
      class="mount-spacer"
      :style="{ height: `${spacerHeight}px` }"
      aria-hidden="true"
    />
  </section>
</template>

<style scoped>
/* 13px + 3px session color border puts session chevrons on the 16px axis */
.sessions-stream {
  display: flex;
  flex-direction: column;
  padding-left: 13px;
}

/* Groups and sessions the filters leave out stay mounted, hidden */
.is-filtered-out {
  display: none;
}

/* Spacing and hairlines go between the groups and sessions left visible */
.timeline-group:not(.is-filtered-out) ~ .timeline-group:not(.is-filtered-out) {
  margin-top: 20px;
}

.card-slot:not(.is-filtered-out) ~ .card-slot:not(.is-filtered-out) > .session-section {
  box-shadow: inset 0 1px 0 var(--border-subtle);
}

.group-milestone-header {
  display: flex;
  align-items: baseline;
  gap: 8px;
  padding: 10px 24px 6px 3px;
  font-size: calc(var(--text-xs) * var(--caps-scale));
  font-weight: 700;
  letter-spacing: var(--caps-tracking);
  text-transform: uppercase;
  color: var(--caps-strong-color);
}

.group-sleep-chip {
  /* Taller than the header's text: keep the header's height */
  margin-block: -2px;
}

.group-count {
  font-weight: 500;
  letter-spacing: 0;
  text-transform: none;
  color: var(--text-muted);
}
</style>
