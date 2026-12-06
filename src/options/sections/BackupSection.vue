<script setup lang="ts">
import { ClipboardCopy } from "@lucide/vue";
import SwitchRow from "../../ui/SwitchRow.vue";
import DriveBackupCard from "../components/DriveBackupCard.vue";
import LegacySnapshotTools from "../components/LegacySnapshotTools.vue";
import LocalBackupCards from "../components/LocalBackupCards.vue";
import { useSettingsContext } from "../settingsContext";

const { draft, update } = useSettingsContext();
</script>

<template>
  <section class="card-section">
    <p class="section-desc">
      Export all your session history into standard JSON or import backups from Tabist or Tablerone.
    </p>

    <LocalBackupCards />
    <DriveBackupCard />

    <!-- Not a .backup-card: it holds a preference, not a backup -->
    <div class="copy-card">
      <h3><ClipboardCopy :size="15" :stroke-width="1.75" /> Copy &amp; Export</h3>
      <p>
        Applies to "Copy as" on sessions and selected tabs. Saved sessions, backups and Karakeep always keep the original URLs.
      </p>
      <SwitchRow
        :model-value="draft.cleanUrlsOnCopy"
        class="clean-urls-on-copy"
        title="Clean URLs when copying"
        hint="Removes tracking parameters (utm_*, fbclid, gclid, …) and unwraps redirect links"
        @update:model-value="update('cleanUrlsOnCopy', $event)"
      />
    </div>

    <LegacySnapshotTools />
  </section>
</template>

<style scoped>
/* The look of options.css' .backup-card */
.copy-card {
  margin-top: 16px;
  background: var(--bg-surface);
  border: 1px solid var(--border-color);
  border-radius: 6px;
  padding: 16px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.copy-card h3 {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 14px;
  margin: 0;
  color: var(--text-primary);
}

.copy-card p {
  font-size: 12px;
  color: var(--text-muted);
  line-height: 1.5;
  margin: 0;
}
</style>
