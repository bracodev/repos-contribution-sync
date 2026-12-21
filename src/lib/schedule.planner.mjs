import fs from "node:fs";
import path from "node:path";
import { syncConfig } from "../config/sync.config.mjs";

const SECONDS_PER_MINUTE = 60;
const MS_PER_SECOND = 1000;
const MS_PER_MINUTE = 60 * MS_PER_SECOND;
const MS_PER_HOUR = 60 * MS_PER_MINUTE;
const MS_PER_DAY = 24 * MS_PER_HOUR;
const MAX_ACTIVE_WINDOW_STEPS = 48 * 60;

function isNonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function readEntryField(entry, camelKey, snakeKey, fallbackValue = "") {
  if (!entry || typeof entry !== "object") {
    return fallbackValue;
  }

  if (entry[camelKey] !== undefined && entry[camelKey] !== null) {
    return entry[camelKey];
  }

  if (entry[snakeKey] !== undefined && entry[snakeKey] !== null) {
    return entry[snakeKey];
  }

  return fallbackValue;
}

function createSeededRandom(seed) {
  let state = Number(seed) >>> 0;
  return () => {
    state += 0x6d2b79f5;
    let mixed = state;
    mixed = Math.imul(mixed ^ (mixed >>> 15), mixed | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

function getLocalClockParts(timestampMs, timeZone) {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });

  const parts = formatter.formatToParts(new Date(timestampMs));
  const year = parts.find((part) => part.type === "year")?.value ?? "1970";
  const month = parts.find((part) => part.type === "month")?.value ?? "01";
  const day = parts.find((part) => part.type === "day")?.value ?? "01";
  const rawHour = Number.parseInt(
    parts.find((part) => part.type === "hour")?.value ?? "0",
    10,
  );
  const minute = Number.parseInt(
    parts.find((part) => part.type === "minute")?.value ?? "0",
    10,
  );
  const hour = rawHour === 24 ? 0 : rawHour;

  return {
    date: `${year}-${month}-${day}`,
    hour,
    minute,
  };
}

function alignToActiveWindow(
  candidateMs,
  activeStartHour,
  activeEndHour,
  timeZone,
) {
  if (
    activeStartHour === null ||
    activeEndHour === null ||
    activeStartHour === undefined ||
    activeEndHour === undefined ||
    activeStartHour >= activeEndHour
  ) {
    return candidateMs;
  }

  let currentMs = candidateMs;
  for (let step = 0; step < MAX_ACTIVE_WINDOW_STEPS; step += 1) {
    const clock = getLocalClockParts(currentMs, timeZone);
    if (clock.hour >= activeStartHour && clock.hour < activeEndHour) {
      return currentMs;
    }

    if (clock.hour < activeStartHour) {
      const minutesToStart = (activeStartHour - clock.hour) * 60 - clock.minute;
      currentMs += Math.max(1, minutesToStart) * MS_PER_MINUTE;
    } else {
      const minutesToMidnight = (24 - clock.hour) * 60 - clock.minute;
      currentMs +=
        Math.max(1, minutesToMidnight + activeStartHour * 60) * MS_PER_MINUTE;
    }
  }

  return currentMs;
}

export function pickRandomJitterSeconds(
  minMinutes = syncConfig.syncJitterMinMinutes,
  maxMinutes = syncConfig.syncJitterMaxMinutes,
  randomFn = Math.random,
) {
  const safeMin = Math.max(0, Number(minMinutes) || 0);
  const safeMax = Math.max(safeMin, Number(maxMinutes) || safeMin);
  const minSeconds = Math.floor(safeMin * SECONDS_PER_MINUTE);
  const maxSeconds = Math.floor(safeMax * SECONDS_PER_MINUTE);

  if (maxSeconds <= minSeconds) {
    return minSeconds;
  }

  const ratio = Math.min(0.999999999, Math.max(0, Number(randomFn())));
  return minSeconds + Math.floor(ratio * (maxSeconds - minSeconds + 1));
}

export function buildSchedulePlan({
  entries,
  startAt = new Date().toISOString(),
  batchSize = syncConfig.syncBatchSize,
  jitterMinMinutes = syncConfig.syncJitterMinMinutes,
  jitterMaxMinutes = syncConfig.syncJitterMaxMinutes,
  activeStartHour = syncConfig.syncActiveStartHour,
  activeEndHour = syncConfig.syncActiveEndHour,
  timeZone = syncConfig.gitlabTimeZone || "America/Caracas",
  seed = null,
  randomFn = null,
} = {}) {
  const orderedEntries = Array.isArray(entries) ? entries : [];
  const safeBatchSize = Math.max(
    1,
    Number.parseInt(String(batchSize), 10) || 15,
  );
  const safeMinMinutes = Math.max(0, Number(jitterMinMinutes) || 0);
  const safeMaxMinutes = Math.max(
    safeMinMinutes,
    Number(jitterMaxMinutes) || safeMinMinutes,
  );

  const normalizedStartHour =
    activeStartHour === null ||
    activeStartHour === undefined ||
    activeStartHour === ""
      ? null
      : Number.parseInt(String(activeStartHour), 10);
  const normalizedEndHour =
    activeEndHour === null ||
    activeEndHour === undefined ||
    activeEndHour === ""
      ? null
      : Number.parseInt(String(activeEndHour), 10);

  const generator =
    typeof randomFn === "function"
      ? randomFn
      : seed !== null && seed !== undefined
        ? createSeededRandom(seed)
        : Math.random;

  const startMs = new Date(startAt).getTime();
  if (Number.isNaN(startMs)) {
    throw new Error(
      `Invalid startAt value for buildSchedulePlan: ${String(startAt)}`,
    );
  }

  const batches = [];
  const assignments = [];
  const dailyMap = new Map();
  let currentRunMs = alignToActiveWindow(
    startMs,
    normalizedStartHour,
    normalizedEndHour,
    timeZone,
  );

  for (
    let offset = 0;
    offset < orderedEntries.length;
    offset += safeBatchSize
  ) {
    const batchItems = orderedEntries.slice(offset, offset + safeBatchSize);
    const batchNumber = batches.length + 1;

    if (batchNumber > 1) {
      const jitterSeconds = pickRandomJitterSeconds(
        safeMinMinutes,
        safeMaxMinutes,
        generator,
      );
      currentRunMs = alignToActiveWindow(
        currentRunMs + jitterSeconds * MS_PER_SECOND,
        normalizedStartHour,
        normalizedEndHour,
        timeZone,
      );
    }

    const plannedRunAt = new Date(currentRunMs).toISOString();
    const localClock = getLocalClockParts(currentRunMs, timeZone);
    const targetPathsSet = new Set();

    for (const item of batchItems) {
      const entryKey = String(readEntryField(item, "entryKey", "entry_key"));
      const targetPath = String(
        readEntryField(item, "targetPath", "target_path"),
      );
      if (isNonEmptyString(targetPath)) {
        targetPathsSet.add(targetPath);
      }

      assignments.push({
        entryKey,
        plannedRunAt,
        plannedBatchNumber: batchNumber,
      });
    }

    const firstItem = batchItems[0];
    const lastItem = batchItems[batchItems.length - 1];

    batches.push({
      batchNumber,
      plannedRunAt,
      localDate: localClock.date,
      entriesCount: batchItems.length,
      firstEntryKey: String(readEntryField(firstItem, "entryKey", "entry_key")),
      lastEntryKey: String(readEntryField(lastItem, "entryKey", "entry_key")),
      firstEventDate: String(
        readEntryField(firstItem, "eventDate", "event_date"),
      ),
      lastEventDate: String(
        readEntryField(lastItem, "eventDate", "event_date"),
      ),
      targetPaths: Array.from(targetPathsSet),
    });

    const dayBucket = dailyMap.get(localClock.date) ?? {
      date: localClock.date,
      batches: 0,
      entries: 0,
    };
    dayBucket.batches += 1;
    dayBucket.entries += batchItems.length;
    dailyMap.set(localClock.date, dayBucket);
  }

  const estimatedStartAt = batches.length > 0 ? batches[0].plannedRunAt : null;
  const estimatedFinishAt =
    batches.length > 0 ? batches[batches.length - 1].plannedRunAt : null;
  const totalSpanMs =
    estimatedStartAt && estimatedFinishAt
      ? Math.max(
          0,
          new Date(estimatedFinishAt).getTime() -
            new Date(estimatedStartAt).getTime(),
        )
      : 0;

  return {
    generatedAt: new Date().toISOString(),
    timeZone,
    batchSize: safeBatchSize,
    jitterMinMinutes: safeMinMinutes,
    jitterMaxMinutes: safeMaxMinutes,
    activeStartHour: normalizedStartHour,
    activeEndHour: normalizedEndHour,
    totalEntries: orderedEntries.length,
    totalBatches: batches.length,
    estimatedStartAt,
    estimatedFinishAt,
    estimatedDurationHours: Number((totalSpanMs / MS_PER_HOUR).toFixed(2)),
    estimatedDurationDays: Number((totalSpanMs / MS_PER_DAY).toFixed(2)),
    dailySummary: Array.from(dailyMap.values()),
    batches,
    assignments,
  };
}

export function exportSchedulePlan(
  plan,
  outputPath = syncConfig.syncScheduleExportPath,
  { includeAssignments = false } = {},
) {
  if (!isNonEmptyString(outputPath)) {
    throw new Error("exportSchedulePlan requires a valid outputPath");
  }

  const resolvedPath = path.resolve(outputPath.trim());
  fs.mkdirSync(path.dirname(resolvedPath), { recursive: true });

  const payload = includeAssignments
    ? plan
    : {
        generatedAt: plan.generatedAt,
        timeZone: plan.timeZone,
        batchSize: plan.batchSize,
        jitterMinMinutes: plan.jitterMinMinutes,
        jitterMaxMinutes: plan.jitterMaxMinutes,
        activeStartHour: plan.activeStartHour,
        activeEndHour: plan.activeEndHour,
        totalEntries: plan.totalEntries,
        totalBatches: plan.totalBatches,
        estimatedStartAt: plan.estimatedStartAt,
        estimatedFinishAt: plan.estimatedFinishAt,
        estimatedDurationHours: plan.estimatedDurationHours,
        estimatedDurationDays: plan.estimatedDurationDays,
        dailySummary: plan.dailySummary,
        batches: plan.batches,
      };

  const tempFilePath = `${resolvedPath}.${process.pid}.tmp`;
  try {
    fs.writeFileSync(
      tempFilePath,
      `${JSON.stringify(payload, null, 2)}\n`,
      "utf8",
    );
    fs.renameSync(tempFilePath, resolvedPath);
  } catch (error) {
    if (fs.existsSync(tempFilePath)) {
      fs.unlinkSync(tempFilePath);
    }
    throw error;
  }

  return resolvedPath;
}
