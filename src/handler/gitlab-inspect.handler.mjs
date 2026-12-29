import {
  createGitLabStateManager,
  createGitLabSyncer,
  printMonthlyLayout,
} from "./gitlab-shared.helper.mjs";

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
