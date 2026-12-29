import { ENV_TO_CONFIG_KEY } from "./sync-config.constants.mjs";

/**
 * Valida que las claves requeridas existan y no estén vacías en la configuración dada.
 *
 * @param {Record<string, unknown>} config Configuración a validar.
 * @param {string[]} requiredKeys Claves (env o camelCase) requeridas.
 * @returns {Record<string, unknown>} La misma configuración si es válida.
 * @throws {Error} Si falta alguna clave requerida.
 */
export function validateSyncConfig(config, requiredKeys) {
  if (!Array.isArray(requiredKeys) || requiredKeys.length === 0) {
    return config;
  }

  const missingKeys = [];
  for (const rawKey of requiredKeys) {
    const configKey = ENV_TO_CONFIG_KEY[rawKey] ?? rawKey;
    const currentValue = config?.[configKey];
    const isMissing =
      currentValue === undefined ||
      currentValue === null ||
      (typeof currentValue === "string" && currentValue.trim().length === 0);

    if (isMissing) {
      missingKeys.push(rawKey);
    }
  }

  if (missingKeys.length > 0) {
    throw new Error(
      `Missing required sync configuration: ${missingKeys.join(", ")}`,
    );
  }

  return config;
}
