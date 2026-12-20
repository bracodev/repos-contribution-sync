import { spawnSync } from "node:child_process";
import { syncConfig } from "../../config/sync.config.mjs";

const DEFAULT_COMMIT_MESSAGE = "chore: sync activity";

/**
 * Ejecuta comandos Git sobre el repositorio espejo para generar y publicar commits vacíos.
 */
export class GitCommander {
  #options;

  /**
   * Crea una instancia de `GitCommander`.
   *
   * @param {{ commitMessage?: string, authorName?: string }} [options] Opciones de commit.
   */
  constructor(options = {}) {
    this.#options = {
      commitMessage: DEFAULT_COMMIT_MESSAGE,
      authorName: syncConfig.mirrorAuthorName,
      ...options,
    };
  }

  /**
   * Crea una cantidad dada de commits vacíos con fecha de autor y committer fijada.
   *
   * @param {string} date Fecha base (`YYYY-MM-DD` o ISO 8601) para los commits.
   * @param {number} count Número de commits vacíos a crear.
   * @returns {boolean} `true` si todos los commits se crearon correctamente; `false` en caso contrario.
   * @throws {Error} Si `spawnSync` no puede invocar el binario de Git.
   */
  createEmptyCommits(date, count) {
    const isoDate = date.includes("T") ? date : `${date}T12:00:00Z`;

    for (let index = 0; index < count; index += 1) {
      const result = spawnSync(
        "git",
        [
          "-c",
          `user.email=${syncConfig.mirrorAuthorEmail}`,
          "-c",
          `user.name=${this.#options.authorName}`,
          "commit",
          "--allow-empty",
          "-m",
          this.#options.commitMessage,
        ],
        {
          cwd: syncConfig.mirrorRepoPath,
          shell: false,
          env: {
            ...process.env,
            GIT_AUTHOR_DATE: isoDate,
            GIT_COMMITTER_DATE: isoDate,
          },
          stdio: "pipe",
        },
      );

      if (result.error) {
        throw result.error;
      }

      if (result.status !== 0) {
        console.error(
          `commit ${index} error:`,
          result.stderr?.toString().trim(),
        );
        return false;
      }
    }

    return true;
  }

  /**
   * Publica la rama indicada al remoto de GitHub usando `--force-with-lease`.
   *
   * @param {string} [branch=syncConfig.githubTargetBranch] Rama destino a empujar.
   * @returns {boolean} `true` si el `git push` terminó con código 0; `false` en caso contrario.
   * @throws {Error} Si `spawnSync` no puede invocar el binario de Git.
   */
  push(branch = syncConfig.githubTargetBranch) {
    const result = spawnSync(
      "git",
      ["push", "--force-with-lease", "-u", syncConfig.githubRemoteUrl, branch],
      {
        cwd: syncConfig.mirrorRepoPath,
        shell: false,
        stdio: "pipe",
      },
    );

    if (result.error) {
      throw result.error;
    }

    const stdout = result.stdout?.toString().trim();
    const stderr = result.stderr?.toString().trim();

    if (stdout) {
      console.log("push stdout:", stdout);
    }

    if (stderr) {
      console.log("push stderr:", stderr);
    }

    return result.status === 0;
  }
}
