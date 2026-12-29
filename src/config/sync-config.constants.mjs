import path from "node:path";

export const DEFAULT_TARGET_BRANCH = "main";
export const DEFAULT_GITLAB_BASE_URL = "https://gitlab.com/api/v4";
export const DEFAULT_GITLAB_TIME_ZONE = "America/Caracas";
export const DEFAULT_MIRROR_LOGS_ROOT = "gitlab-contributions";
export const DEFAULT_MONTH_SPLIT_THRESHOLD = 200;
export const DEFAULT_BATCH_SIZE = 15;
export const DEFAULT_JITTER_MIN_MINUTES = 10;
export const DEFAULT_JITTER_MAX_MINUTES = 30;
export const DEFAULT_STATE_DIR = path.resolve(process.cwd(), ".state");
export const DEFAULT_DATA_DIR = path.resolve(process.cwd(), ".data");

export const ENV_TO_CONFIG_KEY = {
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
