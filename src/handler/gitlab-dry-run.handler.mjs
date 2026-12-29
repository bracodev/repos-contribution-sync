import {
  createGitLabStateManager,
  createGitLabSyncer,
  printMonthlyLayout,
  printPendingBreakdown,
} from "./gitlab-shared.helper.mjs";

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
