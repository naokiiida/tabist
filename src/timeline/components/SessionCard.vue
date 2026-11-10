<script setup lang="ts">
import {
	ChevronDown,
	ChevronRight,
	ExternalLink,
	FolderSync,
	Globe,
	Moon,
	Pin,
	Plus,
	Trash2,
	X,
} from "@lucide/vue";
import { computed, nextTick, ref } from "vue";
import type { Session } from "../../types/session";
import { getFaviconUrl } from "../../utils/favicon";
import ExportMenu from "./ExportMenu.vue";

const props = defineProps<{
	session: Session;
}>();

const emit = defineEmits<{
	(e: "restore", sessionId: string): void;
	(e: "delete", sessionId: string): void;
	(e: "update-title", sessionId: string, newTitle: string): void;
	(e: "toggle-pin", sessionId: string): void;
	(e: "sync-karakeep", sessionId: string): void;
	(e: "add-tag", sessionId: string, tag: string): void;
	(e: "remove-tag", sessionId: string, tag: string): void;
	(e: "remove-tab", sessionId: string, tabId: string): void;
	(e: "open-tab", url: string): void;
}>();

const isExpanded = ref(true);
const isEditingTitle = ref(false);
const titleInput = ref(props.session.title);
const titleInputField = ref<HTMLInputElement | null>(null);
const isAddingTag = ref(false);
const tagInput = ref("");

const formattedDate = computed(() => {
	const d = new Date(props.session.createdAt);
	return d.toLocaleDateString(undefined, {
		month: "short",
		day: "numeric",
		hour: "2-digit",
		minute: "2-digit",
	});
});

const formattedTime = computed(() => {
	const d = new Date(props.session.createdAt);
	return d.toLocaleTimeString(undefined, {
		hour: "2-digit",
		minute: "2-digit",
		second: "2-digit",
	});
});

async function startEditing() {
	isEditingTitle.value = true;
	titleInput.value = props.session.title;
	await nextTick();
	titleInputField.value?.focus();
}

function saveTitle() {
	isEditingTitle.value = false;
	const trimmed = titleInput.value.trim();
	if (trimmed && trimmed !== props.session.title) {
		emit("update-title", props.session.id, trimmed);
	}
}

