import fs from "node:fs";
import path from "node:path";
import { syncConfig } from "../config/sync.config.mjs";

const DEFAULT_LOGS_ROOT = "gitlab-contributions";
const DEFAULT_MONTH_SPLIT_THRESHOLD = 200;

const MONTH_FOLDER_NAMES = {
  "01": "01-january",
  "02": "02-february",
  "03": "03-march",
  "04": "04-april",
  "05": "05-may",
  "06": "06-june",
  "07": "07-july",
  "08": "08-august",
  "09": "09-september",
  10: "10-october",
  11: "11-november",
  12: "12-december",
};

const WEEK_DAY_RANGES = {
  1: "01-07",
  2: "08-14",
  3: "15-21",
  4: "22-28",
  5: "29-31",
};

const MONTH_LABELS = {
  "01": "January",
  "02": "February",
  "03": "March",
  "04": "April",
  "05": "May",
  "06": "June",
  "07": "July",
  "08": "August",
  "09": "September",
  10: "October",
  11: "November",
  12: "December",
};

function isNonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function sanitizeCell(value) {
  if (value === undefined || value === null) {
    return "-";
  }

  const cleaned = String(value)
    .replace(/[\r\n]+/g, " ")
    .replace(/\|/g, "/")
    .trim();
  return cleaned.length > 0 ? cleaned : "-";
}

function normalizeLogsRoot(logsRoot) {
  const candidate = isNonEmptyString(logsRoot)
    ? logsRoot.trim()
    : isNonEmptyString(syncConfig.mirrorLogsRoot)
      ? syncConfig.mirrorLogsRoot.trim()
      : DEFAULT_LOGS_ROOT;

  return candidate.replace(/^\/+|\/+$/g, "");
}

function normalizeSplitThreshold(threshold) {
  const parsed = Number.parseInt(
    String(threshold ?? syncConfig.mirrorMonthSplitThreshold),
    10,
  );
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return DEFAULT_MONTH_SPLIT_THRESHOLD;
  }

  return parsed;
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

export function getWeekOfMonth(eventDate) {
  if (!isNonEmptyString(eventDate) || eventDate.length < 10) {
    return 1;
  }

  const dayOfMonth = Number.parseInt(eventDate.slice(8, 10), 10);
  if (!Number.isFinite(dayOfMonth) || dayOfMonth < 1) {
    return 1;
  }

  const weekNumber = Math.ceil(dayOfMonth / 7);
  return weekNumber > 5 ? 5 : weekNumber;
}

export function formatWeekFileName(weekNumber) {
  const boundedWeek = Math.min(
    5,
    Math.max(1, Number.parseInt(String(weekNumber), 10) || 1),
  );
  return `week-${String(boundedWeek).padStart(2, "0")}.md`;
}

export function resolveMonthDirectory({ yearMonth, logsRoot }) {
  if (!isNonEmptyString(yearMonth) || !/^\d{4}-\d{2}$/.test(yearMonth.trim())) {
    throw new Error(`Invalid yearMonth value: ${String(yearMonth)}`);
  }

  const [year, month] = yearMonth.trim().split("-");
  const monthFolder = MONTH_FOLDER_NAMES[month];
  if (!monthFolder) {
    throw new Error(`Unsupported month number in yearMonth: ${yearMonth}`);
  }

  const root = normalizeLogsRoot(logsRoot);
  return path.posix.join(root, year, monthFolder);
}

export function resolveMonthTargetPath({
  logsRoot,
  yearMonth,
  weekNumber,
  monthTotalEntries,
  monthSplitThreshold,
}) {
  const monthDirectory = resolveMonthDirectory({ yearMonth, logsRoot });
  const threshold = normalizeSplitThreshold(monthSplitThreshold);
  const totalEntries = Number(monthTotalEntries ?? 0);

  if (Number.isFinite(totalEntries) && totalEntries > threshold) {
    return path.posix.join(monthDirectory, formatWeekFileName(weekNumber));
  }

  return path.posix.join(monthDirectory, "README.md");
}

export function buildMonthTableHeader(title) {
  return [
    `# ${title}`,
    "",
    "| Timestamp (UTC) | Event ID | Project | Action | Ref | Part |",
    "| :--- | :--- | :--- | :--- | :--- | :--- |",
  ].join("\n");
}

