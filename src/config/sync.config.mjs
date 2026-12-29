import path from "node:path";
import {
  DEFAULT_BATCH_SIZE,
  DEFAULT_DATA_DIR,
  DEFAULT_GITLAB_BASE_URL,
  DEFAULT_GITLAB_TIME_ZONE,
  DEFAULT_JITTER_MAX_MINUTES,
  DEFAULT_JITTER_MIN_MINUTES,
  DEFAULT_MIRROR_LOGS_ROOT,
  DEFAULT_MONTH_SPLIT_THRESHOLD,
  DEFAULT_STATE_DIR,
  DEFAULT_TARGET_BRANCH,
} from "./sync-config.constants.mjs";
import { loadEnvironmentVariables } from "./sync-config.env.mjs";
import {
  isNonEmptyString,
  parseBooleanFlag,
  parseNonNegativeInteger,
  parseOptionalHour,
  parsePositiveInteger,
} from "./sync-config.parsers.mjs";
import { validateSyncConfig } from "./sync-config.validator.mjs";

export { loadEnvironmentVariables, validateSyncConfig };

/**
 * Construye una configuración de sincronización pura a partir de un diccionario de entorno.
 *
 * @param {Record<string, string | undefined>} [env=process.env] Variables de entorno.
 * @param {{ cwd?: string, loadDotenv?: boolean, dotenvPath?: string }} [options] Opciones de carga.
 * @returns {Record<string, unknown>} Configuración normalizada.
 */
