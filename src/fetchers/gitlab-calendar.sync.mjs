import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { syncConfig } from "../config/sync.config.mjs";
import {
  getWeekOfMonth,
  resolveMonthTargetPath,
} from "../lib/mirror-log.writer.mjs";

const CACHE_SCHEMA_VERSION = 1;
const DEFAULT_PER_PAGE = 100;
const LINK_NEXT_PATTERN = /<([^>]+)>;\s*rel="next"/i;

const SAFE_GENERIC_BRANCHES = new Set([
  "main",
  "master",
  "develop",
  "dev",
  "staging",
  "stage",
  "production",
  "prod",
  "release",
  "qa",
  "test",
  "testing",
]);

function isNonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function hashShort(rawValue, length = 8) {
  return crypto
    .createHash("sha256")
    .update(String(rawValue))
    .digest("hex")
    .slice(0, length);
}

function formatDateInTimeZone(isoTimestamp, timeZone) {
  const dateObject = new Date(isoTimestamp);
  if (Number.isNaN(dateObject.getTime())) {
    return null;
  }

  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });

  const parts = formatter.formatToParts(dateObject);
  const year = parts.find((part) => part.type === "year")?.value;
  const month = parts.find((part) => part.type === "month")?.value;
  const day = parts.find((part) => part.type === "day")?.value;

  if (!year || !month || !day) {
    return null;
  }

  return `${year}-${month}-${day}`;
}

function parseNextLinkHeader(headers) {
  if (!headers) {
    return null;
  }

  const linkValue =
    typeof headers.get === "function" ? headers.get("link") : headers.link;
  if (!isNonEmptyString(linkValue)) {
    return null;
  }

  const match = linkValue.match(LINK_NEXT_PATTERN);
  return match ? match[1] : null;
}

function computeEventWeight(actionName, pushData, countPushCommits) {
  if (!countPushCommits) {
    return 1;
  }

  if (actionName.startsWith("pushed")) {
    const rawCommitCount = Number(pushData?.commit_count);
    if (Number.isFinite(rawCommitCount) && rawCommitCount > 0) {
      return Math.floor(rawCommitCount);
    }
  }

  return 1;
}

function sanitizeProjectHash(projectId) {
  if (
    projectId === undefined ||
    projectId === null ||
    String(projectId).trim().length === 0
  ) {
    return "project-unknown";
  }

  return `project-${hashShort(String(projectId).trim(), 8)}`;
}

