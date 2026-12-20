import { requireSyncConfig, syncConfig } from "../../config/sync.config.mjs";

export async function fetchGitLabCalendar() {
  requireSyncConfig(["gitlabUsername"]);

  const encodedUsername = encodeURIComponent(syncConfig.gitlabUsername);
  const response = await fetch(
    `https://gitlab.com/users/${encodedUsername}/calendar.json`,
  );

  if (!response.ok) {
    throw new Error(`GitLab API error: ${response.status}`);
  }

  return response.json();
}

export function normalizeGitLabCalendar(calendar) {
  return Object.entries(calendar)
    .map(([date, count]) => ({
      date,
      count: Number(count),
    }))
    .sort((left, right) => left.date.localeCompare(right.date));
}
