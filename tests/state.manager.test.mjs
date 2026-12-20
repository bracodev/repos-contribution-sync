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
});
