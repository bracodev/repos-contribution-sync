import { syncConfig, validateSyncConfig } from "../config/sync.config.mjs";

const BITBUCKET_API_BASE = "https://api.bitbucket.org/2.0";

/**
 * Construye las cabeceras de autenticación para la API v2 de Bitbucket.
 *
 * @param {Record<string, unknown>} config Configuración efectiva.
 * @returns {Record<string, string>} Cabeceras HTTP.
 */
function buildAuthHeaders(config) {
  const token = String(config.bitbucketToken ?? "").trim();
  const username = String(config.bitbucketUsername ?? "").trim();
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

/**
 * Solicita un recurso JSON de Bitbucket lanzando error descriptivo si falla.
 *
 * @param {string} url URL completa a consultar.
 * @param {Record<string, unknown>} config Configuración efectiva.
 * @returns {Promise<unknown>} Cuerpo JSON parseado.
 */
async function fetchJsonWithAuthFallback(url, config) {
  const response = await fetch(url, { headers: buildAuthHeaders(config) });

  if (!response.ok) {
    // Protege contra mocks de fetch en pruebas que no implementan response.text().
    const body =
      typeof response.text === "function"
        ? await response.text().catch(() => "")
        : "";
    throw new Error(
      `Bitbucket API error (${response.status}): ${url}${body ? ` - ${body}` : ""}`,
    );
  }

  return response.json();
}

/**
 * Recorre todas las páginas (`next`) de un endpoint paginado de Bitbucket.
 *
 * @param {string} initialUrl Primera URL a consultar.
 * @param {Record<string, unknown>} config Configuración efectiva.
 * @returns {Promise<Array<Record<string, unknown>>>} Elementos acumulados.
 */
async function fetchAllPages(initialUrl, config) {
  const items = [];
  let nextUrl = initialUrl;

  while (nextUrl) {
    const payload = await fetchJsonWithAuthFallback(nextUrl, config);
    if (Array.isArray(payload.values)) {
      items.push(...payload.values);
    }
    nextUrl = payload.next || null;
  }

  return items;
}

/**
 * Convierte una fecha ISO a `YYYY-MM-DD` o `null` si no es válida.
 *
 * @param {unknown} value Valor de fecha.
 * @returns {string | null} Fecha ISO corta.
 */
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

/**
 * Obtiene el calendario de commits de un workspace de Bitbucket.
 *
 * @param {Record<string, unknown>} [config=syncConfig] Configuración inyectada para tests o multi-entorno.
 * @returns {Promise<Record<string, number>>} Mapa de fechas a cantidad de commits.
 */
export async function fetchBitbucketCommits(config = syncConfig) {
  const effectiveConfig = config ?? syncConfig;
  validateSyncConfig(effectiveConfig, [
    "bitbucketUsername",
    "bitbucketToken",
    "bitbucketWorkspace",
  ]);

  const workspace = encodeURIComponent(effectiveConfig.bitbucketWorkspace);
  const repositories = await fetchAllPages(
    `${BITBUCKET_API_BASE}/repositories/${workspace}?pagelen=100`,
    effectiveConfig,
  );

  const calendar = {};

  for (const repository of repositories) {
    const fullName = repository?.full_name;
    if (!fullName) {
      continue;
    }

    const encodedRepo = String(fullName)
      .split("/")
      .map((segment) => encodeURIComponent(segment))
      .join("/");

    const commits = await fetchAllPages(
      `${BITBUCKET_API_BASE}/repositories/${encodedRepo}/commits?pagelen=100`,
      effectiveConfig,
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

/**
 * Normaliza y filtra el mapa de fechas de Bitbucket conservando conteos positivos.
 *
 * @param {Record<string, number>} calendar Mapa de fechas a conteos.
 * @returns {Array<{ date: string, count: number }>} Lista ordenada por fecha.
 */
export function normalizeBitbucketCalendar(calendar) {
  return Object.entries(calendar || {})
    .map(([date, count]) => ({
      date,
      count: Number(count) || 0,
    }))
    .filter((entry) => entry.count > 0)
    .sort((left, right) => left.date.localeCompare(right.date));
}
