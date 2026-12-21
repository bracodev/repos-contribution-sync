import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { syncConfig } from "../config/sync.config.mjs";

const ALLOWED_ENTRY_STATUSES = ["pending", "planned", "synced", "skipped"];
const UNFINISHED_ENTRY_STATUSES = ["pending", "planned"];
const DEFAULT_RECENT_RUNS_LIMIT = 5;

function isNonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function toNullableString(value) {
  if (!isNonEmptyString(value)) {
    return null;
  }

  return value.trim();
}

function toNullableInteger(value) {
  if (value === undefined || value === null || value === "") {
    return null;
  }

  const parsedValue = Number.parseInt(String(value), 10);
  if (!Number.isFinite(parsedValue)) {
    return null;
  }

  return parsedValue;
}

function resolveDatabasePath(dbPath) {
  if (dbPath === ":memory:") {
    return ":memory:";
  }

  if (isNonEmptyString(dbPath)) {
    return path.resolve(dbPath.trim());
  }

  if (isNonEmptyString(syncConfig.syncControlDbPath)) {
    return path.resolve(syncConfig.syncControlDbPath.trim());
  }

  throw new Error("SyncControlStore requires a valid database path");
}

function buildWhereClause({ status, statuses, since, until }) {
  const conditions = [];
  const parameters = [];

  if (isNonEmptyString(status) && ALLOWED_ENTRY_STATUSES.includes(status)) {
    conditions.push("status = ?");
    parameters.push(status);
  } else if (Array.isArray(statuses) && statuses.length > 0) {
    const validStatuses = statuses.filter((item) =>
      ALLOWED_ENTRY_STATUSES.includes(item),
    );
    if (validStatuses.length > 0) {
      const placeholders = validStatuses.map(() => "?").join(", ");
      conditions.push(`status IN (${placeholders})`);
      parameters.push(...validStatuses);
    }
  }

  if (isNonEmptyString(since)) {
    conditions.push("event_date >= ?");
    parameters.push(since.trim());
  }

  if (isNonEmptyString(until)) {
    conditions.push("event_date <= ?");
    parameters.push(until.trim());
  }

  const clause =
    conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
  return { clause, parameters };
}

export class SyncControlStore {
  constructor(dbPath = syncConfig.syncControlDbPath) {
    this.dbPath = resolveDatabasePath(dbPath);
    if (this.dbPath !== ":memory:") {
      fs.mkdirSync(path.dirname(this.dbPath), { recursive: true });
    }

    this.db = new DatabaseSync(this.dbPath);
    this.initializeSchema();
  }

  initializeSchema() {
    if (this.dbPath !== ":memory:") {
      this.db.exec("PRAGMA journal_mode = WAL;");
    }

    this.db.exec("PRAGMA busy_timeout = 5000;");
    this.db.exec("PRAGMA foreign_keys = ON;");

    this.db.exec(`
      CREATE TABLE IF NOT EXISTS sync_entries (
        entry_key TEXT PRIMARY KEY,
        event_id TEXT NOT NULL,
        sequence_index INTEGER NOT NULL,
        sequence_total INTEGER NOT NULL,
        event_date TEXT NOT NULL,
        event_timestamp TEXT NOT NULL,
        year_month TEXT NOT NULL,
        week_number INTEGER NOT NULL,
        project_hash TEXT NOT NULL,
        action_name TEXT NOT NULL,
        ref_name TEXT NOT NULL DEFAULT '',
        target_path TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'planned', 'synced', 'skipped')),
        planned_run_at TEXT,
        planned_batch_number INTEGER,
        synced_at TEXT,
        commit_sha TEXT,
        batch_id TEXT,
        created_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_sync_entries_status_order
        ON sync_entries (status, event_timestamp, sequence_index);

      CREATE INDEX IF NOT EXISTS idx_sync_entries_year_month
        ON sync_entries (year_month, week_number);

      CREATE INDEX IF NOT EXISTS idx_sync_entries_planned
        ON sync_entries (status, planned_run_at);

      CREATE TABLE IF NOT EXISTS sync_runs (
        run_id TEXT PRIMARY KEY,
        mode TEXT NOT NULL,
        started_at TEXT NOT NULL,
        finished_at TEXT,
        batch_size INTEGER NOT NULL,
        entries_synced INTEGER NOT NULL DEFAULT 0,
        first_entry_key TEXT,
        last_entry_key TEXT,
        first_commit_sha TEXT,
        last_commit_sha TEXT,
        status TEXT NOT NULL CHECK (status IN ('running', 'completed', 'failed', 'dry_run')),
        error_message TEXT
      );

      CREATE TABLE IF NOT EXISTS sync_metadata (
        meta_key TEXT PRIMARY KEY,
        meta_value TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
    `);
  }

