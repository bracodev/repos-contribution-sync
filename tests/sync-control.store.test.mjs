import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { SyncControlStore } from "../src/lib/sync-control.store.mjs";

function makeSampleEntries() {
  return [
    {
      entryKey: "10:1",
      eventId: "10",
      sequenceIndex: 1,
      sequenceTotal: 2,
      eventDate: "2026-12-01",
      eventTimestamp: "2026-12-01T10:00:00.000Z",
      yearMonth: "2026-12",
      weekNumber: 1,
      projectHash: "project-11111111",
      actionName: "pushed to",
      refName: "main",
      targetPath: "gitlab-contributions/2026/12-december/README.md",
    },
    {
      entryKey: "10:2",
      eventId: "10",
      sequenceIndex: 2,
      sequenceTotal: 2,
      eventDate: "2026-12-01",
      eventTimestamp: "2026-12-01T10:00:00.000Z",
      yearMonth: "2026-12",
      weekNumber: 1,
      projectHash: "project-11111111",
      actionName: "pushed to",
      refName: "main",
      targetPath: "gitlab-contributions/2026/12-december/README.md",
    },
    {
      entryKey: "11:1",
      eventId: "11",
      sequenceIndex: 1,
      sequenceTotal: 1,
      eventDate: "2026-12-10",
      eventTimestamp: "2026-12-10T12:00:00.000Z",
      yearMonth: "2026-12",
      weekNumber: 2,
      projectHash: "project-22222222",
      actionName: "commented on",
      refName: "",
      targetPath: "gitlab-contributions/2026/12-december/README.md",
    },
  ];
}

describe("SyncControlStore", () => {
  let store;
  let tempDir;

  beforeEach(() => {
    store = new SyncControlStore(":memory:");
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "sync-control-test-"));
  });

  afterEach(() => {
    store.close();
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it("upserts entries idempotently without resetting synced entries", () => {
    const entries = makeSampleEntries();
    const firstResult = store.upsertEntries(entries);
    assert.deepEqual(firstResult, {
      insertedCount: 3,
      updatedCount: 0,
      skippedSyncedCount: 0,
      totalAfter: 3,
    });

    store.markEntrySynced({
      entryKey: "10:1",
      commitSha: "abc123",
      batchId: "run-1",
    });

    entries[0].targetPath = "gitlab-contributions/2026/12-december/week-01.md";
    entries[1].targetPath = "gitlab-contributions/2026/12-december/week-01.md";

    const secondResult = store.upsertEntries(entries);
    assert.deepEqual(secondResult, {
      insertedCount: 0,
      updatedCount: 2,
      skippedSyncedCount: 1,
      totalAfter: 3,
    });

    const rows = store.listEntries();
    assert.equal(rows[0].status, "synced");
    assert.equal(
      rows[0].target_path,
      "gitlab-contributions/2026/12-december/README.md",
    );
    assert.equal(rows[1].status, "pending");
    assert.equal(
      rows[1].target_path,
      "gitlab-contributions/2026/12-december/week-01.md",
    );
  });

  it("applies schedule plan, filters due batches, and clears planned entries cleanly", () => {
    store.upsertEntries(makeSampleEntries());

    const applyResult = store.applySchedulePlan([
      {
        entryKey: "10:1",
        plannedRunAt: "2026-12-20T12:00:00.000Z",
        plannedBatchNumber: 1,
      },
      {
        entryKey: "10:2",
        plannedRunAt: "2026-12-20T12:20:00.000Z",
        plannedBatchNumber: 2,
      },
      {
        entryKey: "11:1",
        plannedRunAt: "2026-12-20T12:40:00.000Z",
        plannedBatchNumber: 3,
      },
    ]);
    assert.equal(applyResult.scheduledCount, 3);

    const dueNow = store.getNextBatch({
      batchSize: 5,
      respectSchedule: true,
      nowIso: "2026-12-20T12:10:00.000Z",
    });
    assert.deepEqual(
      dueNow.map((row) => row.entry_key),
      ["10:1"],
    );

    const ranged = store.getNextBatch({
      batchSize: 5,
      since: "2026-12-05",
      until: "2026-12-15",
      respectSchedule: false,
    });
    assert.deepEqual(
      ranged.map((row) => row.entry_key),
      ["11:1"],
    );

    const cleared = store.clearSchedulePlan();
    assert.equal(cleared.resetCount, 3);
    assert.equal(store.getProgressSummary().pending, 3);
    assert.equal(store.getProgressSummary().planned, 0);
  });

  it("tracks runs, marks batches synced, and exports control summary JSON", () => {
    store.upsertEntries(makeSampleEntries());
    store.setMetadata("cache_fetched_at", "2026-12-20T11:00:00.000Z");

    store.startRun({ runId: "run-42", mode: "batch-sync", batchSize: 2 });
    store.markEntriesSyncedBatch([
      { entryKey: "10:1", commitSha: "sha1", batchId: "run-42" },
      { entryKey: "10:2", commitSha: "sha2", batchId: "run-42" },
    ]);
    store.finishRun({
      runId: "run-42",
      entriesSynced: 2,
      firstEntryKey: "10:1",
      lastEntryKey: "10:2",
      firstCommitSha: "sha1",
      lastCommitSha: "sha2",
      status: "completed",
    });

    const summaryPath = path.join(tempDir, "summary.json");
    const exported = store.exportControlSummary(summaryPath);

    assert.equal(exported.summary.total, 3);
    assert.equal(exported.summary.synced, 2);
    assert.equal(exported.summary.remaining, 1);
    assert.equal(exported.summary.lastSyncedDate, "2026-12-01");
    assert.equal(exported.summary.recentRuns.length, 1);
    assert.equal(exported.summary.cacheFetchedAt, "2026-12-20T11:00:00.000Z");

    const diskPayload = JSON.parse(fs.readFileSync(summaryPath, "utf8"));
    assert.equal(diskPayload.summary.percentage, 66.67);
    assert.equal(diskPayload.summary.monthlyBreakdown[0].yearMonth, "2026-12");
  });
});
