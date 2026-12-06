<script setup lang="ts">
import DriveBackupCard from "../components/DriveBackupCard.vue";
import LegacySnapshotTools from "../components/LegacySnapshotTools.vue";
import LocalBackupCards from "../components/LocalBackupCards.vue";
</script>

<template>
  <section class="card-section">
    <p class="section-desc">
      Export all your session history into standard JSON or import backups from Tabist or Tablerone.
    </p>

    <LocalBackupCards />
    <DriveBackupCard />
    <LegacySnapshotTools />
  </section>
</template>
