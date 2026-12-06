<script setup lang="ts">
/**
 * The saved sessions, grouped by time: one `.timeline-group` per group
 * (its id is what the scrobbler scrolls to) holding a `.card-slot` per
 * session. Every session is rendered once and filters only hide slots and
 * groups, so going back to All reveals the existing DOM instead of
 * rebuilding thousands of rows.
 *
 * Cards mount progressively (`FEED_MOUNT`): only what `limit` covers is
 * rendered, and `.mount-spacer` stands in for the rest. Card commands go
 * straight to `SESSION_COMMANDS`; selection is the owner's.
 */
import { computed, inject } from "vue";
import type { Session } from "../../../types/session";
import type { TimelineGroup } from "../../../utils/sessions";
import SessionCard from "../../components/SessionCard.vue";
import { mountedGroups, unmountedHeight } from "../../composables/useFeedMount";
import { FEED_MOUNT } from "../../context/feedMount";
import { SESSION_COMMANDS } from "../../context/sessionCommands";

const {
	groups,
	shownGroups,
	visibleIds,
	searchQuery,
	selectedTabIds,
	openedTabs,
	selectionActive,
} = defineProps<{
	/** Every session, grouped in feed order */
	groups: readonly TimelineGroup[];
	/** The groups the filters leave, by id (with their filtered counts) */
	shownGroups: ReadonlyMap<string, TimelineGroup>;
	/** Ids of the sessions left visible; null when nothing is hidden */
	visibleIds: ReadonlySet<string> | null;
	searchQuery: string;
	/** Selected tab ids, a reactive Set the cards read per row */
	selectedTabIds: Set<string>;
	/** Opened rows, a reactive Map the cards read per row */
	openedTabs: ReadonlyMap<string, number>;
	/** Any tab is selected (rows then show their checkboxes) */
	selectionActive: boolean;
}>();

const emit = defineEmits<{
	"toggle-select-tab": [sessionId: string, tabId: string];
	"select-tab-range": [sessionId: string, tabId: string, index: number];
	"toggle-select-session": [sessionId: string];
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

const feed = required(inject(FEED_MOUNT, null), "FEED_MOUNT");
const commands = required(inject(SESSION_COMMANDS, null), "SESSION_COMMANDS");

const renderGroups = computed(() => mountedGroups(groups, feed.limit.value));
const spacerHeight = computed(() => unmountedHeight(groups, feed.limit.value));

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
        <span class="group-count">{{ (shownGroups.get(group.id) ?? group).tabCount }} tabs</span>
      </div>

      <!-- The slot, not the card, is hidden: a class on the component
           would re-render every card each time a filter changes -->
      <div
        v-for="{ session, rowLimit } in cards"
        :key="session.id"
        class="card-slot"
        :class="{ 'is-filtered-out': isHidden(session) }"
      >
        <SessionCard
          :session="session"
          :row-limit="rowLimit"
          :selected-tab-ids="selectedTabIds"
          :search-query="queryFor(session.id)"
          :opened-tabs="openedTabs"
          @restore="commands.restore"
          @delete="commands.delete"
          @update-title="commands.updateTitle"
          @toggle-pin="commands.togglePin"
          @toggle-star-session="commands.toggleStarSession"
          @update-color="commands.updateColor"
          @sync-karakeep="commands.syncKarakeep"
          @add-tag="commands.addTag"
          @remove-tag="commands.removeTag"
          @remove-tab="commands.removeTab"
          @open-tab="commands.openTab"
          @update-tab-note="commands.updateTabNote"
          @toggle-star-tab="commands.toggleStarTab"
          @move-tab="commands.moveTab"
          @toggle-select-tab="(sessionId, tabId) => emit('toggle-select-tab', sessionId, tabId)"
          @select-tab-range="(sessionId, tabId, index) => emit('select-tab-range', sessionId, tabId, index)"
          @toggle-select-session="(sessionId) => emit('toggle-select-session', sessionId)"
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
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--text-secondary);
}

.group-count {
  font-weight: 500;
  letter-spacing: 0;
  text-transform: none;
  color: var(--text-muted);
}
</style>
