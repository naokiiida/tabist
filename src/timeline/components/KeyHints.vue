<script setup lang="ts">
/**
 * The vim keys of the timeline and their cheat sheet. App renders it once
 * with no props.
 *
 * While the "Vim keys" switch (`tabist:keymap`, Options › Keyboard) is on,
 * it installs `VIM_BINDINGS` as a key layer running the registry's `nav.*`
 * commands; turned off (on any page), the layer goes away at once, so no
 * single-key shortcut is left (WCAG 2.1.4). Nothing is installed until the
 * stored switch has been read.
 *
 * `?` (`nav.help`) opens the cheat sheet; renders nothing otherwise.
 */
import { Keyboard, X } from "@lucide/vue";
import {
	computed,
	type EffectScope,
	effectScope,
	inject,
	nextTick,
	onBeforeUnmount,
	onMounted,
	onScopeDispose,
	shallowRef,
	useId,
	useTemplateRef,
	watch,
} from "vue";
import { inOverlay, KEY_HINTS_EVENT } from "../../commands/nav";
import { keyHelpTable, VIM_BINDINGS } from "../../commands/navHelp";
import { useKeymap } from "../../composables/useKeymap";
import { useKeymapPrefs } from "../../composables/useKeymapPrefs";
import ModalDialog from "../../ui/ModalDialog.vue";
import { COMMAND_REGISTRY } from "../context/commands";

const registry = inject(COMMAND_REGISTRY, null);
const prefs = useKeymapPrefs();
const vimOn = computed(() => prefs.loaded.value && prefs.vim.value);

// The vim layer lives in its own scope, stopped when the switch goes off
let vimScope: EffectScope | undefined;

function stopVim() {
	vimScope?.stop();
	vimScope = undefined;
}

watch(
	vimOn,
	(on) => {
		stopVim();
		if (!on || !registry) return;
		vimScope = effectScope(true);
		// Keys typed in a menu or dialog never reach the sequence matcher: a
		// `d` there must not pair with a `d` on the row once it closes
		vimScope.run(() =>
			useKeymap(registry, VIM_BINDINGS, { enabled: () => !inOverlay() }),
		);
	},
	{ immediate: true },
);
onScopeDispose(stopVim);

// The cheat sheet: static, formatted once for this platform
const sections = keyHelpTable();
const titleId = `${useId()}-title`;
const isOpen = shallowRef(false);
const closeButton = useTemplateRef<HTMLButtonElement>("closeButton");

async function open() {
	if (isOpen.value) return;
	isOpen.value = true;
	await nextTick();
	closeButton.value?.focus();
}

function close() {
	isOpen.value = false;
}

function openSettings() {
	if (typeof chrome !== "undefined" && chrome.runtime?.openOptionsPage) {
		void chrome.runtime.openOptionsPage();
	}
}

onMounted(() => window.addEventListener(KEY_HINTS_EVENT, open));
onBeforeUnmount(() => window.removeEventListener(KEY_HINTS_EVENT, open));
</script>

<template>
  <ModalDialog
    v-if="isOpen"
    :title-id="titleId"
    dialog-class="key-hints-dialog"
    @close="close"
  >
    <template #header>
      <header class="key-hints-header">
        <Keyboard :size="16" :stroke-width="1.75" class="key-hints-icon" />
        <h2 :id="titleId" class="key-hints-title">Keyboard shortcuts</h2>
        <button
          ref="closeButton"
          type="button"
          class="key-hints-close"
          aria-label="Close"
          @click="close"
        >
          <X :size="16" :stroke-width="1.75" />
        </button>
      </header>
    </template>

    <div class="key-hints-body">
      <section
        v-for="section in sections"
        :key="section.title"
        class="key-hints-group"
      >
        <h3 class="key-hints-group-title">{{ section.title }}</h3>
        <dl class="key-hints-list">
          <div v-for="row in section.rows" :key="row.label" class="key-hints-row">
            <dt class="key-hints-label">{{ row.label }}</dt>
            <dd class="key-hints-keys">
              <template v-for="(chords, i) in row.keys" :key="i">
                <span v-if="i > 0" class="key-hints-or">or</span>
                <span class="key-hints-binding"><kbd
                  v-for="(chord, j) in chords"
                  :key="j"
                >{{ chord }}</kbd></span>
              </template>
            </dd>
          </div>
        </dl>
      </section>
    </div>

    <template #footer>
      <footer class="key-hints-footer">
        <span>Single-key shortcuts can be turned off in Settings › Keyboard Navigation.</span>
        <button type="button" class="key-hints-settings" @click="openSettings">
          Open settings
        </button>
      </footer>
    </template>
  </ModalDialog>
</template>

<style scoped>
.key-hints-header {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 14px 20px;
  border-bottom: 1px solid var(--border-color);
}

.key-hints-icon {
  color: var(--accent);
}

.key-hints-title {
  flex: 1;
  margin: 0;
  font-size: 15px;
  font-weight: 600;
  color: var(--text-primary);
}

.key-hints-close {
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 6px;
  background: transparent;
  border: none;
  border-radius: 6px;
  color: var(--text-muted);
  cursor: pointer;
}

.key-hints-close:hover,
.key-hints-close:focus-visible {
  background: var(--bg-surface-hover);
  color: var(--text-primary);
}

.key-hints-body {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
  gap: 16px 28px;
  padding: 16px 20px;
  overflow-y: auto;
}

.key-hints-group-title {
  margin: 0 0 6px;
  font-size: 10px;
  font-weight: 600;
  letter-spacing: 0.05em;
  text-transform: uppercase;
  color: var(--text-muted);
}

.key-hints-list {
  margin: 0;
}

.key-hints-row {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
  padding: 3px 0;
}

.key-hints-label {
  font-size: 12px;
  color: var(--text-secondary);
}

.key-hints-keys {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  align-items: baseline;
  gap: 4px;
  margin: 0;
}

.key-hints-binding {
  display: inline-flex;
  gap: 2px;
}

.key-hints-or {
  font-size: 10px;
  color: var(--text-muted);
}

.key-hints-keys kbd {
  min-width: 18px;
  padding: 1px 5px;
  font-family: inherit;
  font-size: 11px;
  font-weight: 600;
  text-align: center;
  color: var(--text-primary);
  background: var(--bg-surface-elevated);
  border: 1px solid var(--border-color);
  border-radius: 4px;
}

.key-hints-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 20px;
  border-top: 1px solid var(--border-subtle);
  font-size: 11px;
  color: var(--text-muted);
}

.key-hints-settings {
  padding: 0;
  background: none;
  border: none;
  font: inherit;
  color: var(--accent-text);
  text-decoration: underline;
  cursor: pointer;
  white-space: nowrap;
}
</style>
