import fs from "node:fs";
import { syncConfig } from "../config/sync.config.mjs";
import { SyncControlStore } from "../lib/sync-control.store.mjs";
import {
  createGitLabStateManager,
  createGitLabSyncer,
} from "./gitlab-shared.helper.mjs";

export async function handleGitLabBatchDryRun(options) {
  const stateManager = createGitLabStateManager();
  const syncer = createGitLabSyncer(stateManager);

  let batchEntries = [];
  let sourceLabel = "sqlite";

  if (fs.existsSync(syncConfig.syncControlDbPath) && !options.refresh) {
    const store = new SyncControlStore(syncConfig.syncControlDbPath);
    try {
      if (store.countEntries() > 0) {
        batchEntries = store.getNextBatch({
          batchSize: options.batchSize,
          since: options.since,
          until: options.until,
          respectSchedule: options.respectSchedule,
        });
      }
    } finally {
      store.close();
    }
  }

  if (batchEntries.length === 0) {
    sourceLabel = "events-cache/api";
    const loaded = await syncer.loadEvents({ refresh: options.refresh });
    const expanded = syncer.expandEventsToSyncEntries(loaded.events, {
      countPushCommits: options.countPushCommits,
    });
    const scoped = expanded.filter((entry) => {
      if (options.since && entry.eventDate < options.since) {
        return false;
      }
      if (options.until && entry.eventDate > options.until) {
        return false;
      }
      return true;
    });
    batchEntries = scoped.slice(0, options.batchSize);
  }

  console.log("=== GitLab Sync Batch Dry Run ===");
  console.log(`Source: ${sourceLabel}`);
  console.log(`Batch size requested: ${options.batchSize}`);
  console.log(`Entries selected: ${batchEntries.length}`);

  for (const entry of batchEntries) {
    const entryKey = entry.entry_key ?? entry.entryKey;
    const eventTimestamp = entry.event_timestamp ?? entry.eventTimestamp;
    const targetPath = entry.target_path ?? entry.targetPath;
    console.log(`  ${entryKey} | ${eventTimestamp} -> ${targetPath}`);
  }
}
