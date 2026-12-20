import fs from "node:fs";
import path from "node:path";
import { syncConfig } from "../config/sync.config.mjs";

const DATE_KEY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const DEFAULT_STATE_FILENAME = "gitlab-state.json";
const DEFAULT_PROGRESS_FILENAME = "gitlab-progress.json";

function isNonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function createEmptyState() {
  return { counts: {} };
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

function normalizeCountsMap(rawCounts) {
  const normalized = {};
  if (!isPlainObject(rawCounts)) {
    return normalized;
  }

  for (const [dateKey, rawValue] of Object.entries(rawCounts)) {
    const parsedValue = Number(rawValue);
    if (
      isNonEmptyString(dateKey) &&
      Number.isFinite(parsedValue) &&
      parsedValue > 0
    ) {
      normalized[dateKey.trim()] = Math.floor(parsedValue);
    }
  }

  return normalized;
}

function normalizeLoadedState(parsedContent) {
  if (!isPlainObject(parsedContent)) {
    return createEmptyState();
  }

  if (Object.hasOwn(parsedContent, "counts")) {
    return {
      ...parsedContent,
      counts: normalizeCountsMap(parsedContent.counts),
    };
  }

  const extractedCounts = {};
  for (const [key, value] of Object.entries(parsedContent)) {
    if (DATE_KEY_PATTERN.test(key)) {
      const parsedValue = Number(value);
      if (Number.isFinite(parsedValue) && parsedValue > 0) {
        extractedCounts[key] = Math.floor(parsedValue);
      }
    }
  }

  return { counts: extractedCounts };
}

function resolveStatePaths(stateFileOrOptions) {
  const fallbackDir = isNonEmptyString(syncConfig.mirrorStateDir)
    ? path.resolve(syncConfig.mirrorStateDir.trim())
    : path.resolve(process.cwd(), ".state");

  if (isNonEmptyString(stateFileOrOptions)) {
    const resolvedStateFile = path.resolve(stateFileOrOptions.trim());
    return {
      stateFilePath: resolvedStateFile,
      progressFilePath: path.join(
        path.dirname(resolvedStateFile),
        DEFAULT_PROGRESS_FILENAME,
      ),
    };
  }

  if (isPlainObject(stateFileOrOptions)) {
    const explicitFile =
      stateFileOrOptions.stateFile ??
      stateFileOrOptions.filePath ??
      stateFileOrOptions.stateFilePath;

    const baseDir = isNonEmptyString(stateFileOrOptions.stateDir)
      ? path.resolve(stateFileOrOptions.stateDir.trim())
      : fallbackDir;

    const resolvedStateFile = isNonEmptyString(explicitFile)
      ? path.resolve(explicitFile.trim())
      : path.join(baseDir, DEFAULT_STATE_FILENAME);

    const resolvedProgressFile = isNonEmptyString(
      stateFileOrOptions.progressFile,
    )
      ? path.resolve(stateFileOrOptions.progressFile.trim())
      : path.join(path.dirname(resolvedStateFile), DEFAULT_PROGRESS_FILENAME);

    return {
      stateFilePath: resolvedStateFile,
      progressFilePath: resolvedProgressFile,
    };
  }

  return {
    stateFilePath: path.join(fallbackDir, DEFAULT_STATE_FILENAME),
    progressFilePath: path.join(fallbackDir, DEFAULT_PROGRESS_FILENAME),
  };
}

function writeJsonAtomically(targetPath, data) {
  if (!isNonEmptyString(targetPath)) {
    throw new Error("writeJsonAtomically requires a non-empty target path");
  }

  const resolvedPath = path.resolve(targetPath.trim());
  fs.mkdirSync(path.dirname(resolvedPath), { recursive: true });

  const tempFilePath = `${resolvedPath}.${process.pid}.tmp`;
  const serialized = `${JSON.stringify(data, null, 2)}\n`;

  try {
    fs.writeFileSync(tempFilePath, serialized, "utf8");
    fs.renameSync(tempFilePath, resolvedPath);
  } catch (error) {
    if (fs.existsSync(tempFilePath)) {
      fs.unlinkSync(tempFilePath);
    }
    throw error;
  }

  return resolvedPath;
}

export class StateManager {
  constructor(stateFileOrOptions) {
    const resolved = resolveStatePaths(stateFileOrOptions);
    this.stateFilePath = resolved.stateFilePath;
    this.progressFilePath = resolved.progressFilePath;
  }

  get filePath() {
    return this.stateFilePath;
  }

  load(explicitPath) {
    const targetPath = isNonEmptyString(explicitPath)
      ? path.resolve(explicitPath.trim())
      : this.stateFilePath;

    if (!isNonEmptyString(targetPath) || !fs.existsSync(targetPath)) {
      return createEmptyState();
    }

    try {
      const rawContent = fs.readFileSync(targetPath, "utf8");
      if (!isNonEmptyString(rawContent)) {
        return createEmptyState();
      }

      const parsedContent = JSON.parse(rawContent);
      return normalizeLoadedState(parsedContent);
    } catch {
      return createEmptyState();
    }
  }

  save(data, explicitPath) {
    const targetPath = isNonEmptyString(explicitPath)
      ? path.resolve(explicitPath.trim())
      : this.stateFilePath;

    const normalizedState = normalizeLoadedState(data);
    return writeJsonAtomically(targetPath, normalizedState);
  }

  getPending(dateKey, totalCount) {
    if (!isNonEmptyString(dateKey)) {
      return 0;
    }

    const expectedTotal = Number(totalCount);
    if (!Number.isFinite(expectedTotal) || expectedTotal <= 0) {
      return 0;
    }

    const currentState = this.load();
    const syncedCount = Number(currentState.counts[dateKey.trim()] ?? 0);
    const remaining = Math.floor(expectedTotal) - Math.floor(syncedCount);

    return remaining > 0 ? remaining : 0;
  }

  getPendingMap(calendarMap) {
    const pendingByDate = {};
    if (!isPlainObject(calendarMap)) {
      return pendingByDate;
    }

    const currentState = this.load();
    const sortedDates = Object.keys(calendarMap).sort();

    for (const dateKey of sortedDates) {
      const expectedTotal = Number(calendarMap[dateKey] ?? 0);
      const syncedCount = Number(currentState.counts[dateKey] ?? 0);
      const remaining = Math.floor(expectedTotal) - Math.floor(syncedCount);

      if (Number.isFinite(remaining) && remaining > 0) {
        pendingByDate[dateKey] = remaining;
      }
    }

    return pendingByDate;
  }

  markSynced(dateKey, addedCount = 1) {
    if (!isNonEmptyString(dateKey)) {
      throw new Error("StateManager.markSynced requires a valid dateKey");
    }

    const increment = Number(addedCount);
    if (!Number.isFinite(increment) || increment <= 0) {
      throw new Error("StateManager.markSynced requires a positive addedCount");
    }

    const normalizedDate = dateKey.trim();
    const currentState = this.load();
    const previousCount = Number(currentState.counts[normalizedDate] ?? 0);
    currentState.counts[normalizedDate] =
      Math.floor(previousCount) + Math.floor(increment);
    this.save(currentState);
    return currentState;
  }

  loadProgress() {
    if (
      !isNonEmptyString(this.progressFilePath) ||
      !fs.existsSync(this.progressFilePath)
    ) {
      return createDefaultProgressState();
    }

    try {
      const rawContent = fs.readFileSync(this.progressFilePath, "utf8");
      if (!isNonEmptyString(rawContent)) {
        return createDefaultProgressState();
      }

      const parsedContent = JSON.parse(rawContent);
      if (!isPlainObject(parsedContent)) {
        return createDefaultProgressState();
      }

      return { ...createDefaultProgressState(), ...parsedContent };
    } catch {
      return createDefaultProgressState();
    }
  }

  updateProgress(patch) {
    const currentProgress = this.loadProgress();
    const nextProgress = {
      ...currentProgress,
      ...(isPlainObject(patch) ? patch : {}),
    };
    writeJsonAtomically(this.progressFilePath, nextProgress);
    return nextProgress;
  }
}