function sanitizeRefName(rawRef, includeRawRef) {
  if (!isNonEmptyString(rawRef)) {
    return "";
  }

  const normalizedRef = rawRef
    .trim()
    .replace(/^refs\/heads\//, "")
    .replace(/^refs\/tags\//, "tag:");
  if (includeRawRef) {
    return normalizedRef.slice(0, 48);
  }

  const lowerRef = normalizedRef.toLowerCase();
  if (SAFE_GENERIC_BRANCHES.has(lowerRef)) {
    return lowerRef;
  }

  if (lowerRef.startsWith("tag:")) {
    return "tag";
  }

  return `ref-${hashShort(normalizedRef, 4)}`;
}

function sanitizeGitLabEvent(rawEvent, { timeZone, includeRawRef = false }) {
  if (!rawEvent || typeof rawEvent !== "object") {
    return null;
  }

  const rawCreatedAt = rawEvent.created_at ?? rawEvent.eventTimestamp;
  if (!isNonEmptyString(rawCreatedAt)) {
    return null;
  }

  const dateObject = new Date(rawCreatedAt);
  if (Number.isNaN(dateObject.getTime())) {
    return null;
  }

  const eventTimestamp = dateObject.toISOString();
  const eventDate = formatDateInTimeZone(eventTimestamp, timeZone);
  if (!eventDate) {
    return null;
  }

  const actionName = isNonEmptyString(
    rawEvent.action_name ?? rawEvent.actionName,
  )
    ? String(rawEvent.action_name ?? rawEvent.actionName)
        .trim()
        .toLowerCase()
    : "activity";

  const pushCount = computeEventWeight(actionName, rawEvent.push_data, true);
  const weight =
    Number.isFinite(Number(rawEvent.weight)) && Number(rawEvent.weight) > 0
      ? Math.floor(Number(rawEvent.weight))
      : pushCount;

  const projectHash = isNonEmptyString(rawEvent.projectHash)
    ? rawEvent.projectHash.trim()
    : sanitizeProjectHash(rawEvent.project_id);

  const rawRef = rawEvent.push_data?.ref ?? rawEvent.refName ?? "";
  const refName =
    isNonEmptyString(rawEvent.refName) && !rawEvent.push_data
      ? rawEvent.refName.trim()
      : sanitizeRefName(rawRef, includeRawRef);

  const rawId = rawEvent.id ?? rawEvent.eventId;
  const eventId =
    rawId !== undefined && rawId !== null && String(rawId).trim().length > 0
      ? String(rawId).trim()
      : hashShort(
          `${eventTimestamp}|${projectHash}|${actionName}|${refName}|${weight}`,
          12,
        );

  return {
    eventId,
    eventDate,
    eventTimestamp,
    yearMonth: eventDate.slice(0, 7),
    weekNumber: getWeekOfMonth(eventDate),
    projectHash,
    actionName,
    refName,
    weight,
  };
}

function writeJsonAtomically(targetPath, data) {
  const resolvedPath = path.resolve(targetPath);
  fs.mkdirSync(path.dirname(resolvedPath), { recursive: true });
  const tempFilePath = `${resolvedPath}.${process.pid}.tmp`;

  try {
    fs.writeFileSync(
      tempFilePath,
      `${JSON.stringify(data, null, 2)}\n`,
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

function sortEventsAscending(events) {
  return [...events].sort((left, right) => {
    const timeComparison = left.eventTimestamp.localeCompare(
      right.eventTimestamp,
    );
    if (timeComparison !== 0) {
      return timeComparison;
    }

    return left.eventId.localeCompare(right.eventId);
  });
}

export class GitLabCalendarSync {
  constructor(options = {}) {
    this.username = isNonEmptyString(options.username)
      ? options.username.trim()
      : syncConfig.gitlabUsername;

    this.token = isNonEmptyString(options.token)
      ? options.token.trim()
      : syncConfig.gitlabToken;

    const configuredBaseUrl = isNonEmptyString(options.baseUrl)
      ? options.baseUrl.trim()
      : syncConfig.gitlabBaseUrl || "https://gitlab.com/api/v4";
    this.baseUrl = configuredBaseUrl.replace(/\/+$/, "");

    this.timeZone = isNonEmptyString(options.timeZone)
      ? options.timeZone.trim()
      : syncConfig.gitlabTimeZone || "America/Caracas";

    this.stateManager = options.stateManager ?? null;
    this.cacheFile = isNonEmptyString(options.cacheFile)
      ? path.resolve(options.cacheFile.trim())
      : null;
    this.perPage =
      Number.isFinite(Number(options.perPage)) && Number(options.perPage) > 0
        ? Math.floor(Number(options.perPage))
        : DEFAULT_PER_PAGE;
    this.logsRoot = isNonEmptyString(options.logsRoot)
      ? options.logsRoot.trim()
      : syncConfig.mirrorLogsRoot;
    this.monthSplitThreshold = Number.isFinite(
      Number(options.monthSplitThreshold),
    )
      ? Math.floor(Number(options.monthSplitThreshold))
      : syncConfig.mirrorMonthSplitThreshold;
    this.includeRawRef = Boolean(options.includeRawRef);
    this.fetchImpl =
      typeof options.fetchImpl === "function"
        ? options.fetchImpl
        : (url, init) => globalThis.fetch(url, init);
    this.lastLoadMeta = {
      fromCache: false,
      fetchedAt: null,
      cacheFile: this.cacheFile,
      eventsCount: 0,
    };
  }

  buildHeaders() {
    const headers = { Accept: "application/json" };
    if (isNonEmptyString(this.token)) {
      headers["PRIVATE-TOKEN"] = this.token;
    }

    return headers;
  }

  async resolveUserId() {
    if (!isNonEmptyString(this.username)) {
      throw new Error("GitLabCalendarSync requires a valid username");
    }

    const url = `${this.baseUrl}/users?username=${encodeURIComponent(this.username)}`;
    const response = await this.fetchImpl(url, {
      headers: this.buildHeaders(),
    });

    if (!response.ok) {
      throw new Error(`GitLab API error (${response.status}): ${url}`);
    }

    const users = await response.json();
    if (
      !Array.isArray(users) ||
      users.length === 0 ||
      users[0]?.id === undefined
    ) {
      throw new Error(`GitLab user not found: ${this.username}`);
    }

    return users[0].id;
  }

  async fetchRawEventsFromApi() {
    const userId = await this.resolveUserId();
    const collectedEvents = [];
    const visitedUrls = new Set();
    let nextUrl = `${this.baseUrl}/users/${encodeURIComponent(String(userId))}/events?per_page=${this.perPage}`;

    while (nextUrl) {
      if (visitedUrls.has(nextUrl)) {
        break;
      }
      visitedUrls.add(nextUrl);

      const response = await this.fetchImpl(nextUrl, {
        headers: this.buildHeaders(),
      });
      if (!response.ok) {
        throw new Error(`GitLab API error (${response.status}): ${nextUrl}`);
      }

      const pageItems = await response.json();
      if (!Array.isArray(pageItems) || pageItems.length === 0) {
        break;
      }

      collectedEvents.push(...pageItems);
      nextUrl = parseNextLinkHeader(response.headers);
    }

    return collectedEvents;
  }

  readCache() {
    if (!isNonEmptyString(this.cacheFile) || !fs.existsSync(this.cacheFile)) {
      return null;
    }

    try {
      const rawContent = fs.readFileSync(this.cacheFile, "utf8");
      if (!isNonEmptyString(rawContent)) {
        return null;
      }

      const parsed = JSON.parse(rawContent);
      if (
        !parsed ||
        parsed.version !== CACHE_SCHEMA_VERSION ||
        parsed.username !== this.username ||
        parsed.timeZone !== this.timeZone ||
        !Array.isArray(parsed.events)
      ) {
        return null;
      }

      return parsed;
    } catch {
      return null;
    }
  }

  writeCache(sanitizedEvents, fetchedAt) {
    if (!isNonEmptyString(this.cacheFile)) {
      return null;
    }

    const calendar = this.buildCalendarFromEvents(sanitizedEvents, {
      countPushCommits: true,
    });
    const range = this.summarizeCalendarRange(calendar);
    const payload = {
      version: CACHE_SCHEMA_VERSION,
      fetchedAt,
      username: this.username,
      timeZone: this.timeZone,
      eventsCount: sanitizedEvents.length,
      range,
      events: sanitizedEvents,
    };

    return writeJsonAtomically(this.cacheFile, payload);
  }

  filterEventsByDateRange(events, { since, until } = {}) {
    const normalizedSince = isNonEmptyString(since) ? since.trim() : null;
    const normalizedUntil = isNonEmptyString(until) ? until.trim() : null;

    return events.filter((event) => {
      if (normalizedSince && event.eventDate < normalizedSince) {
        return false;
      }

      if (normalizedUntil && event.eventDate > normalizedUntil) {
        return false;
      }

      return true;
    });
  }

  async loadEvents({ refresh = false, since, until } = {}) {
    if (!refresh) {
      const cached = this.readCache();
      if (cached) {
        const sanitized = sortEventsAscending(
          cached.events
            .map((item) =>
              sanitizeGitLabEvent(item, {
                timeZone: this.timeZone,
                includeRawRef: this.includeRawRef,
              }),
            )
            .filter(Boolean),
        );
        const filtered = this.filterEventsByDateRange(sanitized, {
          since,
          until,
        });
        this.lastLoadMeta = {
          fromCache: true,
          fetchedAt: cached.fetchedAt ?? null,
          cacheFile: this.cacheFile,
          eventsCount: filtered.length,
        };
        return {
          events: filtered,
          allEventsCount: sanitized.length,
          fromCache: true,
          fetchedAt: cached.fetchedAt ?? null,
          cacheFile: this.cacheFile,
        };
      }
    }

    const rawEvents = await this.fetchRawEventsFromApi();
    const sanitized = sortEventsAscending(
      rawEvents
        .map((item) =>
          sanitizeGitLabEvent(item, {
            timeZone: this.timeZone,
            includeRawRef: this.includeRawRef,
          }),
        )
        .filter(Boolean),
    );

    const fetchedAt = new Date().toISOString();
    const writtenCacheFile = this.writeCache(sanitized, fetchedAt);
    const filtered = this.filterEventsByDateRange(sanitized, { since, until });

    this.lastLoadMeta = {
      fromCache: false,
      fetchedAt,
      cacheFile: writtenCacheFile,
      eventsCount: filtered.length,
    };

    return {
      events: filtered,
      allEventsCount: sanitized.length,
      fromCache: false,
      fetchedAt,
      cacheFile: writtenCacheFile,
    };
  }

  buildCalendarFromEvents(events, { countPushCommits = true } = {}) {
    const totalsByDate = new Map();

    for (const event of Array.isArray(events) ? events : []) {
      const increment = countPushCommits
        ? Math.max(1, Number(event.weight ?? 1))
        : 1;
      const previous = totalsByDate.get(event.eventDate) ?? 0;
      totalsByDate.set(event.eventDate, previous + increment);
    }

    const sortedCalendar = {};
    const sortedDates = Array.from(totalsByDate.keys()).sort();
    for (const dateKey of sortedDates) {
      sortedCalendar[dateKey] = totalsByDate.get(dateKey);
    }

    return sortedCalendar;
  }

  async fetchAllContributions({
    countPushCommits = true,
    refresh = false,
    since,
    until,
  } = {}) {
    const { events } = await this.loadEvents({ refresh, since, until });
    return this.buildCalendarFromEvents(events, { countPushCommits });
  }

  summarizeCalendarRange(calendar) {
    if (!calendar || typeof calendar !== "object") {
      return {
        dateFrom: null,
        dateTo: null,
        daysCount: 0,
        totalContributions: 0,
      };
    }

    const sortedDates = Object.keys(calendar)
      .filter((dateKey) => Number(calendar[dateKey]) > 0)
      .sort();

    if (sortedDates.length === 0) {
      return {
        dateFrom: null,
        dateTo: null,
        daysCount: 0,
        totalContributions: 0,
      };
    }

    const totalContributions = sortedDates.reduce(
      (sum, dateKey) => sum + Number(calendar[dateKey] ?? 0),
      0,
    );

    return {
      dateFrom: sortedDates[0],
      dateTo: sortedDates[sortedDates.length - 1],
      daysCount: sortedDates.length,
      totalContributions,
    };
  }

  getPendingContributions(calendar) {
    if (!calendar || typeof calendar !== "object") {
      return [];
    }

    const sortedDates = Object.keys(calendar).sort();
    const pendingItems = [];

    for (const dateKey of sortedDates) {
      const totalCount = Number(calendar[dateKey] ?? 0);
      if (!Number.isFinite(totalCount) || totalCount <= 0) {
        continue;
      }

      const pendingCount = this.stateManager
        ? this.stateManager.getPending(dateKey, totalCount)
        : Math.floor(totalCount);

      if (pendingCount > 0) {
        pendingItems.push({
          date: dateKey,
          totalCount: Math.floor(totalCount),
          pendingCount,
        });
      }
    }

    return pendingItems;
  }

  expandEventsToSyncEntries(
    events,
    {
      countPushCommits = true,
      logsRoot = this.logsRoot,
      monthSplitThreshold = this.monthSplitThreshold,
    } = {},
  ) {
    const orderedEvents = sortEventsAscending(
      Array.isArray(events) ? events : [],
    );
    const monthTotals = new Map();

    for (const event of orderedEvents) {
      const weight = countPushCommits
        ? Math.max(1, Number(event.weight ?? 1))
        : 1;
      monthTotals.set(
        event.yearMonth,
        (monthTotals.get(event.yearMonth) ?? 0) + weight,
      );
    }

    const entries = [];
    for (const event of orderedEvents) {
      const sequenceTotal = countPushCommits
        ? Math.max(1, Number(event.weight ?? 1))
        : 1;
      const monthTotalEntries =
        monthTotals.get(event.yearMonth) ?? sequenceTotal;
      const targetPath = resolveMonthTargetPath({
        logsRoot,
        yearMonth: event.yearMonth,
        weekNumber: event.weekNumber,
        monthTotalEntries,
        monthSplitThreshold,
      });

      for (
        let sequenceIndex = 1;
        sequenceIndex <= sequenceTotal;
        sequenceIndex += 1
      ) {
        entries.push({
          entryKey: `${event.eventId}:${sequenceIndex}`,
          eventId: event.eventId,
          sequenceIndex,
          sequenceTotal,
          eventDate: event.eventDate,
          eventTimestamp: event.eventTimestamp,
          yearMonth: event.yearMonth,
          weekNumber: event.weekNumber,
          projectHash: event.projectHash,
          actionName: event.actionName,
          refName: event.refName,
          targetPath,
        });
      }
    }

    return entries;
  }

  async inspectEvents({
    limit = 20,
    refresh = false,
    since,
    until,
    countPushCommits = true,
  } = {}) {
    const { events, fromCache, fetchedAt, cacheFile } = await this.loadEvents({
      refresh,
      since,
      until,
    });
    const calendar = this.buildCalendarFromEvents(events, { countPushCommits });
    const range = this.summarizeCalendarRange(calendar);
    const totalEntries = range.totalContributions;
    const boundedLimit =
      Number.isFinite(Number(limit)) && Number(limit) > 0
        ? Math.floor(Number(limit))
        : 20;

    return {
      fromCache,
      fetchedAt,
      cacheFile,
      totalEvents: events.length,
      totalEntries,
      range,
      sampleEvents: events.slice(-boundedLimit),
    };
  }

  async exportCalendar(outputPath, options = {}) {
    if (!isNonEmptyString(outputPath)) {
      throw new Error(
        "GitLabCalendarSync.exportCalendar requires a valid outputPath",
      );
    }

    const { refresh = false, since, until, countPushCommits = true } = options;
    const calendar = await this.fetchAllContributions({
      countPushCommits,
      refresh,
      since,
      until,
    });
    const range = this.summarizeCalendarRange(calendar);
    const payload = {
      generatedAt: new Date().toISOString(),
      fromCache: this.lastLoadMeta.fromCache,
      fetchedAt: this.lastLoadMeta.fetchedAt,
      timeZone: this.timeZone,
      range,
      calendar,
    };

    const writtenPath = writeJsonAtomically(outputPath, payload);
    return { outputPath: writtenPath, range, calendar };
  }
}
