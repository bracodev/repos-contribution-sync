/**
 * Verifica si un valor es un string no vacío tras recortar espacios.
 *
 * @param {unknown} value Valor a evaluar.
 * @returns {boolean} `true` si es string no vacío.
 */
export function isNonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

/**
 * Convierte un valor a entero positivo o devuelve un fallback.
 *
 * @param {unknown} value Valor candidato.
 * @param {number} fallbackValue Valor por defecto.
 * @returns {number} Entero positivo.
 */
export function parsePositiveInteger(value, fallbackValue) {
  if (!isNonEmptyString(value)) {
    return fallbackValue;
  }

  const parsedValue = Number.parseInt(value.trim(), 10);
  if (!Number.isFinite(parsedValue) || parsedValue <= 0) {
    return fallbackValue;
  }

  return parsedValue;
}

/**
 * Convierte un valor a entero no negativo o devuelve un fallback.
 *
 * @param {unknown} value Valor candidato.
 * @param {number} fallbackValue Valor por defecto.
 * @returns {number} Entero no negativo.
 */
export function parseNonNegativeInteger(value, fallbackValue) {
  if (!isNonEmptyString(value)) {
    return fallbackValue;
  }

  const parsedValue = Number.parseInt(value.trim(), 10);
  if (!Number.isFinite(parsedValue) || parsedValue < 0) {
    return fallbackValue;
  }

  return parsedValue;
}

/**
 * Convierte un valor a hora válida (0-23) o `null`.
 *
 * @param {unknown} value Valor candidato.
 * @returns {number | null} Hora parseada o `null`.
 */
export function parseOptionalHour(value) {
  if (!isNonEmptyString(value)) {
    return null;
  }

  const parsedHour = Number.parseInt(value.trim(), 10);
  if (!Number.isFinite(parsedHour) || parsedHour < 0 || parsedHour > 23) {
    return null;
  }

  return parsedHour;
}

/**
 * Convierte un valor de entorno a booleano con fallback.
 *
 * @param {unknown} value Valor candidato.
 * @param {boolean} [fallbackValue=false] Valor por defecto.
 * @returns {boolean} Booleano normalizado.
 */
export function parseBooleanFlag(value, fallbackValue = false) {
  if (!isNonEmptyString(value)) {
    return fallbackValue;
  }

  const normalizedValue = value.trim().toLowerCase();
  if (
    normalizedValue === "true" ||
    normalizedValue === "1" ||
    normalizedValue === "yes"
  ) {
    return true;
  }

  if (
    normalizedValue === "false" ||
    normalizedValue === "0" ||
    normalizedValue === "no"
  ) {
    return false;
  }

  return fallbackValue;
}
