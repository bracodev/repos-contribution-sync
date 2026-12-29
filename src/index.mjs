import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { syncConfig, validateSyncConfig } from "./config/sync.config.mjs";
import { GitLabCalendarSync } from "./fetchers/gitlab-calendar.sync.mjs";
import { GitCommander } from "./lib/git.commander.mjs";
import {
  consumeJitterFlag,
  normalizeJitterRange,
} from "./lib/jitter-options.util.mjs";
import {
  MirrorLogWriter,
  summarizeMonthLayout,
} from "./lib/mirror-log.writer.mjs";
import {
  buildSchedulePlan,
  exportSchedulePlan,
} from "./lib/schedule.planner.mjs";
import { StateManager } from "./lib/state.manager.mjs";
import { SyncControlStore } from "./lib/sync-control.store.mjs";

const DATE_ONLY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const ACTIVE_HOURS_PATTERN = /^(\d{1,2})-(\d{1,2})$/;
const VALID_TARGETS = new Set(["gitlab", "all", "gitlab-events"]);
const DEFAULT_INSPECT_LIMIT = 20;
const MAX_DRY_RUN_DATES_INLINE = 20;
const MAX_RECENT_RUNS_PRINTED = 5;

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
 * Imprime la ayuda del CLI en stdout.
 *
 * @returns {void}
 */
function printUsage() {
  const lines = [
    "Usage: node src/index.mjs <target> [options]",
    "",
    "Targets:",
    "  gitlab                 Sync GitLab activity incrementally (or combine with flags)",
    "  all                    Run enabled GitLab sync flow",
    "  gitlab-events          Inspect sanitized GitLab events and cache status",
    "",
    "Options:",
    "  --dry-run              Simulate action without committing, pushing, or updating sync state",
    "  --refresh              Force refetch of GitLab events API and update local JSON cache",
    "  --plan                 Generate batch schedule in SQLite and export schedule JSON",
    "  --status               Show SQLite progress summary and recent runs",
    "  --sync-batch           Execute next incremental batch (default for gitlab target)",
    "  --batch-size <n>       Entries per batch (default from SYNC_BATCH_SIZE)",
    "  --since <YYYY-MM-DD>   Filter entries from date (inclusive)",
    "  --until <YYYY-MM-DD>   Filter entries until date (inclusive)",
    "  --jitter-min <min>     Minimum jitter minutes for --plan",
    "  --jitter-max <min>     Maximum jitter minutes for --plan",
    "  --active-hours <H-H>   Active window in local timezone (e.g. 08-22 or off)",
    "  --start-at <ISO>       Schedule start timestamp for --plan",
    "  --seed <n>             Deterministic random seed for --plan",
    "  --respect-schedule     Only pick entries whose planned_run_at <= now",
    "  --no-push              Create local batch commits without pushing to remote",
    "  --inspect              Inspect GitLab events (alias for gitlab-events)",
    "  --limit <n>            Sample size for --inspect (default 20)",
    "  --export <path>        Export normalized GitLab calendar JSON",
    "  --export-control [p]   Export SQLite control summary JSON",
    "  --export-schedule [p]  Export schedule JSON",
    "  --include-assignments  Include flat entry assignments in exported schedule JSON",
    "  --show-layout          Print YYYY/MM-month layout (single README vs weekly files)",
    "  --count-events         Count each GitLab event as 1 instead of push_data.commit_count",
    "  --help, -h             Show this help message",
  ];

  console.log(lines.join("\n"));
}

/**
 * Parsea una opción entera positiva.
 *
 * @param {string} name Nombre de la opción.
 * @param {unknown} rawValue Valor recibido.
 * @returns {number} Entero positivo.
 */
function parsePositiveIntOption(name, rawValue) {
  const parsed = Number.parseInt(String(rawValue), 10);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    throw new Error(`Invalid positive integer for ${name}: ${rawValue}`);
  }
  return parsed;
}

/**
 * Parsea una opción entera no negativa.
 *
 * @param {string} name Nombre de la opción.
 * @param {unknown} rawValue Valor recibido.
 * @returns {number} Entero no negativo.
 */
function parseNonNegativeIntOption(name, rawValue) {
  const parsed = Number.parseInt(String(rawValue), 10);
  if (!Number.isFinite(parsed) || parsed < 0) {
    throw new Error(`Invalid non-negative integer for ${name}: ${rawValue}`);
  }
  return parsed;
}

