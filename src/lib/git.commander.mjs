import { spawnSync } from "node:child_process";
import { syncConfig } from "../config/sync.config.mjs";

/**
 * Ejecuta comandos Git contra el repositorio espejo configurado sin interpolación de shell.
 */
export class GitCommander {
  #repoPath;
  #authorName;
  #authorEmail;
  #commitMessage;
  #quiet;

  constructor(options = {}) {
    this.#repoPath = options.repoPath ?? syncConfig.mirrorRepoPath;
    this.#authorName = options.authorName ?? syncConfig.mirrorAuthorName;
    this.#authorEmail = options.authorEmail ?? syncConfig.mirrorAuthorEmail;
    this.#commitMessage = options.commitMessage ?? "chore: sync contributions";
    this.#quiet =
      options.quiet ??
      (process.env.GIT_SYNC_QUIET === "1" || process.env.MIRROR_QUIET === "1");
  }

  createEmptyCommits(date, count) {
    const total = Number(count);
    if (!Number.isInteger(total) || total <= 0) {
      return false;
    }

    for (let index = 0; index < total; index += 1) {
      const result = spawnSync(
        "git",
        ["commit", "--allow-empty", "-m", this.#commitMessage],
        {
          cwd: this.#repoPath,
          encoding: "utf8",
          stdio: this.#quiet ? "ignore" : "pipe",
          env: {
            ...process.env,
            GIT_AUTHOR_NAME: this.#authorName,
            GIT_AUTHOR_EMAIL: this.#authorEmail,
            GIT_AUTHOR_DATE: `${date}T12:00:00`,
            GIT_COMMITTER_NAME: this.#authorName,
            GIT_COMMITTER_EMAIL: this.#authorEmail,
            GIT_COMMITTER_DATE: `${date}T12:00:00`,
          },
        },
      );

      if (result.status !== 0) {
        return false;
      }
    }

    return true;
  }

  push(branch = syncConfig.githubTargetBranch) {
    const args = this.#quiet
      ? ["push", "--quiet", "--force-with-lease", "origin", branch]
      : ["push", "--force-with-lease", "origin", branch];

    const result = spawnSync("git", args, {
      cwd: this.#repoPath,
      encoding: "utf8",
      stdio: this.#quiet ? "ignore" : "pipe",
    });

    if (!this.#quiet) {
      if (result.stdout) {
        process.stdout.write(`push stdout: ${result.stdout}`);
      }
      if (result.stderr) {
        process.stderr.write(`push stderr: ${result.stderr}`);
      }
    }

    return result.status === 0;
  }
}