  close() {
    this.db.close();
  }

  runInTransaction(operation) {
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const result = operation();
      this.db.exec("COMMIT");
      return result;
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
  }

  setMetadata(metaKey, metaValue) {
    if (!isNonEmptyString(metaKey)) {
      throw new Error("SyncControlStore.setMetadata requires a valid metaKey");
    }

    const serializedValue =
      typeof metaValue === "string" ? metaValue : JSON.stringify(metaValue);
    const updatedAt = new Date().toISOString();

    const statement = this.db.prepare(`
      INSERT INTO sync_metadata (meta_key, meta_value, updated_at)
      VALUES (?, ?, ?)
      ON CONFLICT(meta_key) DO UPDATE SET
        meta_value = excluded.meta_value,
        updated_at = excluded.updated_at
    `);

    statement.run(metaKey.trim(), serializedValue, updatedAt);
  }

  getMetadata(metaKey, fallbackValue = null) {
    if (!isNonEmptyString(metaKey)) {
      return fallbackValue;
    }

    const statement = this.db.prepare(`
      SELECT meta_value FROM sync_metadata WHERE meta_key = ?
    `);

    const row = statement.get(metaKey.trim());
    return row ? row.meta_value : fallbackValue;
  }

  countEntries() {
    const row = this.db
      .prepare("SELECT COUNT(*) AS total FROM sync_entries")
      .get();
    return Number(row?.total ?? 0);
  }

