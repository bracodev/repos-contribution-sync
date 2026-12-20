import fs from "node:fs";
import path from "node:path";
import { syncConfig } from "../../config/sync.config.mjs";

export class StateManager {
  #stateFile;

  constructor(stateFile) {
    this.#stateFile = stateFile;
  }

  get stateFile() {
    return this.#stateFile;
  }

  load() {
    if (!fs.existsSync(this.#stateFile)) {
      return { counts: {} };
    }

    try {
      const parsed = JSON.parse(fs.readFileSync(this.#stateFile, "utf8"));
      return parsed && typeof parsed.counts === "object"
        ? parsed
        : { counts: {} };
    } catch {
      return { counts: {} };
    }
  }

  save(state) {
    fs.mkdirSync(path.dirname(this.#stateFile), { recursive: true });
    fs.writeFileSync(
      this.#stateFile,
      `${JSON.stringify(state, null, 2)}\n`,
      "utf8",
    );
  }

  getPending(date, totalCount) {
    const state = this.load();
    const syncedCount = Number(state.counts[date] || 0);
    return Math.max(0, totalCount - syncedCount);
  }

  markSynced(date, totalCount) {
    const state = this.load();
    state.counts[date] = totalCount;
    this.save(state);
  }
}

export const gitlabState = new StateManager(syncConfig.stateFileGitLab);
