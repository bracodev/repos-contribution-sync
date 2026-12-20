import fs from "node:fs";
import path from "node:path";
import { syncConfig } from "../config/sync.config.mjs";

const PROVIDER_FILE_NAMES = {
  gitlab: "gitlab-state.json",
  bitbucket: "bitbucket-state.json",
  progress: "gitlab-progress.json",
};

function isNonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function createDefaultProgressState() {
  return {
    cursorDate: null,
    cursorEntryKey: null,
    syncedContributions: 0,
    totalKnownContributions: 0,
    remainingContributions: 0,
    lastRunAt: null,
    lastBatchCount: 0,
  };
}

function resolveInitialStateDir(stateDirOrOptions) {
  if (isNonEmptyString(stateDirOrOptions)) {
    return path.resolve(stateDirOrOptions.trim());
  }

  if (stateDirOrOptions && typeof stateDirOrOptions === "object") {
    if (isNonEmptyString(stateDirOrOptions.stateDir)) {
      return path.resolve(stateDirOrOptions.stateDir.trim());
    }
  }

  if (isNonEmptyString(syncConfig.mirrorStateDir)) {
    return path.resolve(syncConfig.mirrorStateDir.trim());
  }

  return path.resolve(process.cwd(), ".state");
}

export class StateManager {
  constructor(stateDirOrOptions) {
    this.stateDir = resolveInitialStateDir(stateDirOrOptions);
    const options =
      stateDirOrOptions && typeof stateDirOrOptions === "object"
        ? stateDirOrOptions
        : {};

    this.gitlabStatePath = isNonEmptyString(options.gitlabStateFile)
      ? path.resolve(options.gitlabStateFile.trim())
      : path.join(this.stateDir, PROVIDER_FILE_NAMES.gitlab);

    this.bitbucketStatePath = isNonEmptyString(options.bitbucketStateFile)
      ? path.resolve(options.bitbucketStateFile.trim())
      : path.join(this.stateDir, PROVIDER_FILE_NAMES.bitbucket);

    this.progressStatePath = isNonEmptyString(options.progressStateFile)
      ? path.resolve(options.progressStateFile.trim())
      : path.join(this.stateDir, PROVIDER_FILE_NAMES.progress);
  }

  get gitlabState() {
    return this.load("gitlab");
  }

  get bitbucketState() {
    return this.load("bitbucket");
  }

  get progressState() {
    return this.load("progress");
  }

  resolveTargetPath(target) {
    if (target === "gitlab") {
      return this.gitlabStatePath;
    }

    if (target === "bitbucket") {
      return this.bitbucketStatePath;
    }

    if (target === "progress") {
      return this.progressStatePath;
    }

    if (isNonEmptyString(target)) {
      return path.resolve(target.trim());
    }

    return null;
  }

  load(target) {
    const fallbackState =
      target === "progress" ? createDefaultProgressState() : {};
    const resolvedPath = this.resolveTargetPath(target);

    if (!isNonEmptyString(resolvedPath) || !fs.existsSync(resolvedPath)) {
      return fallbackState;
    }

    const rawContent = fs.readFileSync(resolvedPath, "utf8");
    if (!isNonEmptyString(rawContent)) {
      return fallbackState;
    }

    try {
      const parsedContent = JSON.parse(rawContent);
      if (
        parsedContent === null ||
        typeof parsedContent !== "object" ||
        Array.isArray(parsedContent)
      ) {
        return fallbackState;
      }

      if (target === "progress") {
        return { ...createDefaultProgressState(), ...parsedContent };
      }

      return parsedContent;
    } catch (error) {
      throw new Error(
        `Invalid JSON state file at ${resolvedPath}: ${error.message}`,
      );
    }
  }

  save(target, data) {
    const resolvedPath = this.resolveTargetPath(target);
    if (!isNonEmptyString(resolvedPath)) {
      throw new Error(
        "StateManager.save requires a valid provider key or non-empty file path",
      );
    }

    const parentDirectory = path.dirname(resolvedPath);
    fs.mkdirSync(parentDirectory, { recursive: true });

    const serializedData = `${JSON.stringify(data, null, 2)}\n`;
    const tempFilePath = `${resolvedPath}.${process.pid}.tmp`;

    try {
      fs.writeFileSync(tempFilePath, serializedData, "utf8");
      fs.renameSync(tempFilePath, resolvedPath);
    } catch (error) {
      if (fs.existsSync(tempFilePath)) {
        fs.unlinkSync(tempFilePath);
      }
      throw error;
    }

    return resolvedPath;
  }

  getPending(target, calendarMap) {
    const currentState = this.load(target);
    const pendingByDate = {};

    if (!calendarMap || typeof calendarMap !== "object") {
      return pendingByDate;
    }

    const sortedDates = Object.keys(calendarMap).sort();
    for (const dateKey of sortedDates) {
      const totalCount = Number(calendarMap[dateKey] ?? 0);
      const syncedCount = Number(currentState[dateKey] ?? 0);
      const missingCount = totalCount - syncedCount;

      if (Number.isFinite(missingCount) && missingCount > 0) {
        pendingByDate[dateKey] = missingCount;
      }
    }

    return pendingByDate;
  }

  markSynced(target, dateKey, addedCount = 1) {
    if (!isNonEmptyString(dateKey)) {
      throw new Error("StateManager.markSynced requires a valid dateKey");
    }

    const increment = Number(addedCount);
    if (!Number.isFinite(increment) || increment <= 0) {
      throw new Error(
        "StateManager.markSynced requires a positive numeric addedCount",
      );
    }

    const currentState = this.load(target);
    const previousCount = Number(currentState[dateKey] ?? 0);
    currentState[dateKey] = previousCount + increment;
    this.save(target, currentState);
    return currentState;
  }

  updateProgress(patch) {
    const currentProgress = this.load("progress");
    const nextProgress = {
      ...currentProgress,
      ...(patch && typeof patch === "object" ? patch : {}),
    };
    this.save("progress", nextProgress);
    return nextProgress;
  }
}