export function createSyncConfig(env = process.env, options = {}) {
  const cwd = options.cwd ?? process.cwd();
  const effectiveEnv = loadEnvironmentVariables(env, { ...options, cwd });

  const mirrorStateDir = isNonEmptyString(effectiveEnv.MIRROR_STATE_DIR)
    ? path.resolve(cwd, effectiveEnv.MIRROR_STATE_DIR.trim())
    : path.resolve(cwd, ".state");

  const syncJitterMinMinutes = parseNonNegativeInteger(
    effectiveEnv.SYNC_JITTER_MIN_MINUTES,
    DEFAULT_JITTER_MIN_MINUTES,
  );

  const rawJitterMaxMinutes = parseNonNegativeInteger(
    effectiveEnv.SYNC_JITTER_MAX_MINUTES,
    DEFAULT_JITTER_MAX_MINUTES,
  );

  const syncJitterMaxMinutes =
    rawJitterMaxMinutes < syncJitterMinMinutes
      ? syncJitterMinMinutes
      : rawJitterMaxMinutes;

  return {
    mirrorRepoPath: isNonEmptyString(effectiveEnv.MIRROR_REPO_PATH)
      ? effectiveEnv.MIRROR_REPO_PATH.trim()
      : "",
    mirrorStateDir: mirrorStateDir || DEFAULT_STATE_DIR,
    mirrorAuthorEmail: isNonEmptyString(effectiveEnv.MIRROR_AUTHOR_EMAIL)
      ? effectiveEnv.MIRROR_AUTHOR_EMAIL.trim()
      : "",
    mirrorAuthorName: isNonEmptyString(effectiveEnv.MIRROR_AUTHOR_NAME)
      ? effectiveEnv.MIRROR_AUTHOR_NAME.trim()
      : "",
    mirrorLogsRoot: isNonEmptyString(effectiveEnv.MIRROR_LOGS_ROOT)
      ? effectiveEnv.MIRROR_LOGS_ROOT.trim()
      : DEFAULT_MIRROR_LOGS_ROOT,
    mirrorMonthSplitThreshold: parsePositiveInteger(
      effectiveEnv.MIRROR_MONTH_SPLIT_THRESHOLD,
      DEFAULT_MONTH_SPLIT_THRESHOLD,
    ),
    githubRemoteUrl: isNonEmptyString(effectiveEnv.GITHUB_REMOTE_URL)
      ? effectiveEnv.GITHUB_REMOTE_URL.trim()
      : "",
    githubTargetBranch: isNonEmptyString(effectiveEnv.GITHUB_TARGET_BRANCH)
      ? effectiveEnv.GITHUB_TARGET_BRANCH.trim()
      : DEFAULT_TARGET_BRANCH,
    gitlabUsername: isNonEmptyString(effectiveEnv.GITLAB_USERNAME)
      ? effectiveEnv.GITLAB_USERNAME.trim()
      : "",
    gitlabToken: isNonEmptyString(effectiveEnv.GITLAB_TOKEN)
      ? effectiveEnv.GITLAB_TOKEN.trim()
      : "",
    gitlabBaseUrl: isNonEmptyString(effectiveEnv.GITLAB_BASE_URL)
      ? effectiveEnv.GITLAB_BASE_URL.trim().replace(/\/+$/, "")
      : DEFAULT_GITLAB_BASE_URL,
    gitlabTimeZone: isNonEmptyString(effectiveEnv.GITLAB_TIME_ZONE)
      ? effectiveEnv.GITLAB_TIME_ZONE.trim()
      : DEFAULT_GITLAB_TIME_ZONE,
    gitlabCacheFile: isNonEmptyString(effectiveEnv.GITLAB_CACHE_FILE)
      ? path.resolve(cwd, effectiveEnv.GITLAB_CACHE_FILE.trim())
      : path.join(mirrorStateDir, "gitlab-events-cache.json"),
    syncControlDbPath: isNonEmptyString(effectiveEnv.SYNC_CONTROL_DB_PATH)
      ? path.resolve(cwd, effectiveEnv.SYNC_CONTROL_DB_PATH.trim())
      : path.resolve(cwd, ".data", "sync-control.sqlite") ||
        path.join(DEFAULT_DATA_DIR, "sync-control.sqlite"),
    syncControlExportPath: isNonEmptyString(
      effectiveEnv.SYNC_CONTROL_EXPORT_PATH,
    )
      ? path.resolve(cwd, effectiveEnv.SYNC_CONTROL_EXPORT_PATH.trim())
      : path.join(mirrorStateDir, "sync-control-summary.json"),
    syncScheduleExportPath: isNonEmptyString(
      effectiveEnv.SYNC_SCHEDULE_EXPORT_PATH,
    )
      ? path.resolve(cwd, effectiveEnv.SYNC_SCHEDULE_EXPORT_PATH.trim())
      : path.join(mirrorStateDir, "gitlab-schedule.json"),
    syncBatchSize: parsePositiveInteger(
      effectiveEnv.SYNC_BATCH_SIZE,
      DEFAULT_BATCH_SIZE,
    ),
    syncJitterMinMinutes,
    syncJitterMaxMinutes,
    syncActiveStartHour: parseOptionalHour(effectiveEnv.SYNC_ACTIVE_START_HOUR),
    syncActiveEndHour: parseOptionalHour(effectiveEnv.SYNC_ACTIVE_END_HOUR),
    gitSyncQuiet: parseBooleanFlag(effectiveEnv.GIT_SYNC_QUIET, false),
    bitbucketEnabled: parseBooleanFlag(effectiveEnv.BITBUCKET_ENABLED, false),
    bitbucketUsername: isNonEmptyString(effectiveEnv.BITBUCKET_USERNAME)
      ? effectiveEnv.BITBUCKET_USERNAME.trim()
      : "",
    bitbucketToken: isNonEmptyString(effectiveEnv.BITBUCKET_TOKEN)
      ? effectiveEnv.BITBUCKET_TOKEN.trim()
      : "",
    bitbucketWorkspace: isNonEmptyString(effectiveEnv.BITBUCKET_WORKSPACE)
      ? effectiveEnv.BITBUCKET_WORKSPACE.trim()
      : "",
  };
}

export const syncConfig = createSyncConfig(process.env, { loadDotenv: true });

/**
 * Compatibilidad con callers existentes: valida claves sobre el singleton `syncConfig`.
 *
 * @param {string[]} requiredKeys Claves requeridas.
 * @returns {Record<string, unknown>} Configuración global validada.
 */
export function requireSyncConfig(requiredKeys) {
  return validateSyncConfig(syncConfig, requiredKeys);
}
