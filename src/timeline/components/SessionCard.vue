<script setup lang="ts">
import { computed, ref } from "vue";
import type { Session, TabItem } from "../../types/session";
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
  <div class="session-card" :class="{ 'is-nightly': session.isNightly, 'is-pinned': session.pinned }">
    <!-- Card Header -->
    <div class="card-header">
      <div class="header-left">
        <button
          type="button"
          class="collapse-btn"
          :title="isExpanded ? 'Collapse' : 'Expand'"
          @click="isExpanded = !isExpanded"
        >
          {{ isExpanded ? "▼" : "▶" }}
        </button>

        <div class="title-container">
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
            title="Double-click to edit title"
            @dblclick="isEditingTitle = true"
          >
            {{ session.title }}
          </h3>

          <div class="session-meta">
            <span class="meta-date">{{ formattedDate }}</span>
            <span class="meta-count">{{ session.tabs.length }} tabs</span>
            <span v-if="session.pinned" class="pinned-badge">📌 Pinned</span>
            <span v-if="session.isNightly" class="nightly-badge">🌙 Nightly</span>
          </div>
        </div>
      </div>

      <!-- Action buttons -->
      <div class="header-actions">
        <button
          type="button"
          class="btn-action btn-pin"
          :class="{ 'active': session.pinned }"
          :title="session.pinned ? 'Unpin session' : 'Pin session'"
          @click="emit('toggle-pin', session.id)"
        >
          📌
        </button>

        <button
          type="button"
          class="btn-action btn-karakeep"
          title="Sync session to Karakeep"
          @click="emit('sync-karakeep', session.id)"
        >
          <span class="btn-icon">📦</span> Sync
        </button>

        <button
          type="button"
          class="btn-action btn-restore"
          title="Restore session in new window"
          @click="emit('restore', session.id)"
        >
          <span class="btn-icon">↗</span> Restore
        </button>

        <ExportMenu :session="session" />

        <button
          type="button"
          class="btn-action btn-delete"
          title="Delete session"
          @click="emit('delete', session.id)"
        >
          ✕
        </button>
      </div>
    </div>

    <!-- Tags Row -->
    <div class="tags-row">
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
          ×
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
        @click="isAddingTag = true"
      >
        + Tag
      </button>
    </div>

    <!-- Tabs List -->
    <div v-if="isExpanded" class="tabs-list">
      <div
        v-for="tab in session.tabs"
        :key="tab.id"
        class="tab-item"
        @click="emit('open-tab', tab.url)"
      >
        <img
          :src="getFaviconUrl(tab.url)"
          class="tab-favicon"
          alt=""
          loading="lazy"
          @error="($event.target as HTMLElement).style.opacity = '0.3'"
        >
        <span class="tab-title" :title="tab.title || tab.url">{{ tab.title || tab.url }}</span>
        <span
          v-if="tab.groupTitle"
          class="group-badge"
          :class="`group-${tab.groupColor || 'blue'}`"
        >
          {{ tab.groupTitle }}
        </span>
        <span class="tab-url">{{ tab.url }}</span>
        <button
          type="button"
          class="tab-remove-btn"
          title="Remove tab from session"
          @click.stop="emit('remove-tab', session.id, tab.id)"
        >
          ×
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.session-card {
  background: var(--bg-surface, #1e2128);
  border: 1px solid var(--border-color, #2d313d);
  border-radius: 10px;
  margin-bottom: 16px;
  overflow: hidden;
  transition: border-color 0.15s ease, box-shadow 0.15s ease;
}

.session-card:hover {
  border-color: var(--border-hover, #424859);
  box-shadow: 0 4px 20px rgba(0, 0, 0, 0.2);
}

.session-card.is-nightly {
  border-left: 3px solid #8b5cf6;
}

.session-card.is-pinned {
  border-left: 3px solid #f59e0b;
}

.card-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 12px 16px;
  background: var(--bg-surface-header, #232730);
  border-bottom: 1px solid var(--border-color, #2d313d);
}

.header-left {
  display: flex;
  align-items: center;
  gap: 12px;
  flex: 1;
}

.collapse-btn {
  background: none;
  border: none;
  color: var(--text-muted, #7e869b);
  cursor: pointer;
  font-size: 11px;
  padding: 4px;
}

.title-container {
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.session-title {
  margin: 0;
  font-size: 15px;
  font-weight: 600;
  color: var(--text-primary, #f1f5f9);
  cursor: pointer;
}

.title-input {
  background: var(--bg-input, #13151b);
  border: 1px solid var(--accent-color, #0284c7);
  color: var(--text-primary, #f1f5f9);
  padding: 2px 6px;
  border-radius: 4px;
  font-size: 15px;
  font-weight: 600;
  outline: none;
}

.session-meta {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 12px;
  color: var(--text-muted, #8b92a5);
}

.nightly-badge {
  background: rgba(139, 92, 246, 0.2);
  color: #c4b5fd;
  border: 1px solid rgba(139, 92, 246, 0.4);
  padding: 1px 6px;
  border-radius: 4px;
  font-size: 11px;
  font-weight: 500;
}

.pinned-badge {
  background: rgba(245, 158, 11, 0.2);
  color: #fbbf24;
  border: 1px solid rgba(245, 158, 11, 0.4);
  padding: 1px 6px;
  border-radius: 4px;
  font-size: 11px;
  font-weight: 500;
}

.header-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}

.btn-action {
  background: var(--bg-surface-elevated, #2a2d36);
  border: 1px solid var(--border-color, #3d424f);
  color: var(--text-primary, #f0f2f5);
  padding: 6px 12px;
  border-radius: 6px;
  font-size: 13px;
  font-weight: 500;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  transition: all 0.15s ease;
}

.btn-pin {
  padding: 6px 8px;
  color: var(--text-muted, #8b92a5);
}

.btn-pin.active {
  background: rgba(245, 158, 11, 0.2);
  border-color: rgba(245, 158, 11, 0.4);
  color: #fbbf24;
}

.btn-pin:hover {
  background: rgba(245, 158, 11, 0.15);
  color: #fbbf24;
}

.btn-karakeep:hover {
  background: rgba(2, 132, 199, 0.2);
  border-color: #0284c7;
  color: #38bdf8;
}

.btn-restore:hover {
  background: #0284c7;
  border-color: #0284c7;
  color: #fff;
}

.btn-delete {
  padding: 6px 8px;
  color: var(--text-muted, #8b92a5);
}

.btn-delete:hover {
  background: rgba(239, 68, 68, 0.2);
  border-color: rgba(239, 68, 68, 0.4);
  color: #ef4444;
}

.tags-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  padding: 8px 16px;
  background: var(--bg-surface-sub, #1b1e25);
  border-bottom: 1px solid var(--border-color, #2d313d);
}

.tag-pill {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  background: rgba(2, 132, 199, 0.15);
  color: #38bdf8;
  border: 1px solid rgba(2, 132, 199, 0.3);
  padding: 2px 8px;
  border-radius: 12px;
  font-size: 11px;
  font-weight: 500;
}

.tag-remove {
  background: none;
  border: none;
  color: inherit;
  cursor: pointer;
  padding: 0;
  font-size: 12px;
  line-height: 1;
  opacity: 0.7;
}

.tag-remove:hover {
  opacity: 1;
}

.btn-add-tag {
  background: none;
  border: 1px dashed var(--border-color, #3d424f);
  color: var(--text-muted, #7e869b);
  border-radius: 12px;
  padding: 2px 8px;
  font-size: 11px;
  cursor: pointer;
}

.btn-add-tag:hover {
  border-color: var(--accent-color, #0284c7);
  color: var(--text-primary, #e2e8f0);
}

.tag-input {
  background: var(--bg-input, #13151b);
  border: 1px solid var(--accent-color, #0284c7);
  color: var(--text-primary, #f1f5f9);
  padding: 2px 8px;
  border-radius: 12px;
  font-size: 11px;
  outline: none;
}

.tabs-list {
  display: flex;
  flex-direction: column;
}

.tab-item {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 16px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.03);
  cursor: pointer;
  transition: background 0.12s ease;
}

.tab-item:last-child {
  border-bottom: none;
}

.tab-item:hover {
  background: var(--bg-surface-hover, #262a34);
}

.tab-favicon {
  width: 16px;
  height: 16px;
  flex-shrink: 0;
  border-radius: 2px;
}

.tab-title {
  font-size: 13px;
  color: var(--text-primary, #e2e8f0);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: 450px;
}

.tab-url {
  font-size: 11px;
  color: var(--text-muted, #64748b);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  flex: 1;
}

.group-badge {
  font-size: 10px;
  padding: 1px 6px;
  border-radius: 4px;
  font-weight: 600;
  white-space: nowrap;
  flex-shrink: 0;
}

.group-blue { background: rgba(59, 130, 246, 0.2); color: #60a5fa; border: 1px solid rgba(59, 130, 246, 0.4); }
.group-red { background: rgba(239, 68, 68, 0.2); color: #f87171; border: 1px solid rgba(239, 68, 68, 0.4); }
.group-yellow { background: rgba(245, 158, 11, 0.2); color: #fbbf24; border: 1px solid rgba(245, 158, 11, 0.4); }
.group-green { background: rgba(16, 185, 129, 0.2); color: #34d399; border: 1px solid rgba(16, 185, 129, 0.4); }
.group-purple { background: rgba(139, 92, 246, 0.2); color: #c4b5fd; border: 1px solid rgba(139, 92, 246, 0.4); }
.group-cyan { background: rgba(6, 182, 212, 0.2); color: #22d3ee; border: 1px solid rgba(6, 182, 212, 0.4); }
.group-orange { background: rgba(249, 115, 22, 0.2); color: #fb923c; border: 1px solid rgba(249, 115, 22, 0.4); }
.group-grey { background: rgba(148, 163, 184, 0.2); color: #cbd5e1; border: 1px solid rgba(148, 163, 184, 0.4); }

.tab-remove-btn {
  background: none;
  border: none;
  color: var(--text-muted, #64748b);
  font-size: 14px;
  cursor: pointer;
  padding: 2px 6px;
  opacity: 0;
  transition: opacity 0.15s ease;
}

.tab-item:hover .tab-remove-btn {
  opacity: 1;
}

.tab-remove-btn:hover {
  color: #ef4444;
}
</style>
