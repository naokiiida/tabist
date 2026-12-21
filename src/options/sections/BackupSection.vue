<script setup lang="ts">
import { ClipboardCopy } from "@lucide/vue";
import { t } from "../../i18n";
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
      {{ t("options_backup_desc") }}
    </p>

    <LocalBackupCards />
    <DriveBackupCard />

    <!-- Not a .backup-card: it holds a preference, not a backup -->
    <div class="copy-card">
      <h3><ClipboardCopy :size="15" :stroke-width="1.75" /> {{ t("options_copy_title") }}</h3>
      <p>
        {{ t("options_copy_desc") }}
      </p>
      <SwitchRow
        :model-value="draft.cleanUrlsOnCopy"
        class="clean-urls-on-copy"
        :title="t('options_copy_cleanUrls')"
        :hint="t('options_copy_cleanUrlsHint')"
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
  border-radius: var(--radius-md);
  padding: 16px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.copy-card h3 {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: var(--text-lg);
  margin: 0;
  color: var(--text-primary);
}

.copy-card p {
  font-size: var(--text-sm);
  color: var(--text-muted);
  line-height: 1.5;
  margin: 0;
}
</style>
