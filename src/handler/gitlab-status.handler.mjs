import { syncConfig } from "../config/sync.config.mjs";
import { SyncControlStore } from "../lib/sync-control.store.mjs";
import { printControlSummary } from "./gitlab-shared.helper.mjs";

export function handleGitLabStatus(options) {
  const store = new SyncControlStore(syncConfig.syncControlDbPath);
  try {
    const summary = store.getProgressSummary();
    printControlSummary(summary, store.dbPath);

    if (options.showLayout && summary.monthlyBreakdown.length > 0) {
      console.log("Monthly progress:");
      for (const month of summary.monthlyBreakdown) {
        console.log(
          `  ${month.yearMonth}: ${month.synced}/${month.total} synced (${month.remaining} remaining)`,
        );
      }
    }

    if (options.exportControlRequested) {
      const exported = store.exportControlSummary(options.exportControlPath);
      console.log(`Exported control summary: ${exported.outputPath}`);
    }
  } finally {
    store.close();
  }
}
