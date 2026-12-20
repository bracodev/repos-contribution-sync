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

    if (Array.isArray(payload?.values)) {
      results.push(...payload.values);
    }

    nextUrl =
      typeof payload?.next === "string" && payload.next.length > 0
        ? payload.next
        : null;
  }

  return results;
}

/**
 * Obtiene el conteo de commits por fecha (`YYYY-MM-DD`) en todos los repositorios de un workspace de Bitbucket.
 *
 * @returns {Promise<Record<string, number>>} Mapa de fecha a cantidad de commits.
 * @throws {Error} Si falta configuración requerida o falla la API de Bitbucket.
 */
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

  /** @type {Record<string, number>} */
  const calendar = {};

  for (const repository of repositories) {
    const repoPath = repository?.full_name
      ? repository.full_name
          .split("/")
          .map((segment) => encodeURIComponent(segment))
          .join("/")
      : "";

    if (!repoPath) {
      continue;
    }

    const commits = await fetchAllPages(
      `https://api.bitbucket.org/2.0/repositories/${repoPath}/commits?pagelen=100`,
      authHeader,
    );

    for (const commit of commits) {
      if (typeof commit?.date !== "string" || commit.date.length < 10) {
        continue;
      }

      const activityDate = commit.date.slice(0, 10);
      calendar[activityDate] = (calendar[activityDate] || 0) + 1;
    }
  }

  return calendar;
}

/**
 * Normaliza y ordena cronológicamente un calendario de commits de Bitbucket.
 *
 * @param {Record<string, number>} calendar Mapa de fecha (`YYYY-MM-DD`) a cantidad.
 * @returns {Array<{ date: string, count: number }>} Entradas ordenadas por fecha ascendente.
 */
export function normalizeBitbucketCalendar(calendar) {
  return Object.entries(calendar)
    .map(([date, count]) => ({
      date,
      count: Number(count),
    }))
    .sort((left, right) => left.date.localeCompare(right.date));
}
