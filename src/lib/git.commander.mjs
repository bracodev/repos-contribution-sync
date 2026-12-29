import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { syncConfig } from "../config/sync.config.mjs";

const DATE_ONLY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Verifica si un valor es un string no vacío tras recortar espacios.
 *
 * @param {unknown} value Valor a evaluar.
 * @returns {boolean} `true` si es string no vacío.
 */
function isNonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

/**
 * Normaliza una fecha YYYY-MM-DD o ISO a formato ISO UTC para fechas de Git.
 *
 * @param {string} rawDate Fecha o timestamp de entrada.
 * @returns {string} Timestamp ISO 8601 en UTC.
 * @throws {Error} Si la fecha es inválida o está vacía.
 */
function normalizeCommitTimestamp(rawDate) {
  if (!isNonEmptyString(rawDate)) {
    throw new Error("Git commit requires a valid date or ISO timestamp");
  }

  const trimmed = rawDate.trim();
  if (DATE_ONLY_PATTERN.test(trimmed)) {
    return `${trimmed}T12:00:00Z`;
  }

  const parsedDate = new Date(trimmed);
  if (Number.isNaN(parsedDate.getTime())) {
    throw new Error(`Invalid commit date value: ${trimmed}`);
  }

  return parsedDate.toISOString();
}

/**
 * Ejecuta operaciones locales y remotas de Git sobre el repositorio espejo.
 */
export class GitCommander {
  /**
   * Crea una instancia autosuficiente de GitCommander con copias locales de configuración.
   *
   * @param {{
   *   repoPath?: string,
   *   authorEmail?: string,
   *   authorName?: string,
   *   remoteUrl?: string,
   *   remoteName?: string,
   *   targetBranch?: string,
   *   commitMessage?: string,
   *   quiet?: boolean,
   *   config?: Record<string, unknown>
   * }} [options] Opciones de ejecución.
   */
  constructor(options = {}) {
    const baseConfig = options.config ?? syncConfig;
    const rawRepoPath = isNonEmptyString(options.repoPath)
      ? options.repoPath
      : baseConfig.mirrorRepoPath;

    // Se copian todos los valores en el constructor para evitar mutaciones globales en runtime.
    this.repoPath = isNonEmptyString(rawRepoPath)
      ? path.resolve(String(rawRepoPath).trim())
      : "";

    this.authorEmail = isNonEmptyString(options.authorEmail)
      ? options.authorEmail.trim()
      : String(baseConfig.mirrorAuthorEmail ?? "").trim();

    this.authorName = isNonEmptyString(options.authorName)
      ? options.authorName.trim()
      : String(baseConfig.mirrorAuthorName ?? "").trim();

    this.remoteUrl = isNonEmptyString(options.remoteUrl)
      ? options.remoteUrl.trim()
      : String(baseConfig.githubRemoteUrl ?? "").trim();

    this.remoteName = isNonEmptyString(options.remoteName)
      ? options.remoteName.trim()
      : "origin";

    this.targetBranch = isNonEmptyString(options.targetBranch)
      ? options.targetBranch.trim()
      : String(baseConfig.githubTargetBranch || "main").trim();

    this.commitMessage = isNonEmptyString(options.commitMessage)
      ? options.commitMessage.trim()
      : "chore: sync activity";

    this.quiet =
      options.quiet !== undefined
        ? Boolean(options.quiet)
        : Boolean(baseConfig.gitSyncQuiet);
  }

  /**
   * Comprueba que el repositorio espejo exista y esté inicializado con Git.
   *
   * @returns {void}
   * @throws {Error} Si falta `repoPath` o no existe `.git`.
   */
  ensureRepoReady() {
    if (!isNonEmptyString(this.repoPath)) {
      throw new Error(
        "GitCommander requires a valid repoPath (MIRROR_REPO_PATH)",
      );
    }

    const gitDirectory = path.join(this.repoPath, ".git");
    if (!fs.existsSync(gitDirectory)) {
      throw new Error(
        `Mirror repository is not initialized at ${this.repoPath}`,
      );
    }
  }

  /**
   * Construye el entorno de variables para commits fechados y autoría explícita.
   *
   * @param {string} [isoTimestamp] Fecha ISO para autor y committer.
   * @param {string} [authorName] Nombre de autor opcional.
   * @param {string} [authorEmail] Correo de autor opcional.
   * @returns {Record<string, string | undefined>} Copia del entorno para `spawnSync`.
   */
  buildCommitEnv(isoTimestamp, authorName, authorEmail) {
    const env = { ...process.env };
    const resolvedName = isNonEmptyString(authorName)
      ? authorName.trim()
      : this.authorName;
    const resolvedEmail = isNonEmptyString(authorEmail)
      ? authorEmail.trim()
      : this.authorEmail;

    if (isNonEmptyString(resolvedName)) {
      env.GIT_AUTHOR_NAME = resolvedName;
      env.GIT_COMMITTER_NAME = resolvedName;
    }

    if (isNonEmptyString(resolvedEmail)) {
      env.GIT_AUTHOR_EMAIL = resolvedEmail;
      env.GIT_COMMITTER_EMAIL = resolvedEmail;
    }

    if (isNonEmptyString(isoTimestamp)) {
      env.GIT_AUTHOR_DATE = isoTimestamp;
      env.GIT_COMMITTER_DATE = isoTimestamp;
    }

    return env;
  }

