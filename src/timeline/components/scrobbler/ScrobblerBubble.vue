<script setup lang="ts">
/**
 * The scrobbler's floating label (Google Photos style): which group the rail
 * position points at, next to the rail. Fades in and out with `visible`.
 */
import { Calendar, Pin } from "@lucide/vue";
import { computed } from "vue";

const { visible, title, subtitle, pinned, topPercent } = defineProps<{
	visible: boolean;
	/** Group label; the pinned group's emoji is dropped (the icon shows it) */
	title: string;
	subtitle: string;
	pinned: boolean;
	/** Vertical position on the rail, in % */
	topPercent: number;
}>();

const text = computed(() => title.replace("📌 ", ""));
</script>

<template>
  <transition name="bubble-fade">
    <div
      v-if="visible"
      class="scrobbler-bubble"
      :style="{ top: `${topPercent}%` }"
    >
      <div class="bubble-content">
        <div class="bubble-title">
          <Pin v-if="pinned" :size="12" class="bubble-icon" />
          <Calendar v-else :size="12" class="bubble-icon" />
          <span class="bubble-text">{{ text }}</span>
        </div>
        <div class="bubble-subtitle">{{ subtitle }}</div>
      </div>
      <div class="bubble-arrow" />
    </div>
  </transition>
</template>

<style scoped>
/* Floating Date / Section Tooltip (Google Photos Bubble) */
.scrobbler-bubble {
  position: absolute;
  right: 52px;
  transform: translateY(-50%);
  background: var(--bg-surface-elevated);
  border: 1px solid var(--border-color);
  color: var(--text-primary);
  border-radius: 6px;
  padding: 6px 10px;
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.25);
  white-space: nowrap;
  pointer-events: none;
  z-index: 100;
}

.bubble-content {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.bubble-title {
  display: flex;
  align-items: center;
  gap: 5px;
  font-size: 12px;
  font-weight: 600;
  color: var(--text-primary);
}

.bubble-icon {
  color: var(--accent);
}

.bubble-subtitle {
  font-size: 10px;
  color: var(--text-muted);
}

.bubble-arrow {
  position: absolute;
  top: 50%;
  right: -5px;
  transform: translateY(-50%);
  width: 0;
  height: 0;
  border-top: 5px solid transparent;
  border-bottom: 5px solid transparent;
  border-left: 5px solid var(--border-color);
}

.bubble-fade-enter-active,
.bubble-fade-leave-active {
  transition: opacity 0.15s ease, transform 0.15s ease;
}

.bubble-fade-enter-from,
.bubble-fade-leave-to {
  opacity: 0;
  transform: translate(6px, -50%);
}
</style>
