import path from "node:path";
import { config as loadEnv } from "dotenv";

loadEnv();

const DEFAULT_AUTHOR_NAME = "bracodev";
const DEFAULT_TARGET_BRANCH = "main";
const DEFAULT_STATE_DIR = ".state";

const mirrorRepoPath = process.env.MIRROR_REPO_PATH
  ? path.resolve(process.env.MIRROR_REPO_PATH)
  : "";
const mirrorStateDir = process.env.MIRROR_STATE_DIR
  ? path.resolve(process.env.MIRROR_STATE_DIR)
  : path.join(process.cwd(), DEFAULT_STATE_DIR);

/**
 * Configuración centralizada para la sincronización de actividad desde GitLab y Bitbucket hacia GitHub.
 *
 * @typedef {Object} SyncConfig
 * @property {string} mirrorRepoPath Ruta absoluta al repositorio espejo local.
 * @property {string} mirrorStateDir Ruta absoluta al directorio donde se persiste el estado.
 * @property {string} mirrorAuthorEmail Correo electrónico del autor para los commits.
 * @property {string} mirrorAuthorName Nombre del autor para los commits.
 * @property {string} githubRemoteUrl URL del remoto de GitHub destino.
 * @property {string} githubTargetBranch Rama destino en el repositorio remoto.
 * @property {string} gitlabUsername Nombre de usuario de GitLab a consultar.
 * @property {string} bitbucketUsername Nombre de usuario de Bitbucket a consultar.
 * @property {string} bitbucketToken Token o App Password de Bitbucket.
 * @property {string} bitbucketWorkspace Workspace de Bitbucket a consultar.
 * @property {string} stateFileGitLab Ruta al archivo JSON de fechas sincronizadas de GitLab.
 * @property {string} stateFileBitbucket Ruta al archivo JSON de fechas sincronizadas de Bitbucket.
 *
 * @type {SyncConfig}
 */
export const syncConfig = {
  mirrorRepoPath,
  mirrorStateDir,
  mirrorAuthorEmail: process.env.MIRROR_AUTHOR_EMAIL?.trim() || "",
  mirrorAuthorName:
    process.env.MIRROR_AUTHOR_NAME?.trim() || DEFAULT_AUTHOR_NAME,
  githubRemoteUrl: process.env.GITHUB_REMOTE_URL?.trim() || "",
  githubTargetBranch:
    process.env.GITHUB_TARGET_BRANCH?.trim() || DEFAULT_TARGET_BRANCH,
  gitlabUsername: process.env.GITLAB_USERNAME?.trim() || "",
  bitbucketUsername: process.env.BITBUCKET_USERNAME?.trim() || "",
  bitbucketToken: process.env.BITBUCKET_TOKEN?.trim() || "",
  bitbucketWorkspace: process.env.BITBUCKET_WORKSPACE?.trim() || "",
  stateFileGitLab: path.join(mirrorStateDir, "gitlab-synced-dates.json"),
  stateFileBitbucket: path.join(mirrorStateDir, "bitbucket-synced-dates.json"),
};

/**
 * Valida que las claves requeridas existan y tengan un valor no vacío en `syncConfig`.
 *
 * @param {Array<keyof SyncConfig>} keys Lista de claves de configuración obligatorias.
 * @returns {void}
 * @throws {Error} Si falta alguna clave requerida en `syncConfig`.
 */
export function requireSyncConfig(keys) {
  const missingKeys = keys.filter((key) => !syncConfig[key]);

  if (missingKeys.length > 0) {
    throw new Error(`Missing required config: ${missingKeys.join(", ")}`);
  }
}
