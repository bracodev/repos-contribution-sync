import fs from "node:fs";
import path from "node:path";
import dotenv from "dotenv";

const DEFAULT_TARGET_BRANCH = "main";
const DEFAULT_GITLAB_BASE_URL = "https://gitlab.com/api/v4";
const DEFAULT_GITLAB_TIME_ZONE = "America/Caracas";
const DEFAULT_MIRROR_LOGS_ROOT = "gitlab-contributions";
const DEFAULT_MONTH_SPLIT_THRESHOLD = 200;
const DEFAULT_BATCH_SIZE = 15;
const DEFAULT_JITTER_MIN_MINUTES = 10;
const DEFAULT_JITTER_MAX_MINUTES = 30;
const DEFAULT_STATE_DIR = path.resolve(process.cwd(), ".state");

const ENV_TO_CONFIG_KEY = {
  MIRROR_REPO_PATH: "mirrorRepoPath",
  MIRROR_STATE_DIR: "mirrorStateDir",
  MIRROR_AUTHOR_EMAIL: "mirrorAuthorEmail",
  MIRROR_AUTHOR_NAME: "mirrorAuthorName",
  MIRROR_LOGS_ROOT: "mirrorLogsRoot",
  MIRROR_MONTH_SPLIT_THRESHOLD: "mirrorMonthSplitThreshold",
  GITHUB_REMOTE_URL: "githubRemoteUrl",
  GITHUB_TARGET_BRANCH: "githubTargetBranch",
  GITLAB_USERNAME: "gitlabUsername",
  GITLAB_TOKEN: "gitlabToken",
  GITLAB_BASE_URL: "gitlabBaseUrl",
  GITLAB_TIME_ZONE: "gitlabTimeZone",
  GITLAB_CACHE_FILE: "gitlabCacheFile",
  SYNC_CONTROL_DB_PATH: "syncControlDbPath",
  SYNC_CONTROL_EXPORT_PATH: "syncControlExportPath",
  SYNC_SCHEDULE_EXPORT_PATH: "syncScheduleExportPath",
  SYNC_BATCH_SIZE: "syncBatchSize",
  SYNC_JITTER_MIN_MINUTES: "syncJitterMinMinutes",
  SYNC_JITTER_MAX_MINUTES: "syncJitterMaxMinutes",
  SYNC_ACTIVE_START_HOUR: "syncActiveStartHour",
  SYNC_ACTIVE_END_HOUR: "syncActiveEndHour",
  GIT_SYNC_QUIET: "gitSyncQuiet",
  BITBUCKET_ENABLED: "bitbucketEnabled",
  BITBUCKET_USERNAME: "bitbucketUsername",
  BITBUCKET_TOKEN: "bitbucketToken",
  BITBUCKET_WORKSPACE: "bitbucketWorkspace",
};

function isNonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function loadEnvironmentVariables() {
  const dotenvConfigPath = process.env.DOTENV_CONFIG_PATH;
  if (dotenvConfigPath === "/dev/null") {
    return;
  }

  const resolvedDotenvPath = isNonEmptyString(dotenvConfigPath)
    ? path.resolve(dotenvConfigPath.trim())
    : path.resolve(process.cwd(), ".env");

  if (fs.existsSync(resolvedDotenvPath)) {
    dotenv.config({ path: resolvedDotenvPath });
  }
}

function parsePositiveInteger(value, fallbackValue) {
  if (!isNonEmptyString(value)) {
    return fallbackValue;
  }

  const parsedValue = Number.parseInt(value.trim(), 10);
  if (!Number.isFinite(parsedValue) || parsedValue <= 0) {
    return fallbackValue;
  }

  return parsedValue;
}

function parseNonNegativeInteger(value, fallbackValue) {
  if (!isNonEmptyString(value)) {
    return fallbackValue;
  }

  const parsedValue = Number.parseInt(value.trim(), 10);
  if (!Number.isFinite(parsedValue) || parsedValue < 0) {
    return fallbackValue;
  }

  return parsedValue;
}

function parseOptionalHour(value) {
  if (!isNonEmptyString(value)) {
    return null;
  }

  const parsedHour = Number.parseInt(value.trim(), 10);
  if (!Number.isFinite(parsedHour) || parsedHour < 0 || parsedHour > 23) {
    return null;
  }

  return parsedHour;
}

function parseBooleanFlag(value, fallbackValue = false) {
  if (!isNonEmptyString(value)) {
    return fallbackValue;
  }

  const normalizedValue = value.trim().toLowerCase();
  if (
    normalizedValue === "true" ||
    normalizedValue === "1" ||
    normalizedValue === "yes"
  ) {
    return true;
  }

  if (
    normalizedValue === "false" ||
    normalizedValue === "0" ||
    normalizedValue === "no"
  ) {
    return false;
  }

  return fallbackValue;
}