  /**
   * Ejecuta un subcomando de Git dentro de `this.repoPath`.
   *
   * @param {string[]} args Argumentos para `git`.
   * @param {{ env?: Record<string, string | undefined>, allowNonZero?: boolean }} [options] Opciones de ejecución.
   * @returns {ReturnType<typeof spawnSync>} Resultado de `spawnSync`.
   * @throws {Error} Si falla la ejecución o el código de salida no es cero.
   */
  runGit(args, { env = process.env, allowNonZero = false } = {}) {
    this.ensureRepoReady();

    const result = spawnSync("git", args, {
      cwd: this.repoPath,
      env,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });

    if (result.error) {
      throw new Error(
        `Failed to execute git ${args[0]}: ${result.error.message}`,
      );
    }

    if (!allowNonZero && result.status !== 0) {
      const detail = (result.stderr || result.stdout || "").trim();
      throw new Error(
        `git ${args.join(" ")} failed (${result.status}): ${detail}`,
      );
    }

    return result;
  }

  /**
   * Obtiene el SHA actual de `HEAD`.
   *
   * @returns {string} Hash de 40 caracteres hexadecimales.
   */
  getHeadSha() {
    const result = this.runGit(["rev-parse", "HEAD"]);
    return (result.stdout || "").trim();
  }

  /**
   * Indica si el árbol de trabajo no tiene cambios pendientes.
   *
   * @returns {boolean} `true` si está limpio.
   */
  isWorkingTreeClean() {
    const result = this.runGit(["status", "--porcelain"]);
    return (result.stdout || "").trim().length === 0;
  }

  /**
   * Crea uno o más commits vacíos fechados en el repositorio espejo.
   *
   * @param {string} dateValue Fecha `YYYY-MM-DD` o ISO.
   * @param {number} [count=1] Cantidad de commits a crear.
   * @returns {boolean} `true` al completarse.
   */
  createEmptyCommits(dateValue, count = 1) {
    const commitCount = Number.parseInt(String(count), 10);
    if (!Number.isFinite(commitCount) || commitCount <= 0) {
      throw new Error(
        "GitCommander.createEmptyCommits requires a positive count",
      );
    }

    const isoTimestamp = normalizeCommitTimestamp(dateValue);
    const commitEnv = this.buildCommitEnv(isoTimestamp);
    const args = ["commit", "--allow-empty", "-m", this.commitMessage];
    if (this.quiet) {
      args.splice(1, 0, "--quiet");
    }

    for (let index = 0; index < commitCount; index += 1) {
      this.runGit(args, { env: commitEnv });
    }

    return true;
  }

  /**
   * Agrega y confirma archivos específicos con fecha y autoría explícitas.
   *
   * @param {{
   *   filePaths: string[],
   *   message?: string,
   *   isoDate: string,
   *   authorName?: string,
   *   authorEmail?: string
   * }} params Parámetros del commit.
   * @returns {{ committed: boolean, commitSha: string }} Resultado del commit.
   */
  commitFilesWithDate({
    filePaths,
    message,
    isoDate,
    authorName,
    authorEmail,
  }) {
    if (!Array.isArray(filePaths) || filePaths.length === 0) {
      throw new Error(
        "GitCommander.commitFilesWithDate requires at least one filePath",
      );
    }

    const commitMessage = isNonEmptyString(message)
      ? message.trim()
      : this.commitMessage;
    const normalizedPaths = filePaths
      .filter((item) => isNonEmptyString(item))
      .map((item) => item.trim().replace(/\\/g, "/"));

    if (normalizedPaths.length === 0) {
      throw new Error(
        "GitCommander.commitFilesWithDate received no valid file paths",
      );
    }

    this.runGit(["add", "--", ...normalizedPaths]);

    const diffCheck = this.runGit(["diff", "--cached", "--quiet"], {
      allowNonZero: true,
    });
    if (diffCheck.status === 0) {
      return {
        committed: false,
        commitSha: this.getHeadSha(),
      };
    }

    const isoTimestamp = normalizeCommitTimestamp(isoDate);
    const commitEnv = this.buildCommitEnv(
      isoTimestamp,
      authorName,
      authorEmail,
    );
    const commitArgs = ["commit", "-m", commitMessage];
    if (this.quiet) {
      commitArgs.splice(1, 0, "--quiet");
    }

    this.runGit(commitArgs, { env: commitEnv });
    return {
      committed: true,
      commitSha: this.getHeadSha(),
    };
  }

  /**
   * Realiza push con `--force-with-lease` hacia la rama indicada.
   *
   * @param {string} [branch=this.targetBranch] Rama destino.
   * @returns {boolean} `true` al completarse.
   */
  push(branch = this.targetBranch) {
    const resolvedBranch = isNonEmptyString(branch)
      ? branch.trim()
      : this.targetBranch;
    const args = [
      "push",
      "--force-with-lease",
      this.remoteName,
      resolvedBranch,
    ];
    if (this.quiet) {
      args.splice(1, 0, "--quiet");
    }

    this.runGit(args);
    return true;
  }

  /**
   * Realiza push fast-forward estándar hacia la rama indicada.
   *
   * @param {string} [branch=this.targetBranch] Rama destino.
   * @returns {boolean} `true` al completarse.
   */
  pushFastForward(branch = this.targetBranch) {
    const resolvedBranch = isNonEmptyString(branch)
      ? branch.trim()
      : this.targetBranch;
    const args = ["push", this.remoteName, resolvedBranch];
    if (this.quiet) {
      args.splice(1, 0, "--quiet");
    }

    this.runGit(args);
    return true;
  }
}
