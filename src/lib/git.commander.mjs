import { spawnSync } from "node:child_process";
import { syncConfig } from "../../config/sync.config.mjs";

const DEFAULT_COMMIT_MESSAGE = "chore: sync gitlab activity";

export class GitCommander {
  #options;

  constructor(options = {}) {
    this.#options = {
      commitMessage: DEFAULT_COMMIT_MESSAGE,
      authorName: syncConfig.authorName,
      ...options,
    };
  }

  createEmptyCommits(date, count) {
    const isoDate = date.includes("T") ? date : `${date}T12:00:00Z`;

    for (let index = 0; index < count; index += 1) {
      const result = spawnSync(
        "git",
        [
          "-c",
          `user.email=${syncConfig.authorEmail}`,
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

  push(branch = syncConfig.targetBranch) {
    const result = spawnSync(
      "git",
      ["push", "--force-with-lease", "-u", syncConfig.githubRemoteUrl, branch],
      {
        cwd: syncConfig.mirrorRepoPath,
        shell: false,
        stdio: "pipe",
      },
    );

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
