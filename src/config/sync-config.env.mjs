import fs from "node:fs";
import path from "node:path";
import dotenv from "dotenv";
import { isNonEmptyString } from "./sync-config.parsers.mjs";

/**
 * Carga variables desde un archivo `.env` sin mutar `process.env` de forma implícita.
 *
 * @param {Record<string, string | undefined>} [env=process.env] Entorno base.
 * @param {{ cwd?: string, loadDotenv?: boolean, dotenvPath?: string }} [options] Opciones de carga.
 * @returns {Record<string, string | undefined>} Entorno efectivo resultante.
 */
export function loadEnvironmentVariables(env = process.env, options = {}) {
  const baseEnv = { ...env };
  const loadDotenv = options.loadDotenv ?? true;

  if (!loadDotenv || baseEnv.DOTENV_CONFIG_PATH === "/dev/null") {
    return baseEnv;
  }

  const cwd = options.cwd ?? process.cwd();
  const rawPath = options.dotenvPath ?? baseEnv.DOTENV_CONFIG_PATH;
  const resolvedDotenvPath = isNonEmptyString(rawPath)
    ? path.resolve(cwd, rawPath.trim())
    : path.resolve(cwd, ".env");

  if (!fs.existsSync(resolvedDotenvPath)) {
    return baseEnv;
  }

  // Se parsea en memoria para no alterar el entorno global en pruebas ni pisar overrides.
  const parsed = dotenv.parse(fs.readFileSync(resolvedDotenvPath, "utf8"));
  return { ...parsed, ...baseEnv };
}
