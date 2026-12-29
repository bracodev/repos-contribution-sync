import crypto from "node:crypto";
import { syncConfig, validateSyncConfig } from "../config/sync.config.mjs";
import { GitCommander } from "../lib/git.commander.mjs";
import { MirrorLogWriter } from "../lib/mirror-log.writer.mjs";
import { SyncControlStore } from "../lib/sync-control.store.mjs";
import { handleGitLabBatchDryRun } from "./gitlab-batch-dry-run.handler.mjs";
import {
  createGitLabStateManager,
  createGitLabSyncer,
} from "./gitlab-shared.helper.mjs";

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
