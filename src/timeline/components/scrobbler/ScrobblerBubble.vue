<script setup lang="ts">
/**
 * The scrobbler's floating label (Google Photos style): the day the rail
 * position points at, next to the rail. Moves by `transform` only and fades
 * in and out with `visible`.
 */
import { Calendar, Pin } from "@lucide/vue";

const { visible, title, subtitle, pinned, y } = defineProps<{
	visible: boolean;
	/** "Today", "Pinned", "Tue, Nov 10" */
	title: string;
	/** "3 sessions · 41 tabs" */
	subtitle: string;
	pinned: boolean;
	/** Vertical position on the rail (px) */
	y: number;
}>();
</script>

<template>
  <div
    class="scrobbler-bubble-anchor"
    :style="{ transform: `translateY(${y}px)` }"
  >
    <transition name="bubble-fade">
      <div v-if="visible" class="scrobbler-bubble">
        <div class="bubble-content">
          <div class="bubble-title">
            <Pin v-if="pinned" :size="12" class="bubble-icon" />
            <Calendar v-else :size="12" class="bubble-icon" />
            <span class="bubble-text">{{ title }}</span>
          </div>
          <div class="bubble-subtitle">{{ subtitle }}</div>
        </div>
        <div class="bubble-arrow" />
      </div>
    </transition>
  </div>
</template>

<style scoped>
/* Positioned against the rail (the scrobbler's padding box), left of the
   widest day labels ("Sep 23") */
.scrobbler-bubble-anchor {
  position: absolute;
  top: 16px;
  right: 60px;
  width: 0;
  height: 0;
  pointer-events: none;
  z-index: 100;
}

/* Floating Date / Section Tooltip (Google Photos Bubble) */
.scrobbler-bubble {
  position: absolute;
  right: 0;
  top: 0;
  transform: translateY(-50%);
  background: var(--bg-surface-elevated);
  border: 1px solid var(--border-color);
  color: var(--text-primary);
  border-radius: 6px;
  padding: 6px 10px;
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.25);
  white-space: nowrap;
  pointer-events: none;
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
  font-variant-numeric: tabular-nums;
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
