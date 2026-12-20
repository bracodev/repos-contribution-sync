import { requireSyncConfig, syncConfig } from "../config/sync.config.mjs";

const BITBUCKET_API_BASE = "https://api.bitbucket.org/2.0";

function buildAuthHeaders() {
  const token = syncConfig.bitbucketToken.trim();
  const username = syncConfig.bitbucketUsername.trim();
  const authMode = process.env.BITBUCKET_AUTH_MODE?.trim().toLowerCase();

  if (
    authMode === "bearer" ||
    token.startsWith("ATAT") ||
    token.startsWith("ATBB")
  ) {
    return {
      Authorization: `Bearer ${token}`,
      Accept: "application/json",
    };
  }

  if (authMode === "basic" && username) {
    const basic = Buffer.from(`${username}:${token}`, "utf8").toString(
      "base64",
    );
    return {
      Authorization: `Basic ${basic}`,
      Accept: "application/json",
    };
  }

  if (username) {
    const basic = Buffer.from(`${username}:${token}`, "utf8").toString(
      "base64",
    );
    return {
      Authorization: `Basic ${basic}`,
      Accept: "application/json",
    };
  }

  return {
    Authorization: `Bearer ${token}`,
    Accept: "application/json",
  };
}

async function fetchJsonWithAuthFallback(url) {
  const response = await fetch(url, { headers: buildAuthHeaders() });

  if (!response.ok) {
    const body = await response.text().catch(() => "");
    throw new Error(
      `Bitbucket API error (${response.status}): ${url}${body ? ` - ${body}` : ""}`,
    );
  }

  return response.json();
}

async function fetchAllPages(initialUrl) {
  const items = [];
  let nextUrl = initialUrl;

  while (nextUrl) {
    const payload = await fetchJsonWithAuthFallback(nextUrl);
    if (Array.isArray(payload.values)) {
      items.push(...payload.values);
    }
    nextUrl = payload.next || null;
  }

  return items;
}

function toIsoDate(value) {
  if (!value) {
    return null;
  }
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return null;
  }
  return parsed.toISOString().slice(0, 10);
}

export async function fetchBitbucketCommits() {
  requireSyncConfig([
    "bitbucketUsername",
    "bitbucketToken",
    "bitbucketWorkspace",
  ]);

  const workspace = encodeURIComponent(syncConfig.bitbucketWorkspace);
  const repositories = await fetchAllPages(
    `${BITBUCKET_API_BASE}/repositories/${workspace}?pagelen=100`,
  );

  const calendar = {};

  for (const repository of repositories) {
    const fullName = repository?.full_name;
    if (!fullName) {
      continue;
    }

    const encodedRepo = fullName
      .split("/")
      .map((segment) => encodeURIComponent(segment))
      .join("/");

    const commits = await fetchAllPages(
      `${BITBUCKET_API_BASE}/repositories/${encodedRepo}/commits?pagelen=100`,
    );

    for (const commit of commits) {
      const date = toIsoDate(commit?.date);
      if (!date) {
        continue;
      }
      calendar[date] = (calendar[date] || 0) + 1;
    }
  }

  return calendar;
}

export function normalizeBitbucketCalendar(calendar) {
  return Object.entries(calendar || {})
    .map(([date, count]) => ({
      date,
      count: Number(count) || 0,
    }))
    .filter((entry) => entry.count > 0)
    .sort((left, right) => left.date.localeCompare(right.date));
}