/**
 * Parsea una fecha `YYYY-MM-DD`.
 *
 * @param {string} name Nombre de la opción.
 * @param {unknown} rawValue Valor recibido.
 * @returns {string} Fecha validada.
 */
function parseDateOption(name, rawValue) {
  if (!isNonEmptyString(rawValue) || !DATE_ONLY_PATTERN.test(rawValue.trim())) {
    throw new Error(
      `Invalid date for ${name}: ${rawValue} (expected YYYY-MM-DD)`,
    );
  }
  return rawValue.trim();
}

/**
 * Parsea el rango horario `--active-hours`.
 *
 * @param {unknown} rawValue Valor recibido.
 * @returns {{ activeStartHour: number | null, activeEndHour: number | null }} Ventana horaria.
 */
function parseActiveHoursOption(rawValue) {
  if (!isNonEmptyString(rawValue)) {
    throw new Error(
      "Option --active-hours requires a value such as 08-22 or off",
    );
  }

  const normalized = rawValue.trim().toLowerCase();
  if (normalized === "off" || normalized === "none" || normalized === "24h") {
    return { activeStartHour: null, activeEndHour: null };
  }

  const match = normalized.match(ACTIVE_HOURS_PATTERN);
  if (!match) {
    throw new Error(
      `Invalid --active-hours format: ${rawValue} (expected HH-HH or off)`,
    );
  }

  const startHour = Number.parseInt(match[1], 10);
  const endHour = Number.parseInt(match[2], 10);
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

/**
 * Consume el valor obligatorio de una opción (`--flag val` o `--flag=val`).
 *
 * @param {string[]} argv Argumentos completos.
 * @param {number} index Índice actual.
 * @param {string} optionName Nombre de la opción.
 * @param {string | undefined} inlineValue Valor inline tras `=`.
 * @returns {{ value: string, nextIndex: number }} Valor e índice actualizado.
 */
function consumeOptionValue(argv, index, optionName, inlineValue) {
  if (inlineValue !== undefined) {
    return { value: inlineValue, nextIndex: index };
  }

  const nextArg = argv[index + 1];
  if (nextArg === undefined || nextArg.startsWith("-")) {
    throw new Error(`Option ${optionName} requires a value`);
  }

  return { value: nextArg, nextIndex: index + 1 };
}

/**
 * Consume una ruta opcional para flags tipo `--export-control [path]`.
 *
 * @param {string[]} argv Argumentos completos.
 * @param {number} index Índice actual.
 * @param {string | undefined} inlineValue Valor inline tras `=`.
 * @param {string} fallbackPath Ruta por defecto.
 * @returns {{ value: string, nextIndex: number }} Ruta e índice actualizado.
 */
function consumeOptionalPath(argv, index, inlineValue, fallbackPath) {
  if (inlineValue !== undefined && isNonEmptyString(inlineValue)) {
    return { value: inlineValue.trim(), nextIndex: index };
  }

  const nextArg = argv[index + 1];
  if (nextArg !== undefined && !nextArg.startsWith("-")) {
    return { value: nextArg.trim(), nextIndex: index + 1 };
  }

  return { value: fallbackPath, nextIndex: index };
}

/**
 * Parsea y valida los argumentos de línea de comandos para el CLI.
 *
 * @param {string[]} argv Argumentos sin `node` ni ruta del script.
 * @returns {Record<string, unknown>} Opciones normalizadas.
 */
function parseCliArgs(argv) {
  const options = {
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
    batchSize: syncConfig.syncBatchSize,
    since: null,
    until: null,
    jitterMinMinutes: syncConfig.syncJitterMinMinutes,
    jitterMaxMinutes: syncConfig.syncJitterMaxMinutes,
    jitterEnabled: true,
    activeStartHour: syncConfig.syncActiveStartHour,
    activeEndHour: syncConfig.syncActiveEndHour,
    startAt: null,
    seed: null,
    limit: DEFAULT_INSPECT_LIMIT,
    exportPath: null,
    exportControlRequested: false,
    exportControlPath: syncConfig.syncControlExportPath,
    exportScheduleRequested: false,
    exportSchedulePath: syncConfig.syncScheduleExportPath,
  };

  // Estado compartido para flags de jitter en CLI y wrapper.
  const jitterState = {
    minMinutes: options.jitterMinMinutes,
    maxMinutes: options.jitterMaxMinutes,
    enabled: true,
    explicit: false,
  };

  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index];
    if (!token.startsWith("-")) {
      if (!options.target) {
        options.target = token;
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
        options.help = true;
        break;
      case "--dry-run":
        options.dryRun = true;
        break;
      case "--refresh":
        options.refresh = true;
        break;
      case "--plan":
        options.plan = true;
        break;
      case "--status":
        options.status = true;
        break;
      case "--sync-batch":
        options.syncBatch = true;
        break;
      case "--inspect":
        options.inspect = true;
        break;
      case "--respect-schedule":
        options.respectSchedule = true;
        break;
      case "--no-push":
        options.noPush = true;
        break;
      case "--show-layout":
        options.showLayout = true;
        break;
      case "--include-assignments":
        options.includeAssignments = true;
        break;
      case "--count-events":
        options.countPushCommits = false;
        break;
      case "--batch-size": {
        const result = consumeOptionValue(argv, index, flag, inlineValue);
        options.batchSize = parsePositiveIntOption(flag, result.value);
        index = result.nextIndex;
        break;
      }
      case "--since": {
        const result = consumeOptionValue(argv, index, flag, inlineValue);
        options.since = parseDateOption(flag, result.value);
        index = result.nextIndex;
        break;
      }
      case "--until": {
        const result = consumeOptionValue(argv, index, flag, inlineValue);
        options.until = parseDateOption(flag, result.value);
        index = result.nextIndex;
        break;
      }
      case "--active-hours": {
        const result = consumeOptionValue(argv, index, flag, inlineValue);
        const parsedWindow = parseActiveHoursOption(result.value);
        options.activeStartHour = parsedWindow.activeStartHour;
        options.activeEndHour = parsedWindow.activeEndHour;
        index = result.nextIndex;
        break;
      }
      case "--start-at": {
        const result = consumeOptionValue(argv, index, flag, inlineValue);
        const parsedDate = new Date(result.value);
        if (Number.isNaN(parsedDate.getTime())) {
          throw new Error(`Invalid timestamp for --start-at: ${result.value}`);
        }
        options.startAt = parsedDate.toISOString();
        index = result.nextIndex;
        break;
      }
      case "--seed": {
        const result = consumeOptionValue(argv, index, flag, inlineValue);
        options.seed = parseNonNegativeIntOption(flag, result.value);
        index = result.nextIndex;
        break;
      }
      case "--limit": {
        const result = consumeOptionValue(argv, index, flag, inlineValue);
        options.limit = parsePositiveIntOption(flag, result.value);
        index = result.nextIndex;
        break;
      }
      case "--export": {
        const result = consumeOptionValue(argv, index, flag, inlineValue);
        options.exportPath = path.resolve(result.value.trim());
        index = result.nextIndex;
        break;
      }
      case "--export-control": {
        const result = consumeOptionalPath(
          argv,
          index,
          inlineValue,
          syncConfig.syncControlExportPath,
        );
        options.exportControlRequested = true;
        options.exportControlPath = path.resolve(result.value);
        index = result.nextIndex;
        break;
      }
      case "--export-schedule": {
        const result = consumeOptionalPath(
          argv,
          index,
          inlineValue,
          syncConfig.syncScheduleExportPath,
        );
        options.exportScheduleRequested = true;
        options.exportSchedulePath = path.resolve(result.value);
        index = result.nextIndex;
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
  options.jitterMinMinutes = normalizedRange.minMinutes;
  options.jitterMaxMinutes = normalizedRange.maxMinutes;
  options.jitterEnabled = jitterState.enabled;

  if (options.since && options.until && options.since > options.until) {
    throw new Error(
      `Invalid date range: --since (${options.since}) is after --until (${options.until})`,
    );
  }

  return options;
}

/**
 * Crea el gestor de estado JSON de GitLab.
 *
 * @returns {StateManager} Instancia configurada.
 */
function createGitLabStateManager() {
  return new StateManager(
    path.join(syncConfig.mirrorStateDir, "gitlab-state.json"),
  );
}

/**
 * Crea el sincronizador de eventos de GitLab.
 *
 * @param {StateManager} stateManager Gestor de estado asociado.
 * @returns {GitLabCalendarSync} Instancia configurada.
 */
function createGitLabSyncer(stateManager) {
  validateSyncConfig(syncConfig, ["GITLAB_USERNAME"]);
  return new GitLabCalendarSync({
    username: syncConfig.gitlabUsername,
    token: syncConfig.gitlabToken,
    baseUrl: syncConfig.gitlabBaseUrl,
    timeZone: syncConfig.gitlabTimeZone,
    stateManager,
    cacheFile: syncConfig.gitlabCacheFile,
    logsRoot: syncConfig.mirrorLogsRoot,
    monthSplitThreshold: syncConfig.mirrorMonthSplitThreshold,
  });
}

/**
 * Imprime el resumen del layout mensual de bitácoras.
 *
 * @param {Array<Record<string, unknown>>} entries Entradas expandidas.
 * @returns {void}
 */
function printMonthlyLayout(entries) {
  const layout = summarizeMonthLayout(entries, {
    logsRoot: syncConfig.mirrorLogsRoot,
    monthSplitThreshold: syncConfig.mirrorMonthSplitThreshold,
  });

  if (layout.length === 0) {
    console.log("Monthly layout: no entries");
    return;
  }

  const splitMonths = layout.filter((item) => item.splitByWeek).length;
  console.log(
    `Monthly layout: ${layout.length} months (${splitMonths} split by week, threshold=${syncConfig.mirrorMonthSplitThreshold})`,
  );

  for (const month of layout) {
    const modeLabel = month.splitByWeek
      ? `weekly (${month.files.length - 1} files + index)`
      : "single README.md";
    console.log(
      `  ${month.directory}: ${month.totalEntries} entries -> ${modeLabel}`,
    );
  }
}

/**
 * Imprime el desglose de días pendientes en dry-run.
 *
 * @param {Array<{ date: string, pendingCount: number, totalCount: number }>} pendingItems Pendientes por fecha.
 * @returns {void}
 */
function printPendingBreakdown(pendingItems) {
  if (pendingItems.length === 0) {
    console.log("Pending breakdown: none");
    return;
  }

  if (pendingItems.length <= MAX_DRY_RUN_DATES_INLINE) {
    for (const item of pendingItems) {
      console.log(
        `  ${item.date}: ${item.pendingCount} (total ${item.totalCount})`,
      );
    }
    return;
  }

  for (const item of pendingItems.slice(0, 5)) {
    console.log(
      `  ${item.date}: ${item.pendingCount} (total ${item.totalCount})`,
    );
  }
  console.log(`  ... (${pendingItems.length - 15} intermediate days omitted)`);
  for (const item of pendingItems.slice(-10)) {
    console.log(
      `  ${item.date}: ${item.pendingCount} (total ${item.totalCount})`,
    );
  }
}

/**
 * Ejecuta la inspección de eventos sanitizados de GitLab.
 *
 * @param {Record<string, unknown>} options Opciones de CLI.
 * @returns {Promise<void>}
 */
async function handleGitLabInspect(options) {
  const stateManager = createGitLabStateManager();
  const syncer = createGitLabSyncer(stateManager);

  const report = await syncer.inspectEvents({
    limit: options.limit,
    refresh: options.refresh,
    since: options.since,
    until: options.until,
    countPushCommits: options.countPushCommits,
  });

  console.log("=== GitLab Events Inspection (Option A - Sanitized) ===");
  console.log(
    `Cache: ${report.fromCache ? "HIT" : "FETCHED"} (${report.cacheFile ?? "disabled"})`,
  );
  console.log(`Fetched at: ${report.fetchedAt ?? "n/a"}`);
  console.log(
    `Range: ${report.range.dateFrom ?? "n/a"} -> ${report.range.dateTo ?? "n/a"}`,
  );
  console.log(`Events: ${report.totalEvents}`);
  console.log(`Expanded entries: ${report.totalEntries}`);
  console.log(`Days: ${report.range.daysCount}`);

  if (report.sampleEvents.length > 0) {
    console.log(`Sample (latest ${report.sampleEvents.length}):`);
    for (const event of report.sampleEvents) {
      console.log(
        `  ${event.eventTimestamp} | id=${event.eventId} | ${event.projectHash} | ${event.actionName} | ref=${event.refName || "-"} | weight=${event.weight}`,
      );
    }
  }

  if (options.showLayout) {
    const loaded = await syncer.loadEvents({ refresh: false });
    const allExpanded = syncer.expandEventsToSyncEntries(loaded.events, {
      countPushCommits: options.countPushCommits,
    });
    const scoped = allExpanded.filter((entry) => {
      if (options.since && entry.eventDate < options.since) {
        return false;
      }
      if (options.until && entry.eventDate > options.until) {
        return false;
      }
      return true;
    });
    printMonthlyLayout(scoped);
  }

  if (options.exportPath) {
    const exported = await syncer.exportCalendar(options.exportPath, {
      refresh: false,
      since: options.since,
      until: options.until,
      countPushCommits: options.countPushCommits,
    });
    console.log(`Exported calendar JSON: ${exported.outputPath}`);
  }
}

/**
 * Ejecuta el dry-run de GitLab sin escribir ni hacer push.
 *
 * @param {Record<string, unknown>} options Opciones de CLI.
 * @returns {Promise<void>}
 */
async function handleGitLabDryRun(options) {
  const stateManager = createGitLabStateManager();
  const syncer = createGitLabSyncer(stateManager);

  const loaded = await syncer.loadEvents({ refresh: options.refresh });
  const filteredEvents = syncer.filterEventsByDateRange(loaded.events, {
    since: options.since,
    until: options.until,
  });
  const calendar = syncer.buildCalendarFromEvents(filteredEvents, {
    countPushCommits: options.countPushCommits,
  });
  const range = syncer.summarizeCalendarRange(calendar);
  const pendingItems = syncer.getPendingContributions(calendar);
  const missingCommits = pendingItems.reduce(
    (sum, item) => sum + item.pendingCount,
    0,
  );

  console.log("=== GitLab Dry Run ===");
  console.log(
    `Cache: ${loaded.fromCache ? "HIT" : "FETCHED"} (${loaded.cacheFile ?? "disabled"})`,
  );
  console.log(`Fetched at: ${loaded.fetchedAt ?? "n/a"}`);
  console.log(`Range: ${range.dateFrom ?? "n/a"} -> ${range.dateTo ?? "n/a"}`);
  console.log(`Total: ${range.totalContributions}`);
  console.log(`Pending days: ${pendingItems.length}`);
  console.log(`Missing commits: ${missingCommits}`);
  printPendingBreakdown(pendingItems);

  if (options.showLayout) {
    const allExpanded = syncer.expandEventsToSyncEntries(loaded.events, {
      countPushCommits: options.countPushCommits,
    });
    const scopedEntries = allExpanded.filter((entry) => {
      if (options.since && entry.eventDate < options.since) {
        return false;
      }
      if (options.until && entry.eventDate > options.until) {
        return false;
      }
      return true;
    });
    printMonthlyLayout(scopedEntries);
  }
}

/**
 * Imprime el resumen de progreso desde SQLite.
 *
 * @param {Record<string, unknown>} summary Resumen devuelto por `SyncControlStore`.
 * @param {string} dbPath Ruta del archivo SQLite.
 * @returns {void}
 */
function printControlSummary(summary, dbPath) {
  console.log("=== GitLab Sync Control Status ===");
  console.log(`Database: ${dbPath}`);
  console.log(
    `Progress: ${summary.synced}/${summary.total} (${summary.percentage}%)`,
  );
  console.log(
    `Pending: ${summary.pending} | Planned: ${summary.planned} | Remaining: ${summary.remaining} | Skipped: ${summary.skipped}`,
  );
  console.log(
    `Range: ${summary.minDate ?? "n/a"} -> ${summary.maxDate ?? "n/a"}`,
  );
  console.log(`Last synced date: ${summary.lastSyncedDate ?? "n/a"}`);
  console.log(`Next planned run: ${summary.nextPlannedRunAt ?? "n/a"}`);
  console.log(`Cache fetched at: ${summary.cacheFetchedAt ?? "n/a"}`);
  console.log(`Schedule generated at: ${summary.scheduleGeneratedAt ?? "n/a"}`);

  if (summary.recentRuns.length > 0) {
    console.log(
      `Recent runs (latest ${Math.min(MAX_RECENT_RUNS_PRINTED, summary.recentRuns.length)}):`,
    );
    for (const run of summary.recentRuns.slice(0, MAX_RECENT_RUNS_PRINTED)) {
      console.log(
        `  ${run.started_at} | ${run.run_id} | mode=${run.mode} | status=${run.status} | synced=${run.entries_synced}`,
      );
    }
  }
}

/**
 * Maneja el subcomando `--status` de GitLab.
 *
 * @param {Record<string, unknown>} options Opciones de CLI.
 * @returns {void}
 */
function handleGitLabStatus(options) {
  const store = new SyncControlStore(syncConfig.syncControlDbPath);
  try {
    const summary = store.getProgressSummary();
    printControlSummary(summary, store.dbPath);

    if (options.showLayout && summary.monthlyBreakdown.length > 0) {
      console.log("Monthly progress:");
      for (const month of summary.monthlyBreakdown) {
        console.log(
          `  ${month.yearMonth}: ${month.synced}/${month.total} synced (${month.remaining} remaining)`,
        );
      }
    }

    if (options.exportControlRequested) {
      const exported = store.exportControlSummary(options.exportControlPath);
      console.log(`Exported control summary: ${exported.outputPath}`);
    }
  } finally {
    store.close();
  }
}

/**
 * Genera y persiste el plan de lotes en SQLite y JSON.
 *
 * @param {Record<string, unknown>} options Opciones de CLI.
 * @returns {Promise<void>}
 */
async function handleGitLabPlan(options) {
  const stateManager = createGitLabStateManager();
  const syncer = createGitLabSyncer(stateManager);
  const store = new SyncControlStore(syncConfig.syncControlDbPath);

  try {
    const loaded = await syncer.loadEvents({ refresh: options.refresh });
    const allExpanded = syncer.expandEventsToSyncEntries(loaded.events, {
      countPushCommits: options.countPushCommits,
    });
    const upsertResult = store.upsertEntries(allExpanded);
    if (loaded.fetchedAt) {
      store.setMetadata("cache_fetched_at", loaded.fetchedAt);
    }

    store.clearSchedulePlan();
    const unfinished = store.listUnfinishedEntries({
      since: options.since,
      until: options.until,
    });

    const plan = buildSchedulePlan({
      entries: unfinished,
      startAt: options.startAt ?? new Date().toISOString(),
      batchSize: options.batchSize,
      jitterMinMinutes: options.jitterMinMinutes,
      jitterMaxMinutes: options.jitterMaxMinutes,
      activeStartHour: options.activeStartHour,
      activeEndHour: options.activeEndHour,
      timeZone: syncConfig.gitlabTimeZone,
      seed: options.seed,
    });

    store.applySchedulePlan(plan.assignments);

    const scheduleOutputPath = exportSchedulePlan(
      plan,
      options.exportSchedulePath,
      {
        includeAssignments: options.includeAssignments,
      },
    );
    const controlExport = store.exportControlSummary(options.exportControlPath);

    console.log("=== GitLab Schedule Plan ===");
    console.log(
      `Cache: ${loaded.fromCache ? "HIT" : "FETCHED"} (${loaded.cacheFile ?? "disabled"})`,
    );
    console.log(
      `SQLite upsert: +${upsertResult.insertedCount} inserted, ${upsertResult.updatedCount} updated, ${upsertResult.skippedSyncedCount} kept synced (total ${upsertResult.totalAfter})`,
    );
    console.log(`Planned entries: ${plan.totalEntries}`);
    console.log(
      `Total batches: ${plan.totalBatches} (batchSize=${plan.batchSize})`,
    );
    console.log(
      `Jitter window: ${plan.jitterMinMinutes}-${plan.jitterMaxMinutes} min`,
    );
    console.log(
      `Active hours (${plan.timeZone}): ${
        plan.activeStartHour !== null && plan.activeEndHour !== null
          ? `${String(plan.activeStartHour).padStart(2, "0")}:00-${String(plan.activeEndHour).padStart(2, "0")}:00`
          : "24/7"
      }`,
    );
    console.log(`Estimated start: ${plan.estimatedStartAt ?? "n/a"}`);
    console.log(`Estimated finish: ${plan.estimatedFinishAt ?? "n/a"}`);
    console.log(
      `Estimated duration: ${plan.estimatedDurationHours}h (${plan.estimatedDurationDays} days)`,
    );
    console.log(`Daily summary (${plan.dailySummary.length} days):`);
    for (const day of plan.dailySummary.slice(0, 10)) {
      console.log(
        `  ${day.date}: ${day.batches} batches / ${day.entries} entries`,
      );
    }
    if (plan.dailySummary.length > 10) {
      console.log(
        `  ... (${plan.dailySummary.length - 10} more days in schedule JSON)`,
      );
    }

    if (options.showLayout) {
      printMonthlyLayout(unfinished);
    }

    console.log(`Exported schedule JSON: ${scheduleOutputPath}`);
    console.log(`Exported control summary: ${controlExport.outputPath}`);
  } finally {
    store.close();
  }
}

/**
 * Simula el siguiente lote de sincronización sin tocar Git ni SQLite.
 *
 * @param {Record<string, unknown>} options Opciones de CLI.
 * @returns {Promise<void>}
 */
async function handleGitLabBatchDryRun(options) {
  const stateManager = createGitLabStateManager();
  const syncer = createGitLabSyncer(stateManager);

  let batchEntries = [];
  let sourceLabel = "sqlite";

  if (fs.existsSync(syncConfig.syncControlDbPath) && !options.refresh) {
    const store = new SyncControlStore(syncConfig.syncControlDbPath);
    try {
      if (store.countEntries() > 0) {
        batchEntries = store.getNextBatch({
          batchSize: options.batchSize,
          since: options.since,
          until: options.until,
          respectSchedule: options.respectSchedule,
        });
      }
    } finally {
      store.close();
    }
  }

  if (batchEntries.length === 0) {
    sourceLabel = "events-cache/api";
    const loaded = await syncer.loadEvents({ refresh: options.refresh });
    const expanded = syncer.expandEventsToSyncEntries(loaded.events, {
      countPushCommits: options.countPushCommits,
    });
    const scoped = expanded.filter((entry) => {
      if (options.since && entry.eventDate < options.since) {
        return false;
      }
      if (options.until && entry.eventDate > options.until) {
        return false;
      }
      return true;
    });
    batchEntries = scoped.slice(0, options.batchSize);
  }

  console.log("=== GitLab Sync Batch Dry Run ===");
  console.log(`Source: ${sourceLabel}`);
  console.log(`Batch size requested: ${options.batchSize}`);
  console.log(`Entries selected: ${batchEntries.length}`);

  for (const entry of batchEntries) {
    const entryKey = entry.entry_key ?? entry.entryKey;
    const eventTimestamp = entry.event_timestamp ?? entry.eventTimestamp;
    const targetPath = entry.target_path ?? entry.targetPath;
    console.log(`  ${entryKey} | ${eventTimestamp} -> ${targetPath}`);
  }
}

/**
 * Ejecuta el lote incremental de GitLab, escribe bitácoras, commitea y hace push.
 *
 * @param {Record<string, unknown>} options Opciones de CLI.
 * @returns {Promise<void>}
 */
async function handleGitLabBatchSync(options) {
  if (options.dryRun) {
    await handleGitLabBatchDryRun(options);
    return;
  }

  validateSyncConfig(syncConfig, [
    "GITLAB_USERNAME",
    "MIRROR_REPO_PATH",
    "MIRROR_AUTHOR_EMAIL",
    "MIRROR_AUTHOR_NAME",
  ]);

  const stateManager = createGitLabStateManager();
  const syncer = createGitLabSyncer(stateManager);
  const store = new SyncControlStore(syncConfig.syncControlDbPath);
  const writer = new MirrorLogWriter({
    repoPath: syncConfig.mirrorRepoPath,
    logsRoot: syncConfig.mirrorLogsRoot,
  });
  const commander = new GitCommander({
    repoPath: syncConfig.mirrorRepoPath,
    authorEmail: syncConfig.mirrorAuthorEmail,
    authorName: syncConfig.mirrorAuthorName,
    remoteUrl: syncConfig.githubRemoteUrl,
    targetBranch: syncConfig.githubTargetBranch,
    quiet: syncConfig.gitSyncQuiet,
  });

  try {
    commander.ensureRepoReady();
    if (!commander.isWorkingTreeClean()) {
      throw new Error(
        `Mirror repository working tree is dirty: ${syncConfig.mirrorRepoPath}`,
      );
    }

    if (store.countEntries() === 0 || options.refresh) {
      const loaded = await syncer.loadEvents({ refresh: options.refresh });
      const allExpanded = syncer.expandEventsToSyncEntries(loaded.events, {
        countPushCommits: options.countPushCommits,
      });
      store.upsertEntries(allExpanded);
      if (loaded.fetchedAt) {
        store.setMetadata("cache_fetched_at", loaded.fetchedAt);
      }
    }

    const batch = store.getNextBatch({
      batchSize: options.batchSize,
      since: options.since,
      until: options.until,
      respectSchedule: options.respectSchedule,
    });

    if (batch.length === 0) {
      const summary = store.getProgressSummary();
      console.log(
        `No pending GitLab entries to sync. Progress: ${summary.synced}/${summary.total} (${summary.percentage}%)`,
      );
      if (options.exportControlRequested) {
        const exported = store.exportControlSummary(options.exportControlPath);
        console.log(`Exported control summary: ${exported.outputPath}`);
      }
      return;
    }

    const runId = `run-${new Date().toISOString().replace(/[:.]/g, "-")}-${crypto.randomBytes(3).toString("hex")}`;
    store.startRun({
      runId,
      mode: options.noPush ? "batch-local" : "batch-sync",
      batchSize: options.batchSize,
    });

    const syncedItems = [];
    const dateIncrements = new Map();
    let localCommitCount = 0;

    try {
      for (const entry of batch) {
        const writeResult = writer.appendEntry(entry);
        let commitSha = commander.getHeadSha();

        if (writeResult.touchedFiles.length > 0) {
          const commitResult = commander.commitFilesWithDate({
            filePaths: writeResult.touchedFiles,
            message: writeResult.commitMessage,
            isoDate: entry.event_timestamp,
          });
          commitSha = commitResult.commitSha;
          if (commitResult.committed) {
            localCommitCount += 1;
          }
        }

        const syncedAt = new Date().toISOString();
        syncedItems.push({
          entryKey: entry.entry_key,
          eventDate: entry.event_date,
          commitSha,
          batchId: runId,
          syncedAt,
        });

        dateIncrements.set(
          entry.event_date,
          (dateIncrements.get(entry.event_date) ?? 0) + 1,
        );
      }

      if (!options.noPush && localCommitCount > 0) {
        commander.pushFastForward(syncConfig.githubTargetBranch);
      }

      store.markEntriesSyncedBatch(syncedItems);

      for (const [dateKey, count] of dateIncrements.entries()) {
        stateManager.markSynced(dateKey, count);
      }

      const firstItem = syncedItems[0];
      const lastItem = syncedItems[syncedItems.length - 1];

      store.finishRun({
        runId,
        entriesSynced: syncedItems.length,
        firstEntryKey: firstItem.entryKey,
        lastEntryKey: lastItem.entryKey,
        firstCommitSha: firstItem.commitSha,
        lastCommitSha: lastItem.commitSha,
        status: "completed",
      });

      const summary = store.getProgressSummary();
      stateManager.updateProgress({
        cursorDate: lastItem.eventDate,
        cursorEntryKey: lastItem.entryKey,
        syncedContributions: summary.synced,
        totalKnownContributions: summary.total,
        remainingContributions: summary.remaining,
        lastRunAt: new Date().toISOString(),
        lastBatchCount: syncedItems.length,
      });

      const exported = store.exportControlSummary(options.exportControlPath);
      console.log(
        `Progress: ${summary.synced}/${summary.total} (${summary.percentage}%) | Batch: ${syncedItems.length} (${localCommitCount} new commits) | Remaining: ${summary.remaining} | Last date: ${lastItem.eventDate}`,
      );
      console.log(
        `Push: ${options.noPush ? "SKIPPED (--no-push)" : localCommitCount > 0 ? "OK (fast-forward)" : "NONE"}`,
      );
      console.log(`Control summary exported: ${exported.outputPath}`);
    } catch (error) {
      store.finishRun({
        runId,
        entriesSynced: 0,
        status: "failed",
        errorMessage: error.message,
      });
      throw error;
    }
  } finally {
    store.close();
  }
}

/**
 * Despacha el subflujo solicitado para GitLab.
 *
 * @param {Record<string, unknown>} options Opciones de CLI.
 * @returns {Promise<void>}
 */
async function runGitLabFlow(options) {
  if (options.inspect) {
    await handleGitLabInspect(options);
    return;
  }

  if (options.status) {
    handleGitLabStatus(options);
    return;
  }

  if (options.plan) {
    await handleGitLabPlan(options);
    return;
  }

  if (options.syncBatch) {
    await handleGitLabBatchSync(options);
    return;
  }

  if (options.dryRun) {
    await handleGitLabDryRun(options);
    return;
  }

  await handleGitLabBatchSync(options);
}

/**
 * Punto de entrada principal del CLI.
 *
 * @returns {Promise<void>}
 */
async function main() {
  const argv = process.argv.slice(2);
  if (argv.length === 0) {
    printUsage();
    return;
  }

  const options = parseCliArgs(argv);
  if (options.help || !options.target) {
    printUsage();
    return;
  }

  if (!VALID_TARGETS.has(options.target)) {
    throw new Error(`Unsupported target: ${options.target}`);
  }

  if (options.target === "gitlab-events") {
    await handleGitLabInspect(options);
    return;
  }

  if (options.target === "gitlab" || options.target === "all") {
    await runGitLabFlow(options);
  }
}

main().catch((error) => {
  console.error(`ERROR: ${error.message}`);
  process.exitCode = 1;
});