export function formatEntryMarkdownRow(entry) {
  const timestamp = sanitizeCell(
    readEntryField(entry, "eventTimestamp", "event_timestamp"),
  );
  const eventId = sanitizeCell(readEntryField(entry, "eventId", "event_id"));
  const projectHash = sanitizeCell(
    readEntryField(entry, "projectHash", "project_hash", "project-unknown"),
  );
  const actionName = sanitizeCell(
    readEntryField(entry, "actionName", "action_name", "activity"),
  );
  const refValue = sanitizeCell(
    readEntryField(entry, "refName", "ref_name", "-"),
  );
  const sequenceIndex = Number(
    readEntryField(entry, "sequenceIndex", "sequence_index", 1),
  );
  const sequenceTotal = Number(
    readEntryField(entry, "sequenceTotal", "sequence_total", 1),
  );
  const partCell = `${sequenceIndex}/${sequenceTotal}`;

  return `| ${timestamp} | ${eventId} | \`${projectHash}\` | ${actionName} | ${refValue} | ${partCell} |`;
}

export function formatEntryCommitMessage(entry) {
  const eventDate = sanitizeCell(
    readEntryField(entry, "eventDate", "event_date"),
  );
  const eventId = sanitizeCell(readEntryField(entry, "eventId", "event_id"));
  const sequenceIndex = Number(
    readEntryField(entry, "sequenceIndex", "sequence_index", 1),
  );
  const sequenceTotal = Number(
    readEntryField(entry, "sequenceTotal", "sequence_total", 1),
  );

  return `chore(sync): log gitlab activity ${eventDate} (${eventId} ${sequenceIndex}/${sequenceTotal})`;
}

export function summarizeMonthLayout(
  entries,
  { logsRoot, monthSplitThreshold } = {},
) {
  const threshold = normalizeSplitThreshold(monthSplitThreshold);
  const monthStats = new Map();

  for (const entry of Array.isArray(entries) ? entries : []) {
    const yearMonth = String(readEntryField(entry, "yearMonth", "year_month"));
    if (!/^\d{4}-\d{2}$/.test(yearMonth)) {
      continue;
    }

    const weekNumber = Number(
      readEntryField(entry, "weekNumber", "week_number", 1),
    );
    if (!monthStats.has(yearMonth)) {
      monthStats.set(yearMonth, {
        yearMonth,
        totalEntries: 0,
        weeks: new Set(),
      });
    }

    const bucket = monthStats.get(yearMonth);
    bucket.totalEntries += 1;
    bucket.weeks.add(weekNumber);
  }

  return Array.from(monthStats.values())
    .sort((left, right) => left.yearMonth.localeCompare(right.yearMonth))
    .map((bucket) => {
      const splitByWeek = bucket.totalEntries > threshold;
      const monthDirectory = resolveMonthDirectory({
        yearMonth: bucket.yearMonth,
        logsRoot,
      });
      const weekNumbers = Array.from(bucket.weeks).sort((a, b) => a - b);

      return {
        yearMonth: bucket.yearMonth,
        directory: monthDirectory,
        totalEntries: bucket.totalEntries,
        splitByWeek,
        files: splitByWeek
          ? [
              "README.md",
              ...weekNumbers.map((weekNumber) =>
                formatWeekFileName(weekNumber),
              ),
            ]
          : ["README.md"],
      };
    });
}

function buildMonthHeading(yearMonth) {
  const [year, month] = yearMonth.split("-");
  const label = MONTH_LABELS[month] ?? month;
  return `GitLab Contributions — ${label} ${year}`;
}

function buildWeekHeading(yearMonth, weekNumber) {
  const [year, month] = yearMonth.split("-");
  const label = MONTH_LABELS[month] ?? month;
  const boundedWeek = Math.min(5, Math.max(1, Number(weekNumber) || 1));
  const rangeLabel = WEEK_DAY_RANGES[boundedWeek] ?? "01-31";
  return `GitLab Contributions — ${label} ${year} (Week ${String(boundedWeek).padStart(2, "0")}, days ${rangeLabel})`;
}

function buildIndexFileHeader(yearMonth) {
  return [
    `# ${buildMonthHeading(yearMonth)}`,
    "",
    "Activity log grouped by week within this month.",
    "",
    "## Weekly Logs",
    "",
  ].join("\n");
}

function ensureMonthIndexLink({
  repoPath,
  monthDirectory,
  yearMonth,
  weekNumber,
}) {
  const indexRelativePath = path.posix.join(monthDirectory, "README.md");
  const indexAbsolutePath = path.join(
    repoPath,
    ...indexRelativePath.split("/"),
  );
  const weekFileName = formatWeekFileName(weekNumber);
  const boundedWeek = Math.min(5, Math.max(1, Number(weekNumber) || 1));
  const rangeLabel = WEEK_DAY_RANGES[boundedWeek] ?? "01-31";
  const linkLine = `- [Week ${String(boundedWeek).padStart(2, "0")} (days ${rangeLabel})](./${weekFileName})`;

  fs.mkdirSync(path.dirname(indexAbsolutePath), { recursive: true });

  if (!fs.existsSync(indexAbsolutePath)) {
    fs.writeFileSync(
      indexAbsolutePath,
      `${buildIndexFileHeader(yearMonth)}${linkLine}\n`,
      "utf8",
    );
    return { indexUpdated: true, indexRelativePath };
  }

  const currentContent = fs.readFileSync(indexAbsolutePath, "utf8");
  if (currentContent.includes(`./${weekFileName}`)) {
    return { indexUpdated: false, indexRelativePath };
  }

  const prefix = currentContent.endsWith("\n")
    ? currentContent
    : `${currentContent}\n`;
  fs.writeFileSync(indexAbsolutePath, `${prefix}${linkLine}\n`, "utf8");
  return { indexUpdated: true, indexRelativePath };
}

