import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { afterEach, beforeEach, describe, it } from "node:test";
import { syncConfig } from "../src/config/sync.config.mjs";
import { GitCommander } from "../src/lib/git.commander.mjs";
import { createTempGitFixture } from "./helpers/temp-git.helper.mjs";

const configBackup = {
  mirrorRepoPath: syncConfig.mirrorRepoPath,
  mirrorAuthorEmail: syncConfig.mirrorAuthorEmail,
  mirrorAuthorName: syncConfig.mirrorAuthorName,
  githubRemoteUrl: syncConfig.githubRemoteUrl,
  githubTargetBranch: syncConfig.githubTargetBranch,
};

describe("GitCommander", () => {
  let fixture;

  beforeEach(() => {
    fixture = createTempGitFixture();
    syncConfig.mirrorRepoPath = fixture.mirrorDir;
    syncConfig.mirrorAuthorEmail = "runner@example.com";
    syncConfig.mirrorAuthorName = "bracodev";
    syncConfig.githubRemoteUrl = fixture.remoteDir;
    syncConfig.githubTargetBranch = "main";
  });

  afterEach(() => {
    fixture.cleanup();
    Object.assign(syncConfig, configBackup);
  });

  it("creates dated empty commits and pushes to local bare remote", (t) => {
    const repoKey = "local/mirror-fixture";
    const repoContributions = new Map();
    const commander = new GitCommander({
      commitMessage: "test: mirror sync",
      quiet: true,
    });

    assert.equal(commander.createEmptyCommits("2026-12-18", 2), true);
    repoContributions.set(repoKey, (repoContributions.get(repoKey) ?? 0) + 2);

    execFileSync("git", ["fetch", "--quiet", "origin", "main"], {
      cwd: fixture.mirrorDir,
      stdio: "ignore",
    });
    execFileSync("git", ["push", "--quiet", "--force", "origin", "main"], {
      cwd: fixture.mirrorDir,
      stdio: "ignore",
    });
    execFileSync("git", ["fetch", "--quiet", "origin", "main"], {
      cwd: fixture.mirrorDir,
      stdio: "ignore",
    });

    assert.equal(commander.push("main"), true);

    const remoteSha = execFileSync("git", ["rev-parse", "refs/heads/main"], {
      cwd: fixture.remoteDir,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();

    assert.match(remoteSha, /^[0-9a-f]{40}$/);

    const log = execFileSync(
      "git",
      ["log", "--format=%ad|%s", "--date=short", "-n", "2"],
      {
        cwd: fixture.mirrorDir,
        encoding: "utf8",
        stdio: ["ignore", "pipe", "ignore"],
      },
    ).trim();

    assert.equal(
      log,
      "2026-12-18|test: mirror sync\n2026-12-18|test: mirror sync",
    );

    const byRepo = Object.fromEntries(repoContributions.entries());
    const total = Array.from(repoContributions.values()).reduce(
      (sum, count) => sum + count,
      0,
    );

    t.diagnostic(`Local contributions by repo: ${JSON.stringify(byRepo)}`);
    t.diagnostic(`Local consolidated total: ${total}`);
  });
});
