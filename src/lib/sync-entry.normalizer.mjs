/**
 * Lee un campo de una entrada soportando variantes camelCase y snake_case.
 *
 * @param {Record<string, unknown> | null | undefined} entry Entrada de sincronización.
 * @param {string} camelKey Nombre en camelCase.
 * @param {string} snakeKey Nombre en snake_case.
 * @param {unknown} [fallbackValue=""] Valor por defecto si no existe.
 * @returns {unknown} Valor encontrado o `fallbackValue`.
 */
export function readEntryField(entry, camelKey, snakeKey, fallbackValue = "") {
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

/**
 * Normaliza una entrada de sincronización (en memoria o fila de SQLite) a un contrato canónico.
 *
 * @param {Record<string, unknown>} entry Entrada cruda de sincronización.
 * @returns {{
 *   entryKey: string,
 *   eventId: string,
 *   sequenceIndex: number,
 *   sequenceTotal: number,
 *   eventDate: string,
 *   eventTimestamp: string,
 *   yearMonth: string,
 *   weekNumber: number,
 *   projectHash: string,
 *   actionName: string,
 *   refName: string,
 *   targetPath: string,
 *   status: string,
 *   plannedRunAt: string | null,
 *   plannedBatchNumber: number | null,
 *   syncedAt: string | null,
 *   commitSha: string | null,
 *   batchId: string | null
 * }} Entrada normalizada.
 */
export function normalizeSyncEntry(entry) {
  const sequenceIndex = Number(
    readEntryField(entry, "sequenceIndex", "sequence_index", 1),
  );
  const sequenceTotal = Number(
    readEntryField(entry, "sequenceTotal", "sequence_total", 1),
  );
  const weekNumber = Number(
    readEntryField(entry, "weekNumber", "week_number", 1),
  );

  return {
    entryKey: String(readEntryField(entry, "entryKey", "entry_key", "")).trim(),
    eventId: String(readEntryField(entry, "eventId", "event_id", "")).trim(),
    sequenceIndex: Number.isFinite(sequenceIndex) ? sequenceIndex : 1,
    sequenceTotal: Number.isFinite(sequenceTotal) ? sequenceTotal : 1,
    eventDate: String(
      readEntryField(entry, "eventDate", "event_date", ""),
    ).trim(),
    eventTimestamp: String(
      readEntryField(entry, "eventTimestamp", "event_timestamp", ""),
    ).trim(),
    yearMonth: String(
      readEntryField(entry, "yearMonth", "year_month", ""),
    ).trim(),
    weekNumber: Number.isFinite(weekNumber) ? weekNumber : 1,
    projectHash: String(
      readEntryField(entry, "projectHash", "project_hash", "project-unknown"),
    ).trim(),
    actionName: String(
      readEntryField(entry, "actionName", "action_name", "activity"),
    ).trim(),
    refName: String(readEntryField(entry, "refName", "ref_name", "")).trim(),
    targetPath: String(readEntryField(entry, "targetPath", "target_path", ""))
      .trim()
      .replace(/\\/g, "/"),
    status: String(readEntryField(entry, "status", "status", "pending")).trim(),
    plannedRunAt: readEntryField(entry, "plannedRunAt", "planned_run_at", null),
    plannedBatchNumber: readEntryField(
      entry,
      "plannedBatchNumber",
      "planned_batch_number",
      null,
    ),
    syncedAt: readEntryField(entry, "syncedAt", "synced_at", null),
    commitSha: readEntryField(entry, "commitSha", "commit_sha", null),
    batchId: readEntryField(entry, "batchId", "batch_id", null),
  };
}
