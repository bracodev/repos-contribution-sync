import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { StateManager } from "../src/lib/state.manager.mjs";

describe("StateManager", () => {
  let tempDir;
  let stateFile;
  let manager;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "sync-state-"));
    stateFile = path.join(tempDir, "nested", "state.json");
    manager = new StateManager(stateFile);
  });

  afterEach(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it("loads empty counts when file does not exist", () => {
    assert.deepEqual(manager.load(), { counts: {} });
  });

  it("recovers cleanly when JSON is malformed", () => {
    fs.mkdirSync(path.dirname(stateFile), { recursive: true });
    fs.writeFileSync(stateFile, "{bad json", "utf8");
    assert.deepEqual(manager.load(), { counts: {} });
  });

  it("persists synced counts and clamps pending to zero", () => {
    assert.equal(manager.getPending("2026-12-18", 4), 4);
    manager.markSynced("2026-12-18", 4);
    assert.equal(manager.getPending("2026-12-18", 4), 0);
    assert.equal(manager.getPending("2026-12-18", 1), 0);
  });

  it("computes pending map across multiple dates and ignores zero or synced days", () => {
    manager.markSynced("2026-12-01", 2);
    manager.markSynced("2026-12-02", 5);

    const pendingMap = manager.getPendingMap({
      "2026-12-01": 2,
      "2026-12-02": 3,
      "2026-12-03": 4,
      "2026-12-04": 0,
    });

    assert.deepEqual(pendingMap, { "2026-12-03": 4 });
  });

  it("persists progress metadata in sibling file without altering counts schema", () => {
    const updated = manager.updateProgress({
      cursorDate: "2026-12-09",
      cursorEntryKey: "99:1",
      syncedContributions: 15,
      totalKnownContributions: 9762,
      remainingContributions: 9747,
      lastBatchCount: 15,
    });

    assert.equal(updated.cursorDate, "2026-12-09");
    assert.equal(manager.loadProgress().syncedContributions, 15);
    assert.deepEqual(manager.load(), { counts: {} });
  });

  it("handles undefined or empty paths without emitting invalid existsSync warnings", () => {
    const warnings = [];
    const onWarning = (warning) => warnings.push(warning);
    process.on("warning", onWarning);

    try {
      const fallbackManager = new StateManager(undefined);
      assert.equal(typeof fallbackManager.stateFilePath, "string");
      assert.ok(fallbackManager.stateFilePath.length > 0);
      assert.deepEqual(manager.load(undefined), { counts: {} });
      assert.equal(manager.getPending("", 3), 0);
      assert.equal(manager.getPending(null, 3), 0);
    } finally {
      process.off("warning", onWarning);
    }

    const dep0187Warnings = warnings.filter(
      (warning) => warning.code === "DEP0187",
    );
    assert.equal(dep0187Warnings.length, 0);
  });
});
