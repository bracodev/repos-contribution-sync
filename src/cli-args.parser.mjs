import path from "node:path";
import { syncConfig } from "./config/sync.config.mjs";
import {
  consumeJitterFlag,
  normalizeJitterRange,
} from "./lib/jitter-options.util.mjs";

const DATE_ONLY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const ACTIVE_HOURS_PATTERN = /^(\d{1,2})-(\d{1,2})$/;
const DEFAULT_INSPECT_LIMIT = 20;

function isNonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function parsePositiveIntOption(optionName, rawValue) {
  const parsedValue = Number.parseInt(String(rawValue), 10);
  if (!Number.isFinite(parsedValue) || parsedValue <= 0) {
    throw new Error(`Invalid positive integer for ${optionName}: ${rawValue}`);
  }
  return parsedValue;
}

function parseNonNegativeIntOption(optionName, rawValue) {
  const parsedValue = Number.parseInt(String(rawValue), 10);
  if (!Number.isFinite(parsedValue) || parsedValue < 0) {
    throw new Error(
      `Invalid non-negative integer for ${optionName}: ${rawValue}`,
    );
  }
  return parsedValue;
}

function parseDateOption(optionName, rawValue) {
  if (!isNonEmptyString(rawValue) || !DATE_ONLY_PATTERN.test(rawValue.trim())) {
    throw new Error(
      `Invalid date for ${optionName}: ${rawValue} (expected YYYY-MM-DD)`,
    );
  }
  return rawValue.trim();
}

function parseActiveHoursOption(rawValue) {
  if (!isNonEmptyString(rawValue)) {
    throw new Error(
      "Option --active-hours requires a value such as 08-22 or off",
    );
  }

  const normalizedValue = rawValue.trim().toLowerCase();
  if (
    normalizedValue === "off" ||
    normalizedValue === "none" ||
    normalizedValue === "24h"
  ) {
    return { activeStartHour: null, activeEndHour: null };
  }

  const matchedRange = normalizedValue.match(ACTIVE_HOURS_PATTERN);
  if (!matchedRange) {
    throw new Error(
      `Invalid --active-hours format: ${rawValue} (expected HH-HH or off)`,
    );
  }

  const startHour = Number.parseInt(matchedRange[1], 10);
  const endHour = Number.parseInt(matchedRange[2], 10);
  if (
    startHour < 0 ||
    startHour > 23 ||
    endHour < 1 ||
    endHour > 24 ||
    startHour >= endHour
  ) {
    throw new Error(`Invalid --active-hours bounds: ${rawValue}`);
  }

  return { activeStartHour: startHour, activeEndHour: endHour };
}

function consumeOptionValue(argv, index, optionName, inlineValue) {
  if (inlineValue !== undefined) {
    return { value: inlineValue, nextIndex: index };
  }

  const nextArgument = argv[index + 1];
  if (nextArgument === undefined || nextArgument.startsWith("-")) {
    throw new Error(`Option ${optionName} requires a value`);
  }

  return { value: nextArgument, nextIndex: index + 1 };
}

function consumeOptionalPath(argv, index, inlineValue, fallbackPath) {
  if (inlineValue !== undefined && isNonEmptyString(inlineValue)) {
    return { value: inlineValue.trim(), nextIndex: index };
  }

  const nextArgument = argv[index + 1];
  if (nextArgument !== undefined && !nextArgument.startsWith("-")) {
    return { value: nextArgument.trim(), nextIndex: index + 1 };
  }

  return { value: fallbackPath, nextIndex: index };
}

