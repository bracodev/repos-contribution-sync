import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { syncConfig, validateSyncConfig } from "./config/sync.config.mjs";
import { GitLabCalendarSync } from "./fetchers/gitlab-calendar.sync.mjs";
import { GitCommander } from "./lib/git.commander.mjs";
import {
  MirrorLogWriter,
  summarizeMonthLayout,
} from "./lib/mirror-log.writer.mjs";
import {
  buildSchedulePlan,
  exportSchedulePlan,
} from "./lib/schedule.planner.mjs";
import { StateManager } from "./lib/state.manager.mjs";
import { SyncControlStore } from "./lib/sync-control.store.mjs";

const MAX_DRY_RUN_DATES_INLINE = 20;
const MAX_RECENT_RUNS_PRINTED = 5;

function createGitLabStateManager() {
  return new StateManager(
    path.join(syncConfig.mirrorStateDir, "gitlab-state.json"),
  );
}

function createGitLabSyncer(stateManager) {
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

function printMonthlyLayout(entries) {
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

function printPendingBreakdown(pendingItems) {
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

function printControlSummary(summary, dbPath) {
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

export async function handleGitLabInspect(options) {
  const stateManager = createGitLabStateManager();
  const syncer = createGitLabSyncer(stateManager);

  const report = await syncer.inspectEvents({
    limit: options.limit,
    refresh: options.refresh,
    since: options.since,
    until: options.until,
    countPushCommits: options.countPushCommits,
  });

  console.log("=== GitLab Events Inspection (Option A - Sanitized) ===");
  console.log(
    `Cache: ${report.fromCache ? "HIT" : "FETCHED"} (${report.cacheFile ?? "disabled"})`,
  );
  console.log(`Fetched at: ${report.fetchedAt ?? "n/a"}`);
  console.log(
    `Range: ${report.range.dateFrom ?? "n/a"} -> ${report.range.dateTo ?? "n/a"}`,
  );
  console.log(`Events: ${report.totalEvents}`);
  console.log(`Expanded entries: ${report.totalEntries}`);
  console.log(`Days: ${report.range.daysCount}`);

  if (report.sampleEvents.length > 0) {
    console.log(`Sample (latest ${report.sampleEvents.length}):`);
    for (const event of report.sampleEvents) {
      console.log(
        `  ${event.eventTimestamp} | id=${event.eventId} | ${event.projectHash} | ${event.actionName} | ref=${event.refName || "-"} | weight=${event.weight}`,
      );
    }
  }

  if (options.showLayout) {
    const loaded = await syncer.loadEvents({ refresh: false });
    const allExpanded = syncer.expandEventsToSyncEntries(loaded.events, {
      countPushCommits: options.countPushCommits,
    });
    const scoped = allExpanded.filter((entry) => {
      if (options.since && entry.eventDate < options.since) {
        return false;
      }
      if (options.until && entry.eventDate > options.until) {
        return false;
      }
      return true;
    });
    printMonthlyLayout(scoped);
  }

  if (options.exportPath) {
    const exported = await syncer.exportCalendar(options.exportPath, {
      refresh: false,
      since: options.since,
      until: options.until,
      countPushCommits: options.countPushCommits,
    });
    console.log(`Exported calendar JSON: ${exported.outputPath}`);
  }
}

export async function handleGitLabDryRun(options) {
  const stateManager = createGitLabStateManager();
  const syncer = createGitLabSyncer(stateManager);

  const loaded = await syncer.loadEvents({ refresh: options.refresh });
  const filteredEvents = syncer.filterEventsByDateRange(loaded.events, {
    since: options.since,
    until: options.until,
  });
  const calendar = syncer.buildCalendarFromEvents(filteredEvents, {
    countPushCommits: options.countPushCommits,
  });
  const range = syncer.summarizeCalendarRange(calendar);
  const pendingItems = syncer.getPendingContributions(calendar);
  const missingCommits = pendingItems.reduce(
    (sum, item) => sum + item.pendingCount,
    0,
  );

  console.log("=== GitLab Dry Run ===");
  console.log(
    `Cache: ${loaded.fromCache ? "HIT" : "FETCHED"} (${loaded.cacheFile ?? "disabled"})`,
  );
  console.log(`Fetched at: ${loaded.fetchedAt ?? "n/a"}`);
  console.log(`Range: ${range.dateFrom ?? "n/a"} -> ${range.dateTo ?? "n/a"}`);
  console.log(`Total: ${range.totalContributions}`);
  console.log(`Pending days: ${pendingItems.length}`);
  console.log(`Missing commits: ${missingCommits}`);
  printPendingBreakdown(pendingItems);

  if (options.showLayout) {
    const allExpanded = syncer.expandEventsToSyncEntries(loaded.events, {
      countPushCommits: options.countPushCommits,
    });
    const scopedEntries = allExpanded.filter((entry) => {
      if (options.since && entry.eventDate < options.since) {
        return false;
      }
      if (options.until && entry.eventDate > options.until) {
        return false;
      }
      return true;
    });
    printMonthlyLayout(scopedEntries);
  }
}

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

export async function handleGitLabBatchSync(options) {
  if (options.dryRun) {
    await handleGitLabBatchDryRun(options);
    return;
  }

  validateSyncConfig(syncConfig, [
    "GITLAB_USERNAME",
    "MIRROR_REPO_PATH",
    "MIRROR_AUTHOR_EMAIL",
    "MIRROR_AUTHOR_NAME",
  ]);

  const stateManager = createGitLabStateManager();
  const syncer = createGitLabSyncer(stateManager);
  const store = new SyncControlStore(syncConfig.syncControlDbPath);
  const writer = new MirrorLogWriter({
    repoPath: syncConfig.mirrorRepoPath,
    logsRoot: syncConfig.mirrorLogsRoot,
  });
  const commander = new GitCommander({
    repoPath: syncConfig.mirrorRepoPath,
    authorEmail: syncConfig.mirrorAuthorEmail,
    authorName: syncConfig.mirrorAuthorName,
    remoteUrl: syncConfig.githubRemoteUrl,
    targetBranch: syncConfig.githubTargetBranch,
    quiet: syncConfig.gitSyncQuiet,
  });

  try {
    commander.ensureRepoReady();
    if (!commander.isWorkingTreeClean()) {
      throw new Error(
        `Mirror repository working tree is dirty: ${syncConfig.mirrorRepoPath}`,
      );
    }

    if (store.countEntries() === 0 || options.refresh) {
      const loaded = await syncer.loadEvents({ refresh: options.refresh });
      const allExpanded = syncer.expandEventsToSyncEntries(loaded.events, {
        countPushCommits: options.countPushCommits,
      });
      store.upsertEntries(allExpanded);
      if (loaded.fetchedAt) {
        store.setMetadata("cache_fetched_at", loaded.fetchedAt);
      }
    }

    const batch = store.getNextBatch({
      batchSize: options.batchSize,
      since: options.since,
      until: options.until,
      respectSchedule: options.respectSchedule,
    });

    if (batch.length === 0) {
      const summary = store.getProgressSummary();
      console.log(
        `No pending GitLab entries to sync. Progress: ${summary.synced}/${summary.total} (${summary.percentage}%)`,
      );
      if (options.exportControlRequested) {
        const exported = store.exportControlSummary(options.exportControlPath);
        console.log(`Exported control summary: ${exported.outputPath}`);
      }
      return;
    }

    const runId = `run-${new Date().toISOString().replace(/[:.]/g, "-")}-${crypto.randomBytes(3).toString("hex")}`;
    store.startRun({
      runId,
      mode: options.noPush ? "batch-local" : "batch-sync",
      batchSize: options.batchSize,
    });

    const syncedItems = [];
    const dateIncrements = new Map();
    let localCommitCount = 0;

    try {
      for (const entry of batch) {
        const writeResult = writer.appendEntry(entry);
        let commitSha = commander.getHeadSha();

        if (writeResult.touchedFiles.length > 0) {
          const commitResult = commander.commitFilesWithDate({
            filePaths: writeResult.touchedFiles,
            message: writeResult.commitMessage,
            isoDate: entry.event_timestamp,
          });
          commitSha = commitResult.commitSha;
          if (commitResult.committed) {
            localCommitCount += 1;
          }
        }

        const syncedAt = new Date().toISOString();
        syncedItems.push({
          entryKey: entry.entry_key,
          eventDate: entry.event_date,
          commitSha,
          batchId: runId,
          syncedAt,
        });

        dateIncrements.set(
          entry.event_date,
          (dateIncrements.get(entry.event_date) ?? 0) + 1,
        );
      }

      if (!options.noPush && localCommitCount > 0) {
        commander.pushFastForward(syncConfig.githubTargetBranch);
      }

      store.markEntriesSyncedBatch(syncedItems);

      for (const [dateKey, count] of dateIncrements.entries()) {
        stateManager.markSynced(dateKey, count);
      }

      const firstItem = syncedItems[0];
      const lastItem = syncedItems[syncedItems.length - 1];

      store.finishRun({
        runId,
        entriesSynced: syncedItems.length,
        firstEntryKey: firstItem.entryKey,
        lastEntryKey: lastItem.entryKey,
        firstCommitSha: firstItem.commitSha,
        lastCommitSha: lastItem.commitSha,
        status: "completed",
      });

      const summary = store.getProgressSummary();
      stateManager.updateProgress({
        cursorDate: lastItem.eventDate,
        cursorEntryKey: lastItem.entryKey,
        syncedContributions: summary.synced,
        totalKnownContributions: summary.total,
        remainingContributions: summary.remaining,
        lastRunAt: new Date().toISOString(),
        lastBatchCount: syncedItems.length,
      });

      const exported = store.exportControlSummary(options.exportControlPath);
      console.log(
        `Progress: ${summary.synced}/${summary.total} (${summary.percentage}%) | Batch: ${syncedItems.length} (${localCommitCount} new commits) | Remaining: ${summary.remaining} | Last date: ${lastItem.eventDate}`,
      );
      console.log(
        `Push: ${options.noPush ? "SKIPPED (--no-push)" : localCommitCount > 0 ? "OK (fast-forward)" : "NONE"}`,
      );
      console.log(`Control summary exported: ${exported.outputPath}`);
    } catch (error) {
      store.finishRun({
        runId,
        entriesSynced: 0,
        status: "failed",
        errorMessage: error.message,
      });
      throw error;
    }
  } finally {
    store.close();
  }
}

export async function runGitLabFlow(options) {
  if (options.inspect) {
    await handleGitLabInspect(options);
    return;
  }

  if (options.status) {
    handleGitLabStatus(options);
    return;
  }

  if (options.plan) {
    await handleGitLabPlan(options);
    return;
  }

  if (options.syncBatch) {
    await handleGitLabBatchSync(options);
    return;
  }

  if (options.dryRun) {
    await handleGitLabDryRun(options);
    return;
  }

  await handleGitLabBatchSync(options);
}