function handleAddTag() {
	const val = tagInput.value.trim().replace(/^#/, "");
	if (val && !props.session.tags.includes(val)) {
		emit("add-tag", props.session.id, val);
	}
	tagInput.value = "";
	isAddingTag.value = false;
}
</script>

<template>
  <section
    class="session-card session-section"
    :class="{ 'is-nightly': session.isNightly, 'is-pinned': session.pinned }"
  >
    <!-- Sticky Section Header (Better History style) -->
    <header class="session-sticky-header">
      <div class="header-left">
        <button
          type="button"
          class="collapse-btn"
          :title="isExpanded ? 'Collapse' : 'Expand'"
          @click="isExpanded = !isExpanded"
        >
          <ChevronDown v-if="isExpanded" :size="15" />
          <ChevronRight v-else :size="15" />
        </button>

        <div class="title-meta-group">
          <input
            v-if="isEditingTitle"
            ref="titleInputField"
            v-model="titleInput"
            class="title-input"
            @blur="saveTitle"
            @keydown.enter="saveTitle"
            @keydown.esc="isEditingTitle = false"
          >
          <h3
            v-else
            class="session-title"
            title="Double-click to rename"
            @dblclick="startEditing"
          >
            {{ session.title }}
          </h3>

          <div class="session-meta">
            <span class="meta-date">{{ formattedDate }}</span>
            <span class="meta-separator">•</span>
            <span class="meta-count">{{ session.tabs.length }} tabs</span>
            <span v-if="session.pinned" class="pinned-badge">
              <Pin :size="11" /> Pinned
            </span>
            <span v-if="session.isNightly" class="nightly-badge">
              <Moon :size="11" /> Nightly
            </span>
          </div>
        </div>
      </div>

      <!-- Action buttons on the right -->
      <div class="header-actions">
        <button
          type="button"
          class="btn-action btn-pin"
          :class="{ active: session.pinned }"
          :title="session.pinned ? 'Unpin session' : 'Pin session'"
          @click="emit('toggle-pin', session.id)"
        >
          <Pin :size="13" />
        </button>

        <button
          type="button"
          class="btn-action btn-karakeep"
          title="Sync session to Karakeep"
          @click="emit('sync-karakeep', session.id)"
        >
          <FolderSync :size="13" />
          <span class="btn-label">Sync</span>
        </button>

        <button
          type="button"
          class="btn-action btn-restore"
          title="Restore session in new window"
          @click="emit('restore', session.id)"
        >
          <ExternalLink :size="13" />
          <span class="btn-label">Restore</span>
        </button>

        <ExportMenu :session="session" />

        <button
          type="button"
          class="btn-action btn-delete"
          title="Delete session"
          @click="emit('delete', session.id)"
        >
          <Trash2 :size="13" />
        </button>
      </div>
    </header>

    <!-- Tags Row (Clean inline chips) -->
    <div v-if="session.tags.length > 0 || isAddingTag" class="tags-row">
      <span
        v-for="tag in session.tags"
        :key="tag"
        class="tag-pill"
      >
        #{{ tag }}
        <button
          type="button"
          class="tag-remove"
          title="Remove tag"
          @click.stop="emit('remove-tag', session.id, tag)"
        >
          <X :size="10" />
        </button>
      </span>

      <div v-if="isAddingTag" class="add-tag-form">
        <input
          v-model="tagInput"
          placeholder="tag name..."
          class="tag-input"
          autofocus
          @blur="handleAddTag"
          @keydown.enter="handleAddTag"
          @keydown.esc="isAddingTag = false"
        >
      </div>
      <button
        v-else
        type="button"
        class="btn-add-tag"
        title="Add tag"
        @click="isAddingTag = true"
      >
        <Plus :size="11" />
        <span>Tag</span>
      </button>
    </div>
    <div v-else class="tags-row-empty">
      <button
        type="button"
        class="btn-add-tag subtle"
        title="Add tag"
        @click="isAddingTag = true"
      >
        <Plus :size="11" />
        <span>Add Tag</span>
      </button>
    </div>

    <!-- Borderless Tab List (Better History style) -->
    <div v-if="isExpanded" class="tabs-list">
      <div
        v-for="tab in session.tabs"
        :key="tab.id"
        class="tab-item"
        @click="emit('open-tab', tab.url)"
      >
        <div class="tab-leading">
          <img
            :src="getFaviconUrl(tab.url)"
            class="tab-favicon"
            alt=""
            loading="lazy"
            @error="($event.target as HTMLElement).style.display = 'none'"
          >
          <Globe :size="14" class="tab-favicon-fallback" />
        </div>

        <div class="tab-body">
          <div class="tab-main-line">
            <span class="tab-title" :title="tab.title || tab.url">{{ tab.title || tab.url }}</span>
            <span
              v-if="tab.groupTitle"
              class="group-badge"
              :class="`group-${tab.groupColor || 'blue'}`"
            >
              {{ tab.groupTitle }}
            </span>
          </div>
          <div class="tab-sub-line" :title="tab.url">
            {{ tab.url }}
          </div>
        </div>

        <div class="tab-trailing">
          <span class="tab-time">{{ formattedTime }}</span>
          <button
            type="button"
            class="btn-remove-tab"
            title="Remove tab from session"
            @click.stop="emit('remove-tab', session.id, tab.id)"
          >
            <X :size="12" />
          </button>
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
.session-section {
  display: flex;
  flex-direction: column;
  border-bottom: 1px solid var(--border-subtle);
  background: transparent;
  padding: 0;
  margin: 0;
}

/* Sticky Header with backdrop blur */
.session-sticky-header {
  position: sticky;
  top: var(--header-height);
  z-index: 10;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 10px 24px;
  background: var(--bg-surface-glass);
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
  border-bottom: 1px solid var(--border-subtle);
  border-top: 1px solid var(--border-subtle);
}

.header-left {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

.collapse-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  background: transparent;
  border: none;
  color: var(--text-muted);
  cursor: pointer;
  border-radius: 4px;
  transition: all 0.15s ease;
  flex-shrink: 0;
}

.collapse-btn:hover {
  background: var(--bg-surface-hover);
  color: var(--text-primary);
}

.title-meta-group {
  display: flex;
  align-items: baseline;
  gap: 12px;
  min-width: 0;
  flex-wrap: wrap;
}

.session-title {
  margin: 0;
  font-size: 14px;
  font-weight: 600;
  color: var(--text-primary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  cursor: pointer;
}

.session-title:hover {
  color: var(--accent);
}

.title-input {
  background: var(--bg-input);
  border: 1px solid var(--accent);
  color: var(--text-primary);
  font-size: 14px;
  font-weight: 600;
  padding: 2px 6px;
  border-radius: 4px;
  outline: none;
}

.session-meta {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  color: var(--text-muted);
}

.meta-separator {
  opacity: 0.5;
}

.pinned-badge,
.nightly-badge {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 1px 6px;
  border-radius: 3px;
  font-size: 10px;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.03em;
}

.pinned-badge {
  background: var(--bg-active-pill);
  color: var(--accent);
}

.nightly-badge {
  background: rgba(168, 85, 247, 0.12);
  color: #c084fc;
}

.header-actions {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
}

.btn-action {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  background: transparent;
  color: var(--text-secondary);
  border: 1px solid var(--border-color);
  padding: 4px 8px;
  border-radius: 4px;
  font-size: 11px;
  font-weight: 500;
  cursor: pointer;
  transition: all 0.15s ease;
}

.btn-action:hover {
  background: var(--bg-surface-hover);
  color: var(--text-primary);
  border-color: var(--border-hover);
}

.btn-pin.active {
  color: var(--accent);
  border-color: var(--accent);
  background: var(--bg-active-pill);
}

.btn-delete:hover {
  color: var(--danger);
  border-color: var(--danger);
  background: var(--danger-bg);
}

/* Tags Row */
.tags-row,
.tags-row-empty {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 4px 24px 6px 58px;
  flex-wrap: wrap;
}

.tag-pill {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 11px;
  color: var(--accent);
  background: var(--bg-active-pill);
  padding: 2px 7px;
  border-radius: 3px;
  font-weight: 500;
}

.tag-remove {
  background: transparent;
  border: none;
  color: var(--accent);
  cursor: pointer;
  padding: 0;
  display: flex;
  align-items: center;
  opacity: 0.7;
}

.tag-remove:hover {
  opacity: 1;
}

.btn-add-tag {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  background: transparent;
  border: none;
  color: var(--text-muted);
  font-size: 11px;
  cursor: pointer;
  padding: 2px 6px;
  border-radius: 3px;
  transition: all 0.15s ease;
}

.btn-add-tag:hover {
  color: var(--text-primary);
  background: var(--bg-surface-hover);
}

.btn-add-tag.subtle {
  opacity: 0.6;
}
.btn-add-tag.subtle:hover {
  opacity: 1;
}

.tag-input {
  background: var(--bg-input);
  border: 1px solid var(--accent);
  color: var(--text-primary);
  font-size: 11px;
  padding: 2px 6px;
  border-radius: 3px;
  outline: none;
}

/* Borderless Tab List */
.tabs-list {
  display: flex;
  flex-direction: column;
}

.tab-item {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 8px 24px 8px 58px;
  border-bottom: 1px solid var(--border-subtle);
  cursor: pointer;
  transition: background 0.12s ease;
}

.tab-item:last-child {
  border-bottom: none;
}

.tab-item:hover {
  background: var(--bg-surface-hover);
}

.tab-leading {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 16px;
  height: 16px;
  flex-shrink: 0;
}

.tab-favicon {
  width: 16px;
  height: 16px;
  border-radius: 2px;
}

.tab-favicon-fallback {
  color: var(--text-muted);
}

.tab-body {
  display: flex;
  flex-direction: column;
  min-width: 0;
  flex: 1;
  gap: 2px;
}

.tab-main-line {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.tab-title {
  font-size: 13px;
  font-weight: 500;
  color: var(--text-primary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.tab-item:hover .tab-title {
  color: var(--accent);
}

.tab-sub-line {
  font-size: 11px;
  color: var(--text-muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.tab-trailing {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-shrink: 0;
}

.tab-time {
  font-size: 11px;
  color: var(--text-muted);
  font-variant-numeric: tabular-nums;
}

.btn-remove-tab {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  background: transparent;
  border: none;
  color: var(--text-muted);
  border-radius: 3px;
  cursor: pointer;
  opacity: 0;
  transition: all 0.12s ease;
}

.tab-item:hover .btn-remove-tab {
  opacity: 1;
}

.btn-remove-tab:hover {
  background: var(--danger-bg);
  color: var(--danger);
}

/* Tab Group Badges */
.group-badge {
  font-size: 10px;
  padding: 1px 6px;
  border-radius: 3px;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.03em;
  flex-shrink: 0;
}

.group-grey { background: rgba(148, 163, 184, 0.15); color: #94a3b8; }
.group-blue { background: rgba(56, 189, 248, 0.15); color: #38bdf8; }
.group-red { background: rgba(248, 113, 113, 0.15); color: #f87171; }
.group-yellow { background: rgba(251, 191, 36, 0.15); color: #fbbf24; }
.group-green { background: rgba(52, 211, 153, 0.15); color: #34d399; }
.group-pink { background: rgba(244, 114, 182, 0.15); color: #f472b6; }
.group-purple { background: rgba(192, 132, 252, 0.15); color: #c084fc; }
.group-cyan { background: rgba(34, 211, 238, 0.15); color: #22d3ee; }
.group-orange { background: rgba(251, 146, 60, 0.15); color: #fb923c; }
</style>
