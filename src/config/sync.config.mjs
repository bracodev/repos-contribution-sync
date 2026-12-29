import fs from "node:fs";
import path from "node:path";
import dotenv from "dotenv";

const DEFAULT_TARGET_BRANCH = "main";
const DEFAULT_GITLAB_BASE_URL =
  "[https://gitlab.com/api/v4](https://gitlab.com/api/v4)";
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

/**
 * Verifica si un valor es un string no vacío tras recortar espacios.
 *
 * @param {unknown} value Valor a evaluar.
 * @returns {boolean} `true` si es string no vacío.
 */
function isNonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

/**
 * Carga variables desde un archivo `.env` sin mutar `process.env` de forma implícita.
 *
 * @param {Record<string, string | undefined>} [env=process.env] Entorno base.
 * @param {{ cwd?: string, loadDotenv?: boolean, dotenvPath?: string }} [options] Opciones de carga.
 * @returns {Record<string, string | undefined>} Entorno efectivo resultante.
 */
export function loadEnvironmentVariables(env = process.env, options = {}) {
  const baseEnv = { ...env };
  const loadDotenv = options.loadDotenv ?? true;

  if (!loadDotenv || baseEnv.DOTENV_CONFIG_PATH === "/dev/null") {
    return baseEnv;
  }

  const cwd = options.cwd ?? process.cwd();
  const rawPath = options.dotenvPath ?? baseEnv.DOTENV_CONFIG_PATH;
  const resolvedDotenvPath = isNonEmptyString(rawPath)
    ? path.resolve(cwd, rawPath.trim())
    : path.resolve(cwd, ".env");

  if (!fs.existsSync(resolvedDotenvPath)) {
    return baseEnv;
  }

  // Se parsea en memoria para no alterar el entorno global en pruebas ni pisar overrides.
  const parsed = dotenv.parse(fs.readFileSync(resolvedDotenvPath, "utf8"));
  return { ...parsed, ...baseEnv };
}

/**
 * Convierte un valor a entero positivo o devuelve un fallback.
 *
 * @param {unknown} value Valor candidato.
 * @param {number} fallbackValue Valor por defecto.
 * @returns {number} Entero positivo.
 */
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

/**
 * Convierte un valor a entero no negativo o devuelve un fallback.
 *
 * @param {unknown} value Valor candidato.
 * @param {number} fallbackValue Valor por defecto.
 * @returns {number} Entero no negativo.
 */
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

/**
 * Convierte un valor a hora válida (0-23) o `null`.
 *
 * @param {unknown} value Valor candidato.
 * @returns {number | null} Hora parseada o `null`.
 */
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

/**
 * Convierte un valor de entorno a booleano con fallback.
 *
 * @param {unknown} value Valor candidato.
 * @param {boolean} [fallbackValue=false] Valor por defecto.
 * @returns {boolean} Booleano normalizado.
 */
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
      : path.join(mirrorStateDir, "sync-control.sqlite"),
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
 * Valida que las claves requeridas existan y no estén vacías en la configuración dada.
 *
 * @param {Record<string, unknown>} config Configuración a validar.
 * @param {string[]} requiredKeys Claves (env o camelCase) requeridas.
 * @returns {Record<string, unknown>} La misma configuración si es válida.
 * @throws {Error} Si falta alguna clave requerida.
 */
export function validateSyncConfig(config, requiredKeys) {
  if (!Array.isArray(requiredKeys) || requiredKeys.length === 0) {
    return config;
  }

  const missingKeys = [];
  for (const rawKey of requiredKeys) {
    const configKey = ENV_TO_CONFIG_KEY[rawKey] ?? rawKey;
    const currentValue = config?.[configKey];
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

  return config;
}

/**
 * Compatibilidad con callers existentes: valida claves sobre el singleton `syncConfig`.
 *
 * @param {string[]} requiredKeys Claves requeridas.
 * @returns {Record<string, unknown>} Configuración global validada.
 */
export function requireSyncConfig(requiredKeys) {
  return validateSyncConfig(syncConfig, requiredKeys);
}
