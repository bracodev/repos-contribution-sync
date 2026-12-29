import { syncConfig, validateSyncConfig } from "../config/sync.config.mjs";

/**
 * Obtiene el calendario público de contribuciones del usuario configurado en GitLab.
 *
 * @param {Record<string, unknown>} [config=syncConfig] Configuración inyectada para tests o multi-entorno.
 * @returns {Promise<Record<string, number>>} Mapa de fechas (`YYYY-MM-DD`) a cantidad de contribuciones.
 * @throws {Error} Si falta `gitlabUsername` en la configuración o si la API de GitLab responde con error.
 */
export async function fetchGitLabCalendar(config = syncConfig) {
  const effectiveConfig = config ?? syncConfig;
  validateSyncConfig(effectiveConfig, ["gitlabUsername"]);

  const encodedUsername = encodeURIComponent(effectiveConfig.gitlabUsername);
  const response = await fetch(
    `https://gitlab.com/users/${encodedUsername}/calendar.json`,
  );

  if (!response.ok) {
    throw new Error(`GitLab API error: ${response.status}`);
  }

  return response.json();
}

/**
 * Normaliza y ordena cronológicamente el calendario crudo devuelto por GitLab.
 *
 * @param {Record<string, number | string>} calendar Mapa de fechas a conteos de actividad.
 * @returns {Array<{ date: string, count: number }>} Lista ordenada por fecha ascendente.
 * @throws {TypeError} Si `calendar` es `null` o no es un objeto válido para `Object.entries`.
 */
export function normalizeGitLabCalendar(calendar) {
  return Object.entries(calendar)
    .map(([date, count]) => ({
      date,
      count: Number(count),
    }))
    .sort((left, right) => left.date.localeCompare(right.date));
}
