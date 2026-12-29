import { syncConfig } from "../config/sync.config.mjs";
import {
  buildSchedulePlan,
  exportSchedulePlan,
} from "../lib/schedule.planner.mjs";
import { SyncControlStore } from "../lib/sync-control.store.mjs";
import {
  createGitLabStateManager,
  createGitLabSyncer,
  printMonthlyLayout,
} from "./gitlab-shared.helper.mjs";

export async function handleGitLabPlan(options) {
  const stateManager = createGitLabStateManager();
  const syncer = createGitLabSyncer(stateManager);
  const store = new SyncControlStore(syncConfig.syncControlDbPath);

  try {
    const loaded = await syncer.loadEvents({ refresh: options.refresh });
    const allExpanded = syncer.expandEventsToSyncEntries(loaded.events, {
      countPushCommits: options.countPushCommits,
    });
    const upsertResult = store.upsertEntries(allExpanded);
    if (loaded.fetchedAt) {
      store.setMetadata("cache_fetched_at", loaded.fetchedAt);
    }

    store.clearSchedulePlan();
    const unfinished = store.listUnfinishedEntries({
      since: options.since,
      until: options.until,
    });

    const plan = buildSchedulePlan({
      entries: unfinished,
      startAt: options.startAt ?? new Date().toISOString(),
      batchSize: options.batchSize,
      jitterMinMinutes: options.jitterMinMinutes,
      jitterMaxMinutes: options.jitterMaxMinutes,
      activeStartHour: options.activeStartHour,
      activeEndHour: options.activeEndHour,
      timeZone: syncConfig.gitlabTimeZone,
      seed: options.seed,
    });

    store.applySchedulePlan(plan.assignments);

    const scheduleOutputPath = exportSchedulePlan(
      plan,
      options.exportSchedulePath,
      {
        includeAssignments: options.includeAssignments,
      },
    );
    const controlExport = store.exportControlSummary(options.exportControlPath);

    console.log("=== GitLab Schedule Plan ===");
    console.log(
      `Cache: ${loaded.fromCache ? "HIT" : "FETCHED"} (${loaded.cacheFile ?? "disabled"})`,
    );
    console.log(
      `SQLite upsert: +${upsertResult.insertedCount} inserted, ${upsertResult.updatedCount} updated, ${upsertResult.skippedSyncedCount} kept synced (total ${upsertResult.totalAfter})`,
    );
    console.log(`Planned entries: ${plan.totalEntries}`);
    console.log(
      `Total batches: ${plan.totalBatches} (batchSize=${plan.batchSize})`,
    );
    console.log(
      `Jitter window: ${plan.jitterMinMinutes}-${plan.jitterMaxMinutes} min`,
    );
    console.log(
      `Active hours (${plan.timeZone}): ${
        plan.activeStartHour !== null && plan.activeEndHour !== null
          ? `${String(plan.activeStartHour).padStart(2, "0")}:00-${String(plan.activeEndHour).padStart(2, "0")}:00`
          : "24/7"
      }`,
    );
    console.log(`Estimated start: ${plan.estimatedStartAt ?? "n/a"}`);
    console.log(`Estimated finish: ${plan.estimatedFinishAt ?? "n/a"}`);
    console.log(
      `Estimated duration: ${plan.estimatedDurationHours}h (${plan.estimatedDurationDays} days)`,
    );
    console.log(`Daily summary (${plan.dailySummary.length} days):`);
    for (const day of plan.dailySummary.slice(0, 10)) {
      console.log(
        `  ${day.date}: ${day.batches} batches / ${day.entries} entries`,
      );
    }
    if (plan.dailySummary.length > 10) {
      console.log(
        `  ... (${plan.dailySummary.length - 10} more days in schedule JSON)`,
      );
    }

    if (options.showLayout) {
      printMonthlyLayout(unfinished);
    }

    console.log(`Exported schedule JSON: ${scheduleOutputPath}`);
    console.log(`Exported control summary: ${controlExport.outputPath}`);
  } finally {
    store.close();
  }
}
