import { requireSyncConfig, syncConfig } from "./config/sync.config.mjs";
import {
  fetchBitbucketCommits,
  normalizeBitbucketCalendar,
} from "./fetchers/bitbucket.fetcher.mjs";
import { GitLabCalendarSync } from "./fetchers/gitlab-calendar.sync.mjs";
import { GitCommander } from "./lib/git.commander.mjs";
import { bitbucketState, gitlabState } from "./lib/state.manager.mjs";

const USAGE_TEXT =
  "Usage: node src/index.mjs <gitlab|bitbucket|all|gitlab-events> [--dry-run] [--inspect] [--export <path>]";

function printUsage() {
  console.log(USAGE_TEXT);
}

function getExportPath(args) {
  const exportIndex = args.indexOf("--export");
  if (exportIndex === -1) {
    return null;
  }
  return args[exportIndex + 1] || null;
}

function summarizeCalendarEntries(entries) {
  const sortedDates = entries.map((entry) => entry.date).sort();
  const totalContributions = entries.reduce(
    (sum, entry) => sum + Number(entry.count || 0),
    0,
  );

  return {
    dateFrom: sortedDates[0] ?? null,
    dateTo: sortedDates[sortedDates.length - 1] ?? null,
    daysCount: sortedDates.length,
    totalContributions,
  };
}

function buildPendingEntries(entries, stateManager) {
  const pendingEntries = [];

  for (const { date, count } of entries) {
    const pendingCount = stateManager.getPending(date, count);
    if (pendingCount > 0) {
      pendingEntries.push({
        date,
        totalCount: count,
        pendingCount,
      });
    }
  }

  return pendingEntries;
}

function printDryRunSummary(reports) {
  console.log("\n=== DRY-RUN SUMMARY ===\n");

  let grandPending = 0;

  for (const report of reports) {
    const pendingTotal = report.pendingEntries.reduce(
      (sum, entry) => sum + entry.pendingCount,
      0,
    );
    grandPending += pendingTotal;

    console.log(
      `[${report.source}] Range: ${report.range.dateFrom ?? "none"} -> ${report.range.dateTo ?? "none"} | Total: ${report.range.totalContributions} | Pending days: ${report.pendingEntries.length} | Missing commits: ${pendingTotal}`,
    );

    for (const entry of report.pendingEntries) {
      console.log(
        `  - ${entry.date}: ${entry.pendingCount} missing (remote=${entry.totalCount})`,
      );
    }
  }

  console.log(`\nTotal missing commits across sources: ${grandPending}\n`);
}

async function runGitLabEventsInspection(args) {
  requireSyncConfig(["gitlabUsername"]);

  const syncer = new GitLabCalendarSync();
  const report = await syncer.inspectEvents({ countPushCommits: true });
  const exportPath = getExportPath(args);

  if (exportPath) {
    syncer.exportCalendar(exportPath, report.calendar);
  }

  console.log(JSON.stringify(report, null, 2));
}

async function collectGitLabReport() {
  const syncer = new GitLabCalendarSync({ stateManager: gitlabState });
  const calendar = await syncer.fetchAllContributions({
    countPushCommits: true,
  });
  const range = syncer.summarizeCalendarRange(calendar);
  const pendingEntries = syncer.getPendingContributions(calendar);

  return {
    source: "gitlab",
    label: "GitLab",
    range,
    pendingEntries,
    stateManager: gitlabState,
  };
}

async function collectBitbucketReport() {
  const rawCalendar = await fetchBitbucketCommits();
  const entries = normalizeBitbucketCalendar(rawCalendar);
  const range = summarizeCalendarEntries(entries);
  const pendingEntries = buildPendingEntries(entries, bitbucketState);

  return {
    source: "bitbucket",
    label: "Bitbucket",
    range,
    pendingEntries,
    stateManager: bitbucketState,
  };
}

async function applyReport(report, commander) {
  console.log(`\n=== Syncing ${report.label} ===\n`);
  console.log(
    `Range: ${report.range.dateFrom ?? "none"} -> ${report.range.dateTo ?? "none"} | Total contributions: ${report.range.totalContributions} | Pending days: ${report.pendingEntries.length}`,
  );

  let totalCreated = 0;

  for (const { date, totalCount, pendingCount } of report.pendingEntries) {
    console.log(`Creating ${pendingCount} commits for ${date}`);
    const created = commander.createEmptyCommits(date, pendingCount);

    if (!created) {
      throw new Error(`Failed to create ${pendingCount} commits for ${date}`);
    }

    report.stateManager.markSynced(date, totalCount);
    totalCreated += pendingCount;
  }

  return totalCreated;
}

async function main() {
  const args = process.argv.slice(2);
  const target = args[0];
  const flags = new Set(args.slice(1));
  const isDryRun = flags.has("--dry-run");

  if (!target || target === "--help" || target === "-h") {
    printUsage();
    process.exit(0);
  }

  if (
    target === "gitlab-events" ||
    (target === "gitlab" && flags.has("--inspect"))
  ) {
    await runGitLabEventsInspection(args.slice(1));
    return;
  }

  const baseKeys = isDryRun
    ? []
    : ["mirrorRepoPath", "mirrorAuthorEmail", "githubRemoteUrl"];
  const reports = [];

  switch (target) {
    case "gitlab":
      requireSyncConfig([...baseKeys, "gitlabUsername"]);
      reports.push(await collectGitLabReport());
      break;

    case "bitbucket":
      requireSyncConfig([
        ...baseKeys,
        "bitbucketUsername",
        "bitbucketToken",
        "bitbucketWorkspace",
      ]);
      reports.push(await collectBitbucketReport());
      break;

    case "all":
      requireSyncConfig([
        ...baseKeys,
        "gitlabUsername",
        "bitbucketUsername",
        "bitbucketToken",
        "bitbucketWorkspace",
      ]);
      reports.push(await collectGitLabReport());
      reports.push(await collectBitbucketReport());
      break;

    default:
      console.error(`Unknown target: ${target}`);
      printUsage();
      process.exit(1);
  }

  if (isDryRun) {
    printDryRunSummary(reports);
    return;
  }

  const commander = new GitCommander();
  let totalCreated = 0;

  for (const report of reports) {
    totalCreated += await applyReport(report, commander);
  }

  if (totalCreated > 0) {
    const pushed = commander.push(syncConfig.githubTargetBranch);
    if (!pushed) {
      throw new Error("Failed to push commits to remote repository");
    }
    console.log(`\nPush completed. Total commits created: ${totalCreated}`);
  } else {
    console.log("\nNo pending commits to sync.");
  }
}

main().catch((error) => {
  console.error("Sync failed:", error.message);
  process.exit(1);
});
