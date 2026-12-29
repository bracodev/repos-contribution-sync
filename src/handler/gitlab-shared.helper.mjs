import path from "node:path";
import { syncConfig, validateSyncConfig } from "../config/sync.config.mjs";
import { GitLabCalendarSync } from "../fetchers/gitlab-calendar.sync.mjs";
import { summarizeMonthLayout } from "../lib/mirror-log.writer.mjs";
import { StateManager } from "../lib/state.manager.mjs";

const MAX_DRY_RUN_DATES_INLINE = 20;
const MAX_RECENT_RUNS_PRINTED = 5;

export function createGitLabStateManager() {
  return new StateManager(
    path.join(syncConfig.mirrorStateDir, "gitlab-state.json"),
  );
}

export function createGitLabSyncer(stateManager) {
  validateSyncConfig(syncConfig, ["GITLAB_USERNAME"]);
  return new GitLabCalendarSync({
    username: syncConfig.gitlabUsername,
    token: syncConfig.gitlabToken,
    baseUrl: syncConfig.gitlabBaseUrl,
    timeZone: syncConfig.gitlabTimeZone,
    stateManager,
    cacheFile: syncConfig.gitlabCacheFile,
    logsRoot: syncConfig.mirrorLogsRoot,
    monthSplitThreshold: syncConfig.mirrorMonthSplitThreshold,
  });
}

export function printMonthlyLayout(entries) {
  const layout = summarizeMonthLayout(entries, {
    logsRoot: syncConfig.mirrorLogsRoot,
    monthSplitThreshold: syncConfig.mirrorMonthSplitThreshold,
  });

  if (layout.length === 0) {
    console.log("Monthly layout: no entries");
    return;
  }

  const splitMonths = layout.filter((item) => item.splitByWeek).length;
  console.log(
    `Monthly layout: ${layout.length} months (${splitMonths} split by week, threshold=${syncConfig.mirrorMonthSplitThreshold})`,
  );

  for (const month of layout) {
    const modeLabel = month.splitByWeek
      ? `weekly (${month.files.length - 1} files + index)`
      : "single README.md";
    console.log(
      `  ${month.directory}: ${month.totalEntries} entries -> ${modeLabel}`,
    );
  }
}

export function printPendingBreakdown(pendingItems) {
  if (pendingItems.length === 0) {
    console.log("Pending breakdown: none");
    return;
  }

  if (pendingItems.length <= MAX_DRY_RUN_DATES_INLINE) {
    for (const item of pendingItems) {
      console.log(
        `  ${item.date}: ${item.pendingCount} (total ${item.totalCount})`,
      );
    }
    return;
  }

  for (const item of pendingItems.slice(0, 5)) {
    console.log(
      `  ${item.date}: ${item.pendingCount} (total ${item.totalCount})`,
    );
  }
  console.log(`  ... (${pendingItems.length - 15} intermediate days omitted)`);
  for (const item of pendingItems.slice(-10)) {
    console.log(
      `  ${item.date}: ${item.pendingCount} (total ${item.totalCount})`,
    );
  }
}

export function printControlSummary(summary, dbPath) {
  console.log("=== GitLab Sync Control Status ===");
  console.log(`Database: ${dbPath}`);
  console.log(
    `Progress: ${summary.synced}/${summary.total} (${summary.percentage}%)`,
  );
  console.log(
    `Pending: ${summary.pending} | Planned: ${summary.planned} | Remaining: ${summary.remaining} | Skipped: ${summary.skipped}`,
  );
  console.log(
    `Range: ${summary.minDate ?? "n/a"} -> ${summary.maxDate ?? "n/a"}`,
  );
  console.log(`Last synced date: ${summary.lastSyncedDate ?? "n/a"}`);
  console.log(`Next planned run: ${summary.nextPlannedRunAt ?? "n/a"}`);
  console.log(`Cache fetched at: ${summary.cacheFetchedAt ?? "n/a"}`);
  console.log(`Schedule generated at: ${summary.scheduleGeneratedAt ?? "n/a"}`);

  if (summary.recentRuns.length > 0) {
    console.log(
      `Recent runs (latest ${Math.min(MAX_RECENT_RUNS_PRINTED, summary.recentRuns.length)}):`,
    );
    for (const run of summary.recentRuns.slice(0, MAX_RECENT_RUNS_PRINTED)) {
      console.log(
        `  ${run.started_at} | ${run.run_id} | mode=${run.mode} | status=${run.status} | synced=${run.entries_synced}`,
      );
    }
  }
}