function rowExistsInContent(content, eventId, sequenceIndex, sequenceTotal) {
  const markerPattern = `\\| ${eventId.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")} \\| .* \\| ${sequenceIndex}/${sequenceTotal} \\|`;
  return new RegExp(markerPattern).test(content);
}

export class MirrorLogWriter {
  constructor({
    repoPath = syncConfig.mirrorRepoPath,
    logsRoot = syncConfig.mirrorLogsRoot,
  } = {}) {
    if (!isNonEmptyString(repoPath)) {
      throw new Error("MirrorLogWriter requires a valid repoPath");
    }

    this.repoPath = path.resolve(repoPath.trim());
    this.logsRoot = normalizeLogsRoot(logsRoot);
  }

  appendEntry(entry) {
    const relativePath = String(
      readEntryField(entry, "targetPath", "target_path"),
    ).replace(/\\/g, "/");
    if (!isNonEmptyString(relativePath)) {
      throw new Error(
        "MirrorLogWriter.appendEntry requires a non-empty targetPath",
      );
    }

    const yearMonth = String(readEntryField(entry, "yearMonth", "year_month"));
    const weekNumber = Number(
      readEntryField(entry, "weekNumber", "week_number", 1),
    );
    const eventId = sanitizeCell(readEntryField(entry, "eventId", "event_id"));
    const sequenceIndex = Number(
      readEntryField(entry, "sequenceIndex", "sequence_index", 1),
    );
    const sequenceTotal = Number(
      readEntryField(entry, "sequenceTotal", "sequence_total", 1),
    );

    const absolutePath = path.join(this.repoPath, ...relativePath.split("/"));
    const monthDirectory = path.posix.dirname(relativePath);
    const fileName = path.posix.basename(relativePath);
    const isWeeklyFile = /^week-0[1-5]\.md$/.test(fileName);

    fs.mkdirSync(path.dirname(absolutePath), { recursive: true });

    let indexUpdated = false;
    let indexRelativePath = null;
    if (isWeeklyFile) {
      const indexResult = ensureMonthIndexLink({
        repoPath: this.repoPath,
        monthDirectory,
        yearMonth,
        weekNumber,
      });
      indexUpdated = indexResult.indexUpdated;
      indexRelativePath = indexResult.indexRelativePath;
    }

    const rowLine = formatEntryMarkdownRow(entry);

    if (!fs.existsSync(absolutePath)) {
      const heading = isWeeklyFile
        ? buildWeekHeading(yearMonth, weekNumber)
        : buildMonthHeading(yearMonth);
      const initialContent = `${buildMonthTableHeader(heading)}\n${rowLine}\n`;
      fs.writeFileSync(absolutePath, initialContent, "utf8");

      const touchedFiles =
        indexUpdated && indexRelativePath
          ? [indexRelativePath, relativePath]
          : [relativePath];

      return {
        relativePath,
        absolutePath,
        indexUpdated,
        indexRelativePath,
        touchedFiles,
        appended: true,
        rowLine,
        commitMessage: formatEntryCommitMessage(entry),
      };
    }

    const currentContent = fs.readFileSync(absolutePath, "utf8");
    if (
      rowExistsInContent(currentContent, eventId, sequenceIndex, sequenceTotal)
    ) {
      return {
        relativePath,
        absolutePath,
        indexUpdated,
        indexRelativePath,
        touchedFiles:
          indexUpdated && indexRelativePath ? [indexRelativePath] : [],
        appended: false,
        rowLine,
        commitMessage: formatEntryCommitMessage(entry),
      };
    }

    const prefix = currentContent.endsWith("\n")
      ? currentContent
      : `${currentContent}\n`;
    fs.writeFileSync(absolutePath, `${prefix}${rowLine}\n`, "utf8");

    const touchedFiles =
      indexUpdated && indexRelativePath
        ? [indexRelativePath, relativePath]
        : [relativePath];

    return {
      relativePath,
      absolutePath,
      indexUpdated,
      indexRelativePath,
      touchedFiles,
      appended: true,
      rowLine,
      commitMessage: formatEntryCommitMessage(entry),
    };
  }
}
