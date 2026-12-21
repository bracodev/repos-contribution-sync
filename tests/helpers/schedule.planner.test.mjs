import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, it } from "node:test";
import {
  buildSchedulePlan,
  exportSchedulePlan,
  pickRandomJitterSeconds,
} from "../src/lib/schedule.planner.mjs";

function makeEntries(count) {
  return Array.from({ length: count }, (_, index) => ({
    entryKey: `ev-${index + 1}:1`,
    eventDate: "2026-12-01",
    targetPath: "gitlab-contributions/2026/12-december/README.md",
  }));
}

describe("schedule.planner", () => {
  const tempDirs = [];

  afterEach(() => {
    while (tempDirs.length > 0) {
      fs.rmSync(tempDirs.pop(), { recursive: true, force: true });
    }
  });

  it("picks jitter seconds strictly within min and max minute bounds", () => {
    assert.equal(
      pickRandomJitterSeconds(10, 30, () => 0),
      600,
    );
    assert.equal(
      pickRandomJitterSeconds(10, 30, () => 0.999999),
      1800,
    );

    for (let index = 0; index < 20; index += 1) {
      const value = pickRandomJitterSeconds(10, 30);
      assert.ok(value >= 600 && value <= 1800);
    }
  });

  it("builds deterministic batches within 10-30 minute intervals using seed", () => {
    const entries = makeEntries(10);
    const planA = buildSchedulePlan({
      entries,
      startAt: "2026-12-20T14:00:00.000Z",
      batchSize: 4,
      jitterMinMinutes: 10,
      jitterMaxMinutes: 30,
      timeZone: "America/Caracas",
      seed: 12345,
    });

    const planB = buildSchedulePlan({
      entries,
      startAt: "2026-12-20T14:00:00.000Z",
      batchSize: 4,
      jitterMinMinutes: 10,
      jitterMaxMinutes: 30,
      timeZone: "America/Caracas",
      seed: 12345,
    });

    assert.deepEqual(planA.batches, planB.batches);
    assert.equal(planA.totalBatches, 3);
    assert.equal(planA.batches[0].entriesCount, 4);
    assert.equal(planA.batches[2].entriesCount, 2);

    const gap1Ms =
      new Date(planA.batches[1].plannedRunAt).getTime() -
      new Date(planA.batches[0].plannedRunAt).getTime();
    const gap2Ms =
      new Date(planA.batches[2].plannedRunAt).getTime() -
      new Date(planA.batches[1].plannedRunAt).getTime();

    assert.ok(gap1Ms >= 600000 && gap1Ms <= 1800000);
    assert.ok(gap2Ms >= 600000 && gap2Ms <= 1800000);
  });

  it("aligns runs inside configured active hours for America/Caracas", () => {
    const plan = buildSchedulePlan({
      entries: makeEntries(2),
      startAt: "2026-12-21T02:00:00.000Z",
      batchSize: 1,
      jitterMinMinutes: 15,
      jitterMaxMinutes: 15,
      activeStartHour: 8,
      activeEndHour: 22,
      timeZone: "America/Caracas",
      seed: 1,
    });

    assert.equal(plan.batches[0].plannedRunAt, "2026-12-21T12:00:00.000Z");
    assert.equal(plan.batches[1].plannedRunAt, "2026-12-21T12:15:00.000Z");
  });

  it("exports schedule JSON without assignments by default and includes them on request", () => {
    const tempDir = fs.mkdtempSync(
      path.join(os.tmpdir(), "schedule-export-test-"),
    );
    tempDirs.push(tempDir);

    const plan = buildSchedulePlan({
      entries: makeEntries(3),
      startAt: "2026-12-20T14:00:00.000Z",
      batchSize: 2,
      seed: 7,
    });

    const compactPath = path.join(tempDir, "compact.json");
    const fullPath = path.join(tempDir, "full.json");

    exportSchedulePlan(plan, compactPath);
    exportSchedulePlan(plan, fullPath, { includeAssignments: true });

    const compactPayload = JSON.parse(fs.readFileSync(compactPath, "utf8"));
    const fullPayload = JSON.parse(fs.readFileSync(fullPath, "utf8"));

    assert.equal(compactPayload.assignments, undefined);
    assert.equal(compactPayload.batches.length, 2);
    assert.equal(fullPayload.assignments.length, 3);
  });
});
