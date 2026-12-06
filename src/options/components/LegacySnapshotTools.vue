<script setup lang="ts">
import { History } from "@lucide/vue";
import { shallowRef } from "vue";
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
	if (
		!confirm(
			"Overwrite the v0.2 storage backup with your current sessions? Only needed before loading an older Tabist build.",
		)
	) {
		return;
	}
	try {
		const count = await exportLegacySnapshot();
		legacySnapshotStatus.value = {
			ok: true,
			message: `Wrote ${count} sessions in the v0.2 format.`,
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
    <summary>Developer</summary>
    <div class="dev-tools-row">
      <p>
        Write current sessions to the v0.2 storage format, so an older Tabist build loaded later shows them.
      </p>
      <button type="button" class="btn-action btn-legacy-snapshot" @click="handleLegacySnapshot">
        <History :size="14" :stroke-width="1.75" /> Write v0.2 Backup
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
  font-size: 12px;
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