export function parseCliArgs(argv, config = syncConfig) {
  const effectiveConfig = config ?? syncConfig;
  const parsedOptions = {
    target: null,
    help: false,
    dryRun: false,
    refresh: false,
    plan: false,
    status: false,
    syncBatch: false,
    inspect: false,
    respectSchedule: false,
    noPush: false,
    showLayout: false,
    includeAssignments: false,
    countPushCommits: true,
    batchSize: effectiveConfig.syncBatchSize,
    since: null,
    until: null,
    jitterMinMinutes: effectiveConfig.syncJitterMinMinutes,
    jitterMaxMinutes: effectiveConfig.syncJitterMaxMinutes,
    jitterEnabled: true,
    activeStartHour: effectiveConfig.syncActiveStartHour,
    activeEndHour: effectiveConfig.syncActiveEndHour,
    startAt: null,
    seed: null,
    limit: DEFAULT_INSPECT_LIMIT,
    exportPath: null,
    exportControlRequested: false,
    exportControlPath: effectiveConfig.syncControlExportPath,
    exportScheduleRequested: false,
    exportSchedulePath: effectiveConfig.syncScheduleExportPath,
  };

  const jitterState = {
    minMinutes: parsedOptions.jitterMinMinutes,
    maxMinutes: parsedOptions.jitterMaxMinutes,
    enabled: true,
    explicit: false,
  };

  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index];
    if (!token.startsWith("-")) {
      if (!parsedOptions.target) {
        parsedOptions.target = token;
        continue;
      }
      throw new Error(`Unexpected positional argument: ${token}`);
    }

    const equalIndex = token.indexOf("=");
    const flag = equalIndex === -1 ? token : token.slice(0, equalIndex);
    const inlineValue =
      equalIndex === -1 ? undefined : token.slice(equalIndex + 1);

    const jitterResult = consumeJitterFlag({
      argv,
      index,
      flag,
      inlineValue,
      state: jitterState,
    });
    if (jitterResult.matched) {
      index = jitterResult.nextIndex;
      continue;
    }

    switch (flag) {
      case "--help":
      case "-h":
        parsedOptions.help = true;
        break;
      case "--dry-run":
        parsedOptions.dryRun = true;
        break;
      case "--refresh":
        parsedOptions.refresh = true;
        break;
      case "--plan":
        parsedOptions.plan = true;
        break;
      case "--status":
        parsedOptions.status = true;
        break;
      case "--sync-batch":
        parsedOptions.syncBatch = true;
        break;
      case "--inspect":
        parsedOptions.inspect = true;
        break;
      case "--respect-schedule":
        parsedOptions.respectSchedule = true;
        break;
      case "--no-push":
        parsedOptions.noPush = true;
        break;
      case "--show-layout":
        parsedOptions.showLayout = true;
        break;
      case "--include-assignments":
        parsedOptions.includeAssignments = true;
        break;
      case "--count-events":
        parsedOptions.countPushCommits = false;
        break;
      case "--batch-size": {
        const optionResult = consumeOptionValue(argv, index, flag, inlineValue);
        parsedOptions.batchSize = parsePositiveIntOption(
          flag,
          optionResult.value,
        );
        index = optionResult.nextIndex;
        break;
      }
      case "--since": {
        const optionResult = consumeOptionValue(argv, index, flag, inlineValue);
        parsedOptions.since = parseDateOption(flag, optionResult.value);
        index = optionResult.nextIndex;
        break;
      }
      case "--until": {
        const optionResult = consumeOptionValue(argv, index, flag, inlineValue);
        parsedOptions.until = parseDateOption(flag, optionResult.value);
        index = optionResult.nextIndex;
        break;
      }
      case "--active-hours": {
        const optionResult = consumeOptionValue(argv, index, flag, inlineValue);
        const parsedWindow = parseActiveHoursOption(optionResult.value);
        parsedOptions.activeStartHour = parsedWindow.activeStartHour;
        parsedOptions.activeEndHour = parsedWindow.activeEndHour;
        index = optionResult.nextIndex;
        break;
      }
      case "--start-at": {
        const optionResult = consumeOptionValue(argv, index, flag, inlineValue);
        const parsedTimestamp = new Date(optionResult.value);
        if (Number.isNaN(parsedTimestamp.getTime())) {
          throw new Error(
            `Invalid timestamp for --start-at: ${optionResult.value}`,
          );
        }
        parsedOptions.startAt = parsedTimestamp.toISOString();
        index = optionResult.nextIndex;
        break;
      }
      case "--seed": {
        const optionResult = consumeOptionValue(argv, index, flag, inlineValue);
        parsedOptions.seed = parseNonNegativeIntOption(
          flag,
          optionResult.value,
        );
        index = optionResult.nextIndex;
        break;
      }
      case "--limit": {
        const optionResult = consumeOptionValue(argv, index, flag, inlineValue);
        parsedOptions.limit = parsePositiveIntOption(flag, optionResult.value);
        index = optionResult.nextIndex;
        break;
      }
      case "--export": {
        const optionResult = consumeOptionValue(argv, index, flag, inlineValue);
        parsedOptions.exportPath = path.resolve(optionResult.value.trim());
        index = optionResult.nextIndex;
        break;
      }
      case "--export-control": {
        const optionResult = consumeOptionalPath(
          argv,
          index,
          inlineValue,
          effectiveConfig.syncControlExportPath,
        );
        parsedOptions.exportControlRequested = true;
        parsedOptions.exportControlPath = path.resolve(optionResult.value);
        index = optionResult.nextIndex;
        break;
      }
      case "--export-schedule": {
        const optionResult = consumeOptionalPath(
          argv,
          index,
          inlineValue,
          effectiveConfig.syncScheduleExportPath,
        );
        parsedOptions.exportScheduleRequested = true;
        parsedOptions.exportSchedulePath = path.resolve(optionResult.value);
        index = optionResult.nextIndex;
        break;
      }
      default:
        throw new Error(`Unknown option: ${flag}`);
    }
  }

  const normalizedRange = normalizeJitterRange(
    jitterState.minMinutes,
    jitterState.maxMinutes,
  );
  parsedOptions.jitterMinMinutes = normalizedRange.minMinutes;
  parsedOptions.jitterMaxMinutes = normalizedRange.maxMinutes;
  parsedOptions.jitterEnabled = jitterState.enabled;

  if (
    parsedOptions.since &&
    parsedOptions.until &&
    parsedOptions.since > parsedOptions.until
  ) {
    throw new Error(
      `Invalid date range: --since (${parsedOptions.since}) is after --until (${parsedOptions.until})`,
    );
  }

  return parsedOptions;
}
