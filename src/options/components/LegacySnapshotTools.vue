<script setup lang="ts">
import { History } from "@lucide/vue";
import { shallowRef } from "vue";
import { t, tn } from "../../i18n";
import { exportLegacySnapshot } from "../../storage/db";
import StatusText from "./StatusText.vue";

const legacySnapshotStatus = shallowRef<{
	ok: boolean;
	message: string;
} | null>(null);

/**
 * Developer action: copies today's sessions into the old single-key format
 * so a v0.2.x build loaded afterwards shows them (docs/plans/2026-11-19-
 * per-session-storage.md §7.3).
 */
async function handleLegacySnapshot() {
	if (!confirm(t("options_legacy_confirm"))) {
		return;
	}
	try {
		const count = await exportLegacySnapshot();
		legacySnapshotStatus.value = {
			ok: true,
			message: tn("options_legacy_done", count),
		};
	} catch (err) {
		legacySnapshotStatus.value = {
			ok: false,
			message: err instanceof Error ? err.message : String(err),
		};
	}
}
</script>

<template>
  <details class="dev-tools">
    <summary>{{ t("options_legacy_summary") }}</summary>
    <div class="dev-tools-row">
      <p>
        {{ t("options_legacy_desc") }}
      </p>
      <button type="button" class="btn-action btn-legacy-snapshot" @click="handleLegacySnapshot">
        <History :size="14" :stroke-width="1.75" /> {{ t("options_legacy_button") }}
      </button>
    </div>
    <StatusText
      v-if="legacySnapshotStatus"
      class="legacy-snapshot-status"
      :ok="legacySnapshotStatus.ok"
    >
      {{ legacySnapshotStatus.message }}
    </StatusText>
  </details>
</template>

<style scoped>
.dev-tools {
  margin-top: 16px;
  font-size: var(--text-sm);
  color: var(--text-muted);
}

.dev-tools summary {
  cursor: pointer;
  width: fit-content;
  color: var(--text-secondary);
}

.dev-tools-row p {
  flex: 1;
  margin: 0;
  line-height: 1.5;
}
</style>
