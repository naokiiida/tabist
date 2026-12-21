<script setup lang="ts">
/**
 * The rail's Tags section: a collapsible list of every tag with its session
 * count, filterable once there are more than four. Renders a fragment inside
 * the root's `nav.rail-nav` (nothing without tags); picking the selected tag
 * again clears it. A tag can be dragged onto a saved session to tag it
 * (`useTagDrop`).
 */
import { ChevronDown, ChevronRight, Search, Tag, X } from "@lucide/vue";
import { computed, ref } from "vue";
import { t } from "../../../i18n";
import { endTagDrag, startTagDrag } from "../../composables/useTagDrop";

const { tags, covered = false } = defineProps<{
	/** Every tag with the number of sessions that carry it */
	tags: ReadonlyMap<string, number>;
	/**
	 * Another view (Duplicates) covers the feed: no tag shows as selected,
	 * and picking the selected tag goes back to it instead of clearing it
	 */
	covered?: boolean;
}>();

const emit = defineEmits<{
	/** A tag was clicked (whether or not the selection changes) */
	pick: [tag: string | null];
}>();

/** The tag the feed is filtered by */
const selected = defineModel<string | null>("selected", { required: true });

const tagSearch = ref("");
const expanded = ref(true);

/** Most used first, then by name */
const allTags = computed(() => {
	const list = Array.from(tags.entries()).map(([tag, count]) => ({
		tag,
		count,
	}));
	list.sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));
	return list;
});

const filteredTags = computed(() => {
	const q = tagSearch.value.trim().toLowerCase();
	if (!q) return allTags.value;
	return allTags.value.filter((item) => item.tag.toLowerCase().includes(q));
});

function toggle(tag: string) {
	const next = selected.value === tag && !covered ? null : tag;
	selected.value = next;
	emit("pick", next);
}
</script>

<template>
  <template v-if="allTags.length > 0">
    <button
      type="button"
      class="rail-section-header"
      :aria-expanded="expanded"
      @click="expanded = !expanded"
    >
      <ChevronDown v-if="expanded" :size="12" :stroke-width="1.75" />
      <ChevronRight v-else :size="12" :stroke-width="1.75" />
      <span>{{ t("timeline_tags") }}</span>
    </button>

    <template v-if="expanded">
      <div v-if="allTags.length > 4" class="tag-search-container">
        <Search :size="12" :stroke-width="1.75" class="tag-search-icon" />
        <input
          v-model="tagSearch"
          type="text"
          :placeholder="t('timeline_filterTags')"
          class="tag-search-input"
          :aria-label="t('timeline_filterTags')"
        >
        <button
          v-if="tagSearch"
          type="button"
          class="tag-search-clear"
          :aria-label="t('timeline_clearTagFilter')"
          @click="tagSearch = ''"
        >
          <X :size="10" :stroke-width="1.75" />
        </button>
      </div>

      <div class="tags-list-nav">
        <button
          v-for="item in filteredTags"
          :key="item.tag"
          type="button"
          class="nav-item tag-item"
          :class="{ active: !covered && selected === item.tag }"
          draggable="true"
          :data-tag="item.tag"
          @dragstart="startTagDrag($event, item.tag)"
          @dragend="endTagDrag"
          @click="toggle(item.tag)"
        >
          <Tag :size="13" :stroke-width="1.75" class="nav-icon" />
          <span class="nav-text">{{ item.tag }}</span>
          <span class="nav-badge">{{ item.count }}</span>
        </button>
        <div v-if="filteredTags.length === 0" class="tags-empty">
          {{ t("timeline_noMatchingTags") }}
        </div>
      </div>
    </template>
  </template>
</template>

<style scoped>
.rail-section-header {
  display: flex;
  align-items: center;
  gap: 4px;
  margin-top: 18px;
  padding: 4px 10px 6px;
  background: transparent;
  border: none;
  font-size: var(--text-xs);
  font-weight: 600;
  color: var(--text-muted);
  cursor: pointer;
  text-align: left;
}

.rail-section-header:hover {
  color: var(--text-primary);
}

.tag-search-container {
  position: relative;
  margin: 0 4px 6px;
}

.tag-search-input {
  width: 100%;
  background: var(--bg-input);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-md);
  padding: 4px 20px 4px 24px;
  font-size: var(--text-xs);
  color: var(--text-primary);
  outline: none;
}

.tag-search-input:focus {
  border-color: var(--accent-text);
}

.tag-search-icon {
  position: absolute;
  left: 7px;
  top: 50%;
  transform: translateY(-50%);
  color: var(--text-muted);
}

.tag-search-clear {
  position: absolute;
  right: 5px;
  top: 50%;
  transform: translateY(-50%);
  background: transparent;
  border: none;
  color: var(--text-muted);
  cursor: pointer;
  padding: 2px;
}

.tags-list-nav {
  display: flex;
  flex-direction: column;
  gap: 1px;
}

.tag-item {
  padding-top: 5px;
  padding-bottom: 5px;
  font-size: var(--text-sm);
}

.tags-empty {
  font-size: var(--text-xs);
  color: var(--text-muted);
  padding: 6px 10px;
}
</style>