  upsertEntries(entries) {
    if (!Array.isArray(entries) || entries.length === 0) {
      return {
        insertedCount: 0,
        updatedCount: 0,
        skippedSyncedCount: 0,
        totalAfter: this.countEntries(),
      };
    }

    const findExistingStatement = this.db.prepare(`
      SELECT status FROM sync_entries WHERE entry_key = ?
    `);

    const insertStatement = this.db.prepare(`
      INSERT INTO sync_entries (
        entry_key,
        event_id,
        sequence_index,
        sequence_total,
        event_date,
        event_timestamp,
        year_month,
        week_number,
        project_hash,
        action_name,
        ref_name,
        target_path,
        status,
        planned_run_at,
        planned_batch_number,
        synced_at,
        commit_sha,
        batch_id,
        created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const updateStatement = this.db.prepare(`
      UPDATE sync_entries
      SET event_date = ?,
          event_timestamp = ?,
          year_month = ?,
          week_number = ?,
          project_hash = ?,
          action_name = ?,
          ref_name = ?,
          target_path = ?
      WHERE entry_key = ? AND status != 'synced'
    `);

    const nowIso = new Date().toISOString();

    const counters = this.runInTransaction(() => {
      let insertedCount = 0;
      let updatedCount = 0;
      let skippedSyncedCount = 0;

      for (const entry of entries) {
        if (!entry || !isNonEmptyString(entry.entryKey)) {
          throw new Error("Each sync entry requires a non-empty entryKey");
        }

        const existingRow = findExistingStatement.get(entry.entryKey);
        if (!existingRow) {
          insertStatement.run(
            entry.entryKey,
            String(entry.eventId),
            Number(entry.sequenceIndex),
            Number(entry.sequenceTotal),
            String(entry.eventDate),
            String(entry.eventTimestamp),
            String(entry.yearMonth),
            Number(entry.weekNumber),
            String(entry.projectHash),
            String(entry.actionName),
            typeof entry.refName === "string" ? entry.refName : "",
            String(entry.targetPath),
            "pending",
            null,
            null,
            null,
            null,
            null,
            nowIso,
          );
          insertedCount += 1;
          continue;
        }

        if (existingRow.status === "synced") {
          skippedSyncedCount += 1;
          continue;
        }

        updateStatement.run(
          String(entry.eventDate),
          String(entry.eventTimestamp),
          String(entry.yearMonth),
          Number(entry.weekNumber),
          String(entry.projectHash),
          String(entry.actionName),
          typeof entry.refName === "string" ? entry.refName : "",
          String(entry.targetPath),
          entry.entryKey,
        );
        updatedCount += 1;
      }

      return { insertedCount, updatedCount, skippedSyncedCount };
    });

    return {
      ...counters,
      totalAfter: this.countEntries(),
    };
  }

  listEntries({ status, statuses, since, until, limit } = {}) {
    const { clause, parameters } = buildWhereClause({
      status,
      statuses,
      since,
      until,
    });
    let sql = `
      SELECT *
      FROM sync_entries
      ${clause}
      ORDER BY event_timestamp ASC, sequence_index ASC
    `;

    const parsedLimit = toNullableInteger(limit);
    if (parsedLimit !== null && parsedLimit > 0) {
      sql += " LIMIT ?";
      parameters.push(parsedLimit);
    }

    return this.db.prepare(sql).all(...parameters);
  }

  listUnfinishedEntries({ since, until, limit } = {}) {
    return this.listEntries({
      statuses: UNFINISHED_ENTRY_STATUSES,
      since,
      until,
      limit,
    });
  }

  getNextBatch({
    batchSize = syncConfig.syncBatchSize,
    since,
    until,
    respectSchedule = false,
    nowIso = new Date().toISOString(),
  } = {}) {
    const parsedBatchSize = Number.parseInt(String(batchSize), 10);
    if (!Number.isFinite(parsedBatchSize) || parsedBatchSize <= 0) {
      throw new Error(
        "SyncControlStore.getNextBatch requires a positive batchSize",
      );
    }

    const conditions = ["status IN ('pending', 'planned')"];
    const parameters = [];

    if (isNonEmptyString(since)) {
      conditions.push("event_date >= ?");
      parameters.push(since.trim());
    }

    if (isNonEmptyString(until)) {
      conditions.push("event_date <= ?");
      parameters.push(until.trim());
    }

    if (respectSchedule) {
      conditions.push("(planned_run_at IS NULL OR planned_run_at <= ?)");
      parameters.push(nowIso);
    }

    parameters.push(parsedBatchSize);

    const sql = `
      SELECT *
      FROM sync_entries
      WHERE ${conditions.join(" AND ")}
      ORDER BY event_timestamp ASC, sequence_index ASC
      LIMIT ?
    `;

    return this.db.prepare(sql).all(...parameters);
  }

  applySchedulePlan(assignments) {
    if (!Array.isArray(assignments) || assignments.length === 0) {
      return { scheduledCount: 0 };
    }

    const updateStatement = this.db.prepare(`
      UPDATE sync_entries
      SET status = 'planned',
          planned_run_at = ?,
          planned_batch_number = ?
      WHERE entry_key = ? AND status IN ('pending', 'planned')
    `);

    const scheduledCount = this.runInTransaction(() => {
      let updated = 0;
      for (const assignment of assignments) {
        if (!assignment || !isNonEmptyString(assignment.entryKey)) {
          continue;
        }

        const result = updateStatement.run(
          toNullableString(assignment.plannedRunAt),
          toNullableInteger(assignment.plannedBatchNumber),
          assignment.entryKey.trim(),
        );
        updated += Number(result.changes ?? 0);
      }

      return updated;
    });

    this.setMetadata("schedule_generated_at", new Date().toISOString());
    return { scheduledCount };
  }

  clearSchedulePlan() {
    const result = this.db
      .prepare(
        `
        UPDATE sync_entries
        SET status = 'pending',
            planned_run_at = NULL,
            planned_batch_number = NULL
        WHERE status = 'planned'
      `,
      )
      .run();

    return { resetCount: Number(result.changes ?? 0) };
  }

  startRun({ runId, mode, batchSize, startedAt = new Date().toISOString() }) {
    if (!isNonEmptyString(runId) || !isNonEmptyString(mode)) {
      throw new Error("SyncControlStore.startRun requires runId and mode");
    }

    this.db
      .prepare(
        `
        INSERT INTO sync_runs (run_id, mode, started_at, batch_size, status)
        VALUES (?, ?, ?, ?, 'running')
      `,
      )
      .run(runId.trim(), mode.trim(), startedAt, Number(batchSize ?? 0));
  }

  finishRun({
    runId,
    finishedAt = new Date().toISOString(),
    entriesSynced = 0,
    firstEntryKey = null,
    lastEntryKey = null,
    firstCommitSha = null,
    lastCommitSha = null,
    status = "completed",
    errorMessage = null,
  }) {
    if (!isNonEmptyString(runId)) {
      throw new Error("SyncControlStore.finishRun requires runId");
    }

    this.db
      .prepare(
        `
        UPDATE sync_runs
        SET finished_at = ?,
            entries_synced = ?,
            first_entry_key = ?,
            last_entry_key = ?,
            first_commit_sha = ?,
            last_commit_sha = ?,
            status = ?,
            error_message = ?
        WHERE run_id = ?
      `,
      )
      .run(
        finishedAt,
        Number(entriesSynced),
        toNullableString(firstEntryKey),
        toNullableString(lastEntryKey),
        toNullableString(firstCommitSha),
        toNullableString(lastCommitSha),
        status,
        toNullableString(errorMessage),
        runId.trim(),
      );
  }

  markEntrySynced({
    entryKey,
    commitSha = null,
    batchId = null,
    syncedAt = new Date().toISOString(),
  }) {
    if (!isNonEmptyString(entryKey)) {
      throw new Error("SyncControlStore.markEntrySynced requires entryKey");
    }

    const result = this.db
      .prepare(
        `
        UPDATE sync_entries
        SET status = 'synced',
            commit_sha = ?,
            batch_id = ?,
            synced_at = ?
        WHERE entry_key = ?
      `,
      )
      .run(
        toNullableString(commitSha),
        toNullableString(batchId),
        syncedAt,
        entryKey.trim(),
      );

    return Number(result.changes ?? 0);
  }

  markEntriesSyncedBatch(items) {
    if (!Array.isArray(items) || items.length === 0) {
      return { updatedCount: 0 };
    }

    const statement = this.db.prepare(`
      UPDATE sync_entries
      SET status = 'synced',
          commit_sha = ?,
          batch_id = ?,
          synced_at = ?
      WHERE entry_key = ?
    `);

    const defaultSyncedAt = new Date().toISOString();
    const updatedCount = this.runInTransaction(() => {
      let totalUpdated = 0;
      for (const item of items) {
        if (!item || !isNonEmptyString(item.entryKey)) {
          continue;
        }

        const result = statement.run(
          toNullableString(item.commitSha),
          toNullableString(item.batchId),
          toNullableString(item.syncedAt) ?? defaultSyncedAt,
          item.entryKey.trim(),
        );
        totalUpdated += Number(result.changes ?? 0);
      }

      return totalUpdated;
    });

    return { updatedCount };
  }

  listRuns(limit = DEFAULT_RECENT_RUNS_LIMIT) {
    const parsedLimit = toNullableInteger(limit) ?? DEFAULT_RECENT_RUNS_LIMIT;
    return this.db
      .prepare(
        `
        SELECT *
        FROM sync_runs
        ORDER BY started_at DESC
        LIMIT ?
      `,
      )
      .all(parsedLimit);
  }

  getProgressSummary() {
    const totalsRow = this.db
      .prepare(
        `
        SELECT
          COUNT(*) AS total,
          COALESCE(SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END), 0) AS pending,
          COALESCE(SUM(CASE WHEN status = 'planned' THEN 1 ELSE 0 END), 0) AS planned,
          COALESCE(SUM(CASE WHEN status = 'synced' THEN 1 ELSE 0 END), 0) AS synced,
          COALESCE(SUM(CASE WHEN status = 'skipped' THEN 1 ELSE 0 END), 0) AS skipped,
          MIN(event_date) AS min_date,
          MAX(event_date) AS max_date,
          MAX(CASE WHEN status = 'synced' THEN event_date ELSE NULL END) AS last_synced_date,
          MIN(CASE WHEN status = 'planned' THEN planned_run_at ELSE NULL END) AS next_planned_run_at
        FROM sync_entries
      `,
      )
      .get();

    const total = Number(totalsRow?.total ?? 0);
    const pending = Number(totalsRow?.pending ?? 0);
    const planned = Number(totalsRow?.planned ?? 0);
    const synced = Number(totalsRow?.synced ?? 0);
    const skipped = Number(totalsRow?.skipped ?? 0);
    const remaining = pending + planned;
    const percentage =
      total === 0 ? 0 : Number(((synced / total) * 100).toFixed(2));

    const monthlyBreakdown = this.db
      .prepare(
        `
        SELECT
          year_month AS yearMonth,
          COUNT(*) AS total,
          COALESCE(SUM(CASE WHEN status = 'synced' THEN 1 ELSE 0 END), 0) AS synced,
          COALESCE(SUM(CASE WHEN status IN ('pending', 'planned') THEN 1 ELSE 0 END), 0) AS remaining
        FROM sync_entries
        GROUP BY year_month
        ORDER BY year_month ASC
      `,
      )
      .all();

    return {
      total,
      pending,
      planned,
      synced,
      skipped,
      remaining,
      percentage,
      minDate: totalsRow?.min_date ?? null,
      maxDate: totalsRow?.max_date ?? null,
      lastSyncedDate: totalsRow?.last_synced_date ?? null,
      nextPlannedRunAt: totalsRow?.next_planned_run_at ?? null,
      scheduleGeneratedAt: this.getMetadata("schedule_generated_at", null),
      cacheFetchedAt: this.getMetadata("cache_fetched_at", null),
      monthlyBreakdown,
      recentRuns: this.listRuns(DEFAULT_RECENT_RUNS_LIMIT),
    };
  }

  exportControlSummary(outputPath = syncConfig.syncControlExportPath) {
    if (!isNonEmptyString(outputPath)) {
      throw new Error(
        "SyncControlStore.exportControlSummary requires a valid outputPath",
      );
    }

    const resolvedOutputPath = path.resolve(outputPath.trim());
    fs.mkdirSync(path.dirname(resolvedOutputPath), { recursive: true });

    const summary = this.getProgressSummary();
    const payload = {
      generatedAt: new Date().toISOString(),
      databasePath: this.dbPath,
      summary,
    };

    const tempFilePath = `${resolvedOutputPath}.${process.pid}.tmp`;
    try {
      fs.writeFileSync(
        tempFilePath,
        `${JSON.stringify(payload, null, 2)}\n`,
        "utf8",
      );
      fs.renameSync(tempFilePath, resolvedOutputPath);
    } catch (error) {
      if (fs.existsSync(tempFilePath)) {
        fs.unlinkSync(tempFilePath);
      }
      throw error;
    }

    return { outputPath: resolvedOutputPath, summary };
  }
}
