import fs from "node:fs";
import path from "node:path";
import { syncConfig } from "../../config/sync.config.mjs";

/**
 * Gestiona la persistencia y consulta del estado de fechas sincronizadas en disco.
 */
export class StateManager {
  #stateFile;

  /**
   * Crea una instancia de `StateManager`.
   *
   * @param {string} stateFile Ruta al archivo JSON donde se almacena el estado.
   */
  constructor(stateFile) {
    this.#stateFile = stateFile;
  }

  /**
   * Devuelve la ruta del archivo de estado asociado.
   *
   * @returns {string} Ruta del archivo de estado.
   */
  get stateFile() {
    return this.#stateFile;
  }

  /**
   * Carga el estado desde disco; si no existe o está corrupto, devuelve un estado vacío.
   *
   * @returns {{ counts: Record<string, number> }} Estado persistido.
   * @throws {Error} Si ocurre un error de E/S distinto de JSON inválido al leer el archivo.
   */
  load() {
    if (!fs.existsSync(this.#stateFile)) {
      return { counts: {} };
    }

    try {
      const parsed = JSON.parse(fs.readFileSync(this.#stateFile, "utf8"));
      return parsed && typeof parsed.counts === "object"
        ? parsed
        : { counts: {} };
    } catch {
      return { counts: {} };
    }
  }

  /**
   * Guarda el estado en disco, creando los directorios intermedios si es necesario.
   *
   * @param {{ counts: Record<string, number> }} state Objeto de estado a persistir.
   * @returns {void}
   * @throws {Error} Si falla la creación del directorio o la escritura del archivo.
   */
  save(state) {
    fs.mkdirSync(path.dirname(this.#stateFile), { recursive: true });
    fs.writeFileSync(
      this.#stateFile,
      `${JSON.stringify(state, null, 2)}\n`,
      "utf8",
    );
  }

  /**
   * Calcula cuántas contribuciones quedan pendientes de sincronizar para una fecha.
   *
   * @param {string} date Fecha en formato `YYYY-MM-DD`.
   * @param {number} totalCount Total de contribuciones reportadas para la fecha.
   * @returns {number} Cantidad pendiente (nunca menor que 0).
   */
  getPending(date, totalCount) {
    const state = this.load();
    const syncedCount = Number(state.counts[date] || 0);
    return Math.max(0, totalCount - syncedCount);
  }

  /**
   * Registra el total sincronizado para una fecha y persiste el estado en disco.
   *
   * @param {string} date Fecha en formato `YYYY-MM-DD`.
   * @param {number} totalCount Total de contribuciones sincronizadas para la fecha.
   * @returns {void}
   * @throws {Error} Si falla al guardar el estado en disco.
   */
  markSynced(date, totalCount) {
    const state = this.load();
    state.counts[date] = totalCount;
    this.save(state);
  }
}

/**
 * Instancia de estado para las contribuciones sincronizadas de GitLab.
 *
 * @type {StateManager}
 */
export const gitlabState = new StateManager(syncConfig.stateFileGitLab);

/**
 * Instancia de estado para las contribuciones sincronizadas de Bitbucket.
 *
 * @type {StateManager}
 */
export const bitbucketState = new StateManager(syncConfig.stateFileBitbucket);
