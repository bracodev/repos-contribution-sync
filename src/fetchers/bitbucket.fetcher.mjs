import { requireSyncConfig, syncConfig } from "../../config/sync.config.mjs";

async function fetchAllPages(initialUrl, authHeader) {
  const results = [];
  let nextUrl = initialUrl;

  while (nextUrl) {
    const response = await fetch(nextUrl, {
      headers: {
        Authorization: authHeader,
        Accept: "application/json",
      },
    });

    if (!response.ok) {
      throw new Error(`Bitbucket API error (${response.status}): ${nextUrl}`);
    }

    const payload = await response.json();

    if (Array.isArray(payload.values)) {
      results.push(...payload.values);
    }

    nextUrl = payload.next || null;
  }

  return results;
}

export async function fetchBitbucketCommits() {
  requireSyncConfig([
    "bitbucketUsername",
    "bitbucketToken",
    "bitbucketWorkspace",
  ]);

  const credentials = Buffer.from(
    `${syncConfig.bitbucketUsername}:${syncConfig.bitbucketToken}`,
  ).toString("base64");
  const authHeader = `Basic ${credentials}`;
  const workspace = encodeURIComponent(syncConfig.bitbucketWorkspace);

  const repositories = await fetchAllPages(
    `https://api.bitbucket.org/2.0/repositories/${workspace}?pagelen=100`,
    authHeader,
  );

  const calendar = {};

  for (const repository of repositories) {
    const commits = await fetchAllPages(
      `https://api.bitbucket.org/2.0/repositories/${repository.full_name}/commits?pagelen=100`,
      authHeader,
    );

    for (const commit of commits) {
      const activityDate = commit.date.slice(0, 10);
      calendar[activityDate] = (calendar[activityDate] || 0) + 1;
    }
  }

  return calendar;
}

export function normalizeBitbucketCalendar(calendar) {
  return Object.entries(calendar)
    .map(([date, count]) => ({
      date,
      count: Number(count),
    }))
    .sort((left, right) => left.date.localeCompare(right.date));
}