function buildSyncConfig() {
  const mirrorStateDir = isNonEmptyString(process.env.MIRROR_STATE_DIR)
    ? path.resolve(process.env.MIRROR_STATE_DIR.trim())
    : DEFAULT_STATE_DIR;

  const syncJitterMinMinutes = parseNonNegativeInteger(
    process.env.SYNC_JITTER_MIN_MINUTES,
    DEFAULT_JITTER_MIN_MINUTES,
  );

  const rawJitterMaxMinutes = parseNonNegativeInteger(
    process.env.SYNC_JITTER_MAX_MINUTES,
    DEFAULT_JITTER_MAX_MINUTES,
  );

  const syncJitterMaxMinutes =
    rawJitterMaxMinutes < syncJitterMinMinutes
      ? syncJitterMinMinutes
      : rawJitterMaxMinutes;

  return {
    mirrorRepoPath: isNonEmptyString(process.env.MIRROR_REPO_PATH)
      ? process.env.MIRROR_REPO_PATH.trim()
      : "",
    mirrorStateDir,
    mirrorAuthorEmail: isNonEmptyString(process.env.MIRROR_AUTHOR_EMAIL)
      ? process.env.MIRROR_AUTHOR_EMAIL.trim()
      : "",
    mirrorAuthorName: isNonEmptyString(process.env.MIRROR_AUTHOR_NAME)
      ? process.env.MIRROR_AUTHOR_NAME.trim()
      : "",
    mirrorLogsRoot: isNonEmptyString(process.env.MIRROR_LOGS_ROOT)
      ? process.env.MIRROR_LOGS_ROOT.trim()
      : DEFAULT_MIRROR_LOGS_ROOT,
    mirrorMonthSplitThreshold: parsePositiveInteger(
      process.env.MIRROR_MONTH_SPLIT_THRESHOLD,
      DEFAULT_MONTH_SPLIT_THRESHOLD,
    ),
    githubRemoteUrl: isNonEmptyString(process.env.GITHUB_REMOTE_URL)
      ? process.env.GITHUB_REMOTE_URL.trim()
      : "",
    githubTargetBranch: isNonEmptyString(process.env.GITHUB_TARGET_BRANCH)
      ? process.env.GITHUB_TARGET_BRANCH.trim()
      : DEFAULT_TARGET_BRANCH,
    gitlabUsername: isNonEmptyString(process.env.GITLAB_USERNAME)
      ? process.env.GITLAB_USERNAME.trim()
      : "",
    gitlabToken: isNonEmptyString(process.env.GITLAB_TOKEN)
      ? process.env.GITLAB_TOKEN.trim()
      : "",
    gitlabBaseUrl: isNonEmptyString(process.env.GITLAB_BASE_URL)
      ? process.env.GITLAB_BASE_URL.trim().replace(/\/+$/, "")
      : DEFAULT_GITLAB_BASE_URL,
    gitlabTimeZone: isNonEmptyString(process.env.GITLAB_TIME_ZONE)
      ? process.env.GITLAB_TIME_ZONE.trim()
      : DEFAULT_GITLAB_TIME_ZONE,
    gitlabCacheFile: isNonEmptyString(process.env.GITLAB_CACHE_FILE)
      ? path.resolve(process.env.GITLAB_CACHE_FILE.trim())
      : path.join(mirrorStateDir, "gitlab-events-cache.json"),
    syncControlDbPath: isNonEmptyString(process.env.SYNC_CONTROL_DB_PATH)
      ? path.resolve(process.env.SYNC_CONTROL_DB_PATH.trim())
      : path.join(mirrorStateDir, "sync-control.sqlite"),
    syncControlExportPath: isNonEmptyString(
      process.env.SYNC_CONTROL_EXPORT_PATH,
    )
      ? path.resolve(process.env.SYNC_CONTROL_EXPORT_PATH.trim())
      : path.join(mirrorStateDir, "sync-control-summary.json"),
    syncScheduleExportPath: isNonEmptyString(
      process.env.SYNC_SCHEDULE_EXPORT_PATH,
    )
      ? path.resolve(process.env.SYNC_SCHEDULE_EXPORT_PATH.trim())
      : path.join(mirrorStateDir, "gitlab-schedule.json"),
    syncBatchSize: parsePositiveInteger(
      process.env.SYNC_BATCH_SIZE,
      DEFAULT_BATCH_SIZE,
    ),
    syncJitterMinMinutes,
    syncJitterMaxMinutes,
    syncActiveStartHour: parseOptionalHour(process.env.SYNC_ACTIVE_START_HOUR),
    syncActiveEndHour: parseOptionalHour(process.env.SYNC_ACTIVE_END_HOUR),
    gitSyncQuiet: parseBooleanFlag(process.env.GIT_SYNC_QUIET, false),
    bitbucketEnabled: parseBooleanFlag(process.env.BITBUCKET_ENABLED, false),
    bitbucketUsername: isNonEmptyString(process.env.BITBUCKET_USERNAME)
      ? process.env.BITBUCKET_USERNAME.trim()
      : "",
    bitbucketToken: isNonEmptyString(process.env.BITBUCKET_TOKEN)
      ? process.env.BITBUCKET_TOKEN.trim()
      : "",
    bitbucketWorkspace: isNonEmptyString(process.env.BITBUCKET_WORKSPACE)
      ? process.env.BITBUCKET_WORKSPACE.trim()
      : "",
  };
}

loadEnvironmentVariables();

export const syncConfig = buildSyncConfig();

export function requireSyncConfig(requiredKeys) {
  if (!Array.isArray(requiredKeys) || requiredKeys.length === 0) {
    return syncConfig;
  }

  const missingKeys = [];
  for (const rawKey of requiredKeys) {
    const configKey = ENV_TO_CONFIG_KEY[rawKey] ?? rawKey;
    const currentValue = syncConfig[configKey];
    const isMissing =
      currentValue === undefined ||
      currentValue === null ||
      (typeof currentValue === "string" && currentValue.trim().length === 0);

    if (isMissing) {
      missingKeys.push(rawKey);
    }
  }

  if (missingKeys.length > 0) {
    throw new Error(
      `Missing required sync configuration: ${missingKeys.join(", ")}`,
    );
  }

  return syncConfig;
}
